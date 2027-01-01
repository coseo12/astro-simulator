/**
 * #1335 — 태양 코로나 렌더 경로 (ADR `docs/decisions/20261014-1335-sun-corona.md` 결정 1~8).
 *
 * 태양 1개 = 메시 1개 (`sun-corona`) · GLSL `ShaderMaterial` 1개 (draw call +1). 메시는 **시선 정렬 고리(annulus)** 다 —
 * 정점 속성 `position` 은 좌표가 아니라 매개변수 `(u, v, 0)` (`u ∈ [0,1]` 둘레 각 · `v ∈ {0, 1}` 안쪽/바깥 테두리) 이고,
 * 정점 셰이더가 매 draw 태양 방향 `s` 에 수직인 평면 (카메라에서 `L = d + ρ_out · R` — 코로나 구 뒷면, 결정 2 · 축 2 (ii))
 * 위에 각반경 `α = asin(R/d)` 의 ρ_in 배 · ρ_out 배로 펼친다. fragment 가 시선 광선과 `s` 의 각도에서
 * `ρ = acos(clamp(r·s, −1, 1)) / α` 를 **fragment 마다** 계산해 `ρ < ρ_in` · `ρ > ρ_out` 을 버린다 (§교차검증 합의 1 — clamp).
 * 고리의 래스터 영역은 같은 셰이더 quad 의 진부분집합이다 (§교차검증 합의 3). `ρ_in` 이 1 보다 작은 이유는 {@link CORONA_INNER_RHO}.
 *
 * ## 기준계 계약 (결정 2)
 *
 * 코로나는 **「태양 mesh 가 이 draw 에 쓴 위치」 와 「같은 기록 스케일」** 만 읽는다. draw 직전 `mesh.onBeforeRenderObservable` 에서
 *  - 중심 = 태양 host mesh.position
 *  - 반경 `R = body.radius × bodyScale('sun') × bodyFrame.scale` (`bodyFrame` = ADR 1319 결정 2 의 `recordBodyFrame` 기록값)
 *
 * `floatingOrigin.originOffset` 은 읽지 않는다 (`#380` 가드 C 순서상 draw 시점 값은 다음 프레임 origin — `belt-particles.ts`
 * · `comet-tail.ts` 머리말과 같은 함정). 시간 위상(`updateAt`) 에는 아무것도 걸지 않는다. `onBindObservable` 이 아니라
 * `onBeforeRenderObservable` 인 이유도 `belt-particles.ts` 머리말과 같다 (bind 뒤 알림 → 다음 draw 반영).
 *
 * 줄무늬 방향 `e` (시선의 `s` 수직 성분 단위벡터) 는 세계 좌표 방향이라 origin 이동 · 균일 스케일에 불변이다 — 카메라가 태양
 * 주위를 돌면 다른 단면이 보인다 (화면에 붙은 무늬가 아니다).
 *
 * ## 가시성 축은 둘이다 — LOD 추종 (`isVisible`) 과 표시 토글 (`setEnabled`)
 *
 * LOD 추종은 프레임 위상 (`runFramePass` 의 LOD 적용부) 이 `corona.isVisible = sunHigh.isVisible || sunMid?.isVisible === true` 로 쓴다.
 * ⚠️ 이 모듈의 `onBeforeRenderObservable` 안에서 `isVisible` 을 쓰지 않는다 — Babylon 9.19 는 `isVisible` 이 거짓인 메시를 active mesh 에서 빼고
 * `onBeforeRenderObservable` 을 그 메시의 `Mesh.render` 안에서만 알리므로, 한 번 끄면 다시 켤 기회가 사라진다 (ADR 20261010-1329 교차검증 수용 1).
 * 표시 토글은 `mesh.setEnabled` 이고 다시 켜는 주체는 명령이다. 두 플래그를 하나로 합치지 않는다.
 *
 * ## 시간 불변 (결정 7)
 *
 * 셰이더에 시간 · jd uniform 이 없다 — 같은 카메라 = 같은 픽셀. 플레어 · 흐름은 범위 밖 (ADR 재검토 트리거 4).
 *
 * ## 이 모듈이 하지 않는 것
 *
 * 렌더러 종류를 모른다 — 소프트웨어 렌더 게이트 · `?corona=force` 는 web 책임 (결정 5). switch 금지 (WGSL 변환 — if-else 만).
 */
