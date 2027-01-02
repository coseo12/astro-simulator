/**
 * #1522 — 지구 표면 (`uSurfaceType == 0`) 의 지역 표와 GLSL 분기 본문. ADR `20270102-1522-earth-mercury-surface.md`.
 *
 * 해안선은 지금처럼 대륙 마스크 (#1119) 가 정한다. 그 안의 사막 · 초원 · 숲 · 도시 **위치는 경위도 표로 고정**하고, 노이즈는
 * 가장자리와 결에만 쓴다 (화성 · 달과 같은 방법 — `mapped-surfaces.ts`).
 *
 * 표의 타원이 80 개 가까이라 화소마다 계산하면 그리는 시간의 큰 몫이 된다. 시작할 때 한 번 작은 지도로 그려 두고 셰이더는
 * 그 지도를 읽는다. 지도는 코드가 만들며 내려받는 파일이 아니다.
 *
 * 좌표 — 동경 · 북위 (도). 지구는 local `+X` = 경도 0°, `+Y` = 북극, `+Z` = 동경 90°. 위치는 위성 사진을 눈으로 읽은 근사값이다.
 */
import { Constants, RawTexture, type Scene } from '@babylonjs/core';
import { glslFloat as f, spotLonRadius, type Spot } from './mapped-surfaces.js';

/** 사막. */
export const EARTH_DESERT: readonly Spot[] = [
  [9, 23.5, 24, 7.5, 1], // 사하라
  [47, 23, 10, 8.5, 1], // 아라비아
  [59, 30, 11, 5.5, 0.85], // 이란
  [70, 27, 5, 4, 0.8], // 타르
  [83, 39, 9, 3.2, 0.95], // 타클라마칸
  [103, 42.5, 11, 3.8, 0.85], // 고비
  [59, 41, 8, 4, 0.8], // 카라쿰
  [19, -24.5, 5.5, 6.5, 0.75], // 나미브 칼라하리
  [129, -25, 14, 7.5, 0.9], // 오스트레일리아
  [-111, 32, 7, 6, 0.75], // 미국 남서부
  [-104, 26, 4, 5, 0.6], // 치와와
  [-69, -45, 3, 7, 0.6], // 파타고니아
  [-69.5, -22, 1.8, 7, 0.9], // 아타카마
  [46, 7.5, 4.5, 4.5, 0.7], // 소말리아
  [88, 34, 11, 4, 0.5], // 티베트
];

/** 초원 · 마른 땅. */
export const EARTH_STEPPE: readonly Spot[] = [
  [10, 13, 27, 3.6, 0.85], // 사헬
  [36, 0, 5, 8, 0.5], // 동아프리카
  [25, -16, 11, 8, 0.5], // 앙골라 잠비아
  [25, -29, 7, 5, 0.7], // 남아프리카
  [-41, -9, 5.5, 6, 0.7], // 브라질 북동부
  [-48, -16, 7, 7, 0.4], // 세라도
  [-102, 39, 6, 10, 0.75], // 북미 대평원
  [66, 48.5, 22, 4.5, 0.85], // 중앙아시아
  [77, 20, 6, 8, 0.6], // 데칸
  [35, 38.5, 9, 3, 0.7], // 아나톨리아
  [-4, 39.5, 4.5, 3, 0.7], // 이베리아
  [135, -23, 19, 10, 0.8], // 오스트레일리아 안쪽
  [108, 38, 9, 4, 0.6], // 황토고원
  [-64, -33, 5, 8, 0.5], // 팜파스
  [-115, 41, 7, 5, 0.7], // 그레이트베이슨
  [0, 34, 10, 2, 0.6], // 마그레브
];

/** 열대 · 아열대의 짙은 숲. */
export const EARTH_FOREST: readonly Spot[] = [
  [-62, -4, 14, 9, 1], // 아마존
  [20, 0, 10, 5, 1], // 콩고
  [110, 0, 16, 6, 1], // 보르네오 수마트라
  [101, 16, 7, 8, 0.7], // 인도차이나
  [141, -5, 8, 4, 1], // 뉴기니
  [-86, 13, 6, 4, 0.8], // 중앙아메리카
  [-7, 6, 9, 2, 0.8], // 서아프리카
  [-76, 2, 4, 8, 0.9], // 태평양 쪽 콜롬비아
  [-52, -25, 4, 5, 0.5], // 남브라질
  [48, -17, 1.5, 7, 0.5], // 마다가스카르
  [-82, 35, 7, 6, 0.5], // 미국 남동부
  [112, 27, 8, 5, 0.5], // 중국 남부
];

