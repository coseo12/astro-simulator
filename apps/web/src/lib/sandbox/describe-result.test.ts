import { describe, expect, it } from 'vitest';
import type { OrbitSummary } from '@astro-simulator/core/scene';
import { describeResult, formatElapsed } from './describe-result';

const orbit = (partial: Partial<OrbitSummary>): OrbitSummary => ({
  distanceAu: 0.98,
  semiMajorAxisAu: 1,
  eccentricity: 0.017,
  periodYears: 1,
  ...partial,
});

describe('describeResult', () => {
  it('묶여 있지 않거나 200 AU 밖까지 가면 떠난다고 말하고 한 바퀴는 적지 않는다', () => {
    for (const now of [
      orbit({ semiMajorAxisAu: -9, eccentricity: 1.1, periodYears: Infinity, distanceAu: 16.2 }),
      orbit({ semiMajorAxisAu: 120, eccentricity: 0.9, periodYears: 1314 }),
    ]) {
      const result = describeResult('지구', orbit({}), now);
      expect(result.sentence).toBe('지구가 태양계를 떠나고 있습니다');
      expect(result.period).toBeNull();
    }
  });

  it('길쭉한 새 궤도 · 둥근 새 궤도 · 그대로를 구분한다', () => {
    const say = (now: Partial<OrbitSummary>, name = '지구') =>
      describeResult(name, orbit({}), orbit(now)).sentence;
    expect(say({ semiMajorAxisAu: 0.6, eccentricity: 0.6 })).toBe('지구가 길쭉한 새 궤도를 돕니다');
    expect(say({ semiMajorAxisAu: 0.6, eccentricity: 0.05 })).toBe('지구가 새 궤도를 돕니다');
    expect(say({ semiMajorAxisAu: 1.01 })).toBe('지구는 거의 그대로입니다');
    expect(say({ semiMajorAxisAu: 1.01 }, '화성')).toBe('화성은 거의 그대로입니다');
    expect(say({ semiMajorAxisAu: -1 }, '화성')).toBe('화성이 태양계를 떠나고 있습니다');
  });

  it('다른 천체에 붙잡혔으면 태양 둘레 궤도로 말하지 않는다', () => {
    const now = orbit({ semiMajorAxisAu: 70, eccentricity: 0.38, distanceAu: 60 });
    const star = describeResult('지구', orbit({}), now, { name: '떠돌이별', leaving: true });
    expect(star.sentence).toBe('지구가 떠돌이별에 끌려 태양계를 떠나고 있습니다');
    expect(star.period).toBeNull();
    expect(describeResult('화성', orbit({}), now, { name: '목성', leaving: false }).sentence).toBe(
      '화성이 목성에 붙잡혔습니다',
    );
  });

  it('전후 값을 함께 적는다', () => {
    const result = describeResult(
      '지구',
      orbit({}),
      orbit({ distanceAu: 0.412, semiMajorAxisAu: 0.6, eccentricity: 0.6, periodYears: 0.46 }),
    );
    expect(result.distance).toBe('태양까지 0.98 → 0.41 AU');
    expect(result.period).toBe('한 바퀴 1.0 → 0.5년');
  });
});

describe('formatElapsed', () => {
  it.each([
    [0, '0일 뒤'],
    [29.9, '29일 뒤'],
    [40, '1개월 뒤'],
    [365.25, '1년 뒤'],
    [490, '1년 4개월 뒤'],
  ])('%s일 → %s', (days, text) => expect(formatElapsed(days)).toBe(text));
});
