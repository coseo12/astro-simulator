/**
 * #774 · #1519 — 태양 표면 셰이더 (그물 무늬 · 활동 영역 · 필라멘트 · 흑점 · 플레어).
 *
 * 외부 텍스처 없이 noise 로 그린다. 모습은 ADR `docs/decisions/20270102-1519-golden-sun.md` (승인 시안 「가 · 금빛」) 이
 * 정하고, 뼈대는 ADR `20260703-774-sun-emissive-shader.md` 를 그대로 따른다:
 *   - 결정 1 — 독립 모듈. 외부광을 반사하는 표면의 표 (`SURFACE_TYPE_BY_BODY`) 에 태양을 넣지 않는다.
 *   - 결정 3 — 무늬는 표면에 붙어 있다 (`vLocalPos`). 태양은 자전 데이터가 없어 돌지 않는다. 시간에 따라 바뀌지 않는다.
 *   - 결정 4 — 씬 광원을 읽지 않는다. 출력이 곧 발광색이고 불투명하다.
 *   - 결정 6 — high · mid 가 같은 셰이더를 쓴다. 더 멀면 (low) `colorHint.hex` 단색 원판이다. 그 값은 이 셰이더가 그린 원판의 화면 평균색이다.
 *   - 결정 7 — 로그 깊이를 기록한다. 빠뜨리면 태양이 앞을 지나는 수성 · 금성을 가린다.
 *
 * `cameraPosition` 은 Babylon 이 uniform 목록에 이름이 있으면 자동으로 채운다.
 *
 * noise 는 `sun-noise.ts` 를 코로나 · 홍염과 함께 쓴다.
 * GLSL 에 switch 를 쓰지 않는다 (WGSL 변환이 깨진다 — #756).
 *
 * **#1412 흑점** (ADR `20261025-1412-sunspots.md`): 목록은 CPU 가 만든다 (`sunspots.ts` — jd 순수 함수). 셰이더는
 *   `spots[48]` (`xyz` 중심 · `w` 반영 각반경) 과 `spotCount` 만 받는다. jd 는 셰이더로 보내지 않는다 (#782).
 *   `spotCount = 0` (소프트웨어 렌더 · `?sunspots=off`) 이면 흑점과 그 둘레의 활동 영역이 없다.
 *
 * **#1428 플레어** (ADR `20261107-1428-solar-flares-prominences.md` 결정 4): 목록은 `sun-flares.ts` 가 만든다. 흑점 루프와
 *   같은 방식으로 국소 백색을 섞고, `flareCount = 0` 이면 색이 그대로다.
 */

import { Effect, ShaderMaterial, Vector3, type Scene } from '@babylonjs/core';
import { LOG_DEPTH_FRAGMENT_WRITE_GLSL, LOG_DEPTH_VERTEX_Z_GLSL } from './log-depth.js';
import { SUN_NOISE_GLSL } from './sun-noise.js';
import {
  SUNSPOT_MAX,
  SUN_AXIS_SCENE,
  createHeliographicSpots,
  generateHeliographicSunspots,
  heliographicToScene,
  type HeliographicSpots,
} from './sunspots.js';
import { MAX_SUN_FLARES, createSunFlareList, generateSunFlares } from './sun-flares.js';

// ─────────────────────────────────────────────────────────────────────────────
// rendering-only 미학 상수 SSoT (#69 숨은 상수 drift 차단 — sun-shader.test.ts 가드 대상).
// 데이터 SSoT 아님 (`solar-system.json` 무관). 출발값은 물리 근사, 최종값은 measurement-first
// 화면 실측 튜닝으로 박제 (ADR §결정 8 — developer 재량).
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 표면 색 — 밝기 높이 `h` 의 색 띠 4개 (승인 시안 「가 · 금빛」). 자외선 관측 사진의 금빛 표현을 따른 **표시 색**이고 눈에
 * 보이는 태양의 색이 아니다. `SUN_RAMP_EDGES[i]` 는 `SUN_RAMP_RGB[i]` → `SUN_RAMP_RGB[i + 1]` 로 넘어가는 `h` 구간이다.
 */
export const SUN_RAMP_RGB = [
  [0.72, 0.22, 0.01],
  [1.0, 0.5, 0.07],
  [1.0, 0.77, 0.26],
  [1.0, 0.96, 0.74],
] as const;
export const SUN_RAMP_EDGES = [
  [0.04, 0.34],
  [0.24, 0.52],
  [0.46, 0.92],
] as const;
/** 원판 가운데 · 가장자리의 색 배율 — 가장자리로 갈수록 붉고 어둡다 (주연 감광). */
export const SUN_CENTER_TINT = [1.04, 1.04, 1.04] as const;
export const SUN_LIMB_TINT = [1.0, 0.78, 0.5] as const;
/** 가장자리 배율이 걸리는 `1 − μ` 구간. */
export const SUN_LIMB_TINT_RANGE = [0.35, 1.0] as const;

/**
 * 그물 무늬의 격자 배율 (단위 구면 좌표 × 배율이 noise 입력). 굵은 그물 · 가는 그물 · 결 · 가장 가는 결.
 * 화면에서 한 칸이 픽셀보다 작아지는 겹은 평균값으로 바뀐다 (`detail`) — 안 그러면 시점이 움직일 때 반짝인다.
 */
const NET_COARSE = 30;
const NET_FINE = 66;
const NET_GRAIN = 125;
const NET_SPECK = 290;
/** `(1 − |2n − 1|)^1.6` 의 평균 (n = value noise, 표본 30만 개) — 그물 겹이 꺼질 때 대신 쓰는 값. */
const RIDGE_MEAN = 0.588;

