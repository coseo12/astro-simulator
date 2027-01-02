/**
 * #1517 — 화성 · 목성 · 달 표면의 지형 표와 GLSL 분기 본문.
 *
 * 명왕성 (`pluto-surface.ts`, #1512) 과 같은 방법이다: 지형의 **위치와 크기는 경위도 표로 고정**하고 노이즈는 가장자리와
 * 결에만 쓴다. ADR `20270101-1517-mars-jupiter-moon-surface.md`.
 *
 * 좌표 — 동경 · 북위 (도). `g` 는 `+X` = 경도 0°, `+Y` = 북극, `+Z` = 동경 90° 인 단위벡터다.
 * 위치와 색은 공개된 전구 지도 (화성 · 달 색 지도, 목성은 카시니 PIA07782) 를 눈으로 읽은 근사값이다 (수 도 단위).
 * 대적점의 경도는 실제로는 해마다 흘러간다 — 여기서는 카시니 지도의 자리에 고정한다.
 */
import { Vector3 } from '@babylonjs/core';

/** [동경, 북위, 경도쪽 반경, 위도쪽 반경, 세기] — 반경은 구면 위의 각 (도), 세기는 `(0, 1]`. */
export type Spot = readonly [number, number, number, number, number];

/** 타원 가장자리의 부드러움 (정규화 거리 `1 ± soft`). */
export const MARS_DARK_SOFT = 0.34;
export const MARS_BRIGHT_SOFT = 0.3;
export const MARS_CANYON_SOFT = 0.5;
export const MOON_MARE_SOFT = 0.2;
const JUPITER_OVAL_SOFT = 0.25;

/** 반올림한 뒤에 정수인지 본다 — `31.999999…` 가 소수점 없는 `32` 로 나가지 않게. */
const f = (v: number): string => {
  const r = +v.toFixed(5);
  return Number.isInteger(r) ? r.toFixed(1) : String(r);
};
/** 위도가 높을수록 같은 각이 더 많은 경도를 차지한다 — 구면 위의 반경을 경도 차로 바꾼다. */
const lonRadius = ([, lat, rx]: Spot): number => rx / Math.cos((lat * Math.PI) / 180);

/** 노이즈를 뺀 지형 세기 `[0, 1]` — GLSL `mapSpot` 합성과 같은 식 (위치 확인용). */
export function spotStrength(
  list: readonly Spot[],
  soft: number,
  lonDeg: number,
  latDeg: number,
): number {
  return list.reduce((max, spot) => {
    const [lon, lat, , ry, w] = spot;
    const dLon = lonDeg - lon - 360 * Math.floor((lonDeg - lon) / 360 + 0.5);
    const d = Math.hypot(dLon / lonRadius(spot), (latDeg - lat) / ry);
    const t = Math.min(Math.max((d - (1 - soft)) / (2 * soft), 0), 1);
    return Math.max(max, w * (1 - t * t * (3 - 2 * t)));
  }, 0);
}

const spots = (name: string, list: readonly Spot[], ll: string, soft: number): string =>
  list
    .map(
      (spot) =>
        `    ${name} = max(${name}, ${f(spot[4])} * mapSpot(${ll}, vec2(${f(spot[0])}, ${f(spot[1])}), vec2(${f(lonRadius(spot))}, ${f(spot[3])}), ${f(soft)}));`,
    )
    .join('\n');

/** 경위도 표를 쓰는 다른 표면 (`earth-surface.ts` · `mercury-surface.ts`) 이 함께 쓴다. */
export { f as glslFloat, lonRadius as spotLonRadius, spots as spotLines };