import {
  Constants,
  Effect,
  Mesh,
  ShaderMaterial,
  Vector3,
  VertexData,
  type Scene,
} from '@babylonjs/core';
import type { BodyReferenceFrame } from './belt-particles.js';
import { LOG_DEPTH_FRAGMENT_WRITE_GLSL } from './log-depth.js';
import { SUN_NOISE_GLSL } from './sun-noise.js';

// ─── rendering-only 상수 (ADR 결정 3 · 사용자 결정 Q1~Q4 — 최종값은 D-T2 육안) ─────────────────────────────

/** 코로나 바깥 반경 / disk 반경 (사용자 결정 Q2 — 금성 궤도 3.09~3.13 R 밖). */
export const CORONA_OUTER_RHO = 3;
/**
 * 고리 둘레 분절 수 (POC 값). 안쪽 테두리 (`CORONA_INNER_RHO`) 도 다각형이라 현이 살짝 더 안으로 들어가고, 그 안쪽은
 * fragment 의 `ρ < RHO_IN` 판정이 버린다 (결정 1).
 */
export const CORONA_SEGMENTS = 96;
/**
 * 펼침 각도 상한 (rad) — `tan` 발산만 막는다 (결정 1). 계약 (§교차검증 이견 2): **화면 대각 반시야각보다 크고 `π/2` 보다 작다**.
 * 기본 fov 0.8 rad · 1280×800 의 대각 반시야각 `atan(tan(0.4) · √(1 + 1.6²)) ≈ 38.6°` (계산값). 이보다 작으면 카메라가
 * 코로나 구 안에 있을 때 화면 안에 코로나의 각진 바깥 끝이 보인다. 80° 는 종횡비 약 13 까지의 화면 대각을 덮는다 (계산값).
 */
export const CORONA_ANGLE_CAP_RAD = (80 * Math.PI) / 180;
/**
 * 각도 상한 페이드 폭 (rad) — 시선–태양 각 θ 가 `상한 − 폭` 에서 상한까지 가는 동안 기여를 smoothstep 으로 1 → 0 으로 줄인다
 * (ADR Amendment 1 — D-T2 사용자 결정). 없으면 카메라가 코로나 구 안 (`3α > 상한`, d/R ≲ 2.2) 에 있을 때 상한에서 가산량이
 * 계단으로 끊긴다 — 수성 근일점 포커스 실측 79° → 80° 구간 평균 `7.3 ~ 18.4 / 255` → `≈ 0.05` (PR #1337 qa · developer 실측).
 * 계약: 페이드 시작각 (`상한 − 폭`) 은 화면 대각 반시야각 (38.6°) 보다 크다 — 카메라가 태양을 보는 화면에서는 페이드가 걸리지 않는다.
 */
export const CORONA_ANGLE_CAP_FADE_RAD = (20 * Math.PI) / 180;

/**
 * 빛무리 세 겹 `(색, 세기, 감쇠 거리 [R])` — `세기 · exp(−(ρ − 1) / 거리)` (승인 시안 「가 · 금빛」, ADR 20270102-1519).
 * 가장자리의 금빛이 안쪽 겹에서 바깥 겹으로 옅어진다. 관측 밝기 법칙이 아니라 **표시 색**이다.
 */
export const CORONA_GLOW_LAYERS: ReadonlyArray<{
  rgb: readonly [number, number, number];
  strength: number;
  falloffR: number;
}> = [
  { rgb: [1.0, 0.54, 0.16], strength: 0.48, falloffR: 0.05 },
  { rgb: [1.0, 0.6, 0.24], strength: 0.34, falloffR: 0.19 },
  { rgb: [1.0, 0.76, 0.48], strength: 0.17, falloffR: 0.62 },
];
/** 가장자리의 짧은 불꽃 결 (스피큘) — 방향마다 길이가 다르다 (0.006~0.028 R). */
export const CORONA_SPICULE_RGB: readonly [number, number, number] = [1.0, 0.56, 0.14];
export const CORONA_SPICULE_STRENGTH = 0.45;
/**
 * 고리가 시작하는 안쪽 반경 비율. 태양 구가 다각형이라 윤곽이 완전한 원보다 살짝 안쪽에 있다 — 1 에서 시작하면 그 틈이
 * 어두운 테두리로 보인다. 코로나는 태양 뒤에 그려지므로 안쪽으로 들어간 만큼은 태양이 가린다.
 */