// ─────────────────────────────────────────────────────────────────────────────
// #1412 흑점 — rendering-only 상수 SSoT (ADR 20261025-1412 결정 7: 색 · 반경비 · 배율은 본 모듈).
// 출처 계수 · 극소 표 · 신생률 · 감쇠 주파수는 `sunspots.ts` 소유.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 흑점 크기 배율 — **각반경**에 곱한다 (면적으로는 3.24 배). 표시 근사다 (Visual Fidelity — 정보 카드 반지름은 실측 그대로).
 * 수명 · 정렬 · 상한 판정은 물리 면적으로 하고, 배율은 uniform 기록 직전에만 곱한다.
 * #1519 에서 2.5 → 1.8 로 줄였다 — 흑점 둘레의 밝은 활동 영역이 자리를 알려 주므로 원판을 키울 이유가 줄었다 (승인 시안).
 */
export const SUNSPOT_SIZE_EXAGGERATION = 1.8;

/** 본영 반경 / 반영 반경 = `1/√5.5` — 반영 면적이 본영의 4~5 배 → 전체 5~6 배의 중간 (Solanki 2006 §6.1). */
export const UMBRA_RADIUS_RATIO = 1 / Math.sqrt(5.5);

/** 테두리 smoothstep 안쪽 경계 (반경 비례) — 반영 0.8~1.0 · 본영 0.6~1.0. */
export const PENUMBRA_EDGE_INNER = 0.8;
export const UMBRA_EDGE_INNER = 0.6;

/** 본영 · 반영의 밝기 높이 배율과 본영의 색 배율 (승인 시안). */
export const UMBRA_HEIGHT_FACTOR = 0.45;
export const PENUMBRA_HEIGHT_FACTOR = 0.75;
export const UMBRA_TINT = [0.42, 0.22, 0.1] as const;

/** 흑점 윤곽을 흔드는 noise 의 격자 배율 (흑점 중심 접선 좌표 × 배율). */
const SPOT_OUTLINE_SCALE = 34;
const SPOT_OUTLINE_FINE_SCALE = 120;
/**
 * 흑점 둘레의 활동 영역 `exp(−(d / (3.2·w + 0.05))²)` 의 꼬리를 자르는 높이와 그 거리 (`d` 의 배수). 꼬리를 빼서 경계에서 0 이 된다 —
 * 그 바깥은 화소마다 건너뛸 수 있다.
 */
const ACTIVITY_TAIL = 0.02;
const ACTIVITY_REACH = Math.sqrt(-Math.log(ACTIVITY_TAIL));
/** 보이는 흑점을 고를 때 지평선에 더하는 여유 [rad] — 카메라가 한 프레임 움직이는 만큼과 구의 다각형 오차. */
const VISIBLE_SPOT_MARGIN_RAD = 0.05;
/**
 * 활동 영역의 실효 주파수 계수 [cycles/일] — ADR 1428 축 4 의 `1 / (2T)`. 태양이 하루 약 14° 돌아 영역 하나가 지나가며 한 자리가
 * 밝아지는 데 약 하루 (`T = 1`) 걸린다. 1 초에 6 일보다 빠른 재생에서 꺼진다.
 */
export const SUN_ACTIVITY_CYCLES_PER_DAY = 0.5;

/** 윤곽 배율 `1 + 0.5(n₁ − 0.5) + 0.27(n₂ − 0.5) + 0.35(n₃ − 0.5)` 의 최솟값 0.44 의 역수 — 이 밖은 흑점일 수 없다. */
const SPOT_OUTLINE_REACH = 1 / 0.44;

/**
 * #1428 플레어 화면 모양 (ADR 20261107-1428 결정 4 · 7 — 반경 · 리본 형태는 본 모듈 소유, 발생률 · 광도 곡선은 `sun-flares.ts`).
 * 반경 (단위 구 위 현 거리) 은 **그 군의 화면 반영 반경**에 비례한다 — 사용자 D1 (2026-11-08) 「반영까지 덮게 키우기」 · ADR
 * Amendment 1. 반영 반경 = 군 성분 중 가장 큰 물리 각반경 × 흑점 배율 {@link SUNSPOT_SIZE_EXAGGERATION} (흑점 셰이더의 `w` 와 같은 값).
 * 고정 R (PR2 첫 판본 0.06 R) 이면 큰 군에서는 섬광이 본영 안에 갇히고 작은 군에서는 흑점보다 커진다. 아래 리본 · 핵 치수는 반경 단위
 * (`q = (동서, 남북) 성분 / 반경`). 2-리본은 군 중심을 사이에 두고 동서로 갈라진 남북 방향 띠 2 개, 핵은 중심 원형.
 */
export const FLARE_PENUMBRA_SCALE = 1.0;
/** 리본 중심선의 동서 오프셋 (반경 단위) — 본영 반경비 1/√5.5 = 0.426 [계산] 근처라 리본이 본영 가장자리 · 반영 위에 놓인다. */
export const FLARE_RIBBON_OFFSET = 0.45;
/** 리본 단면 (동서) · 길이 (남북) 가우시안 σ (반경 단위). */
export const FLARE_RIBBON_SIGMA_ACROSS = 0.15;
export const FLARE_RIBBON_SIGMA_ALONG = 0.55;
/** 중심 핵 가우시안 σ (반경 단위). */
export const FLARE_CORE_SIGMA = 0.2;
/** 반경 바깥 경계 페더 시작 (반경 단위) — `1 − smoothstep(0.75, 1, |q|)`. 반경 밖은 0 이다. */
export const FLARE_EDGE_INNER = 0.75;