/** 화성의 어두운 지대 (현무암 모래). */
export const MARS_DARK: readonly Spot[] = [
  [69, 12, 10, 13, 1], // 시르티스 대평원 (북)
  [71, -2, 14, 8, 0.95], // 시르티스 (남)
  [89, -14, 15, 12, 0.85], // 티레나
  [3, -3, 11, 8.5, 0.95], // 메리디아니
  [25, -9, 16, 4, 0.8], // 사바이아
  [-20, -3, 5, 12, 0.6], // 마르가리티퍼
  [-36, -22, 20, 9, 0.5], // 노아키스 서쪽
  [-57, -24, 8, 5, 0.65],
  [-82, -26, 24, 5, 0.45], // 솔리스 주변
  [126, -12, 11, 8, 0.8], // 헤스페리아
  [147, -22, 14, 8, 0.9], // 킴메리아
  [-136, -33, 25, 7.5, 0.9], // 시레눔
  [-32, 46, 17, 20, 0.75], // 아키달리아
  [92, 54, 18, 7.5, 0.7], // 유토피아
  [150, 57, 22, 5, 0.5],
  [-165, 60, 16, 4, 0.35],
  [154, 12, 10, 3.5, 0.7], // 케르베로스
  [48, -40, 9, 8, 0.45],
  [-10, -58, 40, 6, 0.3],
  [120, -58, 40, 6, 0.3],
];
/** 화성의 밝은 지대 (먼지). */
export const MARS_BRIGHT: readonly Spot[] = [
  [70, -41, 14.5, 10, 1], // 헬라스 분지
  [-43, -50, 6, 5, 0.7], // 아르기레 분지
  [-105, 8, 34, 24, 0.55], // 타르시스
  [25, 22, 24, 13, 0.5], // 아라비아
  [-158, 12, 22, 20, 0.35], // 아마조니스
  [115, 15, 20, 15, 0.35], // 엘리시움 서쪽
];
/** 마리네리스 협곡. */
export const MARS_CANYON: readonly Spot[] = [
  [-78, -7, 20, 1.5, 0.75],
  [-54, -12, 14, 1.8, 0.7],
];
/** 달의 바다. 뒷면에는 몇 개뿐이다. */
export const MOON_MARIA: readonly Spot[] = [
  [-62, 35, 13, 16, 0.95], // 폭풍의 대양 (북 · 중 · 남)
  [-53, 12, 15, 19, 1],
  [-38, -6, 13, 9, 0.9],
  [-42, 27, 12, 12, 0.9],
  [-17, 35, 16, 16, 1], // 비의 바다
  [-25, 9, 13, 8, 0.75],
  [-17, -17, 10, 11, 0.9], // 구름의 바다 · 인식의 바다
  [-38.6, -24, 6.5, 6, 1], // 습기의 바다
  [3, 13, 6.5, 4.5, 0.7], // 증기의 바다
  [5, 56, 20, 3.8, 0.5], // 추위의 바다
  [19, 27, 10.5, 10.5, 0.95], // 맑음의 바다
  [31, 9, 12.5, 10.5, 1], // 고요의 바다
  [59.5, 17.5, 8.3, 6.5, 1], // 위난의 바다
  [51.5, -4, 9.5, 11, 0.9], // 풍요의 바다
  [35, -15.7, 5, 5, 0.85], // 감로주의 바다
  [87, -1, 5.5, 5.5, 0.7],
  [87, 13, 5, 4, 0.7],
  [81, 57, 5, 3, 0.7],
  [148, 27, 4, 5, 0.9], // 모스크바의 바다 (뒷면)
  [-94.5, -19, 4.5, 5, 0.75], // 동쪽의 바다
  [-68, -5, 2.5, 2.7, 0.9], // 그리말디
  [129, -20.5, 2.5, 2.2, 1], // 치올콥스키 (뒷면)
  [178, -46, 24, 20, 0.28], // 남극-에이트켄 분지
  [95, -45, 15, 12, 0.32],
];
/** 밝은 광조를 두른 크레이터 — [동경, 북위, 퍼지는 거리 (도), 세기]. */
const MOON_RAYS: readonly (readonly [number, number, number, number])[] = [
  [-11.4, -43.3, 17, 1], // 티코
  [-20, 9.6, 6, 0.8], // 코페르니쿠스
  [-38, 8, 3.5, 0.75], // 케플러
  [-47.5, 23.7, 3, 0.8], // 아리스타르코스
  [47, 16, 3, 0.6],
  [54, -32, 5, 0.6],
  [103, 36, 7, 0.9],
  [-163, 22, 8, 0.8],
  [-10, 73, 6, 0.6],
];
/** 광조를 그리는 범위 — 퍼지는 거리의 몇 배까지인가. */
const RAY_REACH = 4.5;
/** 광조는 중심 둘레의 방위각으로 갈라지므로, 중심마다 접평면의 두 축을 미리 구해 넣는다. */
const rays = MOON_RAYS.map(([lon, lat, sigma, w], i) => {
  const [a, b] = [(lon * Math.PI) / 180, (lat * Math.PI) / 180];
  const c = new Vector3(Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b));
  const t = Vector3.Cross(c, new Vector3(0, 1, 0)).normalize();
  const n = Vector3.Cross(t, c);
  const v = (q: Vector3) => `vec3(${f(q.x)}, ${f(q.y)}, ${f(q.z)})`;
  // 달의 대부분은 어느 광조에도 들지 않는다 — 내적만으로 먼저 거른다 (9개를 다 계산하면 달 전체 비용의 1/4 이 넘는다).
  const reach = f(Math.cos((RAY_REACH * sigma * Math.PI) / 180));
  return `    near = dot(p, ${v(c)});
    if (near > ${reach}) ray += ${f(w)} * craterRay(near, vec2(dot(p, ${v(t)}), dot(p, ${v(n)})), ${f(sigma)}, ${f(i * 9.1)});`;
}).join('\n');

