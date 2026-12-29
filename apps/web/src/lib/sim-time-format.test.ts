import { afterEach, describe, expect, it } from 'vitest';
import { J2000_JD } from '@astro-simulator/shared';
import { time as timeApi } from '@astro-simulator/core';
import {
  datetimeLocalToIsoLocal,
  datetimeLocalToIsoUtc,
  formatSimClock,
  formatSimDateKo,
  formatSimDateShort,
  formatSpeedKo,
  formatUtcLabel,
  UTC_LABEL_EMPTY,
} from './sim-time-format';

/** Date 가 표현하는 최대 절대 시각 [ms] (ECMAScript 명세 — ±1e8 일). */
const MAX_DATE_MS = 8.64e15;
const DAYS_PER_JULIAN_YEAR = 365.25;
/** 계약 D4 의 경계 — J2000 ±300,000년 (JS Date 범위 ±273,790년 밖). */
const EXTREME_YEARS = 300_000;

const jdOf = (ms: number) => timeApi.dateToJulianDate(new Date(ms));
/**
 * 초 중간(+500 ms) — JD(일 단위 double) 왕복은 이 크기에서 ms 미만 오차가 나고 `Date` 가 ms 를 버림하므로,
 * 정각 입력은 1초 앞으로 떨어질 수 있다 (`…:59.000` → `…:58.999…`). 표시 형식을 재는 테스트라 왕복 오차를 피한다.
 */
const MID_SECOND_MS = 500;

describe('formatUtcLabel (#1288 D4)', () => {
  it('일반 시각 — 종전 형식 YYYY-MM-DDTHH:mm:ssZ 유지', () => {
    expect(formatUtcLabel(J2000_JD)).toBe('2000-01-01T12:00:00Z');
  });

  it('연도 9999 마지막 초 — 4자리 연도 형식', () => {
    expect(formatUtcLabel(jdOf(Date.UTC(9999, 11, 31, 23, 59, 59, MID_SECOND_MS)))).toBe(
      '9999-12-31T23:59:59Z',
    );
  });

  // 경계 JD 1 — 연도 > 9999. 종전 `slice(0, 19)` 는 확장 연도 접두 3자 때문에 초를 잘랐다.
  it('연도 10000 — ISO 확장 연도, 초 보존', () => {
    const ms = new Date(0).setUTCFullYear(10_000, 0, 1) + 30_000 + MID_SECOND_MS;
    expect(formatUtcLabel(jdOf(ms))).toBe('+010000-01-01T00:00:30Z');
  });

  it('JS Date 최대 시각 — 확장 연도 형식', () => {
    expect(formatUtcLabel(jdOf(MAX_DATE_MS))).toBe('+275760-09-13T00:00:00Z');
  });

  // 경계 JD 2·3 — JS Date 범위 밖 (종전 구현은 toISOString RangeError).
  it.each([
    ['J2000 + 300,000년', J2000_JD + EXTREME_YEARS * DAYS_PER_JULIAN_YEAR],
    ['J2000 − 300,000년', J2000_JD - EXTREME_YEARS * DAYS_PER_JULIAN_YEAR],
  ])('%s — 예외 없이 JD 형식', (_label, jd) => {
    expect(() => timeApi.julianDateToIso(jd)).toThrow(RangeError); // 종전 경로가 실제로 터지는 입력인지 대조
    expect(formatUtcLabel(jd)).toBe(`JD ${jd.toFixed(1)}`);
  });

  it('null · NaN · Infinity — 미초기화 표기', () => {
    expect(formatUtcLabel(null)).toBe(UTC_LABEL_EMPTY);
    expect(formatUtcLabel(Number.NaN)).toBe(UTC_LABEL_EMPTY);
    expect(formatUtcLabel(Number.POSITIVE_INFINITY)).toBe(UTC_LABEL_EMPTY);
  });
});