/** GLSL 실수 리터럴 (정수값도 `.0` 을 붙인다 — GLSL ES 는 int → float 암묵 변환이 없다). */
function glslFloat(n: number): string {
  return Number.isInteger(n) ? `${n}.0` : `${n}`;
}

/** shader 이름 prefix — ShadersStore key 충돌 방지 (ring/starfield/planet 패턴 답습). */
const SHADER_NAME = 'sunSurface';

/**
 * GLSL vertex shader — local position (무늬 기준) + world normal / world position
 * (가장자리 밝기 기준) 을 fragment 로 전달.
 *
 * **vLocalPos = local 구면 좌표** — 표면 무늬의 기준 (painted-on — ADR §결정 3).
 * tier scale / floating-origin shift 에 표면 패턴이 mesh 와 함께 움직인다. world 변환 금지.
 *
 * **vNormal = world normal (#782 옵션 e 규약 답습)** — `normalize((world * vec4(normal,0)).xyz)`.
 * limb darkening 의 viewDir(world) 와 dot 정합에 필요. sun 은 현재 회전 identity 지만 미래
 * 자전 데이터 추가 시 셰이더 무수정 안전. uniform scale 전제라 world 곱 후 normalize 로 충분
 * (normalMatrix inverse-transpose 불요 — planet Amendment 2 cross-validate Q2 합의 동형).
 *
 * **vWorldPos** — viewDir = normalize(cameraPosition − vWorldPos) 용 (per-fragment 정확 시선각.
 * floating-origin 으로 sun 이 원점 근처지만 focus=sun 근접 시 disk 가 대면적이라 per-vertex
 * 근사 대신 per-fragment 로 μ 프로파일 정확도 확보).
 *
 * log-depth 를 위해 clip-space w 도 전달 (ring #641 / planet #756 선례 — ADR §결정 7).
 */
const VERTEX_SHADER = /* glsl */ `
precision highp float;

attribute vec3 position;
attribute vec3 normal;

uniform mat4 worldViewProjection;
// #782 옵션 e 규약 답습 — world matrix (Babylon auto-bind). vNormal 을 world 공간으로 변환해
// viewDir(world) 와 dot 정합 (limb darkening μ). uniform scale + 순수 회전이라 world 곱 후
// normalize 로 충분. ⚠️ jd/큰 수 uniform 은 넘기지 않는다 (float32 jitter 차단 — #782 규약).
uniform mat4 world;

varying vec3 vLocalPos;
varying vec3 vNormal;
varying vec3 vWorldPos;
// ADR §결정 7 — 로그 depth: scene 이 enableLogarithmicDepth 로 StandardMaterial(다른 body)을
// 로그 depth 공간에 기록하는데, 커스텀 ShaderMaterial 이 표준 z 를 쓰면 depth 비교 공간이
// 불일치 → 태양이 수성/금성 통과 시 항상 위로 그려진다. fragment 에서 gl_FragDepth 를 로그
// 공간으로 기록한다 (ring #641 / planet #756 실증 패턴 복제).
varying float vFragmentDepth;

void main(void) {
  // local 구면 좌표 — 표면 무늬의 기준 (painted-on, ADR §결정 3 — world 변환 금지).
  vLocalPos = normalize(position);
  // #782 옵션 e — world normal (limb darkening viewDir 와 동일 world 좌표계 dot 정합). w=0 으로
  // 변환해 translation 무시 (방향 벡터), uniform scale 이므로 normalize 로 스케일 정규화.
  vNormal = normalize((world * vec4(normal, 0.0)).xyz);
  // world position — per-fragment viewDir 계산 기준 (cameraPosition − vWorldPos).
  vWorldPos = (world * vec4(position, 1.0)).xyz;
  vec4 clip = worldViewProjection * vec4(position, 1.0);
  gl_Position = clip;
  // #1422 — far clip 평면 위 (clip.z == clip.w) 정점이 WebGL2 에서 잘리는 것을 막는다 (log-depth.ts).
  ${LOG_DEPTH_VERTEX_Z_GLSL}
  vFragmentDepth = 1.0 + clip.w;
}
`;

/** GLSL vec3 리터럴. */
function glslVec3(v: readonly [number, number, number]): string {
  return `vec3(${v.map(glslFloat).join(', ')})`;
}

/**
 * GLSL fragment shader — emissive 전용 (씬 광원을 참조하지 않아 출력이 곧 발광색이다 — ADR 774 §결정 4).
 *
 * 밝기 높이 `h` 하나를 만들고 색 띠 ({@link SUN_RAMP_RGB}) 로 바꾼다: 넓은 얼룩 + 그물 + 결 + 활동 영역 − 필라멘트 − 흑점.
 * `colorHint.hex` 는 쓰지 않는다 — 단색 경로 (`?surface=off`) · 멀리 있는 점 · 화면의 태양 아이콘이 쓴다.
 *
 * **switch-case 금지** (WGSL 변환 깨짐 — #756 이견 수용 1).
 */
