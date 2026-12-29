import { time as timeApi } from '@astro-simulator/core';

/**
 * 장면이 시작하는 시각 (JD) — `?t=` 가 있으면 그 시각, 없거나 숫자가 아니면 접속한 순간 (#1469 · #1488).
 *
 * `url-sync` 도 같은 값을 명령으로 보내지만 장면이 먼저 준비되면 늦는다. 그러면 첫 화면 구도 (`resolveOverviewView`) 가 오늘 지구
 * 위치로 정해져, 날짜를 담은 링크의 화면이 여는 날마다 달라졌다. 해석은 `url-sync` 의 `parseAsFloat` 와 같다.
 */
export function parseStartJd(search: string, now: Date): number {
  const jd = Number.parseFloat(new URLSearchParams(search).get('t') ?? '');
  return Number.isFinite(jd) ? jd : timeApi.dateToJulianDate(now);
}
