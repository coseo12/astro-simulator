/**
 * 위성을 모행성 둘레 2체 궤도에 얹는다 (#1515).
 *
 * WebGPU 엔진은 float32 로 하루 간격 적분을 한다. 그 간격으로는 공전주기가 하루 안팎인 위성이 몇 프레임 만에 모행성을 떠나고,
 * 태양 기준 float32 좌표로는 위성의 자리가 떨린다. 그래서 적분기에는 행성계의 질량중심만 넘기고, 위성은 여기서 해석해로 놓는다.
 * 위성끼리의 섭동과 태양의 섭동은 빠진다 (`MoonSafeNBodyEngine` 의 건너뛰기와 같은 근사).
 */
import { GRAVITATIONAL_CONSTANT } from '@astro-simulator/shared';
import type { Vec3Double } from '../coords/vec3.js';
import type { NBodyState } from './nbody-engine.js';
import { stepBoundTwoBody } from './two-body-step.js';

interface RailedMoon {
  moon: number;
  parent: number;
  /** 행성계 질량에서 위성이 차지하는 몫. */
  massShare: number;
  mu: number;
  position: Vec3Double;
  velocity: Vec3Double;
}

export class MoonRails {
  /** 적분기에 넘길 상태 — 모행성 자리에 행성계의 질량중심이 들어 있고 위성은 빠져 있다. 나머지 천체의 순서는 그대로다. */
  readonly reduced: NBodyState;
  readonly #moons: readonly RailedMoon[];
  /** 줄인 번호 → 원래 번호. */
  readonly #kept: readonly number[];
  readonly #count: number;

  constructor(state: NBodyState, moonParentOf: (id: string) => string | null) {
    const { ids } = state;
    this.#count = ids.length;
    const relative = (flat: Float64Array, a: number, b: number): Vec3Double => [
      flat[3 * a]! - flat[3 * b]!,
      flat[3 * a + 1]! - flat[3 * b + 1]!,
      flat[3 * a + 2]! - flat[3 * b + 2]!,
    ];
    const indexOf = new Map(ids.map((id, i) => [id, i]));
    const links = ids.flatMap((id, moon) => {
      const parentId = moonParentOf(id);
      const parent = parentId === null ? undefined : indexOf.get(parentId);
      if (parent === undefined) return [];
      const position = relative(state.positions, moon, parent);
      const velocity = relative(state.velocities, moon, parent);
      const mu = GRAVITATIONAL_CONSTANT * (state.masses[parent]! + state.masses[moon]!);
      // 모행성에 묶여 있지 않은 위성은 독립 천체로 함께 적분한다.
      return stepBoundTwoBody(position, velocity, mu, 0) === null
        ? []
        : [{ moon, parent, mu, position, velocity }];
    });

    const masses = Float64Array.from(state.masses);
    for (const { moon, parent } of links) masses[parent]! += state.masses[moon]!;
    this.#moons = links.map((link) => ({
      ...link,
      massShare: state.masses[link.moon]! / masses[link.parent]!,
    }));
    const positions = Float64Array.from(state.positions);
    const velocities = Float64Array.from(state.velocities);
    for (const { parent, massShare, position, velocity } of this.#moons) {
      for (let c = 0; c < 3; c += 1) {
        positions[3 * parent + c]! += massShare * position[c]!;
        velocities[3 * parent + c]! += massShare * velocity[c]!;
      }
    }

    const railed = new Set(links.map((l) => l.moon));
    this.#kept = ids.flatMap((_, i) => (railed.has(i) ? [] : [i]));
    const pick = (flat: Float64Array): Float64Array => {
      const out = new Float64Array(3 * this.#kept.length);
      this.#kept.forEach((i, k) => out.set(flat.subarray(3 * i, 3 * i + 3), 3 * k));
      return out;
    };
    this.reduced = {
      ids: this.#kept.map((i) => ids[i]!),
      masses: Float64Array.from(this.#kept, (i) => masses[i]!),
      positions: pick(positions),
      velocities: pick(velocities),
    };
  }

  /**
   * 적분기의 위치 (줄인 배치) 에 위성을 얹어 원래 배치로 돌려준다.
   *
   * @param elapsedSeconds 시작부터 흐른 시간. 늘 처음 궤도에서 한 번에 옮기므로 오래 재생해도 오차가 쌓이지 않는다.
   */
  compose(reducedPositions: ArrayLike<number>, elapsedSeconds: number): Float64Array {
    const out = new Float64Array(3 * this.#count);
    this.#kept.forEach((i, k) => {
      for (let c = 0; c < 3; c += 1) out[3 * i + c] = reducedPositions[3 * k + c]!;
    });
    const offsets = this.#moons.map(
      (m) => stepBoundTwoBody(m.position, m.velocity, m.mu, elapsedSeconds)!.position,
    );
    // 모행성을 모두 질량중심에서 되돌린 다음에 위성을 얹는다 — 한 행성의 위성들이 같은 자리를 기준으로 삼는다.
    this.#moons.forEach(({ parent, massShare }, k) => {
      for (let c = 0; c < 3; c += 1) out[3 * parent + c]! -= massShare * offsets[k]![c]!;
    });
    this.#moons.forEach(({ moon, parent }, k) => {
      for (let c = 0; c < 3; c += 1) out[3 * moon + c] = out[3 * parent + c]! + offsets[k]![c]!;
    });
    return out;
  }
}
