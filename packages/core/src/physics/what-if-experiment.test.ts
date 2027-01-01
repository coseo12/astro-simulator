/** #1501 — 「만약에 실험」 이 말하는 결과가 역학과 맞는가. */
import { describe, expect, it } from 'vitest';
import { AU, GRAVITATIONAL_CONSTANT } from '@astro-simulator/shared';
import { getSolarSystem } from '../ephemeris/solar-system-loader.js';
import { sampleOrbitEllipseAu } from './orbit-summary.js';
import {
  PASSING_STAR_ID,
  WhatIfExperiment,
  type ThrowSpec,
  type WhatIfSetup,
} from './what-if-experiment.js';

const system = getSolarSystem();
const JD = 2_461_405;
const start = (setup: WhatIfSetup, jd = JD) => new WhatIfExperiment(system, jd, setup);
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

/** #1509 — 「행성 던지기」. */
describe('던진 천체', () => {
  const EARTH_KG = 5.97e24;
  const STAR_KG = 0.2 * 1.98892e30;
  const mu = GRAVITATIONAL_CONSTANT * system.bodies.find((b) => b.id === 'sun')!.mass;
  /** 태양에서 `au` 떨어진 곳에서 둥근 궤도 빠르기의 `factor` 배로 옆으로 던진다. */
  const spec = (au: number, factor: number, massKg = EARTH_KG): ThrowSpec => ({
    id: 'thrown-1',
    massKg,
    radius: massKg === STAR_KG ? 1.53e8 : 6.371e6,
    position: [-au * AU, 0, 0],
    velocity: [0, -Math.sqrt(mu / (au * AU)) * factor, 0],
  });

  // 완료 기준 재조정 (#1509, 사용자 합의 2027-01-01): 0.01 AU 는 작은 별이 떠 있지 않을 때만 본다.
  // 별이 이미 떠 있으면 똑같은 던지기끼리도 그보다 벌어져 여기서 재지 않는다 (ADR 20270101-1509 §4).
  it.each([
    [1.3, 1.1, EARTH_KG],
    [0.6, 0.8, EARTH_KG],
    [2, 0.5, EARTH_KG],
    [1.3, 0.3, EARTH_KG],
    [1.3, 1, STAR_KG],
  ])('점선과 실제로 날아간 길이 0.01 AU 안에서 같다 — %d AU · %d배 · %d kg', (au, factor, kg) => {
    const e = start({ kind: 'throw' });
    const s = spec(au, factor, kg);
    const { path, orbit, falls } = e.predict(s);
    expect(falls).toBe(false);
    e.throwBody(s);
    const days = Math.min(1_100, orbit.periodYears * 365.25);
    let worst = 0;
    for (let k = 1; k <= 220; k += 1) {
      e.advanceTo(JD + (days * k) / 220);
      const p = e.bodies.find((b) => b.id === 'thrown-1')!.position;
      worst = Math.max(worst, Math.hypot(...p.map((v, c) => v / AU - path[3 * k + c]!)));
    }
    expect(worst).toBeLessThan(0.01);
  });

  it('계산해 보기만 해서는 실험이 바뀌지 않는다', () => {
    const e = start({ kind: 'throw' });
    const before = structuredClone(e.bodies);
    e.predict(spec(1.3, 1, STAR_KG));
    expect(e.bodies).toEqual(before);
    expect(e.thrownIds).toEqual([]);
  });

  it('멈춘 채 놓으면 태양에 떨어져 사라진다', () => {
    const e = start({ kind: 'throw' });
    const s = spec(1, 0);
    expect(e.predict(s).falls).toBe(true);
    e.throwBody(s);
    // 자유낙하 시간 = 원궤도 주기 / (4√2) ≈ 64.6일.
    e.advanceTo(JD + 64);
    expect(e.thrownIds).toEqual(['thrown-1']);
    e.advanceTo(JD + 66);
    expect(e.thrownIds).toEqual([]);
    expect(e.orbitOf('thrown-1')).toBeNull();
    expect(e.hasFallen('thrown-1')).toBe(true);
    expect(e.orbitOf('earth')!.now.semiMajorAxisAu).toBeCloseTo(1, 1);
  });

  it('먼 곳에 놓아 점선을 다 그리지 못해도 떨어진다고 말한다', () => {
    const e = start({ kind: 'throw' });
    expect(e.predict(spec(10, 0)).falls).toBe(true);
    expect(e.predict(spec(10, 1)).falls).toBe(false);
    // 묶이지 않아도 태양을 겨눠 던지면 떨어지고, 반대로 던지면 떠난다.
    expect(e.predict({ ...spec(30, 0), velocity: [30_000, 0, 0] }).falls).toBe(true);
    expect(e.predict({ ...spec(30, 0), velocity: [-30_000, 0, 0] }).falls).toBe(false);
    e.throwBody(spec(10, 0));
    expect(e.orbitOf('thrown-1')!.hitsSun).toBe(true);
  });

  it('별에 끌려 태양을 비껴가면 태양을 겨눠 던졌어도 떨어진다고 말하지 않는다', () => {
    const e = start({ kind: 'throw' });
    const angle = (Math.PI * 5) / 6;
    const speedAt1Au = Math.sqrt(mu / AU);
    e.throwBody({
      ...spec(1, 1, STAR_KG),
      position: [Math.cos(angle) * AU, Math.sin(angle) * AU, 0],
      velocity: [-Math.sin(angle) * speedAt1Au, Math.cos(angle) * speedAt1Au, 0],
    });
    const aimed: ThrowSpec = {
      ...spec(5, 0),
      id: 'thrown-2',
      position: [5 * AU, 0, 0],
      velocity: [-30_000, 0, 0],
    };
    expect(e.predict(aimed).falls).toBe(false);
    e.throwBody(aimed);
    e.advanceTo(JD + 1_500);
    expect(e.hasFallen('thrown-2')).toBe(false);
  });

  it('정면으로 스쳐도 있지도 않은 속도로 튕겨 나가지 않는다', () => {
    const fastest = (e: WhatIfExperiment, ids: string[], days: number) => {
      let worst = 0;
      const last = new Map<string, readonly number[]>();
      for (let t = 0.25; t <= days; t += 0.25) {
        e.advanceTo(JD + t);
        for (const { id, position } of e.bodies) {
          if (!ids.includes(id)) continue;
          const from = last.get(id);
          if (from) worst = Math.max(worst, Math.hypot(...position.map((v, c) => v - from[c]!)));
          last.set(id, [...position]);
        }
      }
      return worst / 21_600 / 1_000;
    };
    const stars = start({ kind: 'throw' });
    const first = spec(2, 1, STAR_KG);
    stars.throwBody(first);
    stars.throwBody({ ...first, id: 'thrown-2', position: [-2.1 * AU, 0, 0] });
    // 둘이 서로의 중심까지 떨어져도 하나가 얻는 속도는 초속 361 km 다.
    expect(fastest(stars, ['thrown-1', 'thrown-2'], 60)).toBeLessThan(400);

    // 행성은 태양에 떨어져 사라지지 않고 지나간다. 중심까지 떨어지면 초속 756 km 다.
    expect(fastest(start(speed(0)), ['earth'], 200)).toBeLessThan(760);
  });

  it('목성 곁에서 목성과 함께 가면 목성에 붙잡힌 것이다', () => {
    const e = start({ kind: 'throw' });
    const { position, velocity } = e.original.get('jupiter')!;
    const aside = 0.05 * AU;
    e.throwBody({
      ...spec(5, 1),
      position: [position[0] + aside, position[1], position[2]],
      velocity,
    });
    expect(e.orbitOf('thrown-1')!.capturedBy).toBe('jupiter');
  });

  it('빼면 사라지고, 다시 던지면 같은 자리에서 시작한다', () => {
    const e = start({ kind: 'throw' });
    e.throwBody(spec(1.3, 1));
    e.throwBody({ ...spec(2, 1), id: 'thrown-2' });
    e.advanceTo(JD + 30);
    e.remove('thrown-1');
    expect(e.thrownIds).toEqual(['thrown-2']);
    e.remove('earth');
    expect(e.orbitOf('earth')).not.toBeNull();
    e.throwBody(spec(1.3, 1));
    expect(e.orbitOf('thrown-1')!.now.distanceAu).toBeCloseTo(1.3);
  });

  it('작은 별을 지구 곁에 던지면 지구가 크게 흐트러지고, 지구만 한 행성은 지구를 흔들지 않는다', () => {
    const shift = (massKg: number) => {
      const e = start({ kind: 'throw' });
      e.throwBody(spec(1.5, 1, massKg));
      e.advanceTo(JD + 2 * 365.25);
      const { before, now } = e.orbitOf('earth')!;
      return (
        Math.abs(now.semiMajorAxisAu / before!.semiMajorAxisAu - 1) +
        Math.abs(now.eccentricity - before!.eccentricity)
      );
    };
    expect(shift(EARTH_KG)).toBeLessThan(0.02);
    expect(shift(STAR_KG)).toBeGreaterThan(0.1);
  });
});
