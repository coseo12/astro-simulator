/**
 * 샌드박스 「만약에 실험」 의 물리 (#1501, ADR `20261230-1501`).
 *
 * 태양과 태양을 직접 도는 천체만 서로의 중력으로 적분한다. 위성은 장면이 모행성 옆에 Kepler 궤도로 붙인다 — 실험이 묻는 것은
 * 행성의 길이고, 위성까지 적분하면 간격을 수십 배 촘촘히 해야 한다. 위치는 매번 태양 기준으로 돌려준다 (화면 가운데가 태양).
 *
 * 연구 모드의 물리 엔진 · 질량 배수와는 상태를 나누지 않는다.
 */
import { AU, GRAVITATIONAL_CONSTANT, SOLAR_MASS } from '@astro-simulator/shared';
import type { Vec3Double } from '../coords/vec3.js';
import type { LoadedSolarSystem } from '../ephemeris/solar-system-loader.js';
import { NBodyEngine, buildInitialState } from './nbody-engine.js';
import { summarizeOrbit, type OrbitSummary } from './orbit-summary.js';

const DAY_SECONDS = 86_400;
/** 지구를 0.3배로 늦춘 근일점 (0.047 AU) 통과까지 버티는 간격. 천체가 스무 개 안쪽이라 싸다. */
const SUBSTEP_SECONDS = 1_800;
/**
 * 무거운 천체에 가까이 스칠 때는 간격을 그 자리의 자유낙하 시간에 맞춰 줄인다. 고정 간격이면 500배 목성 곁을 지나는 화성이 있지도
 * 않은 속도로 튕겨 나간다 (시작 날짜 12개 중 4개에서 실측).
 */
const ENCOUNTER_STEP_FRACTION = 1 / 30;
const MIN_SUBSTEP_SECONDS = 5;
/** 이 질량 (태양의 1/1000, 목성쯤) 부터 가까운 만남을 살핀다. */
const HEAVY_MASS = SOLAR_MASS / 1_000;
/** 바뀐 길의 점을 남기는 간격 [일]. 수성이 하루에 궤도의 1/88 을 간다. */
const SAMPLE_DAYS = 1;

export const PASSING_STAR_ID = 'passing-star';
/** 떠돌이별 — 태양만 한 질량이 황도 약간 위 12 AU 밖에서 초속 30 km 로 지나간다. */
const STAR_START_Y_AU = -12;
const STAR_START_Z_AU = 1.5;
const STAR_VELOCITY_AU_PER_DAY: Vec3Double = [0, 0.0173, -0.0017];

export type WhatIfSetup =
  | { kind: 'mass'; bodyId: string; factor: number }
  | { kind: 'speed'; bodyId: string; factor: number }
  | { kind: 'passing-star'; missDistanceAu: number };

export interface WhatIfBody {
  id: string;
  /** 태양 기준 위치 [m] (제자리 갱신). */
  position: [number, number, number];
}

export interface WhatIfOrbit {
  /** 실험을 걸기 전의 궤도. 떠돌이별처럼 원래 궤도가 없으면 `null`. */
  before: OrbitSummary | null;
  now: OrbitSummary;
  /** 태양이 아닌 무거운 천체에 붙잡혔으면 그 id. 이때 `now` 의 태양 둘레 궤도는 뜻이 없다. */
  capturedBy: string | null;
}

export class WhatIfExperiment {
  readonly bodies: readonly WhatIfBody[];
  readonly #engine: NBodyEngine;
  readonly #masses: Float64Array;
  readonly #heavy: readonly number[];
  readonly #sun: number;
  readonly #startJd: number;
  readonly #before: ReadonlyMap<string, OrbitSummary>;
  /** 실험을 걸기 전 (실제 태양계) 의 태양 기준 위치 · 속도 — 원래 궤도 타원의 입력. */
  readonly original: ReadonlyMap<string, { position: Vec3Double; velocity: Vec3Double }>;
  readonly originalSunMass: number;
  #jd: number;