/** 인구가 많은 지역 — 밤 불빛이 모인다. */
export const EARTH_CITIES: readonly Spot[] = [
  [9, 49, 13, 6.5, 0.95], // 서유럽
  [-2, 53, 4, 3.5, 0.9], // 영국
  [12, 43, 6, 4, 0.8], // 이탈리아
  [-83, 38, 10, 6.5, 1], // 미국 동부
  [-96, 33, 6, 5, 0.7], // 텍사스
  [-119, 36, 3, 5, 0.8], // 캘리포니아
  [-122, 47, 2, 3, 0.5], // 시애틀
  [-99, 20, 4, 2.5, 0.8], // 멕시코시티
  [79, 24, 8, 8, 1], // 갠지스
  [78, 12, 4, 5, 0.8], // 남인도
  [115, 33, 7, 8, 1], // 화북
  [113, 23, 4, 2.5, 1], // 주장강
  [127, 37, 2.5, 2.5, 1], // 한국
  [137, 35.5, 4.5, 3, 1], // 일본
  [121, 24, 1.5, 2, 1], // 타이완
  [101, 14, 4, 3, 0.7], // 방콕
  [106, 16, 3, 7, 0.6], // 베트남
  [109, -7, 5, 1.8, 0.9], // 자와
  [121, 14, 2, 3, 0.7], // 마닐라
  [31, 29, 1.8, 3.5, 1], // 나일 삼각주
  [32, 25, 1, 5, 0.9], // 나일강
  [51, 27, 5, 4, 0.8], // 페르시아만
  [45, 33, 5, 4, 0.6], // 이라크
  [36, 34, 3, 4, 0.8], // 레반트
  [5, 7, 6, 3, 0.7], // 나이지리아
  [28, -27, 3, 2.5, 0.8], // 요하네스버그
  [-46, -22, 6, 4, 0.9], // 상파울루
  [-38, -8, 2.5, 6, 0.5], // 브라질 북동부
  [-59, -34, 3.5, 2.5, 0.8], // 부에노스아이레스
  [-71, -34, 1.5, 3, 0.6], // 산티아고
  [-75, 6, 3, 5, 0.6], // 콜롬비아
  [-67, 10, 4, 1.5, 0.7], // 카라카스
  [148, -35, 5, 3.5, 0.55], // 오스트레일리아 남동부
  [38, 55, 11, 4.5, 0.7], // 모스크바
  [60, 56, 10, 3, 0.45], // 우랄
  [69, 41, 4, 2.5, 0.5], // 타슈켄트
  [125, 45, 5, 4, 0.6], // 만주
  [105, 30, 3.5, 3, 0.8], // 쓰촨
  [-80, 26, 2, 3, 0.8], // 플로리다
];

/** 지역 지도의 채널 — R 사막 · G 초원 · B 숲 · A 도시. `soft` 는 타원 가장자리의 부드러움 (정규화 거리 `1 ± soft`). */
export const EARTH_REGION_CHANNELS: readonly { list: readonly Spot[]; soft: number }[] = [
  { list: EARTH_DESERT, soft: 0.32 },
  { list: EARTH_STEPPE, soft: 0.45 },
  { list: EARTH_FOREST, soft: 0.35 },
  { list: EARTH_CITIES, soft: 0.55 },
];

/** 지역 지도의 크기 — 한 칸이 0.7°. 가장 작은 지역 (나일강 1°) 도 가장자리까지 몇 칸을 차지한다. */
export const EARTH_REGION_MAP_SIZE = { width: 512, height: 256 } as const;

