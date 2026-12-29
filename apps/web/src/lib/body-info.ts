// #1305 — `twoBodyMu` 는 루트 named import (`physics` namespace 경유 금지 — body-distance.ts 와 같은 SSR 사유).
import { siderealPeriodOf, twoBodyMu, type ephemeris } from '@astro-simulator/core';
import { AU } from '@astro-simulator/shared';

/**
 * #1281 — 천체 정보 공용 모듈.
 *
 * 연구 모드 우 패널(`celestial-info-panel.tsx`)과 관찰 모드 정보 카드(`body-info-card.tsx`)가
 * 같은 라벨·조회·주기 계산·차단 문구를 쓰도록 패널에서 추출했다 (이슈 #1281 §재사용 대상).
 * 카드 전용 사람 단위 포맷터(km 한국어 단위 · 지구와 견준 크기 · 주기)도 여기 둔다.
 */

export type LoadedCelestialBody = ephemeris.LoadedCelestialBody;

export const KIND_LABEL: Record<string, string> = {
  star: '항성',
  planet: '행성',
  'dwarf-planet': '왜소행성',
  asteroid: '소행성', // #1318
  moon: '위성',
  comet: '혜성',
};

/** 종류 라벨. 미등록 kind 는 원문을 그대로 보인다 (조용히 빈 값으로 흡수하지 않는다). */
export function kindLabel(kind: string): string {
  return KIND_LABEL[kind] ?? kind;
}

const SECONDS_PER_DAY = 86_400;
const DAYS_PER_YEAR = 365.25;
const DAYS_PER_YEAR_THRESHOLD = 365;

export function formatDays(seconds: number): string {
  const days = seconds / SECONDS_PER_DAY;
  if (days < DAYS_PER_YEAR_THRESHOLD) return `${days.toFixed(2)} 일`;
  return `${(days / DAYS_PER_YEAR).toFixed(3)} 년`;
}

export interface BodyAndParent {
  data: LoadedCelestialBody | null;
  parent: LoadedCelestialBody | null;
}

/** #841 — 공전주기 μ 계산에 모체 질량이 필요하므로 parentId 를 데이터 SSoT 에서 함께 해석한다. */
export function findBodyAndParent(
  bodies: readonly LoadedCelestialBody[],
  id: string | null,
): BodyAndParent {
  if (!id) return { data: null, parent: null };
  const body = bodies.find((b) => b.id === id) ?? null;
  const parent =
    body?.parentId != null ? (bodies.find((b) => b.id === body.parentId) ?? null) : null;
  return { data: body, parent };
}

/**
 * #841 — 공전주기: 케플러 제3법칙 T = 2π√(a³/μ). orbit.semiMajorAxis 는 모체(parentId) 중심
 * 거리(loader 계약)이므로 μ 도 반드시 모체 기준 — 태양 질량 하드코딩은 위성 주기를 수백 배
 * 오계산했다 (달 27.3일 → 약 1.1시간, 이슈 #841). 2체 문제 정확식 μ = G·(M_parent + m) 사용 —
 * 달은 모체 대비 질량비 1.2% 라 M_parent 단독이면 27.49일로 어긋난다 (실제 항성월 27.32일).
 *
 * #1305 — 위성은 scene Kepler 경로 · 실시간 거리(`body-distance.ts`)도 같은 μ (`orbitMu` → `twoBodyMu`) 를
 * 써서 카드 주기와 화면 공전 주기가 일치한다. 율 없는 태양 직속 body (왜소행성 · 혜성 · 소행성) 는 scene 이 G·M_sun 을
 * 유지하므로 카드 주기(G(M_sun + m)) 와 상대 `≈ m / 2M_sun` 만큼 다르다 — 행성 μ 변경은 #1305 범위 밖.
 *
 * #1354 · #1406 — 주기는 core `siderealPeriodOf` (평균경도가 2π 를 도는 시간). 율 보유 궤도 (달 · 8행성) 는 장면이 평균경도
 * 율 `L̇` 로 공전하므로 `2π / L̇` 이다 (μ 를 쓰지 않아 카드 = 화면). 달 `27.32166` 일 (Kepler `27.32181` 일 — 표시 「27.32 일」
 * 은 같다), 우라노스 「84.018 년」 · 해왕성 「164.790 년」 (Kepler 「84.059」 · 「164.890」). 그 밖은 Kepler 식 그대로다.
 *
 * @returns 궤도가 없거나 모체 미해석이면 `null`. 호출부는 조용히 태양 질량으로 흡수하지 않고
 *   fail-visible 로 표기한다 (#841 계약).
 */
export function orbitalPeriodSeconds(
  body: LoadedCelestialBody,
  parent: LoadedCelestialBody | null,
): number | null {
  if (!body.orbit || !parent) return null;
  return siderealPeriodOf(body.orbit, twoBodyMu(parent.mass, body.mass));
}

