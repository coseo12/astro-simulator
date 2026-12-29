import { describe, expect, it } from 'vitest';
import { time as timeApi } from '@astro-simulator/core';
import { parseStartJd } from './parse-start-jd';

describe('parseStartJd — 장면의 시작 시각', () => {
  const now = new Date('2026-12-29T03:00:00Z');
  it('`?t=` 가 있으면 그 시각', () => {
    expect(parseStartJd('?speed=0&t=2451545.25', now)).toBe(2_451_545.25);
  });
  it.each(['', '?speed=0', '?t=', '?t=abc', '?t=Infinity'])('%s → 접속한 순간', (search) => {
    expect(parseStartJd(search, now)).toBe(timeApi.dateToJulianDate(now));
  });
});