export const CORONA_INNER_RHO = 0.95;

/** 메시 이름 (verify-fps-baseline `requiredMeshes` · 진단이 이 이름으로 찾는다). */
export const SUN_CORONA_MESH_NAME = 'sun-corona';
const SHADER_NAME = 'sunCorona';

type Vec3 = readonly [number, number, number];

const glslFloat = (n: number): string => n.toFixed(6);
const glslVec3 = (v: Vec3): string => `vec3(${v.map(glslFloat).join(', ')})`;
const glslLayer = (i: number): string => {
  const { rgb, strength, falloffR } = CORONA_GLOW_LAYERS[i]!;
  return `${glslVec3(rgb)} * (${glslFloat(strength)} * exp(-x / ${glslFloat(falloffR)}))`;
};

/**
 * 정점 셰이더. `position = (u, v, 0)`. 모든 길이는 scene unit · 세계 좌표 (mesh 변환 미사용 — `viewProjection` 만 쓴다).
 */
export const SUN_CORONA_VERTEX_SHADER = /* glsl */ `
precision highp float;

attribute vec3 position;

uniform mat4 viewProjection;
uniform vec3 cameraPosition;
uniform vec3 uSunCenter;
uniform float uSunRadius;

varying vec3 vWorldPos;
varying float vFragmentDepth;

const float RHO_IN = ${glslFloat(CORONA_INNER_RHO)};
const float RHO_OUT = ${glslFloat(CORONA_OUTER_RHO)};
const float ANGLE_CAP = ${glslFloat(CORONA_ANGLE_CAP_RAD)};
const float TWO_PI = 6.283185307;

void main(void) {
  vec3 toSun = uSunCenter - cameraPosition;
  float d = length(toSun);
  vec3 s = d > 0.0 ? toSun / d : vec3(0.0, 0.0, 1.0);
  // 각반경 α — 카메라가 태양 안 (d <= R) 이면 π/2 로 포화 (NaN 방지 — DoD D7).
  float alpha = asin(min(uSunRadius / max(d, 1e-30), 1.0));
  // s 에 수직인 기저 — s 와 평행하지 않은 보조축의 외적 (POC 와 같은 분기).
  vec3 aux = abs(s.z) < 0.9 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
  vec3 b1 = normalize(cross(s, aux));
  vec3 b2 = cross(s, b1);
  float rho = position.y > 0.5 ? RHO_OUT : RHO_IN;
  // 각도 상한 — tan 발산만 막는다 (화면 대각 반시야각보다 크다 — 상수 주석).
  float theta = min(rho * alpha, ANGLE_CAP);
  // 결정 2 · 축 2 (ii) — 코로나 구 뒷면 거리의 평면.
  float planeDist = d + RHO_OUT * uSunRadius;
  float phi = position.x * TWO_PI;
  vec3 radial = b1 * cos(phi) + b2 * sin(phi);
  vec3 p = cameraPosition + s * planeDist + radial * (planeDist * tan(theta));
  vWorldPos = p;
  vec4 clip = viewProjection * vec4(p, 1.0);
  gl_Position = clip;
  vFragmentDepth = 1.0 + clip.w;
}
`;

/**
 * fragment — ALPHA_ADD. 출력 rgb 는 가산량 그 자체 (알파 1).
 * `ρ` 는 정점 보간이 아니라 fragment 마다 계산한다 (`tan` 때문에 보간 ρ 는 비선형).
 */
