/**
 * 위성이 모행성을 떠나지 않는 N-body 엔진 (#1501, ADR `20261230-1501`).
 *
 * 하루 간격 적분은 공전주기가 하루 안팎인 위성 (포보스 0.32일 · 이오 1.77일) 을 몇 초 만에 튕겨 낸다. 간격을 두 단계로 나눈다.
 *
 *  - **촘촘히** — 모든 천체를 {@link FINE_SUBSTEP_SECONDS} 간격으로 함께 적분한다. 위성 사이의 섭동이 살아 있다.
 *  - **건너뛰기** — 한 번에 옮길 시간이 길어 촘촘히 셀 수 없으면 (빠른 재생 · 날짜 이동) 행성계의 질량중심만 하루 간격으로
 *    적분하고, 위성은 모행성 둘레 2체 궤도를 해석해로 옮긴다. 이 구간에서는 위성끼리의 섭동과 태양의 섭동이 빠진다.
 *
 * 두 단계는 같은 위치 · 속도를 이어받으므로 재생 속도를 바꿔도 천체가 튀지 않는다. 다만 바꿀 때마다 그 순간의 궤도 모양이 조금씩
 * 달라져, 자주 오가면 오차가 쌓여 위성이 떠난다 (1초 1년 · 26fps 에서 60초 만에 실측). 그래서 한번 정한 단계를 오래 유지한다.
 */
import { GRAVITATIONAL_CONSTANT } from '@astro-simulator/shared';
import type { Vec3Double } from '../coords/vec3.js';
import type { GrMode, IntegratorKind, NBodyState } from './nbody-engine.js';
import { stepBoundTwoBody } from './two-body-step.js';

/** 포보스 (공전 0.32일) 까지 360일 동안 거리가 유지되는 가장 긴 간격대 (실측: 1,800초 통과 · 3,600초는 포보스 1.35배 이탈). */
export const FINE_SUBSTEP_SECONDS = 1_200;
/** 행성만 적분할 때의 간격 — 종전 기본값과 같다. */
export const COARSE_SUBSTEP_SECONDS = 86_400;
/**
 * 한 번의 `advance` 에서 촘촘히 셀 수 있는 천체 쌍 계산량. 36체 직접합 1,000회 (약 3 ms) 분량이라 1초 1년 재생은 촘촘히,
 * 1초 10년부터는 건너뛰기로 간다. 천체가 늘면 허용 횟수가 제곱으로 준다.
 */
const FINE_PAIR_BUDGET = 1_000 * 36 ** 2;

/** 잠깐 끊긴 프레임은 한도의 이 배수까지 촘촘히 센다 — 1초 1년에서 150 ms 끊김까지다. */
const HITCH_ALLOWANCE = 4;
/** 한도를 넘는 호출이 이만큼 이어지면 끊김이 아니라 빠른 재생이다. */
const RAILS_AFTER_CALLS = 3;
/** 건너뛰기에서 촘촘히로 돌아가기 전에 한도 안의 호출이 이어져야 하는 횟수 (60fps 에서 2초). */
const FINE_AFTER_CALLS = 120;

/** 간격 1회 계산 비용 배수 (36체 실측: Newton 3 µs · yoshida4 8 µs · EIH · Barnes-Hut 약 100 µs). */
const GR_COST: Record<GrMode, number> = { off: 1, 'single-1pn': 1, eih: 32 };
const INTEGRATOR_COST: Record<IntegratorKind, number> = { 'velocity-verlet': 1, yoshida4: 3 };

export const BARNES_HUT_COST_FACTOR = 32;
export const newtonCostFactor = (grMode: GrMode, integrator: IntegratorKind): number =>
  GR_COST[grMode] * INTEGRATOR_COST[integrator];

/** 감싸는 엔진이 갖춰야 할 최소 모양 (`NBodyEngine` · `BarnesHutNBodyEngine`). */
export interface SteppableEngine {
  advance(dtSeconds: number): void;
  positions(): Float64Array;
  velocities(): Float64Array;
  totalEnergy(): number;
  dispose(): void;
}

export type EngineFactory = (state: NBodyState, maxSubstepSeconds: number) => SteppableEngine;

