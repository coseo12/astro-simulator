/** #1501 — 빠른 재생 · 질량 변경에서 위성이 모행성을 떠나지 않는다. */
import { describe, expect, it } from 'vitest';
import { GRAVITATIONAL_CONSTANT } from '@astro-simulator/shared';
import { getSolarSystem } from '../ephemeris/solar-system-loader.js';
import { BarnesHutNBodyEngine } from './barnes-hut-engine.js';
import {
  BARNES_HUT_COST_FACTOR,
  MoonSafeNBodyEngine,
  rescaleMoonVelocities,
} from './moon-safe-engine.js';
import { NBodyEngine, buildInitialState, type NBodyState } from './nbody-engine.js';
import { stepBoundTwoBody } from './two-body-step.js';

const DAY = 86_400;
const FPS = 60;
const system = getSolarSystem();
const parentOf = new Map(
  system.bodies.filter((b) => b.kind === 'moon').map((b) => [b.id, b.parentId!]),
);
const moonParentOf = (id: string) => parentOf.get(id) ?? null;
const JD = 2_461_405;

const newton = (state: NBodyState, maxSubstepSeconds: number) =>
  new NBodyEngine(state, { maxSubstepSeconds });
const barnesHut = (state: NBodyState, maxSubstepSeconds: number) =>
  new BarnesHutNBodyEngine(state, { maxSubstepSeconds });

const distance = (flat: Float64Array, a: number, b: number) =>
  Math.hypot(
    flat[3 * a]! - flat[3 * b]!,
    flat[3 * a + 1]! - flat[3 * b + 1]!,
    flat[3 * a + 2]! - flat[3 * b + 2]!,
  );

/** 장반경 대비 거리의 최소 · 최대가 이심률 폭 ± `slack` 을 벗어난 위성. */
function escaped(
  engine: { ids: readonly string[]; advance(dt: number): void; positions(): Float64Array },
  frameSeconds: number | ((frame: number) => number),
  frames: number,
  slack = 0.12,
) {
  const bad = new Set<string>();
  for (let f = 0; f <= frames; f += 1) {
    const flat = engine.positions();
    for (const [moon, parent] of parentOf) {
      const orbit = system.bodies.find((b) => b.id === moon)!.orbit!;
      const ratio =
        distance(flat, engine.ids.indexOf(moon), engine.ids.indexOf(parent)) / orbit.semiMajorAxis;
      if (Math.abs(ratio - 1) > orbit.eccentricity + slack) bad.add(`${moon} ${ratio.toFixed(2)}`);
    }
    engine.advance(typeof frameSeconds === 'number' ? frameSeconds : frameSeconds(f));
  }
  return [...bad];
}

