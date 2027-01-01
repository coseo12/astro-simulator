import type { OrbitSummary } from '@astro-simulator/core/scene';

/** 가장 먼 곳이 이보다 멀면 돌아오더라도 수천 년 뒤다 — 떠난 것으로 말한다. */
const LEAVING_APHELION_AU = 200;
/** 원래 궤도와 이만큼까지는 눈으로 구분되지 않는다. */
const SAME_AXIS_RATIO = 0.03;
const SAME_ECCENTRICITY = 0.04;
/** 이보다 찌그러지면 화면에서 길쭉하게 보인다. */
const ELONGATED_ECCENTRICITY = 0.12;

const HANGUL_BASE = 0xac00;
const FINALS = 28;
/** 읽을 때 받침이 있는 숫자 — 영 · 일 · 삼 · 육 · 칠 · 팔. */
const DIGITS_WITH_FINAL = '013678';
/** 받침이 있으면 앞의 조사, 없으면 뒤의 조사. */
export const withParticle = (name: string, withFinal: string, withoutFinal: string) => {
  const last = name.at(-1)!;
  const hasFinal = /\d/.test(last)
    ? DIGITS_WITH_FINAL.includes(last)
    : (last.charCodeAt(0) - HANGUL_BASE) % FINALS > 0;
  return name + (hasFinal ? withFinal : withoutFinal);
};

export interface ExperimentResult {
  sentence: string;
  /** `태양까지 0.98 → 4.82 AU`. */
  distance: string;
  /** `한 바퀴 1.0 → 0.5년`. 떠나는 천체는 `null`. */
  period: string | null;
}

export const formatAu = (au: number) => (au < 10 ? au.toFixed(2) : au.toFixed(0));
export const formatYears = (years: number) => (years < 10 ? years.toFixed(1) : years.toFixed(0));

export const describeOrbit = (now: OrbitSummary) => ({
  leaving:
    now.semiMajorAxisAu <= 0 || now.semiMajorAxisAu * (1 + now.eccentricity) > LEAVING_APHELION_AU,
  elongated: now.eccentricity > ELONGATED_ECCENTRICITY,
});

export function describeResult(
  name: string,
  before: OrbitSummary,
  now: OrbitSummary,
  /** 태양이 아닌 천체에 붙잡혔으면 그 이름. `leaving` 은 그 천체가 태양계를 떠나는 중인가다. */
  captor: { name: string; leaving: boolean } | null = null,
): ExperimentResult {
  const { leaving, elongated } = describeOrbit(now);
  const same =
    Math.abs(now.semiMajorAxisAu / before.semiMajorAxisAu - 1) < SAME_AXIS_RATIO &&
    Math.abs(now.eccentricity - before.eccentricity) < SAME_ECCENTRICITY;
  const sentence = captor
    ? `${withParticle(name, '이', '가')} ${captor.name}에 ${captor.leaving ? '끌려 태양계를 떠나고 있습니다' : '붙잡혔습니다'}`
    : leaving
      ? `${withParticle(name, '이', '가')} 태양계를 떠나고 있습니다`
      : same
        ? `${withParticle(name, '은', '는')} 거의 그대로입니다`
        : `${withParticle(name, '이', '가')} ${elongated ? '길쭉한 ' : ''}새 궤도를 돕니다`;
  return {
    sentence,
    distance: `태양까지 ${formatAu(before.distanceAu)} → ${formatAu(now.distanceAu)} AU`,
    period:
      leaving || captor
        ? null
        : `한 바퀴 ${formatYears(before.periodYears)} → ${formatYears(now.periodYears)}년`,
  };
}

const DAYS_PER_MONTH = 365.25 / 12;

/** 실험을 시작한 뒤 흐른 시간 — `1년 4개월 뒤`. */
export function formatElapsed(days: number): string {
  if (days < DAYS_PER_MONTH) return `${Math.floor(days)}일 뒤`;
  const months = Math.floor(days / DAYS_PER_MONTH);
  const years = Math.floor(months / 12);
  const rest = months % 12;
  return `${[years > 0 ? `${years}년` : '', rest > 0 ? `${rest}개월` : ''].filter(Boolean).join(' ')} 뒤`;
}