export interface MoonSafeOptions {
  create: EngineFactory;
  /** 천체 id → 모행성 id. 태양을 도는 천체와 태양은 `null`. */
  moonParentOf: (id: string) => string | null;
  /** 간격 1회 계산 비용 배수 ({@link newtonCostFactor}). 기본 1. */
  costFactor?: number;
  /** 이어받는 엔진이 건너뛰기 중이었는가 — 질량을 바꿀 때마다 단계가 처음으로 돌아가지 않게 한다. */
  onRails?: boolean;
}

interface MoonLink {
  moon: number;
  parent: number;
}

const readVec = (flat: Float64Array, i: number): Vec3Double => [
  flat[3 * i] ?? 0,
  flat[3 * i + 1] ?? 0,
  flat[3 * i + 2] ?? 0,
];
const subtract = (a: Vec3Double, b: Vec3Double): Vec3Double => [
  a[0] - b[0],
  a[1] - b[1],
  a[2] - b[2],
];

export class MoonSafeNBodyEngine {
  readonly ids: readonly string[];
  readonly #masses: Float64Array;
  readonly #create: EngineFactory;
  readonly #links: readonly MoonLink[];
  readonly #maxFineSteps: number;
  #engine: SteppableEngine;
  #onRails: boolean;
  /** 지금 단계와 맞지 않는 크기의 호출이 이어진 횟수. */
  #mismatched = 0;

  constructor(state: NBodyState, options: MoonSafeOptions) {
    this.ids = state.ids;
    this.#masses = state.masses;
    this.#create = options.create;
    this.#onRails = options.onRails ?? false;
    const indexOf = new Map(state.ids.map((id, i) => [id, i]));
    this.#links = state.ids.flatMap((id, moon) => {
      const parentId = options.moonParentOf(id);
      const parent = parentId === null ? undefined : indexOf.get(parentId);
      return parent === undefined ? [] : [{ moon, parent }];
    });
    this.#maxFineSteps = Math.max(
      1,
      Math.floor(FINE_PAIR_BUDGET / (state.ids.length ** 2 * (options.costFactor ?? 1))),
    );
    this.#engine = this.#create(state, this.#fineSubstep());
  }

  /** 위성이 없으면 촘촘히 셀 이유가 없다. */
  #fineSubstep(): number {
    return this.#links.length > 0 ? FINE_SUBSTEP_SECONDS : COARSE_SUBSTEP_SECONDS;
  }

  advance(dtSeconds: number): void {
    if (dtSeconds === 0) return;
    if (this.#links.length > 0 && this.#chooseRails(Math.abs(dtSeconds))) {
      this.#advanceWithMoonsOnRails(dtSeconds);
    } else {
      this.#engine.advance(dtSeconds);
    }
  }

  #chooseRails(seconds: number): boolean {
    const limit = this.#maxFineSteps * FINE_SUBSTEP_SECONDS;
    if (!this.#onRails && seconds > limit * HITCH_ALLOWANCE) {
      this.#onRails = true;
      this.#mismatched = 0;
      return true;
    }
    this.#mismatched = seconds > limit !== this.#onRails ? this.#mismatched + 1 : 0;
    if (this.#mismatched >= (this.#onRails ? FINE_AFTER_CALLS : RAILS_AFTER_CALLS)) {
      this.#onRails = !this.#onRails;
      this.#mismatched = 0;
    }
    return this.#onRails;
  }

  #advanceWithMoonsOnRails(dtSeconds: number): void {
    const n = this.ids.length;
    const masses = this.#masses;
    const positions = this.#engine.positions();
    const velocities = this.#engine.velocities();

    // 모행성에 묶인 위성만 궤도 위로 옮긴다. 풀려난 위성은 독립 천체로 함께 적분한다.
    const rails = this.#links.flatMap(({ moon, parent }) => {
      const parentMass = masses[parent] ?? 0;
      const moonMass = masses[moon] ?? 0;
      const moved = stepBoundTwoBody(
        subtract(readVec(positions, moon), readVec(positions, parent)),
        subtract(readVec(velocities, moon), readVec(velocities, parent)),
        GRAVITATIONAL_CONSTANT * (parentMass + moonMass),
        dtSeconds,
      );
      return moved === null ? [] : [{ moon, parent, moonMass, after: moved }];
    });
    const onRails = new Set(rails.map((r) => r.moon));

    // 행성계를 질량중심 한 점으로 합친다.
    const systemMass = Float64Array.from(masses);
    const comP = Float64Array.from(positions);
    const comV = Float64Array.from(velocities);
    for (const { moon, parent, moonMass } of rails) {
      const total = (systemMass[parent] ?? 0) + moonMass;
      if (total > 0) {
        const w = moonMass / total;
        for (let c = 0; c < 3; c += 1) {
          comP[3 * parent + c]! += w * (positions[3 * moon + c]! - comP[3 * parent + c]!);
          comV[3 * parent + c]! += w * (velocities[3 * moon + c]! - comV[3 * parent + c]!);
        }
      }
      systemMass[parent] = total;
    }

    const kept = this.ids.flatMap((_, i) => (onRails.has(i) ? [] : [i]));
    const pick = (flat: Float64Array, width: number) =>
      Float64Array.from(kept.flatMap((i) => Array.from(flat.subarray(width * i, width * (i + 1)))));
    const coarse = this.#create(
      {
        ids: kept.map((i) => this.ids[i]!),
        masses: pick(systemMass, 1),
        positions: pick(comP, 3),
        velocities: pick(comV, 3),
      },
      COARSE_SUBSTEP_SECONDS,
    );
    coarse.advance(dtSeconds);
    const movedP = coarse.positions();
    const movedV = coarse.velocities();
    coarse.dispose();

    const nextP = new Float64Array(3 * n);
    const nextV = new Float64Array(3 * n);
    kept.forEach((i, k) => {
      nextP.set(movedP.subarray(3 * k, 3 * k + 3), 3 * i);
      nextV.set(movedV.subarray(3 * k, 3 * k + 3), 3 * i);
    });
    // 질량중심에서 모행성으로 되돌린 뒤 위성을 얹는다.
    for (const { parent, moonMass, after } of rails) {
      const w = moonMass / (systemMass[parent] || 1);
      for (let c = 0; c < 3; c += 1) {
        nextP[3 * parent + c]! -= w * after.position[c]!;
        nextV[3 * parent + c]! -= w * after.velocity[c]!;
      }
    }
    for (const { moon, parent, after } of rails) {
      for (let c = 0; c < 3; c += 1) {
        nextP[3 * moon + c] = nextP[3 * parent + c]! + after.position[c]!;
        nextV[3 * moon + c] = nextV[3 * parent + c]! + after.velocity[c]!;
      }
    }

    this.#engine.dispose();
    this.#engine = this.#create(
      { ids: [...this.ids], masses, positions: nextP, velocities: nextV },
      this.#fineSubstep(),
    );
  }

  get onRails(): boolean {
    return this.#onRails;
  }

  positions(): Float64Array {
    return this.#engine.positions();
  }

  velocities(): Float64Array {
    return this.#engine.velocities();
  }

  totalEnergy(): number {
    return this.#engine.totalEnergy();
  }

  dispose(): void {
    this.#engine.dispose();
  }
}

