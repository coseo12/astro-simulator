/**
 * #1509 — 「행성 던지기」 로 던진 천체의 자리와 색. 웹의 상태 저장소가 서버에서도 읽으므로 물리 엔진을 가져오지 않는 파일에 둔다
 * (루트 `index.ts` 의 #402 와 같은 이유).
 */

/** 던진 천체의 id. 한 번에 이 수만큼만 떠 있다 — 작은 별이 많아지면 가까이 스치는 간격이 줄어 화면이 끊긴다. */
export const THROWN_BODY_IDS = [
  'thrown-1',
  'thrown-2',
  'thrown-3',
  'thrown-4',
  'thrown-5',
] as const;
export type ThrownBodyId = (typeof THROWN_BODY_IDS)[number];

/** 던진 천체 · 지나온 길 · 앞으로 갈 길의 색. */
export const THROWN_BODY_COLORS: Readonly<Record<ThrownBodyId, string>> = {
  'thrown-1': '#7fd3a6',
  'thrown-2': '#f08fc0',
  'thrown-3': '#c3a2ff',
  'thrown-4': '#ffb45e',
  'thrown-5': '#7fd6ee',
};