/** 대적점 — 중심과 반경 (경위도 도). */
export const JUPITER_RED_SPOT = { lon: -50, lat: -21.5, lonRadius: 8.6, latRadius: 5.6 } as const;

/** 남반구의 흰 타원들. */
const JUPITER_OVALS: readonly Spot[] = [
  [-130, -37, 2.4, 1.9, 1],
  [-112, -37, 2.2, 1.8, 1],
  [-98, -37, 2.4, 1.9, 1],
  [-14, -37, 2.3, 1.8, 1],
  [4, -37, 2.6, 2, 1],
  [24, -37, 2.6, 2, 1],
  [120, -32, 4.2, 3, 0.8],
  [70, -37, 1.8, 1.6, 0.9],
];

/** 목성의 위도별 색 — [북위, r, g, b] (0–255). 사이는 부드럽게 잇는다. */
const JUPITER_PROFILE: readonly (readonly [number, number, number, number])[] = [
  [-90, 128, 132, 128],
  [-66, 138, 142, 138],
  [-61, 134, 116, 98],
  [-50, 158, 138, 116],
  [-46.5, 190, 178, 160],
  [-43, 188, 176, 158],
  [-40, 150, 132, 114],
  [-35.5, 156, 140, 122],
  [-32, 186, 175, 157],
  [-27, 192, 182, 166],
  [-25, 208, 201, 186],
  [-21, 212, 204, 188],
  [-19, 150, 104, 68],
  [-15, 166, 116, 76],
  [-13, 196, 158, 118],
  [-11, 190, 148, 106],
  [-8, 156, 104, 66],
  [-6.5, 204, 190, 166],
  [-2, 214, 203, 180],
  [1, 206, 186, 152],
  [5.5, 212, 200, 176],
  [7, 138, 88, 56],
  [11, 166, 108, 66],
  [16, 138, 86, 54],
  [18.5, 204, 192, 170],
  [22, 206, 194, 174],
  [23, 184, 126, 78],
  [24.5, 180, 122, 76],
  [26, 206, 196, 178],
  [30, 214, 202, 182],
  [33, 180, 158, 132],
  [44, 168, 146, 122],
  [55, 152, 134, 114],
  [63, 128, 122, 112],
  [70, 130, 134, 130],
  [90, 126, 130, 126],
];
const rgb = ([, r, g, b]: readonly [number, number, number, number]): string =>
  `vec3(${f(r / 255)}, ${f(g / 255)}, ${f(b / 255)})`;
const jupiterProfile = JUPITER_PROFILE.slice(1)
  .map((row, i) => {
    const prevLat = JUPITER_PROFILE[i]![0];
    return `    col = mix(col, ${rgb(row)}, smoothstep(${f(prevLat)}, ${f(row[0])}, bandLat));`;
  })
  .join('\n');

/** 분기 밖에 한 번 두는 함수. `fbm` · `valueNoise` 정의 뒤에 온다. */
export const MAPPED_SURFACE_FUNCTIONS_GLSL = /* glsl */ `
// 경도 차는 날짜변경선을 넘는 짧은 쪽으로 잰다.
vec2 lonLatDelta(vec2 lonLat, vec2 center) {
  vec2 d = lonLat - center;
  d.x -= 360.0 * floor(d.x / 360.0 + 0.5);
  return d;
}
float mapSpot(vec2 lonLat, vec2 center, vec2 radii, float soft) {
  return 1.0 - smoothstep(1.0 - soft, 1.0 + soft, length(lonLatDelta(lonLat, center) / radii));
}
// 밝은 중심과 방위각마다 길이가 다른 줄기.
float craterRay(float near, vec2 tangent, float sigma, float seed) {
  float ang = acos(clamp(near, -1.0, 1.0)) * 57.29578;
  vec2 az = normalize(tangent + 1e-5);
  float streak = smoothstep(0.42, 0.85, valueNoise(vec3(az * 7.0, seed)));
  float core = 1.0 - smoothstep(0.0, sigma * 0.30, ang);
  return max(core, (0.25 + streak) * exp(-ang / sigma));
}`;