const FRAGMENT_SHADER = /* glsl */ `
precision highp float;

varying vec3 vLocalPos;
varying vec3 vNormal;
varying vec3 vWorldPos;
varying float vFragmentDepth;

uniform vec3 cameraPosition;
uniform float logDepthConstant;
// #1412 흑점 (ADR 20261025-1412 결정 1 · 4). xyz = 장면 단위벡터 중심 · w = 반영 각반경 (표시 배율 적용 후).
uniform vec4 spots[${SUNSPOT_MAX}];
uniform float spotCount;
// 결정 3 — 광과민성 감쇠 가시도 0~1 (프레임 위상이 매 프레임 쓴다).
uniform float spotVisibility;
// #1519 — 흑점 둘레 활동 영역의 감쇠 가시도. 넓어서 흑점보다 느린 재생에서 먼저 꺼진다.
uniform float activityVisibility;
// 흑점 · 플레어의 접선 기저, 활동 영역의 위도 띠의 기준 (태양 자전축, 장면 좌표 상수).
uniform vec3 sunAxis;
// #1428 플레어 (ADR 20261107-1428 결정 4). xyz = 장면 단위벡터 중심 · w = 반경 (단위 구 현 거리). flareParams.x = 세기 0~1.
uniform vec4 flares[${MAX_SUN_FLARES}];
uniform vec4 flareParams[${MAX_SUN_FLARES}];
uniform float flareCount;
// 결정 3 — 플레어 감쇠 가시도 0~1 (프레임 위상이 매 프레임 쓴다).
uniform float flareVisibility;

${SUN_NOISE_GLSL}
// 가는 능선 — noise 가 0.5 를 지나는 자리가 밝은 실이 된다.
float ridge(vec3 q) {
  return 1.0 - abs(valueNoise(q) * 2.0 - 1.0);
}

// 격자 한 칸이 픽셀보다 작아지면 0 (px = 이웃 픽셀 사이의 구면 거리).
float detail(float scale, float px) {
  return 1.0 - smoothstep(0.5, 1.1, scale * px);
}

void main(void) {
  vec3 p = normalize(vLocalPos);
  vec3 N = normalize(vNormal);
  float px = length(fwidth(p));

  // μ = dot(N, viewDir): 원판 중심 1 → 가장자리 0.
  vec3 viewDir = normalize(cameraPosition - vWorldPos);
  float e1 = 1.0 - clamp(dot(N, viewDir), 0.0, 1.0);

  // ── #1412 흑점 — 상수 상한 루프 + 현 거리 판정. spotCount = 0 이면 첫 반복에서 빠진다 ──
  float penMask = 0.0;
  float umbMask = 0.0;
  float actv = 0.0;
  // 네 개씩 묶어 본다 — 하나씩 돌면 흑점이 많은 날 반복만으로 느려진다. 개수 뒤의 빈 칸은 크기 0 이라 아무것도 더하지 않는다.
  for (int i = 0; i < ${SUNSPOT_MAX}; i += 4) {
    if (float(i) >= spotCount) break;
    vec4 s0 = spots[i];
    vec4 s1 = spots[i + 1];
    vec4 s2 = spots[i + 2];
    vec4 s3 = spots[i + 3];
    vec4 w = vec4(s0.w, s1.w, s2.w, s3.w);
    vec4 d2 = 2.0 - 2.0 * vec4(dot(p, s0.xyz), dot(p, s1.xyz), dot(p, s2.xyz), dot(p, s3.xyz));
    // 네 흑점의 활동 영역이 모두 멀면 건너뛴다 (표면의 대부분은 어느 흑점에서도 멀다).
    vec4 ar = w * 3.2 + 0.05;
    vec4 ar2 = ar * ar;
    if (any(lessThan(d2, ${glslFloat(ACTIVITY_REACH * ACTIVITY_REACH)} * ar2))) {
      // 흑점 둘레의 밝은 활동 영역 — 작은 흑점일수록 약하다.
      vec4 a = (exp(-d2 / ar2) - ${glslFloat(ACTIVITY_TAIL)}) * clamp(w * 30.0, 0.35, 1.0);
      actv = max(actv, max(max(a.x, a.y), max(a.z, a.w)));
      // 흑점 자체는 활동 영역보다 훨씬 좁다 — 대부분의 화소는 여기서 끝난다.
      bvec4 near = lessThan(d2, ${glslFloat(SPOT_OUTLINE_REACH * SPOT_OUTLINE_REACH)} * w * w);
      if (any(near)) for (int k = 0; k < 4; k++) {
        if (!near[k]) continue;
        float rP = w[k];
        vec3 c = spots[i + k].xyz;
        vec3 dv = p - c;
        // 접선 기저는 자전축에 고정한다 (t = 동서, b = 남북) — 흑점이 자전축 둘레로 돌면 윤곽도 같이 돈다. 표면 좌표로 흔들면
        // 재생 중에 흑점이 무늬 위를 지나가며 윤곽이 들끓는다. 생성기는 극에 흑점을 만들지 않아 cross 가 0 이 되지 않는다.
        vec3 t = normalize(cross(sunAxis, c));
        vec3 b = cross(c, t);
        vec3 q = vec3(dot(dv, t), dot(dv, b), 0.0);
        // 시드 = 위도. 배열 index 는 정렬로 바뀌어 쓰지 않는다. 쌍극 흑점은 벌어지며 위도가 조금 움직여 윤곽도 천천히 달라진다.
        float seed = dot(c, sunAxis) * 97.0;
        float d = length(dv) * (1.0 + 0.5 * (valueNoise(vec3(q.xy * ${glslFloat(SPOT_OUTLINE_SCALE)}, seed)) - 0.5)
          + 0.27 * (valueNoise(vec3(q.xy * ${glslFloat(SPOT_OUTLINE_SCALE * 2.3)}, seed * 2.3)) - 0.5)
          + 0.35 * (valueNoise(vec3(q.xy * ${glslFloat(SPOT_OUTLINE_FINE_SCALE)}, seed)) - 0.5));
        float rU = rP * ${glslFloat(UMBRA_RADIUS_RATIO)};
        penMask = max(penMask, 1.0 - smoothstep(rP * ${glslFloat(PENUMBRA_EDGE_INNER)}, rP, d));
        umbMask = max(umbMask, 1.0 - smoothstep(rU * ${glslFloat(UMBRA_EDGE_INNER)}, rU, d));
      }
    }
  }
  // 결정 3 — 광과민성 감쇠. 재생이 빨라지면 활동 영역이 먼저, 흑점이 나중에 사라진다.
  penMask *= spotVisibility;
  umbMask *= spotVisibility;
  actv *= activityVisibility;

  // 큰 규모의 noise 두 겹 — 세 성분을 얼룩 · 활동 영역 · 필라멘트가 나눠 쓴다 (따로 계산하면 표면 전체가 그만큼 느려진다).
  vec3 broadA = valueNoise3(p * 5.0);
  vec3 broadB = valueNoise3(p * 11.5);
  // 그물의 좌표를 비트는 noise 두 겹 — 활동 영역의 너덜너덜한 가장자리도 이것을 쓴다.
  vec3 warpA = valueNoise3(p * 9.0);
  vec3 warpB = valueNoise3(p * 48.0);

  // ── 활동 영역 — 흑점 둘레 + 중위도 띠의 불규칙한 조각 ──
  float lat = abs(dot(p, sunAxis));
  float belt = smoothstep(0.02, 0.2, lat) * (1.0 - smoothstep(0.45, 0.7, lat));
  // 조건문으로 감싸지 않는다 — 감싸면 밝아질 자리가 아닌 화소를 건너뛰어도 전체가 더 느리다 (실측 5.4 → 8.2 ms, Apple GPU · Metal).
  vec3 aq = p + 0.22 * (0.65 * broadA + 0.35 * broadB);
  float coarse = 0.65 * valueNoise(aq * 3.4 + 5.0) + 0.35 * valueNoise(aq * 7.8 + 11.5);
  float ragged = 0.5 * (warpA.y + warpB.y);
  actv *= smoothstep(0.15, 0.6, 0.35 + actv + 0.9 * ragged);
  actv = max(actv, belt * smoothstep(0.60, 0.80, coarse + 0.30 * ragged) * 0.85);

  // ── 그물 무늬 — 비튼 좌표의 능선 두 겹과 결. 화면에서 너무 작은 겹은 평균값으로 바꾼다 ──
  vec3 wq = p + 0.05 * warpA;
  vec3 nq = wq + 0.016 * warpB;
  float dCoarse = detail(${glslFloat(NET_COARSE)}, px);
  float dFine = detail(${glslFloat(NET_FINE)}, px);
  float dGrain = detail(${glslFloat(NET_GRAIN)}, px);
  float net = 0.38 * mix(${RIDGE_MEAN}, pow(ridge(nq * ${glslFloat(NET_COARSE)}), 1.6), dCoarse);
  net += 0.34 * (dFine > 0.0 ? mix(${RIDGE_MEAN}, pow(ridge(nq * ${glslFloat(NET_FINE)}), 1.6), dFine) : ${RIDGE_MEAN});
  float grain = dGrain > 0.0 ? mix(0.5, valueNoise(nq * ${glslFloat(NET_GRAIN)}), dGrain) : 0.5;
  net += 0.28 * grain;
  float dSpeck = detail(${glslFloat(NET_SPECK)}, px);
  float fine = 0.6 * (grain - 0.5);
  if (dSpeck > 0.0) fine += 0.4 * dSpeck * (valueNoise(wq * ${glslFloat(NET_SPECK)}) - 0.5);

  float h = 0.36 + 0.42 * (0.65 * broadA.y + 0.35 * broadB.y) + 0.36 * (net - 0.45) + 0.20 * fine;
  h += actv * (0.10 + 0.62 * net * net + 0.10 * fine);

  // ── 어두운 필라멘트 — 드문드문 끊긴 긴 능선 ──
  float gate = 0.5 + broadA.z;
  if (gate > 0.40) {
    vec3 fq = wq + 0.16 * valueNoise3(p * 3.0 + 3.3);
    float spine = ridge(fq * 2.6 + 9.0);
    // 아래 흔들림을 더해도 능선이 될 수 없는 자리는 더 계산하지 않는다 (표면의 대부분).
    if (spine > 0.85) {
      gate += 0.25 * (valueNoise(p * 38.0) - 0.5);
      float filament = smoothstep(0.90, 0.99, spine + 0.10 * (valueNoise(p * 60.0) - 0.5)) * smoothstep(0.52, 0.72, gate);
      h *= 1.0 - 0.45 * filament * (1.0 - actv);
    }
  }

  // 가장자리는 어두워지다가 맨 끝에서 얇게 밝아진다 (채층의 밝은 테두리).
  h *= mix(1.0, 0.80, smoothstep(0.35, 0.9, e1));
  h += 0.13 * smoothstep(0.78, 1.0, e1);
  h *= mix(1.0, ${glslFloat(UMBRA_HEIGHT_FACTOR)}, umbMask) * mix(1.0, ${glslFloat(PENUMBRA_HEIGHT_FACTOR)}, penMask);

  vec3 col = mix(${glslVec3(SUN_RAMP_RGB[0])}, ${glslVec3(SUN_RAMP_RGB[1])}, smoothstep(${glslFloat(SUN_RAMP_EDGES[0][0])}, ${glslFloat(SUN_RAMP_EDGES[0][1])}, h));
  col = mix(col, ${glslVec3(SUN_RAMP_RGB[2])}, smoothstep(${glslFloat(SUN_RAMP_EDGES[1][0])}, ${glslFloat(SUN_RAMP_EDGES[1][1])}, h));
  col = mix(col, ${glslVec3(SUN_RAMP_RGB[3])}, smoothstep(${glslFloat(SUN_RAMP_EDGES[2][0])}, ${glslFloat(SUN_RAMP_EDGES[2][1])}, h));
  col *= mix(${glslVec3(SUN_CENTER_TINT)}, ${glslVec3(SUN_LIMB_TINT)}, smoothstep(${glslFloat(SUN_LIMB_TINT_RANGE[0])}, ${glslFloat(SUN_LIMB_TINT_RANGE[1])}, e1));
  col *= mix(vec3(1.0), ${glslVec3(UMBRA_TINT)}, umbMask);

  // ── #1428 플레어 (ADR 20261107-1428 결정 4) — 흑점 루프와 같은 상수 상한 루프 · 조기 탈출 ──
  // 2-리본 + 핵. 접선 기저는 흑점과 같은 자전축 기저 (t = 동서, b = 남북). 겹치면 큰 쪽.
  // flareCount = 0 이면 첫 반복에서 빠져 fl = 0 → mix(col, 1, 0) = col (끈 상태 = 플레어 도입 전과 같은 식).
  float fl = 0.0;
  for (int i = 0; i < ${MAX_SUN_FLARES}; i++) {
    if (float(i) >= flareCount) break;
    vec4 flare = flares[i];
    vec3 fc = flare.xyz;
    float rF = flare.w;
    vec3 fdv = p - fc;
    if (length(fdv) < rF) {
      vec3 ft = normalize(cross(sunAxis, fc));
      vec3 fb = cross(fc, ft);
      vec2 q = vec2(dot(fdv, ft), dot(fdv, fb)) / rF;
      float across = (abs(q.x) - ${glslFloat(FLARE_RIBBON_OFFSET)}) / ${glslFloat(FLARE_RIBBON_SIGMA_ACROSS)};
      float along = q.y / ${glslFloat(FLARE_RIBBON_SIGMA_ALONG)};
      float ribbon = exp(-0.5 * (across * across + along * along));
      float coreR = length(q) / ${glslFloat(FLARE_CORE_SIGMA)};
      float core = exp(-0.5 * coreR * coreR);
      float shape = max(ribbon, core) * (1.0 - smoothstep(${glslFloat(FLARE_EDGE_INNER)}, 1.0, length(q)));
      fl = max(fl, shape * flareParams[i].x);
    }
  }
  // 결정 3 — 감쇠 가시도를 세기에 곱한다. 합성은 흑점 · 가장자리 색 뒤 백색 혼합.
  col = mix(col, vec3(1.0), fl * flareVisibility);
  col = clamp(col, 0.0, 1.0);

  gl_FragColor = vec4(col, 1.0);

  // ADR §결정 7 — 본체(StandardMaterial useLogarithmicDepth)와 동일한 로그 depth 공간 기록.
  ${LOG_DEPTH_FRAGMENT_WRITE_GLSL}
}
`;