/**
 * 지역 표를 RGBA 지도로 그린다. 열은 경도 −180° → 180°, 행은 북극 → 남극 (대륙 마스크와 같은 배치).
 * 값은 `spotStrength` 와 같은 식이고, 타원이 닿는 칸만 계산한다.
 */
export function buildEarthRegionMap(): Uint8Array {
  const { width, height } = EARTH_REGION_MAP_SIZE;
  const degPerCol = 360 / width;
  const degPerRow = 180 / height;
  const data = new Uint8Array(width * height * 4);
  EARTH_REGION_CHANNELS.forEach(({ list, soft }, channel) => {
    for (const spot of list) {
      const [lon, lat, , ry, strength] = spot;
      const rx = spotLonRadius(spot);
      const reach = 1 + soft;
      const firstRow = Math.max(0, Math.floor((90 - lat - ry * reach) / degPerRow));
      const lastRow = Math.min(height - 1, Math.ceil((90 - lat + ry * reach) / degPerRow));
      const firstCol = Math.floor((lon + 180 - rx * reach) / degPerCol);
      const lastCol = Math.ceil((lon + 180 + rx * reach) / degPerCol);
      for (let row = firstRow; row <= lastRow; row++) {
        const dy = (90 - (row + 0.5) * degPerRow - lat) / ry;
        for (let col = firstCol; col <= lastCol; col++) {
          const dx = ((col + 0.5) * degPerCol - 180 - lon) / rx;
          const t = Math.min(Math.max((Math.hypot(dx, dy) - (1 - soft)) / (2 * soft), 0), 1);
          const value = Math.round(255 * strength * (1 - t * t * (3 - 2 * t)));
          // 날짜변경선을 넘은 칸은 반대편으로 돌아간다.
          const index = (row * width + ((col + width) % width)) * 4 + channel;
          if (value > data[index]!) data[index] = value;
        }
      }
    }
  });
  return data;
}

const regionTextures = new WeakMap<Scene, RawTexture>();

/** 지역 지도 텍스처. 장면마다 하나를 만들어 가까운 · 중간 단계의 지구가 함께 쓴다. */
export function getOrCreateEarthRegionTexture(scene: Scene): RawTexture {
  const cached = regionTextures.get(scene);
  if (cached) return cached;
  const { width, height } = EARTH_REGION_MAP_SIZE;
  const texture = RawTexture.CreateRGBATexture(
    buildEarthRegionMap(),
    width,
    height,
    scene,
    /* generateMipMaps */ false,
    /* invertY */ false,
    Constants.TEXTURE_BILINEAR_SAMPLINGMODE,
  );
  texture.name = 'earth-regions';
  texture.wrapU = Constants.TEXTURE_WRAP_ADDRESSMODE;
  texture.wrapV = Constants.TEXTURE_CLAMP_ADDRESSMODE;
  regionTextures.set(scene, texture);
  texture.onDisposeObservable.addOnce(() => regionTextures.delete(scene));
  return texture;
}

/** 장면을 정리할 때 부른다. 지구 머티리얼이 모두 정리된 뒤여야 한다. */
export function disposeEarthRegionTexture(scene: Scene): void {
  regionTextures.get(scene)?.dispose();
}

/** 늘 눈에 덮인 곳 — 그린란드와 높은 산줄기. */
const GREENLAND: Spot = [-41, 73.5, 27 * Math.cos((73.5 * Math.PI) / 180), 11.5, 1];
/** 위도가 높아지며 넓어지는 북쪽 끝 — 타원 하나로는 두 모서리가 남는다. 빙하가 많은 엘즈미어섬 동쪽도 덮는다. */
const GREENLAND_NORTH: Spot = [-46, 81, 36 * Math.cos((81 * Math.PI) / 180), 5.5, 1];
const SNOWY_RANGES: readonly { spot: Spot; warp: number; soft: number }[] = [
  { spot: [84, 31, 12 * Math.cos((31 * Math.PI) / 180), 2.2, 1], warp: 0.35, soft: 0.6 }, // 히말라야
  { spot: [-71, -42, 2 * Math.cos((42 * Math.PI) / 180), 11, 0.7], warp: 0.2, soft: 0.5 }, // 안데스 남부
  { spot: [-135, 60, 14 * Math.cos((60 * Math.PI) / 180), 3, 0.8], warp: 0.25, soft: 0.6 }, // 알래스카 · 유콘
];
const spotTerm = (spot: Spot, warp: number, soft: number): string =>
  `${f(spot[4])} * mapSpot(lonLat + edge * ${f(warp)}, vec2(${f(spot[0])}, ${f(spot[1])}), vec2(${f(spotLonRadius(spot))}, ${f(spot[3])}), ${f(soft)})`;