/** 노이즈 3단 (큰 · 중간 · 잔 결, `-0.5 … 0.5`) 과 경위도. */
const NOISE = /* glsl */ `
    float broad = fbm(g * 2.6) - 0.5;
    float medium = fbm(g * 8.0 + 5.0) - 0.5;
    float fine = fbm(g * 21.0 + 11.0) - 0.5;
    float lat = asin(clamp(g.y, -1.0, 1.0)) * 57.29578;
    vec2 lonLat = vec2(atan(g.z, g.x) * 57.29578, lat);`;
/**
 * 자전식을 쓰는 행성 (지구 제외) 은 local `+Y` 가 남극이다 (`self-rotation.ts` #1362 주석) — X 축으로 반 바퀴 돌려 북극을
 * 위로 놓는다. 뒤집기가 아니라 회전이라 좌우는 그대로다.
 */
const FLIP = `\n    vec3 g = vec3(p.x, -p.y, -p.z);`;

/** `uSurfaceType == 1` 분기 본문. */
export const MARS_BRANCH_GLSL = /* glsl */ `${FLIP}${NOISE}
    vec2 edge = vec2(medium * 22.0 + broad * 16.0, medium * 18.0 + broad * 14.0) + fine * 9.0;
    float dark = 0.0;
${spots('dark', MARS_DARK, 'lonLat + edge', MARS_DARK_SOFT)}
    float bright = 0.0;
${spots('bright', MARS_BRIGHT, 'lonLat + edge * 0.5', MARS_BRIGHT_SOFT)}
    float canyon = 0.0;
${spots('canyon', MARS_CANYON, 'lonLat + vec2(0.0, medium * 7.0 + fine * 3.0)', MARS_CANYON_SOFT)}
    col = mix(vec3(0.585, 0.385, 0.270), vec3(0.700, 0.515, 0.385), bright * (1.0 - dark));
    col *= 1.0 + (medium + fine) * 0.30 + broad * 0.22;
    col = mix(col, vec3(0.275, 0.210, 0.180) * (1.0 + medium * 0.6 + fine * 0.7), dark * 0.92);
    col = mix(col, vec3(0.34, 0.20, 0.14), canyon * 0.8);
    float capN = smoothstep(77.0, 81.0, lat + broad * 9.0 + medium * 7.0);
    float capS = smoothstep(80.5, 84.0, -lat + 3.0 * cos((lonLat.x + 45.0) * 0.0174533) + broad * 8.0 + medium * 6.0);
    col = mix(col, vec3(0.93, 0.92, 0.90) * (1.0 + fine * 0.12), max(capN, capS));`;