export const SUN_CORONA_FRAGMENT_SHADER = /* glsl */ `
precision highp float;

varying vec3 vWorldPos;
varying float vFragmentDepth;

uniform vec3 cameraPosition;
uniform vec3 uSunCenter;
uniform float uSunRadius;
uniform float logDepthConstant;

const float RHO_IN = ${glslFloat(CORONA_INNER_RHO)};
const float RHO_OUT = ${glslFloat(CORONA_OUTER_RHO)};
const float ANGLE_CAP = ${glslFloat(CORONA_ANGLE_CAP_RAD)};
const float ANGLE_CAP_FADE = ${glslFloat(CORONA_ANGLE_CAP_FADE_RAD)};

${SUN_NOISE_GLSL}
void main(void) {
  vec3 r = normalize(vWorldPos - cameraPosition);
  vec3 toSun = uSunCenter - cameraPosition;
  float d = length(toSun);
  vec3 s = d > 0.0 ? toSun / d : vec3(0.0, 0.0, 1.0);
  float alpha = asin(min(uSunRadius / max(d, 1e-30), 1.0));
  float cosAngle = dot(r, s);
  // §교차검증 합의 1 — acos 정의역 clamp.
  float theta = acos(clamp(cosAngle, -1.0, 1.0));
  float rho = theta / max(alpha, 1e-30);
  if (rho < RHO_IN || rho > RHO_OUT) {
    discard;
  }
  // 줄무늬 방향 — 시선의 s 수직 성분 (세계 좌표 방향). ρ > 0 이라 r != s (퇴화 없음).
  vec3 e = normalize(r - s * cosAngle);

  float x = max(rho, 1.0) - 1.0;
  float t = x / (RHO_OUT - 1.0);
  // 옅은 빛줄기 — 방향에 따라 밝기가 다르고 멀어질수록 살짝 휜다.
  vec3 bend = e + 0.10 * x * valueNoise3(e * 5.0);
  float rays = 0.55 + 0.9 * (0.6 * valueNoise(bend * 3.2 + vec3(0.0, 0.0, x * 0.4)) + 0.4 * valueNoise(bend * 9.0 + vec3(x * 0.8, 0.0, 0.0)));
  // 불꽃 결은 가장자리 바로 바깥에만 있다 — x = 0.25 에서 이미 1/7000 이하라 그 바깥은 계산하지 않는다.
  float spicule = 0.0;
  if (x < 0.25) spicule = exp(-x / (0.006 + 0.010 * valueNoise(e * 90.0) + 0.012 * valueNoise(e * 23.0)));
  // 각도 상한 페이드 (ADR Amendment 1) — 상한에서 기여 0 이라 펼침 다각형의 바깥 끝이 계단으로 보이지 않는다.
  float capFade = 1.0 - smoothstep(ANGLE_CAP - ANGLE_CAP_FADE, ANGLE_CAP, theta);
  vec3 col = ${glslVec3(CORONA_SPICULE_RGB)} * (${glslFloat(CORONA_SPICULE_STRENGTH)} * spicule)
    + ${glslLayer(0)}
    + ${glslLayer(1)} * (0.75 + 0.5 * rays)
    + ${glslLayer(2)} * rays;
  col *= (1.0 - t) * (1.0 - t) * capFade;
  // 8비트 계조의 띠를 없애는 미세한 흩뿌림. 빛이 거의 없는 곳에서는 더하지 않는다.
  col = max(col + (hash13(vec3(gl_FragCoord.xy, 1.0)) - 0.5) / 255.0 * min(col.r * 255.0, 1.0), vec3(0.0));

  gl_FragColor = vec4(col, 1.0);
  ${LOG_DEPTH_FRAGMENT_WRITE_GLSL}
}
`;

let coronaShaderRegistered = false;
function registerCoronaShader(): void {
  if (coronaShaderRegistered) return;
  Effect.ShadersStore[`${SHADER_NAME}VertexShader`] = SUN_CORONA_VERTEX_SHADER;
  Effect.ShadersStore[`${SHADER_NAME}FragmentShader`] = SUN_CORONA_FRAGMENT_SHADER;
  coronaShaderRegistered = true;
}

// ─── 순수 함수 · JS 미러 (단위 테스트 SSoT — 셰이더 식과 같은 식) ─────────────────────────────────────────

/**
 * 빛무리 세 겹의 합 미러 (빛줄기 배율 1 · 스피큘 제외) — `ρ ∉ [안쪽, 바깥]` 은 0 (fragment `discard` 와 같은 경계).
 */
export function coronaGlowMirror(rho: number): [number, number, number] {
  if (!(rho >= CORONA_INNER_RHO) || rho > CORONA_OUTER_RHO) return [0, 0, 0];
  const x = Math.max(rho, 1) - 1;
  const t = x / (CORONA_OUTER_RHO - 1);
  return [0, 1, 2].map(
    (ch) =>
      CORONA_GLOW_LAYERS.reduce(
        (sum, l) => sum + l.rgb[ch]! * l.strength * Math.exp(-x / l.falloffR),
        0,
      ) *
      (1 - t) *
      (1 - t),
  ) as [number, number, number];
}

