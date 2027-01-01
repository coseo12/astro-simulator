import { describe, expect, it } from 'vitest';
import { AU } from '@astro-simulator/shared';
import {
  describeAim,
  describeThrown,
  getThrowKind,
  isThrowableStart,
  nextThrownId,
  thrownEntry,
  throwVelocity,
} from './throw';

/** #1509 — 「행성 던지기」. */
const orbit = (semiMajorAxisAu: number, eccentricity: number, periodYears: number) => ({
  distanceAu: 1.3,
  semiMajorAxisAu,
  eccentricity,
  periodYears,
});

describe('throwVelocity', () => {
  const start = [AU, 0, 0] as const;
  const up = [AU, AU, 0] as const;
  const speed = (px: number, narrow = false) => Math.hypot(...throwVelocity(start, up, px, narrow));

  it('8px 를 넘긴 뒤 120px (휴대폰 80px) 를 더 끌면 지구가 달리는 빠르기다', () => {
    expect(speed(8)).toBe(0);
    expect(speed(128) / 1_000).toBeCloseTo(29.8, 1);
    expect(speed(88, true) / 1_000).toBeCloseTo(29.8, 1);
    expect(speed(5_000)).toBe(80_000);
  });

  it('끈 쪽으로 날아간다', () => {
    const [x, y, z] = throwVelocity(start, up, 60, false);
    expect(x).toBeCloseTo(0);
    expect(y).toBeGreaterThan(0);
    expect(z).toBe(0);
  });
});

it('태양 곁과 아주 먼 곳에서는 던지지 않는다', () => {
  const at = (au: number) => isThrowableStart([au * AU, 0, 0]);
  expect([at(0.2), at(0.4), at(50), at(90)]).toEqual([false, true, true, false]);
});

describe('던질 자리', () => {
  const kind = getThrowKind('earth');
  const thrown = (['thrown-1', 'thrown-2'] as const).map((id, i) => ({
    id,
    number: i + 1,
    name: '',
  }));

  it('빈 자리를 먼저 쓰고, 없으면 가장 먼저 떨어진 자리를 쓴다', () => {
    expect(nextThrownId([], [])).toBe('thrown-1');
    expect(nextThrownId(thrown, ['thrown-3'])).toBe('thrown-4');
    expect(nextThrownId(thrown, ['thrown-5', 'thrown-3', 'thrown-4'])).toBe('thrown-5');
    const full = (['thrown-3', 'thrown-4', 'thrown-5'] as const).map((id) => ({
      ...thrown[0]!,
      id,
    }));
    expect(nextThrownId([...thrown, ...full], [])).toBeNull();
  });

  it('이름의 번호는 떠 있는 것 다음이다', () => {
    expect(thrownEntry('thrown-1', kind, []).name).toBe('새 행성 1');
    expect(thrownEntry('thrown-4', getThrowKind('star'), thrown).name).toBe('새 별 3');
  });
});

it('끄는 동안의 말', () => {
  const say = (o: ReturnType<typeof orbit>, falls = false, speed = 33_000) =>
    describeAim({ orbit: o, falls, path: [] }, speed);
  expect(say(orbit(0.8, 0.05, 0.75))).toEqual({
    outcome: '둥글게 돌아요 · 한 바퀴 9달',
    speed: '초속 33 km',
  });
  expect(say(orbit(2.8, 0.5, 4.7)).outcome).toBe('길쭉하게 돌아요 · 한 바퀴 4.7년');
  expect(say(orbit(-3, 1.4, Infinity)).outcome).toBe('태양계를 떠나요');
  expect(say(orbit(0.6, 0.99, 0.4), true).outcome).toBe('태양에 떨어져요');
  expect(say(orbit(0.6, 0.99, 0.4), true, 200).outcome).toBe('그대로 두면 태양에 떨어져요');
});

it('던진 뒤의 말 — 숫자로 끝나는 이름에도 조사가 맞는다', () => {
  expect(describeThrown('새 행성 1', orbit(1.3, 0.05, 1.5), null, false)).toEqual({
    sentence: '새 행성 1이 둥글게 돕니다',
    distance: '태양까지 1.30 AU',
    period: '한 바퀴 1.5년',
  });
  expect(describeThrown('새 행성 2', orbit(-3, 1.4, Infinity), null, false)).toMatchObject({
    sentence: '새 행성 2가 태양계를 떠나고 있습니다',
    period: null,
  });
  expect(describeThrown('새 행성 3', orbit(1, 0.2, 1), '새 별 1', false).sentence).toBe(
    '새 행성 3이 새 별 1에 붙잡혔습니다',
  );
  expect(describeThrown('새 행성 4', orbit(5, 1, 11), null, true)).toMatchObject({
    sentence: '새 행성 4가 태양으로 떨어지고 있습니다',
    period: null,
  });
});