let shaderRegistered = false;

/** #1412 — `createSunSurfaceMaterial` 이 만든 머티리얼 집합 (planet `isProceduralPlanetMaterial` 동형 — WeakSet 이라 GC 무간섭). */
const sunSurfaceMaterials = new WeakSet<ShaderMaterial>();

/** #1412 — 이 머티리얼이 태양 절차 표면 머티리얼인가 (흑점 uniform 을 받는가). */
export function isSunSurfaceMaterial(material: unknown): material is ShaderMaterial {
  return material instanceof ShaderMaterial && sunSurfaceMaterials.has(material);
}

/**
 * GLSL shader 를 Babylon `Effect.ShadersStore` 에 1회 등록 (ring/starfield/planet 패턴 답습).
 * high/mid variant 가 단일 셰이더 공유 (ShadersStore 1회, 컴파일 1회).
 */
function registerSunShader(): void {
  if (shaderRegistered) return;
  Effect.ShadersStore[`${SHADER_NAME}VertexShader`] = VERTEX_SHADER;
  Effect.ShadersStore[`${SHADER_NAME}FragmentShader`] = FRAGMENT_SHADER;
  shaderRegistered = true;
}

/**
 * 태양 표면 머티리얼 생성 (high · mid 가 공유). 호출부 (`body-mesh-factory.ts`) 는 표면 표시가 켜져 있을 때만 부른다.
 */