describe('datetimeLocalToIsoUtc (#1288 D5)', () => {
  const originalTz = process.env.TZ;
  afterEach(() => {
    process.env.TZ = originalTz;
  });

  // 시간대 2종 — 서울(+9)·로스앤젤레스(4월 −7). 양성 대조: 같은 입력을 종전 `new Date(value)` 로 해석하면
  // 두 시간대의 결과가 실제로 갈려야 한다 (시간대 전환이 이 실행에서 먹지 않으면 테스트가 공허해진다).
  it.each(['Asia/Seoul', 'America/Los_Angeles'])('TZ=%s 에서도 UTC 로 해석', (tz) => {
    process.env.TZ = tz;
    const legacyIso = new Date('2026-04-14T00:00').toISOString();
    expect(legacyIso).not.toBe('2026-04-14T00:00:00.000Z');
    expect(datetimeLocalToIsoUtc('2026-04-14T00:00')).toBe('2026-04-14T00:00:00.000Z');
  });

  it('초·밀리초 포함 입력', () => {
    expect(datetimeLocalToIsoUtc('2026-04-14T09:30:15')).toBe('2026-04-14T09:30:15.000Z');
    expect(datetimeLocalToIsoUtc('2026-04-14T09:30:15.5')).toBe('2026-04-14T09:30:15.500Z');
  });

  it('0~99 연도 — 1900 년대로 바뀌지 않음', () => {
    expect(datetimeLocalToIsoUtc('0050-06-01T00:00')).toBe('0050-06-01T00:00:00.000Z');
  });

  it('5자리 연도 — ISO 확장 연도', () => {
    expect(datetimeLocalToIsoUtc('12345-01-01T00:00')).toBe('+012345-01-01T00:00:00.000Z');
  });

  it.each(['', 'abc', '2026-13-01T00:00', '2026-02-30T00:00', '2026-04-14T25:00', '2026-04-14'])(
    '해석 불가 입력 %j → null',
    (value) => {
      expect(datetimeLocalToIsoUtc(value)).toBeNull();
    },
  );

  it('JS Date 범위 밖 연도 → null', () => {
    expect(datetimeLocalToIsoUtc('300000-01-01T00:00')).toBeNull();
  });
});

describe('사용자 시간대 표기 (#1488)', () => {
  const jd = (y: number, m: number, d: number, h = 12, min = 0) =>
    timeApi.dateToJulianDate(new Date(y, m - 1, d, h, min, 30));
  const originalTz = process.env.TZ;
  afterEach(() => {
    process.env.TZ = originalTz;
  });

  it.each(['Asia/Seoul', 'America/Los_Angeles', 'UTC'])(
    '%s — 날짜와 시각이 그 지역 달력과 같다',
    (tz) => {
      process.env.TZ = tz;
      expect(formatSimDateKo(jd(2026, 12, 29, 0, 5))).toBe('2026년 12월 29일');
      expect(formatSimDateKo(jd(2026, 12, 29, 23, 55))).toBe('2026년 12월 29일');
      expect(formatSimClock(jd(2026, 12, 29, 9, 7))).toBe('09:07');
      expect(datetimeLocalToIsoLocal('2030-06-01T09:30')).toBe(
        new Date(2030, 5, 1, 9, 30).toISOString(),
      );
    },
  );

  it('같은 순간도 지역에 따라 날짜가 다르다', () => {
    const moment = timeApi.dateToJulianDate(new Date('2026-12-28T20:00:30Z'));
    process.env.TZ = 'Asia/Seoul';
    expect(formatSimDateKo(moment)).toBe('2026년 12월 29일');
    process.env.TZ = 'UTC';
    expect(formatSimDateKo(moment)).toBe('2026년 12월 28일');
    expect(formatSimDateShort(moment)).toBe('2026-12-28');
    process.env.TZ = 'Asia/Seoul';
    expect(formatSimDateShort(moment)).toBe('2026-12-29');
  });

  it('시각이 없거나 달력을 벗어나도 예외가 없다', () => {
    expect(formatSimDateKo(null)).toBe(UTC_LABEL_EMPTY);
    expect(formatSimClock(null)).toBe(UTC_LABEL_EMPTY);
    expect(formatSimDateKo(jdOf(Date.UTC(12_000, 5, 1)))).toBe('12000년');
    const bce = new Date(0);
    bce.setUTCFullYear(-499, 5, 1);
    expect(formatSimDateKo(jdOf(bce.getTime()))).toBe('기원전 500년');
    const beyond = J2000_JD + EXTREME_YEARS * DAYS_PER_JULIAN_YEAR;
    expect(formatSimDateKo(beyond)).toBe(`JD ${beyond.toFixed(1)}`);
    expect(formatSimClock(beyond)).toBe(UTC_LABEL_EMPTY);
    expect(datetimeLocalToIsoLocal('2030-13-01T00:00')).toBeNull();
  });

  it('빠르기 — 연구 모드 배속 버튼과 같은 값은 1단위로 읽힌다', () => {
    const p = timeApi.TimeScalePreset;
    expect(
      [
        p.REAL_TIME,
        p.HOUR_PER_SEC,
        p.DAY_PER_SEC,
        p.MONTH_PER_SEC,
        p.YEAR_PER_SEC,
        p.DECADE_PER_SEC,
        p.CENTURY_PER_SEC,
      ].map(formatSpeedKo),
    ).toEqual(['1초', '1시간', '1일', '1달', '1년', '10년', '100년']);
    expect([-21_600, 604_800, 0.5].map(formatSpeedKo)).toEqual(['6시간', '7일', '0.5초']);
  });
});