/** 각도 상한 페이드 미러 — `1 − smoothstep(상한 − 폭, 상한, θ)` (θ = 시선–태양 각, rad). */
export function coronaAngleCapFadeMirror(theta: number): number {
  const edge0 = CORONA_ANGLE_CAP_RAD - CORONA_ANGLE_CAP_FADE_RAD;
  const x = Math.min(Math.max((theta - edge0) / CORONA_ANGLE_CAP_FADE_RAD, 0), 1);
  return 1 - x * x * (3 - 2 * x);
}

/** 각반경 `α = asin(min(R/d, 1))` (d ≤ 0 이면 π/2 — 셰이더의 `max(d, 1e-30)` 와 같은 포화). */
export function coronaAngularRadius(distance: number, radius: number): number {
  if (!(distance > 0)) return Math.PI / 2;
  return Math.asin(Math.min(radius / distance, 1));
}

/**
 * 고리 테두리의 펼침 반경 (평면 위 세계 길이) — `L · tan(min(ρ·α, 각도 상한))`, `L = d + ρ_out · R`.
 * 정점 셰이더와 같은 식 (D7 — `lowerRadiusLimit` 근접에서도 유한).
 */
export function coronaSpreadRadius(distance: number, radius: number, rho: number): number {
  const alpha = coronaAngularRadius(distance, radius);
  const theta = Math.min(rho * alpha, CORONA_ANGLE_CAP_RAD);
  return (distance + CORONA_OUTER_RHO * radius) * Math.tan(theta);
}

/** draw 1회분 코로나 기준계 — 결정 2. */
export interface SunCoronaFrame {
  /** 태양 중심 (scene unit) = 태양 host mesh.position. */
  center: [number, number, number];
  /** 태양 시각 반경 (scene unit) = 반경(m, bodyScale 포함) × `bodyFrame.scale`. */
  radius: number;
}

/** 순수 함수 — 위치 1개 · 스케일 1개 · 상수 1개. */
export function sunCoronaFrame(sun: Vec3, radiusMeters: number, scale: number): SunCoronaFrame {
  return { center: [sun[0], sun[1], sun[2]], radius: radiusMeters * scale };
}

/** 메시 구조 — 둘레 `(분절 + 1)` × 테두리 2 정점 (이음매는 u = 0 · 1 두 열로 닫는다). */
export interface SunCoronaGeometry {
  positions: Float32Array;
  indices: Uint32Array;
}

/** 정점 매개변수 버퍼 (Babylon 비의존 — 단위 테스트가 구조를 직접 본다). */
export function buildSunCoronaGeometry(segments = CORONA_SEGMENTS): SunCoronaGeometry {
  const positions = new Float32Array((segments + 1) * 2 * 3);
  const indices: number[] = [];
  for (let i = 0; i <= segments; i += 1) {
    const u = i / segments;
    const base = i * 2 * 3;
    // (u, v=0) 안쪽 · (u, v=1) 바깥.
    positions[base] = u;
    positions[base + 1] = 0;
    positions[base + 2] = 0;
    positions[base + 3] = u;
    positions[base + 4] = 1;
    positions[base + 5] = 0;
  }
  for (let i = 0; i < segments; i += 1) {
    const a = i * 2;
    indices.push(a, a + 1, a + 3, a, a + 3, a + 2);
  }
  return { positions, indices: Uint32Array.from(indices) };
}

// ─── 메시 ──────────────────────────────────────────────────────────────────────────────────────────

export interface SunCoronaOptions {
  /** 태양 host mesh (high variant — position anchor). */
  sunMesh: Mesh;
  /** 태양 반경 (m) × bodyScale('sun') — 기록 스케일을 곱하면 sun high mesh 세계 반경이 된다 (DoD D4). */
  radiusMeters: number;
  /** body mesh 가 쓴 기준계 스냅샷 제공자 — draw 직전마다 호출 (캐시 금지). `scale` 만 쓴다. */
  frameProvider: () => BodyReferenceFrame;
}