export function createSunSurfaceMaterial(scene: Scene, name: string): ShaderMaterial {
  registerSunShader();

  const material = new ShaderMaterial(
    name,
    scene,
    { vertex: SHADER_NAME, fragment: SHADER_NAME },
    {
      attributes: ['position', 'normal'],
      uniforms: [
        'worldViewProjection',
        // #782 옵션 e 규약 — world matrix auto-bind (vNormal world 변환 + vWorldPos).
        'world',
        // Babylon 표준 auto-bind (머리말).
        'cameraPosition',
        'logDepthConstant',
        // #1412 흑점 (ADR 20261025-1412 결정 1 · 3 · 4).
        'spots',
        'spotCount',
        'spotVisibility',
        'activityVisibility',
        'sunAxis',
        // #1428 플레어 (ADR 20261107-1428 결정 4).
        'flares',
        'flareParams',
        'flareCount',
        'flareVisibility',
      ],
    },
  );
  sunSurfaceMaterials.add(material);

  // ADR §결정 7 — 로그 depth 상수 (Babylon logDepth 공식: 2 / log2(maxZ + 1)).
  // maxZ 는 setupArcRotateCamera 가 1e14 로 고정 (ring/planet 과 동일 선례). 카메라 부재
  // (테스트 등) 시 1e14 fallback.
  const maxZ = scene.activeCamera?.maxZ ?? 1e14;
  material.setFloat('logDepthConstant', 2.0 / (Math.log(maxZ + 1.0) / Math.LN2));

  // #1412 — 흑점 없음으로 시작한다 (`spotCount = 0`). 목록은 장면이 시간 위상 (`updateAt`) 에서 쓰고 (`setArray4` 에
  // 장면 버퍼를 다시 묶는다), 가시도는 프레임 위상이 쓴다. 상수 uniform 은 여기서 한 번.
  material.setArray4('spots', new Array<number>(4 * SUNSPOT_MAX).fill(0));
  material.setFloat('spotCount', 0);
  material.setFloat('spotVisibility', 1);
  material.setFloat('activityVisibility', 1);
  material.setVector3(
    'sunAxis',
    new Vector3(SUN_AXIS_SCENE[0], SUN_AXIS_SCENE[1], SUN_AXIS_SCENE[2]),
  );
  // #1428 — 플레어 없음으로 시작한다 (`flareCount = 0`). 목록은 장면이 시간 위상에서, 가시도는 프레임 위상에서 쓴다.
  material.setArray4('flares', new Array<number>(4 * MAX_SUN_FLARES).fill(0));
  material.setArray4('flareParams', new Array<number>(4 * MAX_SUN_FLARES).fill(0));
  material.setFloat('flareCount', 0);
  material.setFloat('flareVisibility', 1);

  return material;
}