/** #841 fail-visible — orbit 존재 + 모체 미해석 시 공전주기 자리 문구. */
export const PERIOD_UNAVAILABLE_TEXT = '계산 불가 (모체 질량 미상)';

/**
 * #403 R-Phase Allowlist 가드 차단 문구 (ADR `20260506-403-r-phase-ui-guard.md`).
 * i18n 키 분기 신설 금지 (ADR §명시적 비-범위) — 한국어 하드코딩.
 */
export function rPhaseBlockedMessage(nameKo: string): string {
  return `${nameKo} 은(는) R-Phase 미진입 — 후속 R-Phase 에서 활성화 예정입니다.`;
}

// ---------------------------------------------------------------------------
// 사람 단위 포맷터 (관찰 모드 카드) — mAU·지수 표기는 일반 사용자에게 낯설어 쓰지 않는다.
// ---------------------------------------------------------------------------

const MAN = 1e4; // 만
const EOK = 1e8; // 억
/** 이 값 미만의 「만」 단위는 소수 1자리 (38.4만), 이상은 정수 콤마 (5,791만). */
const MAN_DECIMAL_LIMIT = 1e6;

/** 정수 천 단위 콤마. `toLocaleString` 은 런타임 ICU 유무에 따라 출력이 갈려 쓰지 않는다. */
export function groupThousands(n: number): string {
  const rounded = Math.round(n);
  const sign = rounded < 0 ? '-' : '';
  return sign + String(Math.abs(rounded)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/**
 * km 를 한국어 단위로 — ≥1억 → `억` 소수 2자리 / ≥1만 → `만` (100만 미만 소수 1자리, 이상 정수
 * 콤마) / 미만 → 정수 콤마.
 *
 * 단위 경계는 **반올림 후** 값으로 판정한다 — 반올림 전 값으로 가르면 99,999,999 km 가
 * `10,000만 km`, 9,999.6 km 가 `10,000 km` 로 표기된다 (상위 단위로 올라가야 한다).
 */
export function formatKmKo(km: number): string {
  if (Math.round(km / MAN) >= MAN) {
    return `${(km / EOK).toFixed(2)}억 km`;
  }
  if (Math.round(km) >= MAN) {
    const man = km / MAN;
    if (Number(man.toFixed(1)) < MAN_DECIMAL_LIMIT / MAN) {
      return `${man.toFixed(1)}만 km`;
    }
    return `${groupThousands(man)}만 km`;
  }
  return `${groupThousands(km)} km`;
}

/** AU 표기 기본 소수 자리 (관찰 카드 · 거리 자). */
export const AU_DISPLAY_DIGITS = 2;

/**
 * 태양 거리 — `1.01 AU · 1.51억 km`. 입력은 m.
 * `auDigits` — AU 소수 자리 (기본 2). 교육 투어의 근원일점 단계는 3 (`1.017 AU` — 2자리면 근원일점 차 0.034 AU 가 `1.02` ·
 * `0.98` 로 뭉개진다, #1390 PR3).
 */
export function formatSunDistance(meters: number, auDigits = AU_DISPLAY_DIGITS): string {
  return `${(meters / AU).toFixed(auDigits)} AU · ${formatKmKo(meters / 1000)}`;
}

// ---------------------------------------------------------------------------
// 관찰 모드 카드 — 지구와 견준 값 (#1488)
// ---------------------------------------------------------------------------

/** 지구 지름의 이 배수 미만이면 분수로 적는다 — 「0.0009배」 는 읽히지 않는다. */
const SIZE_FRACTION_LIMIT = 0.1;

/** 크기 — `지구 지름의 9.4배` · `지구 지름의 1/13`. 지구 자신은 지름을 km 로. 입력은 반지름 m. */
export function formatSizeVsEarth(radiusM: number, earthRadiusM: number): string {
  const ratio = radiusM / earthRadiusM;
  if (ratio === 1) return `지름 ${groupThousands((2 * radiusM) / 1000)} km`;
  if (ratio >= 10) return `지구 지름의 ${groupThousands(ratio)}배`;
  if (ratio >= 1) return `지구 지름의 ${ratio.toFixed(1)}배`;
  if (ratio >= SIZE_FRACTION_LIMIT) return `지구 지름의 ${ratio.toFixed(2)}배`;
  return `지구 지름의 1/${groupThousands(1 / ratio)}`;
}

/** 주기 — `29.4년` · `365일` · `27.3일` · `559년`. */
export function formatPeriodKo(seconds: number): string {
  const days = seconds / SECONDS_PER_DAY;
  const years = days / DAYS_PER_YEAR;
  if (years >= 100) return `${groupThousands(years)}년`;
  if (years >= 1.5) return `${years.toFixed(1)}년`;
  if (days >= 100) return `${groupThousands(days)}일`;
  return `${days.toFixed(1)}일`;
}