describe('MoonSafeNBodyEngine', () => {
  it('양성 대조군 — 하루 간격 직접 적분은 위성을 잃는다', () => {
    const engine = new NBodyEngine(buildInitialState(system, JD));
    expect(escaped(engine, 0.5 * DAY, 120).length).toBeGreaterThan(3);
    engine.dispose();
  });

  it.each([
    ['1초 1달', 30 * DAY, 300],
    ['1초 1년', 365.25 * DAY, 120],
    ['1초 10년', 3652.5 * DAY, 120],
    ['1초 100년', 36_525 * DAY, 60],
  ])('%s 재생에서 전 위성이 모행성 곁에 남는다', (_, perSecond, frames) => {
    for (const [create, costFactor] of [
      [newton, 1],
      [barnesHut, BARNES_HUT_COST_FACTOR],
    ] as const) {
      const engine = new MoonSafeNBodyEngine(buildInitialState(system, JD), {
        create,
        moonParentOf,
        costFactor,
      });
      expect(escaped(engine, perSecond / FPS, frames)).toEqual([]);
      engine.dispose();
    }
  });

  // 한도 (13.9일) 를 프레임마다 넘나드는 재생. 단계를 매번 바꾸면 60초 안에 달이 0.17 ~ 1.79배로 흔들리거나 떠난다.
  it.each([
    ['26fps 안팎', (f: number) => (365.25 / 26) * (1 + 0.2 * Math.sin(f * 2.4))],
    ['60fps · 1초마다 100 ms 끊김', (f: number) => 365.25 * (f % 60 === 0 ? 0.1 : 1 / 60)],
    ['60fps · 5초마다 300 ms 끊김', (f: number) => 365.25 * (f % 300 === 0 ? 0.3 : 1 / 60)],
  ])(
    '1초 1년에서 프레임 간격이 고르지 않아도 (%s) 위성이 남는다',
    (_, days) => {
      const engine = new MoonSafeNBodyEngine(buildInitialState(system, JD), {
        create: newton,
        moonParentOf,
      });
      expect(escaped(engine, (f) => days(f) * DAY, 600, 0.2)).toEqual([]);
      engine.dispose();
    },
    20_000,
  );

  it('건너뛰기는 행성 위치를 바꾸지 않는다 — 1년 뒤 지구 · 목성이 촘촘한 적분과 1e-3 이내', () => {
    const fine = new NBodyEngine(buildInitialState(system, JD), { maxSubstepSeconds: 3_600 });
    const rails = new MoonSafeNBodyEngine(buildInitialState(system, JD), {
      create: newton,
      moonParentOf,
    });
    for (let i = 0; i < 6; i += 1) {
      fine.advance(61 * DAY);
      rails.advance(61 * DAY);
    }
    const a = fine.positions();
    const b = rails.positions();
    for (const id of ['earth', 'jupiter']) {
      const i = fine.ids.indexOf(id);
      const off = Math.hypot(
        a[3 * i]! - b[3 * i]!,
        a[3 * i + 1]! - b[3 * i + 1]!,
        a[3 * i + 2]! - b[3 * i + 2]!,
      );
      expect(off / Math.hypot(a[3 * i]!, a[3 * i + 1]!, a[3 * i + 2]!)).toBeLessThan(1e-3);
    }
    fine.dispose();
    rails.dispose();
  });

  // 1% 에서는 위성끼리 끄는 힘이 목성 대비 100배로 커져 거리가 더 출렁인다 (유로파 실측 ±16%) — 이탈이 아니다.
  it.each([
    [10, 0.12],
    [0.01, 0.3],
  ])('목성 %f배 — 달리던 위성이 같은 크기의 궤도에 남는다', (multiplier, slack) => {
    const state = buildInitialState(system, JD);
    const before = Float64Array.from(state.masses);
    state.masses[state.ids.indexOf('jupiter')]! *= multiplier;
    rescaleMoonVelocities(state, before, moonParentOf);
    const engine = new MoonSafeNBodyEngine(state, { create: newton, moonParentOf });
    expect(escaped(engine, 0.5 * DAY, 720, slack)).toEqual([]);
    engine.dispose();
  });
});

describe('stepBoundTwoBody', () => {
  const mu = GRAVITATIONAL_CONSTANT * 5.97e24;
  const r: [number, number, number] = [3.6e8, 2e7, -1e7];
  const v: [number, number, number] = [-60, 1_050, 40];

  it('나눠 옮긴 결과와 한 번에 옮긴 결과가 같다', () => {
    const once = stepBoundTwoBody(r, v, mu, 40 * DAY)!;
    let split: NonNullable<ReturnType<typeof stepBoundTwoBody>> = { position: r, velocity: v };
    for (let i = 0; i < 40; i += 1) {
      split = stepBoundTwoBody(split.position, split.velocity, mu, DAY)!;
    }
    for (let c = 0; c < 3; c += 1) {
      expect(Math.abs(once.position[c]! - split.position[c]!)).toBeLessThan(10);
      expect(Math.abs(once.velocity[c]! - split.velocity[c]!)).toBeLessThan(1e-4);
    }
  });

  it('탈출 속도 이상이면 null', () => {
    expect(stepBoundTwoBody(r, [0, 2_000, 0], mu, DAY)).toBeNull();
  });
});