// ─────────────────────────────────────────────────────────────────────────────
// #1412 — 기록기 (생성기 + 변환기 → vec4 배열)
// ─────────────────────────────────────────────────────────────────────────────

/** 기록기 scratch — 생성기 출력 (모듈 재사용, 호출당 할당 0). */
const writerSpots = createHeliographicSpots();

/**
 * #1412 기록기 — 장면 시계 jd 의 흑점을 `vec4` 배열 `out` (길이 `4 × SUNSPOT_MAX`) 에 쓰고 개수를 반환한다 (할당 0).
 * `out[4i..4i+2]` = 장면 단위벡터 중심, `out[4i+3]` = `표시 배율 × √(2·10⁻⁶·A(t))` (반영 각반경, 결정 1). 개수 뒤는 0 으로 채운다.
 */
export function writeSunspotUniforms(jd: number, out: number[]): number {
  return writeSunspotUniformsFromSpots(
    writerSpots,
    generateHeliographicSunspots(jd, writerSpots),
    out,
  );
}

/**
 * #1428 — 이미 생성된 흑점 목록 (`spots` 의 앞 `count` 개) 을 `vec4` 배열 `out` 에 쓰고 개수를 반환한다 (할당 0).
 * 장면이 `updateAt` 에서 흑점 목록을 1 회 만들어 흑점 uniform 과 플레어 생성기가 공유한다 (ADR 1428 §교차검증 합의 4).
 * {@link writeSunspotUniforms} 는 이 함수 위의 래퍼다 — 같은 목록이면 출력이 비트 동일하다.
 */
export function writeSunspotUniformsFromSpots(
  spots: Readonly<HeliographicSpots>,
  count: number,
  out: number[],
): number {
  const n = Math.min(count, SUNSPOT_MAX, spots.latDeg.length);
  for (let i = 0; i < n; i++) {
    heliographicToScene(spots.latDeg[i]!, spots.lonDeg[i]!, out, 4 * i);
    out[4 * i + 3] = SUNSPOT_SIZE_EXAGGERATION * spots.radiusRad[i]!;
  }
  for (let k = 4 * n; k < 4 * SUNSPOT_MAX; k++) out[k] = 0;
  return n;
}

/**
 * #1519 — `spots` (`vec4` × `count`) 에서 카메라가 볼 수 있는 것만 `out` 앞쪽에 모아 쓰고 개수를 반환한다 (할당 0, 매 프레임).
 * 셰이더는 화소마다 목록 전체를 돌므로 뒷면 흑점도 시간을 쓴다. 활동 영역이 조금이라도 보이는 흑점은 남긴다 — 그림은 같다.
 *
 * @param view 태양 중심 → 카메라 단위벡터
 * @param radiusOverDistance 태양 반지름 / 카메라 거리. 1 이상 (태양 안) 이면 거르지 않는다
 */
export function collectVisibleSpots(
  spots: readonly number[],
  count: number,
  view: Readonly<{ x: number; y: number; z: number }>,
  radiusOverDistance: number,
  out: number[],
): number {
  const horizon = Math.acos(Math.min(1, radiusOverDistance)) + VISIBLE_SPOT_MARGIN_RAD;
  let n = 0;
  for (let i = 0; i < count; i++) {
    const o = 4 * i;
    const reach = (3.2 * spots[o + 3]! + 0.05) * ACTIVITY_REACH;
    const limit = horizon + 2 * Math.asin(Math.min(1, reach / 2));
    const cosAngle = spots[o]! * view.x + spots[o + 1]! * view.y + spots[o + 2]! * view.z;
    if (radiusOverDistance < 1 && limit < Math.PI && cosAngle < Math.cos(limit)) continue;
    for (let k = 0; k < 4; k++) out[4 * n + k] = spots[o + k]!;
    n++;
  }
  // 셰이더가 네 개씩 읽어 개수 뒤의 칸도 본다 — 지난 프레임의 흑점이 남지 않게 끝까지 비운다.
  for (let k = 4 * n; k < out.length; k++) out[k] = 0;
  return n;
}