/** `uSurfaceType == 2` 분기 본문. */
export const JUPITER_BRANCH_GLSL = /* glsl */ `${FLIP}
    float lat = asin(clamp(g.y, -1.0, 1.0)) * 57.29578;
    vec2 lonLat = vec2(atan(g.z, g.x) * 57.29578, lat);
    // 대적점 둘레로 띠가 비껴간다.
    vec2 d = lonLatDelta(lonLat, vec2(${f(JUPITER_RED_SPOT.lon)}, ${f(JUPITER_RED_SPOT.lat)}));
    float spotR = length(d / vec2(${f(JUPITER_RED_SPOT.lonRadius)}, ${f(JUPITER_RED_SPOT.latRadius)}));
    float hollow = exp(-pow(length(d / vec2(13.0, 8.0)), 3.0));
    // 동서로 늘어진 결 — 경도 방향은 성기고 위도 방향은 촘촘하다.
    vec3 s = vec3(g.x * 5.0, g.y * 34.0, g.z * 5.0);
    float flow = fbm(s) - 0.5;
    float curl = fbm(vec3(g.x * 13.0, g.y * 26.0, g.z * 13.0) + flow * 2.4) - 0.5;
    float fineFlow = fbm(vec3(g.x * 24.0, g.y * 120.0, g.z * 24.0) + curl * 3.0) - 0.5;
    // 띠의 경계는 일렁이고, 갈색 띠 안에서 소용돌이가 세다.
    float belt = max(smoothstep(6.0, 8.0, lat) * (1.0 - smoothstep(17.0, 19.0, lat)),
      smoothstep(-20.0, -18.0, lat) * (1.0 - smoothstep(-8.5, -6.5, lat)));
    float calm = smoothstep(0.8, 2.1, spotR);
    float wob = flow * 4.2 + curl * (2.0 + belt * 6.5) + fineFlow * 1.6;
    float bandLat = lat + wob * calm;
    col = ${rgb(JUPITER_PROFILE[0]!)};
${jupiterProfile}
    col *= 1.0 + fineFlow * (0.26 + belt * 0.30) + curl * (0.14 + belt * 0.42);
    // 적도대 북쪽 가장자리의 푸른 잿빛 갈고리
    float hook = smoothstep(0.10, 0.30, valueNoise(vec3(g.x * 6.0, 3.0, g.z * 6.0) + flow * 0.8) - 0.42 )
      * smoothstep(3.0, 5.6, lat + curl * 5.0) * (1.0 - smoothstep(6.4, 7.6, lat + curl * 3.0));
    col = mix(col, vec3(0.42, 0.45, 0.50), hook * 0.65);
    // 남위 37도의 흰 타원들
    float oval = 0.0;
${spots('oval', JUPITER_OVALS, 'lonLat', JUPITER_OVAL_SOFT)}
    col = mix(col, vec3(0.90, 0.88, 0.83), oval);
    // 대적점 — 옅은 테두리 안의 붉은 타원, 안쪽에 소용돌이 결
    col = mix(col, vec3(0.83, 0.79, 0.71), hollow * smoothstep(0.95, 1.25, spotR) * 0.85);
    // 결을 중심에서 멀수록 더 돌려 감는다. 방위각을 노이즈에 바로 넣으면 ±180° 자리에 이음선이 생긴다.
    vec2 sd = d / vec2(${f(JUPITER_RED_SPOT.lonRadius)}, ${f(JUPITER_RED_SPOT.latRadius)});
    float twist = spotR * 3.0;
    vec2 wound = vec2(cos(twist) * sd.x - sin(twist) * sd.y, sin(twist) * sd.x + cos(twist) * sd.y);
    float swirl = fbm(vec3(wound * 3.5, 2.0)) - 0.5;
    vec3 red = mix(vec3(0.60, 0.29, 0.20), vec3(0.72, 0.45, 0.32), smoothstep(0.35, 1.0, spotR));
    col = mix(col, red * (1.0 + swirl * 0.38), 1.0 - smoothstep(0.86, 1.06, spotR + curl * 0.14));
    // 결이 가장 밝은 곳이 곡선의 포화 구간에 들지 않게 한다 (ADR 20261223-1445 §4-1).
    col = min(col, vec3(1.0));`;

/** `uSurfaceType == 10` 분기 본문. 달은 지구를 향해 고정돼 local `+Y` 가 북극이다 (`TIDAL_LOCKS`). */
export const MOON_BRANCH_GLSL = /* glsl */ `
    vec3 g = p;${NOISE}
    vec2 edge = vec2(medium * 15.0 + broad * 9.0, medium * 13.0 + broad * 9.0) + fine * 7.0;
    float mare = 0.0;
${spots('mare', MOON_MARIA, 'lonLat + edge', MOON_MARE_SOFT)}
    float ray = 0.0;
    float near;
${rays}
    // 크레이터 — 고지에는 많고 바다에는 드물다. 밝은 테와 어두운 바닥.
    float pits = 0.0;
    for (int i = 0; i < 2; i++) {
      float k = i == 0 ? 11.0 : 27.0;
      vec3 q = p * k;
      vec3 r = hash33(floor(q));
      float size = 0.16 + r.y * 0.22;
      vec3 cell = fract(q);
      float dist = length(cell - (0.25 + 0.5 * r.zxy)) / size;
      // 칸을 넘는 크레이터가 곧은 선으로 잘리지 않게 칸 경계에서 옅어진다.
      vec3 wall = min(cell, 1.0 - cell);
      float on = step(0.42, r.x) * smoothstep(0.0, 0.10, min(wall.x, min(wall.y, wall.z)));
      float lip = (dist - 1.0) * 3.0;
      pits += on * (0.35 * exp(-lip * lip) - 0.60 * (1.0 - smoothstep(0.45, 1.0, dist)));
    }
    vec3 high = vec3(0.625, 0.612, 0.590) * (1.0 + (medium + fine) * 0.34 + broad * 0.22);
    vec3 sea = mix(vec3(0.315, 0.315, 0.325), vec3(0.37, 0.345, 0.31), smoothstep(30.0, 52.0, lat + broad * 30.0))
      * (1.0 + medium * 0.42 + fine * 0.30);
    col = mix(high, sea, mare * 0.94);
    col *= 1.0 + pits * mix(0.24, 0.07, mare);
    col = mix(col, vec3(0.86, 0.85, 0.83), clamp(ray, 0.0, 1.0) * mix(0.85, 0.45, mare));`;