/** 마지막 draw 직전에 material 에 실은 값 (진단 · 단위 테스트용 읽기 전용 사본). */
export interface SunCoronaUniforms extends SunCoronaFrame {
  /** 기준계 스케일 (scene unit / m). */
  scale: number;
  logDepthConstant: number;
}

export interface SunCoronaHandles {
  mesh: Mesh;
  material: ShaderMaterial;
  /** LOD 추종 대상 (태양 high mesh) — 프레임 위상이 이 mesh 의 가시성을 따라 `mesh.isVisible` 을 쓴다. */
  sunMesh: Mesh;
  /** draw 직전 uniform 적용 (렌더 경로가 자동 호출). 단위 테스트가 NullEngine 에서 같은 경로를 태우는 데 쓴다. */
  applyFrameUniforms: () => void;
  /** 마지막 `applyFrameUniforms` 가 실은 값. 한 번도 안 불렸으면 null. */
  readFrameUniforms: () => SunCoronaUniforms | null;
  dispose: () => void;
}

/** 태양 코로나 메시 생성 (태양 1개). */
export function createSunCorona(scene: Scene, options: SunCoronaOptions): SunCoronaHandles {
  const { sunMesh, radiusMeters, frameProvider } = options;
  const { positions, indices } = buildSunCoronaGeometry();

  const mesh = new Mesh(SUN_CORONA_MESH_NAME, scene);
  const vertexData = new VertexData();
  vertexData.positions = positions;
  vertexData.indices = indices;
  vertexData.applyToMesh(mesh, false);
  // 정점 셰이더가 위치를 정하므로 매개변수 기반 bounding 은 무의미 — 컬링 대상에서 뺀다.
  mesh.alwaysSelectAsActiveMesh = true;
  // 클릭 선택 (`body-picking`) 에 끼지 않는다 (결정 1).
  mesh.isPickable = false;
  // 반투명 중 가장 먼저 — 뒤이은 반투명 (고리 · 구름 · LOD 교차 페이드) 이 그 위에 합성된다 (결정 1).
  mesh.alphaIndex = 0;

  registerCoronaShader();
  const material = new ShaderMaterial(
    `${SUN_CORONA_MESH_NAME}-mat`,
    scene,
    { vertex: SHADER_NAME, fragment: SHADER_NAME },
    {
      attributes: ['position'],
      uniforms: [
        'viewProjection',
        // Babylon 표준 auto-bind — bind 단계에서 scene.activeCamera.globalPosition (sun 셰이더 선례).
        'cameraPosition',
        'uSunCenter',
        'uSunRadius',
        'logDepthConstant',
      ],
      needAlphaBlending: true,
    },
  );
  material.alphaMode = Constants.ALPHA_ADD;
  material.disableDepthWrite = true;
  // 고리 감김 방향은 시선에 따라 뒤집힌다 — 컬링을 끈다.
  material.backFaceCulling = false;
  mesh.material = material;

  const tmpCenter = new Vector3();
  let lastUniforms: SunCoronaUniforms | null = null;
  // ⚠️ 여기서 `mesh.isVisible` 을 쓰지 않는다 (머리말 — 가시성 축은 프레임 위상 소유).
  const applyFrameUniforms = (): void => {
    const s = sunMesh.position;
    const { scale } = frameProvider();
    const frame = sunCoronaFrame([s.x, s.y, s.z], radiusMeters, scale);
    const maxZ = scene.activeCamera?.maxZ ?? 1e14;
    const logDepthConstant = 2.0 / (Math.log(maxZ + 1.0) / Math.LN2);
    tmpCenter.set(frame.center[0], frame.center[1], frame.center[2]);
    material.setVector3('uSunCenter', tmpCenter);
    material.setFloat('uSunRadius', frame.radius);
    material.setFloat('logDepthConstant', logDepthConstant);
    lastUniforms = { ...frame, scale, logDepthConstant };
  };
  applyFrameUniforms();
  mesh.onBeforeRenderObservable.add(applyFrameUniforms);

  return {
    mesh,
    material,
    sunMesh,
    applyFrameUniforms,
    readFrameUniforms: () => lastUniforms,
    dispose: () => {
      mesh.onBeforeRenderObservable.clear();
      material.dispose();
      mesh.dispose();
    },
  };
}
