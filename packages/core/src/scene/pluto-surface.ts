/**
 * #1512 — 명왕성 · 카론 표면의 지형 표와 GLSL 분기 본문.
 *
 * 두 천체의 대표 특징 (하트 · 적도의 적갈색 띠 · 카론 북극의 붉은 얼룩) 은 고유 지형이라 노이즈만으로는 재현되지
 * 않는다 (ADR `20261030-1419` §2). 여기서는 지형의 **위치와 크기를 경위도 타원으로 고정**하고, 노이즈는 가장자리와
 * 결에만 쓴다. ADR `20270101-1512-pluto-surface.md`.
 *
 * 좌표 — 동경 · 북위 (도). 명왕성 경도 0° 는 카론을 향한 면이고 북극은 자전 방향의 오른손 축이다 (IAU 2009 이후 규약).
 * mesh local 과의 대응은 지구 마스크와 같다: `+X` = 경도 0°, `+Z` = 동경 90°, `+Y` = 북극.
 * 위치는 NASA 뉴허라이즌스 전구 색 지도 (PIA11707, NASA/JHUAPL/SwRI) 를 눈으로 읽은 값이다 (수 도 단위의 근사).
 * 남위 약 30° 아래는 대부분 촬영되지 않아 주변과 같은 바탕색으로 둔다 — 지형을 지어내지 않는다.
 */

/** 지형 구분. `left` · `right` 는 하트의 두 쪽이다. */
export type PlutoRegion = 'dark' | 'right' | 'left';

export interface PlutoFeature {
  readonly name: string;
  readonly region: PlutoRegion;
  /** 중심 동경 [도], `-180 … 180`. */
  readonly lon: number;
  /** 중심 북위 [도]. */
  readonly lat: number;
  /** 경도 방향 반경 [도]. */
  readonly lonRadius: number;
  /** 위도 방향 반경 [도]. */
  readonly latRadius: number;
  /** 색 혼합 강도 `(0, 1]`. */
  readonly weight: number;
  /** 가장자리 흐트러짐 배율. 어두운 지대는 거칠고 스푸트니크 평원은 매끈하다. */
  readonly roughness: number;
}

/** 명왕성 지형. 같은 `region` 은 최댓값으로 합치고, `dark → right → left` 순서로 덮는다. */
export const PLUTO_FEATURES: readonly PlutoFeature[] = [
  // 적도의 적갈색 띠와 서쪽으로 이어지는 얼룩들
  {
    name: 'belton',
    region: 'dark',
    lon: 104,
    lat: -2,
    lonRadius: 66,
    latRadius: 18,
    weight: 1,
    roughness: 0.55,
  },
  {
    name: 'belton-north',
    region: 'dark',
    lon: 112,
    lat: 22,
    lonRadius: 48,
    latRadius: 17,
    weight: 0.55,
    roughness: 1,
  },
  {
    name: 'krun',
    region: 'dark',
    lon: -152,
    lat: -13,
    lonRadius: 17,
    latRadius: 9,
    weight: 0.85,
    roughness: 0.5,
  },
  {
    name: 'dark-270',
    region: 'dark',
    lon: -90,
    lat: -8,
    lonRadius: 16,
    latRadius: 9,
    weight: 1,
    roughness: 0.6,
  },
  {
    name: 'dark-312',
    region: 'dark',
    lon: -48,
    lat: -6,
    lonRadius: 16,
    latRadius: 11,
    weight: 1,
    roughness: 0.6,
  },
  {
    name: 'dark-350',
    region: 'dark',
    lon: -10,
    lat: -11,
    lonRadius: 14,
    latRadius: 8,
    weight: 1,
    roughness: 0.6,
  },
  {
    name: 'dark-20',
    region: 'dark',
    lon: 20,
    lat: -10,
    lonRadius: 8,
    latRadius: 8,
    weight: 1,
    roughness: 0.6,
  },
  // 하트 오른쪽 — 밝은 고지
  {
    name: 'tombaugh-east',
    region: 'right',
    lon: -150,
    lat: 17,
    lonRadius: 28,
    latRadius: 22,
    weight: 0.85,
    roughness: 1.6,
  },
  // 하트 왼쪽 — 스푸트니크 평원. 위는 넓고 아래로 좁아져 타원 두 개로 만든다.
  {
    name: 'sputnik-north',
    region: 'left',
    lon: 176,
    lat: 25,
    lonRadius: 18,
    latRadius: 22,
    weight: 1,
    roughness: 1,
  },
  {
    name: 'sputnik-south',
    region: 'left',
    lon: -177,
    lat: -2,
    lonRadius: 9,
    latRadius: 19,
    weight: 1,
    roughness: 1,
  },
];

/** 누런 북극 지대의 경계 [북위 도] — 이 사이에서 바탕색이 바뀐다. */
export const PLUTO_NORTH_EDGE_DEG = { lo: 38, hi: 72 } as const;

/** 타원 가장자리의 부드러운 구간 (정규화 거리). */
const FEATURE_EDGE = { lo: 0.82, hi: 1.12 } as const;

type Rgb = readonly [number, number, number];

/** `baseColor` (명왕성 `colorHint`) 에 곱하는 색 배율. */
export const PLUTO_TINTS = {
  midLatitude: [0.78, 0.86, 1.08],
  north: [0.9, 1.02, 1.08],
  pale: [0.9, 1.11, 1.42],
  sputnik: [1.12, 1.26, 1.5],
  dark: [0.36, 0.2, 0.17],
} as const satisfies Record<string, Rgb>;

/** 카론 북극의 붉은 얼룩 (모르도르 지대) — 경계 [북위 도] 와 `baseColor` 배율. */
export const CHARON_POLE = { lo: 58, hi: 78, tint: [0.8, 0.52, 0.44] } as const;

