/**
 * 샌드박스 「만약에 실험」 의 물리 (#1501, ADR `20261230-1501`).
 *
 * 태양과 태양을 직접 도는 천체만 서로의 중력으로 적분한다. 위성은 장면이 모행성 옆에 Kepler 궤도로 붙인다 — 실험이 묻는 것은
 * 행성의 길이고, 위성까지 적분하면 간격을 수십 배 촘촘히 해야 한다. 위치는 매번 태양 기준으로 돌려준다 (화면 가운데가 태양).
 *
 * 연구 모드의 물리 엔진 · 질량 배수와는 상태를 나누지 않는다.
 *
 * 「행성 던지기」 (#1509) 는 같은 적분에 천체를 도중에 더하고 뺀다. 던진 천체만 태양에 떨어질 수 있다 (실제 반지름으로 판정).
 * 행성과의 충돌은 다루지 않는다.
 */
import { AU, GRAVITATIONAL_CONSTANT, SOLAR_MASS } from '@astro-simulator/shared';
import type { Vec3Double } from '../coords/vec3.js';
import type { LoadedSolarSystem } from '../ephemeris/solar-system-loader.js';
import { NBodyEngine, buildInitialState } from './nbody-engine.js';
import { summarizeOrbit, type OrbitSummary } from './orbit-summary.js';
import { THROWN_BODY_IDS, type ThrownBodyId } from './thrown-bodies.js';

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

const isThrown = (id: string): id is ThrownBodyId =>
  (THROWN_BODY_IDS as readonly string[]).includes(id);

/** 앞으로 갈 길은 끌고 있는 동안 매번 다시 계산하므로 성긴 간격으로 구한다. */
const PREDICT_SUBSTEP_SECONDS = 1.5 * DAY_SECONDS;
/** 이보다 무거운 천체끼리의 만남은 던진 천체의 길도 바꾼다 (목성까지). */
const PREDICT_HEAVY_MASS = SOLAR_MASS / 2_000;
/** 던진 천체의 이만큼도 안 되는 천체는 그 길을 바꾸지 못한다. */
const PREDICT_MASS_RATIO = 1e-3;
/** 던진 천체와 태양 사이는 더 촘촘히 본다 — 태양 가까이에서 빠르게 던지면 한 바퀴 뒤의 자리가 어긋난다. */
const PREDICT_SUN_STEP_FRACTION = 1 / 60;
const PREDICT_SAMPLES = 220;
const PREDICT_MAX_DAYS = 1_100;
/** 행성에 붙잡혀 맴도는 길은 간격이 한없이 줄어든다 — 여기까지만 그린다. */
const PREDICT_MAX_STEPS = 4_000;

/** 던질 천체. 위치 · 속도는 태양 기준 [m · m/s]. */
export interface ThrowSpec {
  id: ThrownBodyId;
  massKg: number;
  position: Vec3Double;
  velocity: Vec3Double;
}

export interface ThrowPrediction {
  orbit: OrbitSummary;
  /** 그리는 동안 태양에 떨어진다. */
  falls: boolean;
  /** 앞으로 갈 길 — 태양 기준 [AU], x y z 가 이어진다. */
  path: number[];
}

export type WhatIfSetup =
  | { kind: 'throw' }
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

interface EngineState {
  ids: readonly string[];
  masses: Float64Array;
  positions: Float64Array;
  velocities: Float64Array;
}

const triple = (flat: ArrayLike<number>, i: number): Vec3Double => [
  flat[3 * i]!,
  flat[3 * i + 1]!,
  flat[3 * i + 2]!,
];

/** 무거운 천체 · 던진 천체에 가까이 스칠 때 간격을 줄이는 적분기. */
class EncounterEngine {
  readonly #engine: NBodyEngine;
  /** 가까운 만남을 살필 천체. */
  readonly close: readonly number[];
  /** 가까운 만남을 살필 두 천체의 자리. 간격은 `scale` × 거리^1.5 다 (자유낙하 시간에 비례). */
  readonly #pairs: readonly { a: number; b: number; scale: number }[];
  readonly #maxSubstepSeconds: number;