const snowyRanges = SNOWY_RANGES.map(
  ({ spot, warp, soft }) => `    peaks = max(peaks, ${spotTerm(spot, warp, soft)});`,
).join('\n');

/** 분기 밖에 한 번 두는 함수. */
export const EARTH_SURFACE_FUNCTIONS_GLSL = /* glsl */ `
// 지역 지도 — 경위도 (도) 로 읽는다. R 사막 · G 초원 · B 숲 · A 도시.
vec4 earthRegions(vec2 lonLat) {
  return texture2D(uEarthRegions, vec2(lonLat.x / 360.0 + 0.5, clamp(0.5 - lonLat.y / 180.0, 0.001, 0.999)));
}
// 도시 불빛 — 칸마다 하나씩, keep 의 비율로 켜진 작은 점.
float cityDots(vec3 p, float k, float keep) {
  vec3 q = p * k;
  vec3 r = hash33(floor(q));
  // 점이 칸 밖으로 나가면 곧게 잘리므로 중심을 반지름만큼 안쪽에 둔다.
  float radius = 0.16 + 0.22 * r.y;
  float d = length(fract(q) - mix(vec3(radius), vec3(1.0 - radius), r.zxy));
  return step(1.0 - keep, r.x) * (1.0 - smoothstep(0.05, radius, d)) * (0.5 + r.y);
}`;

/**
 * `uSurfaceType == 0` 분기 본문. 앞에서 계산한 `continents` · `maskLand` · `ndl` · `ecl` 을 쓴다.
 *
 * `col` (반사율) · `rim` · `lights` · `gleam` 만 정하고, 명암과 합치기는 분기 밖이 한다.
 */
