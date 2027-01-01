import { describe, expect, it } from 'vitest';
import { GRAVITATIONAL_CONSTANT } from '@astro-simulator/shared';
import { getSolarSystem } from '../ephemeris/index.js';
import { buildInitialState } from './nbody-engine.js';
import { MoonRails } from './moon-rails.js';

const DAY = 86_400;
const system = getSolarSystem();
const parents = new Map(system.bodies.map((b) => [b.id, b.parentId]));
const moonParentOf = (id: string) => {
  const parentId = parents.get(id);
  return parentId && parentId !== 'sun' ? parentId : null;
};
const state = buildInitialState(system, 2_461_406);
const at = (flat: ArrayLike<number>, id: string, ids: readonly string[] = state.ids) => {
  const i = ids.indexOf(id);
  return [flat[3 * i]!, flat[3 * i + 1]!, flat[3 * i + 2]!] as const;
};
const distance = (flat: Float64Array, a: string, b: string) => {
  const p = at(flat, a);
  const q = at(flat, b);
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
};

describe('MoonRails (#1515)', () => {
  const rails = new MoonRails(state, moonParentOf);
  const moons = state.ids.filter((id) => moonParentOf(id) !== null);

  it('적분기에는 위성을 뺀 천체만 순서대로 넘기고, 총 질량은 그대로다', () => {
    expect(moons.length).toBeGreaterThan(0);
    expect(rails.reduced.ids).toEqual(state.ids.filter((id) => moonParentOf(id) === null));
    const sum = (m: Float64Array) => m.reduce((a, b) => a + b, 0);
    expect(sum(rails.reduced.masses) / sum(state.masses)).toBeCloseTo(1, 12);
  });

  it('시작 시각에는 모든 천체가 처음 자리에 있다', () => {
    const placed = rails.compose(rails.reduced.positions, 0);
    state.ids.forEach((id) => {
      const [x, y, z] = at(placed, id);
      const [x0, y0, z0] = at(state.positions, id);
      expect(Math.hypot(x - x0, y - y0, z - z0), id).toBeLessThan(1);
    });
  });

  it('10년 뒤에도 모든 위성이 타원의 안쪽 · 바깥쪽 끝 사이에 있다', () => {
    for (const days of [0.1, 1, 30, 3_652, -3_652]) {
      const placed = rails.compose(rails.reduced.positions, days * DAY);
      for (const id of moons) {
        const parentId = moonParentOf(id)!;
        const [m, p] = [state.ids.indexOf(id), state.ids.indexOf(parentId)];
        const mu = GRAVITATIONAL_CONSTANT * (state.masses[m]! + state.masses[p]!);
        const rel = (flat: Float64Array) =>
          [0, 1, 2].map((c) => flat[3 * m + c]! - flat[3 * p + c]!);
        const r = Math.hypot(...rel(state.positions));
        const a = 1 / (2 / r - Math.hypot(...rel(state.velocities)) ** 2 / mu);
        const [x, y, z] = rel(state.positions) as [number, number, number];
        const [u, v, w] = rel(state.velocities) as [number, number, number];
        const h2 = (y * w - z * v) ** 2 + (z * u - x * w) ** 2 + (x * v - y * u) ** 2;
        const e = Math.sqrt(Math.max(0, 1 - h2 / (mu * a)));
        const now = distance(placed, id, parentId) / a;
        expect(now, `${id} ${days}일`).toBeGreaterThan(1 - e - 1e-4);
        expect(now, `${id} ${days}일`).toBeLessThan(1 + e + 1e-4);
      }
    }
  });

  it('달이 도는 동안 지구와 달의 질량중심은 적분기가 준 자리에 머문다', () => {
    const placed = rails.compose(rails.reduced.positions, 9 * DAY);
    const mE = state.masses[state.ids.indexOf('earth')]!;
    const mM = state.masses[state.ids.indexOf('moon')]!;
    const center = at(rails.reduced.positions, 'earth', rails.reduced.ids);
    const earth = at(placed, 'earth');
    const moon = at(placed, 'moon');
    center.forEach((c, k) => {
      expect(Math.abs((earth[k]! * mE + moon[k]! * mM) / (mE + mM) - c)).toBeLessThan(1);
    });
    expect(Math.hypot(...earth.map((v, k) => v - center[k]!))).toBeGreaterThan(4e6);
  });

  it('모행성에 묶여 있지 않은 위성은 독립 천체로 넘긴다', () => {
    const velocities = Float64Array.from(state.velocities);
    velocities[3 * state.ids.indexOf('moon')]! += 1e5;
    const freed = new MoonRails({ ...state, velocities }, moonParentOf);
    expect(freed.reduced.ids).toContain('moon');
    expect(at(freed.compose(freed.reduced.positions, DAY), 'moon')).toEqual(
      at(state.positions, 'moon'),
    );
  });
});