/** 플레어 기록기 scratch — 생성기 출력 (모듈 재사용, 호출당 할당 0). */
const writerFlares = createSunFlareList();

/**
 * #1428 플레어 기록기 — 장면 시계 jd 와 그 jd 의 흑점 목록에서 플레어를 `flaresOut` (`vec4` × {@link MAX_SUN_FLARES}: xyz 장면
 * 단위벡터 중심 · w = {@link FLARE_PENUMBRA_SCALE} × 흑점 배율 × 군 최대 성분 각반경) · `paramsOut` (`vec4` × 같은 수: x = 세기 0~1, yzw = 0) 에 쓰고 개수를 반환한다
 * (할당 0). 흑점 생성기는 부르지 않는다 (§교차검증 합의 4). 개수 뒤는 0 으로 채운다.
 */
export function writeSunFlareUniforms(
  jd: number,
  spots: Readonly<HeliographicSpots>,
  spotCount: number,
  flaresOut: number[],
  paramsOut: number[],
): number {
  const n = generateSunFlares(jd, spots, spotCount, writerFlares);
  for (let i = 0; i < n; i++) {
    heliographicToScene(writerFlares.latDeg[i]!, writerFlares.lonDeg[i]!, flaresOut, 4 * i);
    flaresOut[4 * i + 3] =
      FLARE_PENUMBRA_SCALE * SUNSPOT_SIZE_EXAGGERATION * writerFlares.radiusRad[i]!;
    paramsOut[4 * i] = writerFlares.strength[i]!;
    paramsOut[4 * i + 1] = 0;
    paramsOut[4 * i + 2] = 0;
    paramsOut[4 * i + 3] = 0;
  }
  for (let k = 4 * n; k < 4 * MAX_SUN_FLARES; k++) {
    flaresOut[k] = 0;
    paramsOut[k] = 0;
  }
  return n;
}

// ─────────────────────────────────────────────────────────────────────────────
// GLSL 의 순수 JS 미러 (단위 테스트용). 셰이더와 같은 식이어야 한다 — 한쪽을 고치면 다른 쪽도 고친다.
// ─────────────────────────────────────────────────────────────────────────────

/** GLSL `smoothstep` 의 JS 미러 (edge0 < edge1 가정). */
function smoothstepMirror(edge0: number, edge1: number, x: number): number {
  const t = Math.min(Math.max((x - edge0) / (edge1 - edge0), 0), 1);
  return t * t * (3 - 2 * t);
}

/**
 * 밝기 높이 `h` 와 `1 − μ` → 발광색 (흑점 · 플레어 없는 표면, [0,1] clamp).
 */
export function sunColorMirror(h: number, oneMinusMu: number): [number, number, number] {
  const limb = smoothstepMirror(SUN_LIMB_TINT_RANGE[0], SUN_LIMB_TINT_RANGE[1], oneMinusMu);
  return [0, 1, 2].map((ch) => {
    let v: number = SUN_RAMP_RGB[0][ch]!;
    SUN_RAMP_EDGES.forEach(([e0, e1], i) => {
      v += (SUN_RAMP_RGB[i + 1]![ch]! - v) * smoothstepMirror(e0, e1, h);
    });
    v *= SUN_CENTER_TINT[ch]! + (SUN_LIMB_TINT[ch]! - SUN_CENTER_TINT[ch]!) * limb;
    return Math.min(Math.max(v, 0), 1);
  }) as [number, number, number];
}

/**
 * #1428 — 플레어 한 개의 FRAGMENT_SHADER 모양 (`shape`, 세기 · 가시도 곱 전) 의 **순수 JS 미러**.
 * @param qx 동서 성분 / 반경 (`dot(p − c, t) / rF`)
 * @param qy 남북 성분 / 반경 (`dot(p − c, b) / rF`)
 * ⚠️ FRAGMENT_SHADER 와 같은 식이어야 한다 (한쪽 수정 시 양쪽 동기화). 셰이더는 `|p − c| < rF` 밖을 건너뛴다 — 여기서는 0.
 */
export function sunFlareShapeMirror(qx: number, qy: number): number {
  const r = Math.hypot(qx, qy);
  if (!(r < 1)) return 0;
  const across = (Math.abs(qx) - FLARE_RIBBON_OFFSET) / FLARE_RIBBON_SIGMA_ACROSS;
  const along = qy / FLARE_RIBBON_SIGMA_ALONG;
  const ribbon = Math.exp(-0.5 * (across * across + along * along));
  const coreR = r / FLARE_CORE_SIGMA;
  const core = Math.exp(-0.5 * coreR * coreR);
  return Math.max(ribbon, core) * (1 - smoothstepMirror(FLARE_EDGE_INNER, 1, r));
}

// ─────────────────────────────────────────────────────────────────────────────
// 테스트/검증용 re-export (sun-shader.test.ts SSoT 가드 — #69 drift 차단).
// ─────────────────────────────────────────────────────────────────────────────
export {
  // GLSL 소스 (테스트가 switch 부재 / log-depth / world normal 배선 / noise 텍스트 동일성 정적 검증).
  VERTEX_SHADER as SUN_VERTEX_SHADER,
  FRAGMENT_SHADER as SUN_FRAGMENT_SHADER,
};
