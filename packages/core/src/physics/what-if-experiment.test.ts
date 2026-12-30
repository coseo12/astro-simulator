/** #1501 — 「만약에 실험」 이 말하는 결과가 역학과 맞는가. */
import { afterEach, describe, expect, it } from 'vitest';
import { AU, GRAVITATIONAL_CONSTANT } from '@astro-simulator/shared';
import { getSolarSystem } from '../ephemeris/solar-system-loader.js';
import { sampleOrbitEllipseAu } from './orbit-summary.js';
import { PASSING_STAR_ID, WhatIfExperiment, type WhatIfSetup } from './what-if-experiment.js';

const system = getSolarSystem();
const JD = 2_461_405;
const open: WhatIfExperiment[] = [];
const start = (setup: WhatIfSetup, jd = JD) => {
  const e = new WhatIfExperiment(system, jd, setup);
  open.push(e);
  return e;
};
afterEach(() => open.splice(0).forEach((e) => e.dispose()));
const speed = (factor: number): WhatIfSetup => ({ kind: 'speed', bodyId: 'earth', factor });
const mass = (bodyId: string, factor: number): WhatIfSetup => ({ kind: 'mass', bodyId, factor });

describe('WhatIfExperiment', () => {
  it('아무것도 바꾸지 않으면 1년 뒤에도 지구 궤도가 그대로다', () => {
    const e = start(speed(1));
    e.advanceTo(JD + 365.25);
    const { before, now } = e.orbitOf('earth')!;
    expect(Math.abs(now.semiMajorAxisAu / before!.semiMajorAxisAu - 1)).toBeLessThan(2e-3);
    expect(e.elapsedDays).toBe(365.25);
  });

  it('지구를 0.6배로 늦추면 긴반지름이 활력방정식 값이다 — 시작과 반 바퀴 뒤 모두 1% 이내', () => {
    const e = start(speed(0.6));
    const { before, now } = e.orbitOf('earth')!;
    const r = before!.distanceAu;
    const expected = r / (2 - 0.36 * (2 - r / before!.semiMajorAxisAu));
    expect(Math.abs(now.semiMajorAxisAu / expected - 1)).toBeLessThan(0.01);
    e.advanceTo(JD + 90);
    expect(Math.abs(e.orbitOf('earth')!.now.semiMajorAxisAu / expected - 1)).toBeLessThan(0.01);
  });

  it('지구를 0.3배로 늦춰도 태양 가까이 (0.05 AU) 를 지나며 궤도를 지킨다', () => {
    const e = start(speed(0.3));
    const a0 = e.orbitOf('earth')!.now.semiMajorAxisAu;
    e.advanceTo(JD + 365);
    expect(Math.abs(e.orbitOf('earth')!.now.semiMajorAxisAu / a0 - 1)).toBeLessThan(0.02);
  });

  it('태양이 절반이면 지구는 이탈 경계에 놓여 멀어진다', () => {
    const e = start(mass('sun', 0.5));
    expect(1 / e.orbitOf('earth')!.now.semiMajorAxisAu).toBeLessThan(0.05);
    e.advanceTo(JD + 5 * 365.25);
    expect(e.orbitOf('earth')!.now.distanceAu).toBeGreaterThan(5);
  });

  it('목성 500배 — 시안에서 알린 대로 4년쯤이면 화성이 원래 궤도를 잃는다', () => {
    const e = start(mass('jupiter', 500));
    e.advanceTo(JD + 4.5 * 365.25);
    const { before, now } = e.orbitOf('mars')!;
    const drift =
      Math.abs(now.semiMajorAxisAu / before!.semiMajorAxisAu - 1) +
      Math.abs(now.eccentricity - before!.eccentricity);
    expect(drift).toBeGreaterThan(0.3);
  });

  it('목성에 가까이 스치는 날짜에서도 화성이 있지도 않은 속도로 튕겨 나가지 않는다', () => {
    // 고정 1,800초 간격이면 장반경이 0 에 붙고 이심률이 수백이 되던 시작 날짜.
    const e = start(mass('jupiter', 500), 2_461_404 + 10 * 61);
    e.advanceTo(2_461_404 + 10 * 61 + 5 * 365.25);
    expect(e.orbitOf('mars')!.now.eccentricity).toBeLessThan(10);
  });

  it('떠돌이별이 지구를 데려가면 붙잡혔다고 알린다', () => {
    const e = start({ kind: 'passing-star', missDistanceAu: 3 }, 2_461_404);
    expect(e.orbitOf('earth')!.capturedBy).toBeNull();
    e.advanceTo(2_461_404 + 4 * 365.25);
    expect(e.orbitOf('earth')!.capturedBy).toBe(PASSING_STAR_ID);
    expect(e.orbitOf('mars')!.capturedBy).toBeNull();
  });

  it('떠돌이별은 태양 곁을 지나가고, 원래 궤도가 없다', () => {
    const e = start({ kind: 'passing-star', missDistanceAu: 3 });
    const distance = () => e.orbitOf(PASSING_STAR_ID)!.now.distanceAu;
    expect(e.orbitOf(PASSING_STAR_ID)!.before).toBeNull();
    const first = distance();
    let nearest = first;
    e.advanceTo(JD + 5 * 365.25, () => {
      nearest = Math.min(nearest, distance());
    });
    expect(nearest).toBeLessThan(3);
    expect(distance()).toBeGreaterThan(nearest * 2);
  });

  it('위성은 적분 대상이 아니다', () => {
    const ids = start(speed(1)).bodies.map((b) => b.id);
    expect(ids).toContain('earth');
    expect(ids).toContain('halley');
    expect(ids).not.toContain('moon');
  });
});

describe('sampleOrbitEllipseAu', () => {
  it('첫 점과 끝 점이 같고, 지금 위치가 타원 위에 있다', () => {
    const e = start(speed(1));
    for (const id of ['earth', 'mercury', 'neptune']) {
      const { position, velocity } = e.original.get(id)!;
      const mu = GRAVITATIONAL_CONSTANT * e.originalSunMass;
      const points = sampleOrbitEllipseAu(position, velocity, mu, 720);
      expect(Math.hypot(...points[0]!.map((v, c) => v - points[720]![c]!))).toBeLessThan(1e-9);
      const r = Math.hypot(...position) / AU;
      const nearest = Math.min(
        ...points.map((p) => Math.hypot(...p.map((v, c) => v - position[c]! / AU))),
      );
      expect(nearest).toBeLessThan(r * 0.01);
    }
  });
});