/**
 * 모행성 질량이 바뀌면 위성의 상대 속도를 `√(새 질량 / 옛 질량)` 배로 맞춘다.
 *
 * 속도를 그대로 두면 목성 10배에서 위성이 목성으로 떨어지고 1% 에서 모두 흩어진다. 궤도 크기를 유지한 채 빠르기만 바뀌는 쪽을
 * 택한다. 풀려난 위성 (모행성에 묶여 있지 않은) 은 건드리지 않는다. `state` 를 제자리에서 바꾼다.
 */
export function rescaleMoonVelocities(
  state: NBodyState,
  previousMasses: Float64Array,
  moonParentOf: (id: string) => string | null,
): void {
  const { ids, masses, positions, velocities } = state;
  const indexOf = new Map(ids.map((id, i) => [id, i]));
  ids.forEach((id, moon) => {
    const parentId = moonParentOf(id);
    const parent = parentId === null ? undefined : indexOf.get(parentId);
    if (parent === undefined) return;
    const before = previousMasses[parent]! + previousMasses[moon]!;
    const after = masses[parent]! + masses[moon]!;
    if (before === after || !(before > 0)) return;
    const rel = subtract(readVec(velocities, moon), readVec(velocities, parent));
    const distance = Math.hypot(...subtract(readVec(positions, moon), readVec(positions, parent)));
    const escapeSquared = (2 * GRAVITATIONAL_CONSTANT * before) / distance;
    if (rel[0] ** 2 + rel[1] ** 2 + rel[2] ** 2 >= escapeSquared) return;
    const k = Math.sqrt(after / before);
    for (let c = 0; c < 3; c += 1) {
      velocities[3 * moon + c] = velocities[3 * parent + c]! + rel[c]! * k;
    }
  });
}