export const EARTH_BRANCH_GLSL = /* glsl */ `
    float lat = asin(clamp(p.y, -1.0, 1.0)) * 57.29578;
    vec2 lonLat = vec2(atan(p.z, p.x) * 57.29578, lat);
    float broad = continents - 0.5;
    float medium = quickFbm(p * 9.0 + 5.0) - 0.5;
    float fine = quickFbm(p * 30.0 + 11.0) - 0.5;
    // 더 가는 결은 화소보다 작아 첫 옥타브만 쓴다.
    float micro = 0.55 * (quickNoise(p * 95.0 + 3.0) - 0.5);
    // uMaskEnabled = 0 (원거리 · 로드 실패) 이면 절차 대륙으로 돌아간다 (#1119 §결정 7).
    float proceduralMask = smoothstep(landThresholdLo, landThresholdHi, continents);
    float coastline = smoothstep(0.35, 0.65, maskLand + fine * 0.12);
    float landMask = mix(proceduralMask, coastline, uMaskEnabled);
    vec2 edge = vec2(medium * 15.0 + broad * 9.0, medium * 10.0 + broad * 6.0) + fine * 6.0;
    vec3 region = earthRegions(lonLat + edge).rgb;
    float desert = region.r;
    float steppe = region.g;
    float forest = region.b;
    float latJ = abs(lat + medium * 14.0 + broad * 8.0);
    vec3 landCol = mix(biomeTropicalColor, landColor, smoothstep(20.0, 45.0, latJ));
    landCol = mix(landCol, vec3(0.125, 0.170, 0.105), smoothstep(48.0, 56.0, latJ));
    landCol = mix(landCol, vec3(0.090, 0.155, 0.070), forest);
    landCol = mix(landCol, vec3(0.400, 0.350, 0.215), steppe * 0.9 * (1.0 - forest));
    vec3 sand = mix(vec3(0.740, 0.610, 0.430), vec3(0.620, 0.445, 0.290), smoothstep(-0.02, 0.24, medium + broad * 0.6));
    landCol = mix(landCol, sand, desert);
    landCol = mix(landCol, biomeTundraColor, smoothstep(64.0, 70.0, latJ) * (1.0 - desert));
    landCol *= 1.0 + medium * 0.45 + fine * 0.55 + micro * 0.40;
    // 바다 — 색의 소스는 baseColor 하나고 깊이만큼 어두워진다 (#1197). 먼 바다가 가장 짙고 해안 쪽은 옅다.
    float shelf = smoothstep(0.04, 0.55, maskLand) * uMaskEnabled;
    float oceanDepth = (1.0 - 0.13 * smoothstep(-0.20, 0.25, broad + medium * 0.4)) * (1.0 - 0.6 * shelf);
    vec3 oceanCol = baseColor * mix(vec3(1.0), deepOceanFactor, oceanDepth);
    col = mix(oceanCol, landCol, landMask);
    // 눈과 얼음 — 그린란드 · 남극 · 북극해 · 높은 산줄기
    float iceMask = max(${spotTerm(GREENLAND, 0.25, 0.12)}, ${spotTerm(GREENLAND_NORTH, 0.25, 0.12)}) * landMask;
    // 남극 둘레의 바다는 해안 가까이만 언다. 마스크가 없으면 (로딩 중 · 실패 · 원거리) 해안을 모르므로 전부 언다.
    float southShore = mix(1.0, mix(smoothstep(0.02, 0.30, maskLand), 1.0, landMask), uMaskEnabled);
    iceMask = max(iceMask, smoothstep(62.0, 66.0, -lat + medium * 6.0) * southShore);
    iceMask = max(iceMask, smoothstep(75.0, 81.0, lat + medium * 14.0 + broad * 6.0 - 2.5 * landMask));
    float peaks = 0.0;
${snowyRanges}
    iceMask = max(iceMask, peaks * smoothstep(-0.02, 0.10, fine + medium * 0.3) * landMask);
    col = mix(col, iceColor * (1.0 + fine * 0.18), iceMask);

    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    // 바다에 비친 햇빛 — 낮의 물에서만. 직사광이라 분기 밖에서 식 그림자를 뺀 태양 항에 곱한다.
    float mirrorDot = clamp(dot(N, normalize(uSunDirection + viewDir)), 0.0, 1.0);
    float water = (1.0 - landMask) * (1.0 - iceMask) * smoothstep(0.0, 0.25, ndl);
    gleam = water * (0.26 * pow(mirrorDot, 220.0) + 0.05 * pow(mirrorDot, 30.0));

    // 밤 불빛 (#1226) — ndl >= 0 에서 정확히 0 이라 낮면을 바꾸지 않는다.
    float nightFactor = 1.0 - smoothstep(-nightLightTwilightWidth, 0.0, ndl);
    float lightGate = landMask * (1.0 - iceMask) * uMaskEnabled;
    float city = max(0.06, earthRegions(lonLat + edge * 0.5).a);
    float glow = smoothstep(0.02, 0.30, fine + medium * 0.5 + city * 0.16);
    // 낮과 바다에서는 점을 계산하지 않는다 (곱해져 0 이 된다).
    float dots = 0.0;
    if (nightFactor * lightGate > 0.0) {
      dots = cityDots(p, nightLightFrequency, 0.20 + 0.55 * city)
        + 0.8 * cityDots(p, nightLightFrequency * 1.9, 0.15 + 0.65 * city);
    }
    float lightDensity = city * (dots * 1.28 + glow * 0.24);
    lights = nightLightStrength * nightFactor * lightGate * lightDensity;

    // 대기 림 (#1202) — 시선이 표면을 스치는 가장자리에서, 햇빛이 닿는 쪽만.
    float rimGeom = 1.0 - clamp(dot(N, viewDir), 0.0, 1.0);
    float rimFall = pow(rimGeom, rimFalloff);
    float rimLight = smoothstep(rimNdlLo, rimNdlHi, ndl);
    rim = rimStrength * rimFall * rimLight;
    rim -= rim * ecl.x;`;