  constructor(
    readonly state: Omit<EngineState, 'positions' | 'velocities'>,
    positions: Float64Array,
    velocities: Float64Array,
    /** 이 자리의 천체가 갈 길만 성기게 미리 구한다. 그 길과 무관한 만남에는 간격을 줄이지 않는다. */
    predictFor: number | null = null,
  ) {
    this.#maxSubstepSeconds = predictFor === null ? SUBSTEP_SECONDS : PREDICT_SUBSTEP_SECONDS;
    this.#engine = new NBodyEngine(
      { ids: [...state.ids], masses: state.masses, positions, velocities },
      { maxSubstepSeconds: this.#maxSubstepSeconds },
    );
    const { ids, masses } = state;
    this.close = ids.flatMap((id, i) => (masses[i]! >= HEAVY_MASS || isThrown(id) ? [i] : []));
    const matters = (a: number, b: number) => {
      if (predictFor === null) return this.close.includes(a) || this.close.includes(b);
      if (Math.min(masses[a]!, masses[b]!) >= PREDICT_HEAVY_MASS) return true;
      const other = a === predictFor ? b : b === predictFor ? a : -1;
      return other >= 0 && masses[other]! >= masses[predictFor]! * PREDICT_MASS_RATIO;
    };
    this.#pairs = ids.flatMap((_, b) =>
      Array.from({ length: b }, (_, a) => a)
        .filter((a) => matters(a, b))
        .map((a) => {
          const withSun = b === predictFor && ids[a] === 'sun';
          const fraction = withSun ? PREDICT_SUN_STEP_FRACTION : ENCOUNTER_STEP_FRACTION;
          const mu = GRAVITATIONAL_CONSTANT * (masses[a]! + masses[b]!);
          return { a, b, scale: fraction / Math.sqrt(mu) };
        }),
    );
  }

  positions = () => this.#engine.positions();
  velocities = () => this.#engine.velocities();
  dispose = () => this.#engine.dispose();

  /** 안전한 간격으로 한 번 옮기고, 옮긴 시간 [s] 을 돌려준다. */
  step(seconds: number): number {
    const h = Math.min(Math.abs(seconds), this.#safeSubstep());
    this.#engine.advance(Math.sign(seconds) * h);
    return h;
  }

  /** 지금 배치에서 안전한 간격 [s]. */
  #safeSubstep(): number {
    const flat = this.#engine.positions();
    let shortest = Infinity;
    for (const { a, b, scale } of this.#pairs) {
      const r = Math.hypot(
        flat[3 * a]! - flat[3 * b]!,
        flat[3 * a + 1]! - flat[3 * b + 1]!,
        flat[3 * a + 2]! - flat[3 * b + 2]!,
      );
      shortest = Math.min(shortest, scale * r ** 1.5);
    }
    return Math.max(MIN_SUBSTEP_SECONDS, Math.min(this.#maxSubstepSeconds, shortest));
  }
}

export class WhatIfExperiment {
  /** 던진 천체를 더하거나 빼면 새 배열이 된다. */
  bodies: readonly WhatIfBody[] = [];
  #engine: EncounterEngine;
  readonly #sun: number;
  readonly #sunRadius: number;
  readonly #fallen = new Set<string>();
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
    this.#sunRadius = system.bodies.find((b) => b.id === 'sun')!.radius;
    this.originalSunMass = masses[this.#sun]!;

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
    } else if (setup.kind !== 'throw') {
      const i = ids.indexOf(setup.bodyId);
      if (i < 0) throw new Error(`실험 대상 천체가 없습니다: ${setup.bodyId}`);
      if (setup.kind === 'mass') masses[i]! *= setup.factor;
      else for (let c = 0; c < 3; c += 1) velocities[3 * i + c]! *= setup.factor;
    }

    this.#engine = new EncounterEngine(
      { ids, masses: Float64Array.from(masses) },
      Float64Array.from(positions),
      Float64Array.from(velocities),
    );
    this.#startJd = startJd;
    this.#jd = startJd;
    this.#syncBodies();
  }

  /** 지금 떠 있는 던진 천체. */
  get thrownIds(): readonly ThrownBodyId[] {
    return this.#engine.state.ids.filter(isThrown);
  }

  /** 던진 천체가 태양에 떨어졌다. */
  hasFallen(id: string): boolean {
    return this.#fallen.has(id);
  }

  throwBody(spec: ThrowSpec): void {
    this.remove(spec.id);
    this.#fallen.delete(spec.id);
    const old = this.#engine;
    this.#engine = this.#withThrown(spec);
    old.dispose();
    this.#syncBodies();
  }

  /** 던진 천체를 없던 것으로 한다. 그동안 다른 천체가 받은 영향은 남는다. */
  remove(id: string): void {
    const i = this.#engine.state.ids.indexOf(id);
    if (i < 0 || !isThrown(id)) return;
    this.#dropBody(i, this.#read());
    this.#syncBodies();
  }

  /** 지금 이 배치에서 던지면 어떻게 되는지 따로 계산해 본다. 실험은 그대로다. */
  predict(spec: ThrowSpec): ThrowPrediction {
    const engine = this.#withThrown(spec, true);
    try {
      const i = engine.state.ids.length - 1;
      const start = engine.positions();
      const startVelocities = engine.velocities();
      const relative = (flat: Float64Array): Vec3Double => {
        const p = triple(flat, i);
        const s = triple(flat, this.#sun);
        return [p[0] - s[0], p[1] - s[1], p[2] - s[2]];
      };
      const first = relative(start);
      const orbit = summarizeOrbit(
        first,
        relative(startVelocities),
        GRAVITATIONAL_CONSTANT * (engine.state.masses[this.#sun]! + spec.massKg),
      );
      const path = first.map((v) => v / AU);
      const days = Math.min(PREDICT_MAX_DAYS, orbit.periodYears * 365.25);
      const sampleSeconds = (days * DAY_SECONDS) / PREDICT_SAMPLES;
      let falls = false;
      let steps = 0;
      for (let k = 0; k < PREDICT_SAMPLES && !falls && steps < PREDICT_MAX_STEPS; k += 1) {
        let left = sampleSeconds;
        let p = first;
        while (left > 0 && !falls && steps < PREDICT_MAX_STEPS) {
          left -= engine.step(left);
          steps += 1;
          p = relative(engine.positions());
          falls = Math.hypot(...p) < this.#sunRadius;
        }
        path.push(p[0] / AU, p[1] / AU, p[2] / AU);
      }
      return { orbit, falls, path };
    } finally {
      engine.dispose();
    }
  }

  #read(): EngineState {
    return {
      ...this.#engine.state,
      positions: this.#engine.positions(),
      velocities: this.#engine.velocities(),
    };
  }

  /** 지금 배치에 던질 천체를 맨 뒤에 더한 새 적분기. 같은 id 가 떠 있으면 안 된다. */
  #withThrown(spec: ThrowSpec, predict = false): EncounterEngine {
    const now = this.#read();
    const append = (flat: Float64Array, v: Vec3Double) => {
      const s = triple(flat, this.#sun);
      return Float64Array.from([...flat, v[0] + s[0], v[1] + s[1], v[2] + s[2]]);
    };
    return new EncounterEngine(
      { ids: [...now.ids, spec.id], masses: Float64Array.from([...now.masses, spec.massKg]) },
      append(now.positions, spec.position),
      append(now.velocities, spec.velocity),
      predict ? now.ids.length : null,
    );
  }

  #dropBody(i: number, now: EngineState): void {
    const without = (flat: Float64Array, width: number) =>
      flat.filter((_, k) => Math.floor(k / width) !== i);
    const old = this.#engine;
    this.#engine = new EncounterEngine(
      { ids: now.ids.filter((_, k) => k !== i), masses: without(now.masses, 1) },
      without(now.positions, 3),
      without(now.velocities, 3),
    );
    old.dispose();
  }

  /** 태양에 닿은 던진 천체를 태양에 합친다 (질량 · 운동량 보존). */
  #absorbFallen(): void {
    const { ids } = this.#engine.state;
    if (!ids.some(isThrown)) return;
    const flat = this.#engine.positions();
    const sun = this.#sun;
    const s = triple(flat, sun);
    const i = ids.findIndex((id, k) => {
      if (!isThrown(id)) return false;
      const p = triple(flat, k);
      return Math.hypot(p[0] - s[0], p[1] - s[1], p[2] - s[2]) < this.#sunRadius;
    });
    if (i < 0) return;
    const now = this.#read();
    const masses = now.masses.slice();
    const total = masses[sun]! + masses[i]!;
    for (let c = 0; c < 3; c += 1) {
      now.velocities[3 * sun + c] =
        (now.velocities[3 * sun + c]! * masses[sun]! + now.velocities[3 * i + c]! * masses[i]!) /
        total;
    }
    masses[sun] = total;
    this.#fallen.add(ids[i]!);
    this.#dropBody(i, { ...now, masses });
  }

  #syncBodies(): void {
    this.bodies = this.#engine.state.ids.map((id) => ({ id, position: [0, 0, 0] }));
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
    const count = this.bodies.length;
    let left = Math.abs(seconds);
    while (left > 0) {
      left -= this.#engine.step(direction * left);
      this.#absorbFallen();
    }
    if (this.#engine.state.ids.length !== count) this.#syncBodies();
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
    const { masses } = this.#engine.state;
    const around = (host: number) => {
      const difference = (read: (body: number, axis: number) => number): Vec3Double => [
        read(i, 0) - read(host, 0),
        read(i, 1) - read(host, 1),
        read(i, 2) - read(host, 2),
      ];
      const orbit = summarizeOrbit(
        difference((body, axis) => this.bodies[body]!.position[axis]!),
        difference((body, axis) => flat[3 * body + axis]!),
        GRAVITATIONAL_CONSTANT * (masses[host]! + masses[i]!),
      );
      return { orbit, pull: masses[host]! / orbit.distanceAu ** 2 };
    };
    const sun = around(this.#sun);
    // 묶여 있고 (장반경 > 0) 태양보다 세게 당기는 천체. 가벼운 쪽이 무거운 쪽에 붙잡힌다.
    const host = this.#engine.close.find((h) => {
      if (h === this.#sun || h === i || masses[h]! < masses[i]!) return false;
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