const f = (v: number): string => (Number.isInteger(v) ? v.toFixed(1) : String(v));
const vec3 = (c: Rgb): string => `vec3(${c.map(f).join(', ')})`;

const wrapDeg = (d: number): number => d - 360 * Math.floor(d / 360 + 0.5);
const smoothstep = (lo: number, hi: number, x: number): number => {
  const t = Math.min(Math.max((x - lo) / (hi - lo), 0), 1);
  return t * t * (3 - 2 * t);
};

/** 노이즈를 뺀 지형 세기 `[0, 1]` — GLSL `regionEllipse` 합성과 같은 식 (위치 확인용). */
export function plutoRegionStrength(region: PlutoRegion, lonDeg: number, latDeg: number): number {
  return PLUTO_FEATURES.filter((t) => t.region === region).reduce((max, t) => {
    const d = Math.hypot(wrapDeg(lonDeg - t.lon) / t.lonRadius, (latDeg - t.lat) / t.latRadius);
    return Math.max(max, t.weight * (1 - smoothstep(FEATURE_EDGE.lo, FEATURE_EDGE.hi, d)));
  }, 0);
}

const featureLines = (region: PlutoRegion, edge: string): string =>
  PLUTO_FEATURES.filter((t) => t.region === region)
    .map(
      (t) =>
        `    ${region} = max(${region}, ${f(t.weight)} * regionEllipse(lonLat + ${edge} * ${f(t.roughness)}, vec2(${f(t.lon)}, ${f(t.lat)}), vec2(${f(t.lonRadius)}, ${f(t.latRadius)})));`,
    )
    .join('\n');

/** 분기 밖에 한 번 두는 함수. `fbm` 정의 뒤에 온다. */
export const PLUTO_SURFACE_FUNCTIONS_GLSL = /* glsl */ `
// 경위도 타원 안 1 · 밖 0. 경도 차는 날짜변경선을 넘는 짧은 쪽으로 잰다.
float regionEllipse(vec2 lonLat, vec2 center, vec2 radii) {
  vec2 d = lonLat - center;
  d.x -= 360.0 * floor(d.x / 360.0 + 0.5);
  return 1.0 - smoothstep(${f(FEATURE_EDGE.lo)}, ${f(FEATURE_EDGE.hi)}, length(d / radii));
}`;

/** 두 분기가 함께 쓰는 노이즈 3단 (큰 · 중간 · 잔 결, `-0.5 … 0.5`) 과 위도. */
const SHARED_GLSL = /* glsl */ `
    float broad = fbm(p * 2.6) - 0.5;
    float medium = fbm(p * 8.0 + 5.0) - 0.5;
    float fine = fbm(p * 21.0 + 11.0) - 0.5;
    float lat = asin(clamp(p.y, -1.0, 1.0)) * 57.29578;`;

/** `uSurfaceType == 8` 분기 본문. */
export const PLUTO_BRANCH_GLSL = /* glsl */ `${SHARED_GLSL}
    vec2 lonLat = vec2(atan(p.z, p.x) * 57.29578, lat);
    vec2 roughEdge = vec2(medium * 34.0 + broad * 20.0, broad * 22.0 + medium * 26.0) + fine * 10.0;
    vec2 smoothEdge = vec2(medium, broad) * 9.0 + fine * 5.0;
    float north = smoothstep(${f(PLUTO_NORTH_EDGE_DEG.lo)}, ${f(PLUTO_NORTH_EDGE_DEG.hi)}, lat + broad * 30.0);
    vec3 tint = mix(${vec3(PLUTO_TINTS.midLatitude)}, ${vec3(PLUTO_TINTS.north)}, north);
    tint *= 1.0 + (medium + fine) * 0.35;
    // 적도 부근의 옅은 지대 — 위치가 정해진 지형이 아니라 결이다.
    float paleBand = (1.0 - smoothstep(8.0, 30.0, abs(lat + broad * 24.0 - 2.0)))
      * smoothstep(-0.10, 0.14, broad + medium);
    vec3 paleTint = ${vec3(PLUTO_TINTS.pale)};
    tint = mix(tint, paleTint * (1.0 + fine * 0.3), paleBand * 0.75);
    float dark = 0.0;
${featureLines('dark', 'roughEdge')}
    tint = mix(tint, ${vec3(PLUTO_TINTS.dark)} * (1.0 + medium * 0.8 + fine * 0.9), dark);
    float right = 0.0;
${featureLines('right', 'smoothEdge')}
    tint = mix(tint, paleTint * (1.0 + fine * 0.55), right);
    float left = 0.0;
${featureLines('left', 'smoothEdge')}
    tint = mix(tint, ${vec3(PLUTO_TINTS.sputnik)} * (1.0 + fine * 0.08), left);
    col = baseColor * tint;`;

/** `uSurfaceType == 9` 분기 본문 — 북쪽은 거칠고 남쪽 평원은 매끈하며, 그 사이를 골짜기 띠가 두른다. */
export const CHARON_BRANCH_GLSL = /* glsl */ `${SHARED_GLSL}
    float relief = mix(0.28, 0.6, smoothstep(-8.0, 6.0, lat + broad * 20.0));
    float chasm = 1.0 - smoothstep(0.0, 3.2, abs(lat - 4.0 + broad * 34.0 + medium * 8.0));
    vec3 tint = vec3((1.0 + (medium + fine) * relief) * (1.0 - 0.28 * chasm));
    float pole = smoothstep(${f(CHARON_POLE.lo)}, ${f(CHARON_POLE.hi)}, lat + broad * 22.0 + medium * 16.0);
    tint = mix(tint, ${vec3(CHARON_POLE.tint)} * (1.0 + fine * 0.5), pole * 0.9);
    col = baseColor * tint;`;