  constructor(system: LoadedSolarSystem, startJd: number, setup: WhatIfSetup) {
    const full = buildInitialState(system, startJd);
    const kept = system.bodies.flatMap((b, i) =>
      b.parentId === null || b.parentId === 'sun' ? [i] : [],
    );
    const pick = (flat: Float64Array, width: number) =>
      kept.flatMap((i) => Array.from(flat.subarray(width * i, width * (i + 1))));
    const ids = kept.map((i) => full.ids[i]!);
    const masses = pick(full.masses, 1);
    const positions = pick(full.positions, 3);
    const velocities = pick(full.velocities, 3);
    this.#sun = ids.indexOf('sun');
    this.originalSunMass = masses[this.#sun]!;

    const triple = (flat: number[], i: number): Vec3Double => [
      flat[3 * i]!,
      flat[3 * i + 1]!,
      flat[3 * i + 2]!,
    ];
    this.original = new Map(
      ids.flatMap((id, i) =>
        id === 'sun'
          ? []
          : [[id, { position: triple(positions, i), velocity: triple(velocities, i) }] as const],
      ),
    );
    const mu = GRAVITATIONAL_CONSTANT * this.originalSunMass;
    this.#before = new Map(
      [...this.original].map(([id, s]) => [id, summarizeOrbit(s.position, s.velocity, mu)]),
    );

    if (setup.kind === 'passing-star') {
      ids.push(PASSING_STAR_ID);
      masses.push(SOLAR_MASS);
      positions.push(setup.missDistanceAu * AU, STAR_START_Y_AU * AU, STAR_START_Z_AU * AU);
      velocities.push(...STAR_VELOCITY_AU_PER_DAY.map((v) => (v * AU) / DAY_SECONDS));
    } else {
      const i = ids.indexOf(setup.bodyId);
      if (i < 0) throw new Error(`실험 대상 천체가 없습니다: ${setup.bodyId}`);
      if (setup.kind === 'mass') masses[i]! *= setup.factor;
      else for (let c = 0; c < 3; c += 1) velocities[3 * i + c]! *= setup.factor;
    }

    this.#masses = Float64Array.from(masses);
    this.#heavy = masses.flatMap((mass, i) => (mass >= HEAVY_MASS ? [i] : []));
    this.#engine = new NBodyEngine(
      {
        ids,
        masses: this.#masses,
        positions: Float64Array.from(positions),
        velocities: Float64Array.from(velocities),
      },
      { maxSubstepSeconds: SUBSTEP_SECONDS },
    );
    this.#startJd = startJd;
    this.#jd = startJd;
    this.bodies = ids.map((id) => ({ id, position: [0, 0, 0] }));
    this.#readPositions();
  }

  /** 실험을 시작한 뒤 지난 날수. */
  get elapsedDays(): number {
    return this.#jd - this.#startJd;
  }

  /** `jd` (TT) 까지 적분한다. 하루마다 `onSample` 을 불러 바뀐 길을 남기게 한다. */
  advanceTo(jd: number, onSample?: () => void): void {
    while (this.#jd !== jd) {
      const step = Math.max(-SAMPLE_DAYS, Math.min(SAMPLE_DAYS, jd - this.#jd));
      const reached = Math.abs(jd - this.#jd) <= SAMPLE_DAYS;
      this.#advanceEngine(step * DAY_SECONDS);
      this.#jd = reached ? jd : this.#jd + step;
      this.#readPositions();
      onSample?.();
    }
  }

  #advanceEngine(seconds: number): void {
    const direction = Math.sign(seconds);
    let left = Math.abs(seconds);
    while (left > 0) {
      const h = Math.min(left, this.#safeSubstep());
      this.#engine.advance(direction * h);
      left -= h;
    }
  }

  /** 지금 배치에서 안전한 간격 [s]. */
  #safeSubstep(): number {
    const flat = this.#engine.positions();
    let shortest = Infinity;
    for (const a of this.#heavy) {
      for (let b = 0; b < this.#masses.length; b += 1) {
        if (b === a) continue;
        const r = Math.hypot(
          flat[3 * a]! - flat[3 * b]!,
          flat[3 * a + 1]! - flat[3 * b + 1]!,
          flat[3 * a + 2]! - flat[3 * b + 2]!,
        );
        const mu = GRAVITATIONAL_CONSTANT * (this.#masses[a]! + this.#masses[b]!);
        shortest = Math.min(shortest, Math.sqrt(r ** 3 / mu));
      }
    }
    return Math.max(
      MIN_SUBSTEP_SECONDS,
      Math.min(SUBSTEP_SECONDS, shortest * ENCOUNTER_STEP_FRACTION),
    );
  }

  #readPositions(): void {
    const flat = this.#engine.positions();
    const s = 3 * this.#sun;
    this.bodies.forEach((body, i) => {
      for (let c = 0; c < 3; c += 1) body.position[c] = flat[3 * i + c]! - flat[s + c]!;
    });
  }

  /** 지금 이 순간의 궤도. 태양이거나 없는 천체면 `null`. */
  orbitOf(id: string): WhatIfOrbit | null {
    const i = this.bodies.findIndex((b) => b.id === id);
    if (i < 0 || i === this.#sun) return null;
    const flat = this.#engine.velocities();
    const around = (host: number) => {
      const difference = (read: (body: number, axis: number) => number): Vec3Double => [
        read(i, 0) - read(host, 0),
        read(i, 1) - read(host, 1),
        read(i, 2) - read(host, 2),
      ];
      const orbit = summarizeOrbit(
        difference((body, axis) => this.bodies[body]!.position[axis]!),
        difference((body, axis) => flat[3 * body + axis]!),
        GRAVITATIONAL_CONSTANT * (this.#masses[host]! + this.#masses[i]!),
      );
      return { orbit, pull: this.#masses[host]! / orbit.distanceAu ** 2 };
    };
    const sun = around(this.#sun);
    // 묶여 있고 (장반경 > 0) 태양보다 세게 당기는 천체. 가벼운 쪽이 무거운 쪽에 붙잡힌다.
    const host = this.#heavy.find((h) => {
      if (h === this.#sun || h === i || this.#masses[h]! < this.#masses[i]!) return false;
      const { orbit, pull } = around(h);
      return orbit.semiMajorAxisAu > 0 && pull > sun.pull;
    });
    return {
      before: this.#before.get(id) ?? null,
      now: sun.orbit,
      capturedBy: host === undefined ? null : this.bodies[host]!.id,
    };
  }

  dispose(): void {
    this.#engine.dispose();
  }
}
