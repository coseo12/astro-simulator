import {
  Color3,
  Color4,
  HemisphericLight,
  MeshBuilder,
  PointLight,
  Quaternion,
  TransformNode,
  Vector3,
  type Mesh,
  type Scene,
  type StandardMaterial,
} from '@babylonjs/core';
import { AU, GRAVITATIONAL_CONSTANT, J2000_JD, SOLAR_MASS } from '@astro-simulator/shared';
import { getSolarSystem, type LoadedCelestialBody } from '../ephemeris/solar-system-loader.js';
import type { BootPhaseHook } from '../engine/boot-phase.js';
import { orbitMu } from '../physics/kepler.js';
import { elementsAt, parentRelativePositionAt } from '../physics/orbit-elements-at.js';
import { clockJdToTt } from '../time/delta-t.js';
import { FloatingOrigin } from '../coords/floating-origin.js';
import { axialToScene, fromSceneZ, SCENE_Z_SIGN, toSceneZ } from '../coords/scene-handedness.js';
import type { Vec3Double } from '../coords/vec3.js';
import {
  NBodyEngine,
  buildInitialState,
  type GrMode,
  type IntegratorKind,
} from '../physics/nbody-engine.js';
import { BarnesHutNBodyEngine } from '../physics/barnes-hut-engine.js';
import {
  BARNES_HUT_COST_FACTOR,
  MoonSafeNBodyEngine,
  newtonCostFactor,
  rescaleMoonVelocities,
} from '../physics/moon-safe-engine.js';
import {
  WhatIfExperiment,
  type WhatIfOrbit,
  type ThrowPrediction,
  type ThrowSpec,
  type WhatIfSetup,
} from '../physics/what-if-experiment.js';
import type { ThrownBodyId } from '../physics/thrown-bodies.js';
import { createWhatIfView, type WhatIfViewHandles } from './what-if-view.js';
import { WebGpuNBodyEngine } from '../physics/webgpu-nbody-engine.js';
import { isWebGpuEngine, WebGpuUnavailableError } from '../gpu/index.js';
import { createAsteroidBelt, type AsteroidBeltHandles } from './asteroid-belt.js';
import {
  BELT_COOL_GRAY_RGB,
  BELT_WARM_GRAY_RGB,
  createBeltParticles,
  type BeltParticlesHandles,
  type BodyReferenceFrame,
} from './belt-particles.js';
import {
  ASTEROID_BELT_GROUPS,
  ASTEROID_BELT_MAX_N,
  BELT_DEFAULT_COUNTS,
  KUIPER_BELT_GROUPS,
  beltPlanetsFromSystem,
  generateBeltPopulation,
  scaleAsteroidBeltCounts,
  type BeltCounts,
  type BeltOrbit,
  type BeltPopulation,
} from './belt-population.js';
import { cometOrbitNormal, createCometTail, type CometTailHandles } from './comet-tail.js';
import { createSunCorona, type SunCoronaHandles } from './sun-corona.js';
import {
  isSunSurfaceMaterial,
  writeSunFlareUniforms,
  writeSunspotUniformsFromSpots,
  collectVisibleSpots,
  SUN_ACTIVITY_CYCLES_PER_DAY,
} from './sun-shader.js';
import {
  SUNSPOT_MAX,
  createHeliographicSpots,
  createSunspotVisibilityState,
  generateHeliographicSunspots,
  stepSunspotVisibility,
} from './sunspots.js';
import { FLARE_CYCLES_PER_DAY, MAX_SUN_FLARES } from './sun-flares.js';
import {
  PROMINENCE_CYCLES_PER_DAY,
  createSunProminences,
  type SunProminencesHandles,
} from './sun-prominences.js';
import { createActivityVisibilityState, stepActivityVisibility } from './activity-visibility.js';
import { createRingPlaceholder, type RingPlaceholderHandles } from './ring-placeholder.js';
import { createRingShaderMesh, type RingShaderHandles } from './ring-shader.js';
import { createStarfield, type StarfieldHandles } from './starfield.js';
import { STAR_CATALOG_RADIUS, createStarCatalog, type StarCatalogHandles } from './star-catalog.js';
import { STAR_CATALOG_FILE_NAME, parseStarCatalog, type StarCatalog } from './star-catalog-data.js';
import {
  CONSTELLATIONS_FILE_NAME,
  constellationLabelSceneDirection,
  parseConstellations,
  resolveConstellations,
  type ConstellationEntry,
} from './constellation-data.js';
import { createConstellationLines, type ConstellationLinesHandles } from './constellation-lines.js';
// #1215 — 지구 구름 레이어 (ADR 20260628-756 Amendment 10).
import {
  applyCloudDrift,
  CLOUD_LAYER_BODY_ID,
  CLOUD_SORT_RANK,
  createCloudLayer,
  createHostFamilyTransparentSortCompare,
  HOST_FAMILY_RANK,
  HostFamilyRegistry,
  type CloudLayerHandles,
} from './cloud-layer.js';
import { SCENE_CLEAR_COLOR_RGBA, hexToColor3 } from './color-utils.js';
import {
  isProceduralPlanetMaterial,
  resolveNightLightStrength,
  setEclipseShadowUniforms,
  type PlanetLightingConstants,
} from './procedural-planet-shader.js';
import {
  copyEclipseShadowUniforms,
  lunarEclipseShadowUniforms,
  noEclipseShadowUniforms,
  solarEclipseShadowUniforms,
  type EclipseShadowUniforms,
} from '../events/eclipse-shadow-uniforms.js';
import { eclipseRadiiOf } from '../events/compute-events.js';
// #850 Phase 1 — 아래 4 모듈은 본 파일 테일 (구 2041-2502) 에서 순수 이동한 헬퍼다 (동작 변경 0).
import {
  createBodyMesh,
  createBodyMeshMid,
  createBodyBillboard,
  type SurfaceLightingArgs,
} from './body-mesh-factory.js';
import {
  shouldApplyBillboardAlphaMask,
  getOrCreateBillboardAlphaMask,
  disposeBillboardAlphaMask,
} from './billboard-alpha-mask.js';
import { disposeEarthRegionTexture } from './earth-surface.js';
import { disposeSurfaceMaskTextures } from './surface-mask-texture.js';
import {
  computeMutualLockQuaternion,
  computeRotationState,
  computeSpinQuaternion,
  orbitNormalInScene,
  TIDAL_LOCKS,
  type RotationState,
} from './self-rotation.js';
import { sampleOrbitPoints, isSatelliteOrbit } from './orbit-sampling.js';
import {
  renderScaleForTier,
  initialTier as defaultInitialTier,
  tierFromFocus,
  tierFromCameraDistance,
  computeFloatingOriginForTier,
  type Tier,
} from './tier.js';
import {
  computeTargetRadius,
  rescalePanInertiaForTier,
  rescaleZoomInertiaForTier,
  runTierTransition,
} from './tier-transition.js';
import { R_PHASE_BODY_ALLOWLIST } from './r-phase-allowlist.js';
import { getOrbitVisualScale } from './orbit-visual-scale.js';
import {
  TRAIL_ORBIT_FRACTION,
  createTrailBodySpec,
  createTrailBodySpecs,
  hasSecularRates,
  sampleTrailWorld,
  trailVertexCount,
  type TrailBodySpec,
  type TrailDirection,
} from './trail-sampling.js';
import { createTrailLines, type TrailLinesHandles } from './trail-lines.js';
import { createRulerLine, type RulerLineHandles } from './ruler-line.js';
import { applySatelliteVisibilityGuard } from './satellite-visibility.js';
import {
  isInsideViewport,
  isSphereInsideSphere,
  projectToScreen,
  type ScreenPoint,
} from './body-screen-projection.js';
import {
  GLOW_MARKER_ACTIVATION_PX_DIAMETER,
  GLOW_MARKER_DEFAULT_SATELLITE_RATIO,
  resolveGlowMarker,
  resolveGlowMarkerEmissiveScaleForColor,
  resolveGlowMarkerRestoreEmissiveScale,
} from './glow-marker.js';
import {
  lodFromScreenCoverage,
  screenCoverageRadius,
  type LodLevel,
  type LodOverride,
} from '../render/lod.js';
import type { ArcRotateCamera } from '@babylonjs/core';

// P12-A #298 — Display-Relative Scale Unification 계약 (ADR 20260423, §결정):
//   1. renderScale 은 tier 함수. SCENE_UNIT_PER_METER 하드코딩 금지 (R4 DoD)
//   2. body mesh 본체는 실측 radius × renderScale — scaling 조작으로 왜곡 금지 (원칙 #1, R3 DoD)
//   3. 거리도 동일 renderScale 적용 (원칙 #4) — orbit line / trail 동일 규칙
//   4. Rust engine 반환 좌표는 heliocentric 절대 m — tier 변환은 렌더 레이어 책임 (R6 DoD)
//   5. [Phase B 활성] tier 전환 시 scale 즉시 setAll + camera.radius 300ms ExponentialEase interp,
//      카메라 입력 500ms 잠금 + onAnimationEnd / fallback setTimeout(lockMs) / visibilitychange 이중·삼중 안전장치
//      (apparent size 불변: radius_old / oldScale == radius_new / newScale, tier-transition.ts)
//   6. Floating Origin: Phase A 는 기존 P11-A 배선 유지 (Phase C 에서 simplify, Q10)
// 위 계약 위배 변경은 즉시 버그로 간주 (CLAUDE.md "주석 계약 vs 구현 drift" 교훈)

/**
 * Floating Origin safety net threshold (P11-A #288, ADR §4).
 *
 * 1 AU (1.496e11 m) — focus body origin shift (primary) 가 이미 focus 전환마다 origin 재배치를 처리하므로
 * safety net 은 free-fly 탐색 중 카메라가 1 AU 이상 이동한 경우만 발동한다.
 * threshold 를 낮추면 빈번한 shift 로 log-depth 재계산 오버헤드 증가 가능.
 */
const FLOATING_ORIGIN_THRESHOLD_METERS = AU;

/**
 * #1319 PR2 — 띠 입자 분포 seed (`generateBeltPopulation`) · 소행성대 메시 밝기 seed.
 * 구 균일 분포의 기본 seed(42, `asteroid-belt.ts`) 와 같은 값을 승계한다.
 */
const BELT_POPULATION_SEED = 42;
/** 카이퍼 메시 밝기 난수 seed 오프셋 — 소행성대 메시(`seed + 1` 내부 오프셋) 와 스트림을 가른다. */
const KUIPER_BRIGHTNESS_SEED_OFFSET = 2;
/**
 * #1354 결정 V1 — 율 보유 천체 궤도선 정점 갱신 문턱 (Ω 또는 ϖ 변화) [rad]. 달 기준 ϖ `0.111°/일` 이라 `4.49` 일마다
 * 갱신한다. 실측 (1900 ~ 2100 · 문턱 직전까지 지연): 선 ↔ 달 평균 위치 최대 거리 — 매 프레임 갱신 `516` km · `0.5°`
 * `672` km · `1°` `881` km · `2°` `1,320` km. `672` km × 위성 배율 30 = 달 메시 반경의 `1.45 %`. 장면 동작은
 * `solar-system-scene-lunar-orbit-line.test.ts` 가 단언한다.
 *
 * #1406 — 8행성도 율 보유지만 `|Ω̇|` · `|ϖ̇|` 최대가 화성 ϖ `0.444°/세기` 라, 1900 ~ 2100 을 **한 방향으로 한 번 끌 때**
 * 행성 궤도선 갱신은 최대 1회다 (2세기 변화 `≤ 0.89°` < 문턱 2배. 왕복하면 방향마다 1회씩 최대 2회). a · e · I 율은 이
 * 판정에 들어가지 않고 다음 Ω · ϖ 갱신 때 함께 반영된다 (ADR 1406 결정 C).
 */
export const PRECESSING_ORBIT_LINE_THRESHOLD_RAD = (0.5 * Math.PI) / 180;

/**
 * #1360 결정 G4 — 절차 셰이더 `uSunDirection` 기준점을 메시 (화면) 위치 대신 물리 위치로 두는 천체. 달 전용이다 — 달의 화면
 * 위치는 지구로부터 실제 거리 × 위성 배율 (`orbit-visual-scale.ts`) 에 있어, 메시 기준이면 위상각이 최대 `4.576°` 어긋난다
 * (ADR `20261018-1360-moon-phase-eclipse-shadows.md` §1-B — 2년 스윕).
 */
export const PHYSICAL_PHASE_BODY_IDS: ReadonlySet<string> = new Set(['moon']);

/**
 * #1360 PR2 결정 R2 — 월식 그림자를 받는 천체 (그 모체의 그림자 · 체인 뿌리의 빛). 달 전용이다 — 다른 위성 식은 비-범위
 * (ADR §비-범위). 그 밖의 절차 머티리얼은 `uEclMode = 0` 고정 (머티리얼 생성 기본값). 일식은 이 천체의 **모체** (지구) 가
 * 받는다 (PR3 — 표면 high · mid + 구름).
 */
export const LUNAR_ECLIPSE_SHADOW_BODY_ID = 'moon';
/** 강조색(`BELT_HILDA_ACCENT_RGB`) 으로 구분하는 그룹 — 힐다 3:2 공명군. 시각 구분 전용 (PR #1324 사용자 결정). */
const BELT_ACCENT_GROUP = 'hilda';

/**
 * P11-A #288 — dev-only assert gate.
 *
 * `process` 는 브라우저 번들 runtime 에 존재하지 않을 수 있다 (#715 부터 `@types/node` 로
 * 타입은 있으나 — core 는 브라우저 타겟이라 런타임 부재 가능). 따라서 `globalThis.process?.env?.NODE_ENV`
 * 를 안전하게 읽고, Next.js webpack 이 빌드 시점에 `NODE_ENV` 를 리터럴 치환 → prod bundle 에선
 * 이 함수가 `false` 를 반환해 하위 assert 블록이 DCE 된다.
 */
function floatingOriginAssertEnabled(): boolean {
  const g = globalThis as { process?: { env?: { NODE_ENV?: string } } };
  const env = g.process?.env?.NODE_ENV;
  return env !== 'production';
}

/**
 * 시각 스케일 — P12-A (#298) 부터 tier 기반 단일 동적 스케일 모드.
 *
 * 메쉬는 실측 반경 × `renderScaleForTier(tier)` 로 고정 크기 생성. `mesh.scaling = 1` 유지
 * (kind 차등 과거 MAX_VISUAL_SCALE_* 폐기, 원칙 #1 상대 비율 실측 고정).
 *
 * Tier 전환 시 orbit line / mesh 직경은 `updateAt` 루프에서 renderScale 재적용으로 일관성 유지.
 * Phase A 는 즉시 점프 flicker 허용 (Phase B 애니메이션 도입 예정).
 */

/**
 * Ambient 라이팅 가시성 floor — 회귀 #372 fix (R3 venus 동봉, ambient 약점은 R2 머지부터 잠재).
 *
 * sun.disableLighting=true 라 sun 자체에는 영향이 없고, 행성 mesh sun-반대측의 평균 luminance
 * 만 인상하여 그림자측 윤곽이 사라지지 않게 한다. 0.3 / (0.15, 0.15, 0.18) 은 architect 가
 * debug 패치로 검증한 박제값 (1280×720 ?gpu=a 기준 sun 점유율 +0.07%p, 행성 그림자측 인지 가능).
 *
 * 가드 테스트(`solar-system-scene.test.ts`) 가 회귀 임계 (intensity ≥ 0.25, groundColor 비-검정)
 * 를 검증하므로 본 상수를 임의 하향 조정하면 단위 테스트가 실패한다.
 *
 * 근거: docs/decisions/20260429-r3-venus-visualization.md (회귀 #372 amendment),
 *       volt #77 (headless false positive — tier-c 자동 진입으로 자동화 가드 통과)
 */
export const AMBIENT_INTENSITY = 0.3;
export const AMBIENT_GROUND_COLOR_RGB = { r: 0.15, g: 0.15, b: 0.18 } as const;

/**
 * #773 Amendment 1 — 광원 물리 상수 SSoT (PointLight + HemisphericLight).
 *
 * 절차 표면 셰이더 (`procedural-planet-shader.ts`) 가 단색 행성 (StandardMaterial) 과 **동일한 명암**
 * 을 내려면 PointLight/HemisphericLight 의 값을 정확히 재현해야 한다. 셰이더는 scene 를 import 하지
 * 않으므로 (순환 회피), 이 상수들을 `createProceduralPlanetMaterial` 인자로 주입한다 (단방향 의존,
 * volt #69 마법 숫자 중복 금지). 아래 sunLight/ambient 생성부가 이 상수를 그대로 사용한다 (SSoT).
 *
 * AMBIENT_SKY 는 HemisphericLight 의 `diffuse` (Babylon 기본 흰색 (1,1,1)), AMBIENT_UP 은 light
 * direction (0,1,0). 셰이더 hemispheric mix(ground, sky, dot(N,up)*0.5+0.5) 재현용.
 */
// #1445 — 태양광 `2.5 → 1.0`, 색은 흰빛 (ADR `20261223-1445-body-tone-mapping.md` §4 결정 2 · 3). 환경광을 더한 낮 면
// 계수가 최대 `1.3` 이라 `body-tone.ts` 곡선이 밝은 끝을 받을 수 있다. 환경광은 그대로다 (밤 면 불변 조건).
export const SUN_INTENSITY = 1.0;
export const SUN_DIFFUSE_RGB = { r: 1, g: 1, b: 1 } as const;
export const AMBIENT_SKY_COLOR_RGB = { r: 1, g: 1, b: 1 } as const;
export const AMBIENT_UP_DIR = { x: 0, y: 1, z: 0 } as const;

/** #1509 — 샌드박스 「행성 던지기」 의 장면 조작. 위치 · 속도는 태양 기준 [m · m/s]. */
export interface WhatIfThrowHandles {
  /** 캔버스의 한 점 [CSS px] 이 가리키는 황도면 위의 위치. 황도면을 보고 있지 않으면 `null`. */
  pointAt: (xPx: number, yPx: number) => Vec3Double | null;
  /** 던지면 어떻게 될지 계산해 점선으로 그린다 (`null` = 지운다). */
  aim: (spec: ThrowSpec | null) => ThrowPrediction | null;
  launch: (spec: ThrowSpec, radiusPx: number) => void;
  /** 던진 천체와 그 길을 지운다. */
  remove: (id: ThrownBodyId) => void;
  /** 던진 천체가 태양에 떨어졌다. */
  hasFallen: (id: ThrownBodyId) => boolean;
}

export interface SolarSystemSceneHandles {
  /** id → 메쉬 */
  meshes: Map<string, Mesh>;
  /** 주어진 Julian Date 시점으로 모든 천체 위치 갱신. 인자는 **장면 시계** JD (#1370 — 위치는 내부에서 TT 로 바꿔 계산한다). */
  updateAt: (julianDate: number) => void;
  /**
   * #1205 — 프레임 위상. 매 프레임 1회, **일시정지에서도** 호출돼야 한다.
   * 카메라 종속 갱신 (현재 멤버: LOD 판정) 의 소유자.
   * 호출자는 `SimulationCore.setFramePassHandler` 로 렌더 루프에 연결한다.
   */
  runFramePass: () => void;
  /**
   * #1501 — 샌드박스 「만약에 실험」 을 장면 시계 `clockJd` 에서 건다 (`null` = 그 시각의 실제 태양계로 복귀). 걸린 동안
   * `updateAt` 이 실험을 적분한다. 연구 모드의 엔진 · 질량 배수와 사용자의 표시 설정은 바뀌지 않는다.
   * 시각을 함께 받는 이유 — 따로 옮기면 실험이나 N-body 엔진이 그 사이를 적분으로 따라간다.
   */
  setWhatIfExperiment: (
    request: { setup: WhatIfSetup; highlightId: string } | null,
    clockJd: number,
  ) => void;
  /** 실험 중인 천체의 원래 궤도와 지금 궤도. 실험이 없거나 태양 · 위성이면 `null`. */
  getWhatIfOrbit: (bodyId: string) => WhatIfOrbit | null;
  /** 실험을 건 뒤 지난 날수. 실험이 없으면 `null`. */
  getWhatIfElapsedDays: () => number | null;
  /** #1509 — 「행성 던지기」. 실험이 걸려 있지 않으면 아무 일도 하지 않는다. */
  whatIfThrow: WhatIfThrowHandles;
  /** 궤도선 가시성 토글 */
  setOrbitLinesVisible: (visible: boolean) => void;
  /**
   * #1265 — 별 배경 런타임 토글 (ADR `20260927-1265-runtime-display-toggles.md` §결정 3).
   * 없으면 그때 한 번 생성하고, 이후는 `setEnabled` 만 바꾼다 (재생성 금지 — 머티리얼 `uniqueId` 가
   * 커지면 그룹 0 불투명 큐 순서가 로드와 달라진다). 렌더러 종류는 묻지 않는다 — 소프트웨어 렌더
   * 차단은 호출자 (web) 책임이다. `window.__starfieldVisible` (로드 시점 판정) 은 갱신하지 않는다.
   *
   * #1373 결정 T3 — 은하수 구와 실측 별 쿼드를 함께 켜고 끈다. 첫 ON 에서 카탈로그를 요청하며 (장면당 1회,
   * `starCatalogBaseUrl` 이 있을 때), 도착 시점의 최신 의도로 쿼드 가시성을 정한다 (T4).
   */
  setStarfieldVisible: (visible: boolean) => void;
  /**
   * #1265 — 지구 구름 런타임 토글 (§결정 2). OFF = dispose + 정렬 함수 복원 + 계열 해제 (로드 OFF 와
   * 구조 동일), ON = 로드와 같은 생성 함수 + 기존 mid·low 계열 등록 + 구름 상대 자전 즉시 동기.
   * `surfaceDetail = false` 면 no-op (유효 조건 `clouds && surfaceDetail`). 같은 상태 요청은 멱등.
   */
  setCloudsVisible: (visible: boolean) => void;
  /**
   * #1265 — 야간 도시 불빛 런타임 토글 (§결정 4). 이후 lazy 생성되는 mid 가 읽는 상태와 이미 있는
   * 절차 행성 머티리얼의 `nightLightStrength` 를 함께 바꾼다. `surfaceDetail = false` 면 no-op.
   */
  setNightLightsVisible: (visible: boolean) => void;
  /**
   * #1319 PR3 — 소행성대 런타임 토글 (ADR 20261008-1319 결정 6). 없으면 그때 한 번 생성하고 (`asteroidBeltN` 수 ·
   * 현재 시각 epoch), 이후는 `setEnabled` 만 바꾼다 (별 배경 `setStarfieldVisible` 과 같은 수명 — dispose 는 장면
   * dispose 때만, 이견 수용 1). CPU 구 경로(`?beltNbody=1`) 가 있으면 그 메시의 가시성만 바꾼다 (N-body state 편입
   * 이라 재생성하지 않는다). 렌더러 종류는 묻지 않는다 — 소프트웨어 렌더 차단은 호출자 (web) 책임이다 (결정 3).
   */
  setAsteroidBeltVisible: (visible: boolean) => void;
  /** #1319 PR3 — 카이퍼 벨트 런타임 토글. 계약은 `setAsteroidBeltVisible` 과 같다 (CPU 구 경로 없음). */
  setKuiperBeltVisible: (visible: boolean) => void;
  /**
   * #1329 PR2 — 혜성 꼬리 · 코마 런타임 토글 (ADR 20261010-1329 결정 5). 없으면 그때 한 번 `kind: 'comet'` 전수로 생성하고,
   * 이후는 꼬리 메시들의 `setEnabled` 만 바꾼다 (dispose 는 장면 dispose 때만). 렌더러 종류는 묻지 않는다 (결정 4 — web 책임).
   * ⚠️ `setEnabled` 는 **토글 전용**이다 — 활동도 a = 0 의 접기는 셰이더 몫이고 메시 플래그를 건드리지 않는다
   * (ADR §교차검증 Claude 고유 1 — 두 경로를 한 플래그로 합치면 원일점에서 끈 꼬리가 근일점에서 다시 켜지지 않는다).
   */
  setCometTailsVisible: (visible: boolean) => void;
  /**
   * #1335 — 태양 코로나 표시 토글 (ADR 20261014-1335 결정 4 의 2 · 결정 6). 없으면 그때 한 번 생성하고, 이후는
   * 코로나 메시의 `setEnabled` 만 바꾼다 (dispose 는 장면 dispose 때만). 렌더러 종류는 묻지 않는다 (결정 5 — web 책임).
   * ⚠️ `setEnabled` 는 **토글 전용**이다 — LOD 추종은 프레임 위상이 `isVisible` 로 쓴다 (결정 4 의 1). 두 플래그를 합치지 않는다.
   */
  setSunCoronaVisible: (visible: boolean) => void;
  /**
   * #1412 — 태양 흑점 표시 토글 (ADR 20261025-1412 결정 2 수명주기 · 결정 5). 끄기 = `spotCount = 0` 기록, 켜기 = 현재 장면
   * 시각의 목록을 즉시 기록 (일시정지 중에도 바로 보인다). 렌더러 종류는 묻지 않는다 (소프트웨어 게이트는 web 책임).
   * `surfaceDetail = false` (`?surface=off`) 면 셰이더가 없어 no-op. 표시 패널 연결은 PR2.
   */
  setSunspotsVisible: (visible: boolean) => void;
  /**
   * #1428 — 태양 플레어 · 홍염 표시 토글 (ADR 20261107-1428 결정 5). 홍염 메시가 없으면 그때 한 번 만들고, **같은 호출 안에서**
   * 현재 장면 시각의 루프를 기록하고 LOD 가시성을 맞춘다 (§교차검증 합의 6 — 일시정지 중이면 `updateAt` 이 돌지 않는다).
   * 이후는 `setEnabled` 만 바꾼다 (dispose 는 장면 dispose 때만). 렌더러 종류는 묻지 않는다 (소프트웨어 게이트는 web 책임).
   * 플레어 (sun 셰이더) 는 같은 호출에서 `flareCount` 를 다시 쓴다 — 켜기 = 현재 장면 시각의 목록 즉시 기록, 끄기 = 0
   * (`surfaceDetail = false` 면 셰이더가 없어 플레어 쪽은 no-op). 표시 패널 연결은 PR3.
   */
  setFlaresVisible: (visible: boolean) => void;
  /**
   * #1341 — 궤적 trail 표시 토글 (ADR 20261015-1341 결정 T7 · T8). 처음 켤 때 지연 생성, 이후 `setEnabled` 만 바꾼다
   * (dispose 는 장면 dispose 때만). N-body 엔진 (`activeEngine !== 'kepler'`) 이면 의도만 기억하고 켜지 않는다 —
   * Kepler 로 돌아오면 그 의도대로 켠다. 켠 직후 마지막으로 메시에 쓴 `(origin, scale, jd)` 로 정점을 1회 동기한다
   * (ADR §교차검증 합의 1 — 일시정지 중 처음 켜도 바로 그려진다).
   */
  setTrailsVisible: (visible: boolean) => void;
  /**
   * #1341 결정 T5 — trail 방향. 인자는 배속 (부호만 쓴다): 양수 = 꼬리가 과거, 음수 = 꼬리가 미래 (화면에서 지나온 쪽).
   * 0 · 비유한값은 직전 부호를 유지한다 (일시정지). 바뀌면 마지막 `(origin, scale, jd)` 로 즉시 1회 동기한다
   * (§교차검증 합의 1 — 일시정지 중 방향 전환도 즉시 반영).
   */
  setTrailDirection: (timeScale: number) => void;
  /** #1341 — trail 메시 핸들. 아직 만들어지지 않았으면 null. 진단 · 단위 테스트용. */
  getTrailLines: () => TrailLinesHandles | null;
  /** #1341 — trail 대상 사양 (정점 배치 순서). 진단 · 단위 테스트용. */
  getTrailBodySpecs: () => readonly TrailBodySpec[];
  /**
   * #1341 PR2 — 두 천체 거리 자의 화면 선 (ADR 20261015-1341 결정 R1 · R2). `anchorId` = 기준점 A, `targetId` = 현재
   * 선택 천체 B. 둘 중 하나가 없거나 · 같거나 · 장면에 메시가 없으면 선을 끈다. 처음 켤 때 지연 생성, 이후 `setEnabled`
   * 만 바꾼다 (dispose 는 장면 dispose 때만). 켠 직후 마지막으로 메시에 쓴 `(origin, scale)` 로 끝점을 1회 동기한다
   * (ADR §교차검증 합의 1 — 일시정지 중 설정해도 바로 그려진다).
   */
  setRuler: (anchorId: string | null, targetId: string | null) => void;
  /** #1341 PR2 — 자 선 메시 핸들. 아직 만들어지지 않았으면 null. 진단 · 단위 테스트용. */
  getRulerLine: () => RulerLineHandles | null;
  /**
   * #1373 PR2 — 별자리 선 · 이름 표시 토글 (ADR `20261018-1373` 결정 T1 · T2 · T4). 처음 켤 때 별 카탈로그 (`star-catalog.bin`,
   * 별 배경과 공유 — 장면당 1회) 와 `constellations.json` (장면당 1회) 을 요청하고, **두 파일이 모두 도착한 뒤** 선 메시를 만든다.
   * 만든 직후 그 시점의 최신 의도로 `setEnabled` 를 정한다 (fetch 중 끈 토글이 도착으로 다시 켜지지 않는다). 이후는 `setEnabled`
   * 만 바꾼다 (dispose 는 장면 dispose 때만). `?stars=` (`setStarfieldVisible`) 와 독립이다 (결정 T3).
   * ⚠️ 렌더러를 묻지 않는다 — 소프트웨어 렌더 차단 (결정 R5) 은 web 의 가용성 검사가 한다 (`setStarfieldVisible` 동형).
   */
  setConstellationsVisible: (visible: boolean) => void;
  /** #1373 PR2 — 별자리 선 메시 핸들. 아직 만들어지지 않았으면 null. 진단 · 단위 테스트용. */
  getConstellationLines: () => ConstellationLinesHandles | null;
  /**
   * #1373 PR2 결정 N2 — 별자리 라벨 기준점의 화면 좌표 (CSS px). `getBodyScreenInfo` 와 같은 pull API · 같은 프레임 정합
   * (호출 시점 `scene.getTransformMatrix()`). 별자리가 꺼져 있거나 선 메시가 아직 없으면 빈 배열이다 — 라벨 오버레이는 이
   * 배열이 비면 별자리 라벨을 모두 숨긴다. 기준점은 무한 원거리 (카메라 위치 + 방향 × 반지름) 로 투영한다 (D7).
   *
   * **재할당 회피**: 반환 배열 · 행은 내부 버퍼 (호출마다 in-place 갱신). 호출자는 mutate 금지.
   */
  getConstellationScreenInfo: () => readonly ConstellationScreenInfo[];
  /**
   * P12-A #298 — 현재 활성 tier.
   *
   * 하이브리드 트리거로 자동 결정되지만, 외부에서 강제 지정하고 싶을 때 `setTier` 사용.
   */
  getTier: () => Tier;
  /**
   * P12-A #298 — tier 강제 전환. Phase A 는 즉시 점프 flicker 허용 (Phase B 에서 300ms interp).
   *
   * tier 전환 시:
   *  - orbit line 재샘플링 (새 renderScale 반영)
   *  - mesh 직경 재계산 (실측 radius × 새 renderScale)
   *  - 다음 `updateAt` 호출부터 mesh.position 이 새 renderScale 로 기록
   *
   * #818 — `preserveFocusDistance` (기본 false): focus 중 **줌 crossing** 으로 진입한 전환이면
   * `true` 를 전달해 focusMesh 경로에서 실거리/apparent-size 보존(`computeTargetRadius`) 으로
   * 재프레이밍한다. focus-entry(`applyFocusTier`/`clearFocus`) 는 false 로 V5 달성 공식 유지.
   */
  setTier: (tier: Tier, preserveFocusDistance?: boolean) => void;
  /**
   * P12-A #298 — 하이브리드 트리거 자동 판정 (Q7=7-d2).
   *
   * focus 있으면 focus body kind + 카메라 거리로, 없으면 카메라-원점 거리로 tier 결정.
   * 히스테리시스 ±15% 로 왕복 flicker 방지 (A2 DoD).
   *
   * #704 (ADR `20260618-704-body-tier-zoomout-jump.md` §5 옵션 c, 이견 3 Core 계약화) —
   * free-fly 가 body tier 에서 시작한 경우 `freeFlyAnchorBodyId` (탐색 시작 body 의 id) 를 명시 전달하면,
   * `cameraFromSunMeters` (외행성 위성은 본질적으로 solar 영역) 대신 **anchor 로부터 거리
   * (`cameraFromFocusMeters`) 기준**으로 tier 를 판정한다. 외행성계 위성(io=5.2AU) focus → free-fly
   * → 줌아웃 시 cameraFromSun 이 항상 solarUpper(3AU) 초과라 body→solar 직행 escalate(rescale 급락
   * ×3.35e-6) 하던 회귀를, anchor 기준 판정으로 위성 근방 탐색을 보존(점프 배율 < 5×)한다. 판정 좌표
   * 기준(sun vs anchor)을 Core API 가 책임지고(kind 룩업도 Core `bodiesById` 가 소유), web 은 진입 시
   * anchor body id 만 전달한다(레이어 침범 방지 — 외/내행성 위성 무관 동일 적용, 이견 4).
   *
   * @param cameraFromSunMeters 카메라 위치에서 원점(태양)까지 거리 (m)
   * @param cameraFromFocusMeters focus body / anchor 에서 카메라까지 거리 (m). focus/anchor 부재 시 무시
   * @param freeFlyAnchorBodyId free-fly 진입 시점 탐색 body 의 id (body tier 진입 한정). 전달 시 anchor 기준 판정
   */
  updateTierByCamera: (
    cameraFromSunMeters: number,
    cameraFromFocusMeters: number,
    freeFlyAnchorBodyId?: string | null,
  ) => Tier;
  /**
   * P10-D #263 — body 의 위치/속도 state vector (parent-centric, m / m·s⁻¹).
   * Newton 경로: 엔진 state 에서 직접 추출 (forward-diff noise 없음).
   * Kepler 경로 및 state 미존재 시 null — 호출자가 polling fallback 처리.
   *
   * @param id body id (예: 'io', 'earth')
   * @param parentId parent body id (예: Galilean 은 'jupiter'). id 와 동일하면 null 반환.
   */
  getBodyState: (
    id: string,
    parentId: string,
  ) => { pos: [number, number, number]; vel: [number, number, number] } | null;
  /**
   * R4 #539 Amendment 3 — body id 로 parentId 조회 (focus multiplier 분기 결정 입력).
   *
   * `sim-canvas.tsx syncFocusToScene` 가 `resolveFocusMultiplier(parentId)` 식 후보 2 적용 시
   * 사용. id 미존재 시 `undefined` 반환 (호출자 fallback). ADR §Amendment 3 §식 후보 2 정합.
   */
  getBodyParentId: (id: string) => string | null | undefined;
  /**
   * #1459 — 고리 천체의 고리 면 법선 (장면 좌표 단위 벡터, 황도 북쪽을 향한 면). 고리가 없으면 `null`.
   * `sim-canvas.tsx` 의 햇빛 시점이 기울기 기준으로 쓴다 (ADR `20261224-1459` §4-2).
   */
  getRingNormal: (id: string) => Vector3 | null;
  /** 런타임 엔진 전환. 현재 jd에서 Newton 초기 상태 재빌드 (심리스). */
  setPhysicsEngine: (kind: PhysicsEngineKind) => void;
  /** 현재 활성 엔진 */
  getPhysicsEngine: () => PhysicsEngineKind;
  /** 바디 질량 배수 설정. Newton 엔진 재빌드를 유발한다. Kepler 모드에서는 저장만 됨. */
  setBodyMassMultiplier: (bodyId: string, multiplier: number) => void;
  /** 모든 배수를 1.0으로 리셋 + Newton 재빌드. */
  resetMassMultipliers: () => void;
  /** P5-C #179 — force/integrator 셰이더별 GPU ms. WebGPU 엔진 + gpuTimer 활성 시만. */
  readShaderTimings: () => { forceMs: number | null; integratorMs: number | null } | null;
  /**
   * P11-A #288 — Floating Origin 인스턴스.
   *
   * T3 body tier (P12 단일 모드) 에서 float32 jitter 해소를 위해 scene 내부가 매 프레임
   * `fo.toLocal(world)` 적용. T1/T2 에서는 originOffset=[0,0,0] 유지 (ADR §4 Q10 판정).
   * 외부 노출은 (a) dev 빌드 `__floatingOrigin` 전역 + (b) `onOriginShift` 구독 계약 (ADR §2) 을 위함.
   * 궤적 trail 은 이 경로를 쓰지 않는다 (ADR 1341 결정 T3 — 메시와 같은 쓰기 지점 `syncTrails`).
   * Zustand store 는 이 값을 저장하지 않는다 (Heliocentric 불변식 — ADR §3).
   */
  floatingOrigin: FloatingOrigin;
  /**
   * P11-A #288 — focus 전환 hook (primary origin shift).
   *
   * `CameraController.focusOn(mesh)` 와 동일 시점에 호출. 해당 body 의 월드 좌표로 origin 즉시 재배치
   * → focus body 는 scene 원점 근처에서 렌더되어 float32 jitter 제거. `bodyId` 미존재 시 no-op.
   *
   * **호출 타이밍**: sim-canvas `syncFocusToScene` helper 에서 `controller.focusOn` 과 같은 프레임에 호출
   * (R1 #334+#335 — store-scene 동기화 단일 경로 통합. ADR `20260425-r1-store-scene-sync-unification.md`).
   * body tier 에서는 장면과 카메라를 새 origin 으로 **즉시 함께** 옮긴다 (#1474 — 화면 불변, 정지 중에도 같다). 그래서 뒤이은
   * `focusOn` 이 읽는 메시 위치와 카메라가 같은 기준계에 있다. T1/T2 는 origin 이 [0,0,0] 이라 focus 대상만 기록한다.
   */
  setFocusOrigin: (bodyId: string) => void;
  /**
   * #408 F1 — focus 진입 시 final tier 사전 결정 + setTier 호출 (의존 역전 (c) 채택).
   *
   * `controller.focusOn` 의 cam-target tween (300ms) 보간 중간 프레임에서 `cameraFromFocusMeters` 가
   * 일시적으로 0.1 AU 미만으로 떨어져 `tierFromFocus` 가 잘못된 tier (planet → body) 를 반환하는
   * race 를 차단하기 위해, focusOn animation 시작 **전에** final tier 를 결정하고 즉시 setTier.
   *
   * 호출 시점: `sim-canvas.tsx syncFocusToScene` 헬퍼에서 `setFocusOrigin` 직후 + `controller.focusOn` 직전.
   * camera-controller 단일 책임 (camera 전용) 보존을 위해 도메인 정책 (tierFromFocus) 은 scene 측에 캡슐화.
   *
   * @param bodyId focus 대상 body id (존재해야 함, 미존재 시 현 tier 반환 + no-op)
   * @param cameraDistMeters focus body 로부터 카메라 목표 거리 (m). 통상 `desiredRadius × metersPerSceneUnit`.
   * @returns 적용된 (또는 현재) tier
   *
   * ADR `docs/decisions/20260504-focus-tier-oscillate-fix.md` §결정 1.
   */
  applyFocusTier: (bodyId: string, cameraDistMeters: number) => Tier;
  /**
   * P12-A #298 — focus 해제 (reset 등). tier 가 free-fly 경로로 자동 전환되도록 focus id 를 null 로 돌린다.
   */
  clearFocus: () => void;
  /**
   * #509 — 자유시점 (free-fly) 진입. `clearFocus` 와 달리 **tier/origin 을 유지**한다.
   *
   * 동작:
   *  - focusBodyIdForAssert = null (focus tracking 해제)
   *  - **setTier 미호출** — activeTier / floatingOrigin / mesh.scaling 등 모두 보존
   *  - 카메라 alpha/beta/radius/target 도 호출자가 별도 변경하지 않으면 그대로 유지
   *
   * 사용: sim-canvas 의 freeFlyMode 진입 분기에서 호출 + camera-controller.clearFollow() 동반.
   */
  detachFocus: () => void;
  /**
   * P11-B #289 — LOD override 설정. URL `?lod=high|mid|low` 는 전 body 강제, `'auto'` 는 거리 자동 판정 (기본).
   *
   * 런타임 1회 변경 전제 — 반복 호출도 허용되며 **다음 프레임 위상**에서 반영된다.
   * #1205 이전에는 「매 updateAt 에서 즉시 반영」이라 `speed=0` 에서 반영되지 않았다.
   *
   * `pickedBodyLook` 을 주면 마지막으로 고른 천체만 강제에서 뺀다 (#1527, 저성능 모드). 강제 `low` 는 화면용 확대 배율을
   * 받지 않는 점이라, 고른 천체까지 점이 되면 다가가도 보이지 않는다.
   */
  setLodOverride: (level: LodOverride, pickedBodyLook?: PickedBodyLook) => void;
  /**
   * P11-B #289 — 마지막 **프레임 위상**(`runFramePass`)에서 집계된 LOD 분포. dev overlay (draw call) 표시용.
   *
   * ⚠️ #1205 이전에는 `updateAt` 에서 집계됐고, `updateAt` 이 `timeChanged` 바인딩이라
   * `speed=0` 에서 값이 얼어붙었다. 프레임 위상 분리 후 일시정지에서도 갱신된다.
   *
   * `{ high, mid, low }` 는 각 LOD 단계로 판정된 body 개수. 합은 전체 body 수 (고리/HUD 제외).
   *
   * `fading` — #1205. 200ms cross-fade 가 **아직 진행 중인** body 수. 일시정지에서도 fade 가
   * wall-clock 으로 진행하므로, `?speed=0` 결정적 캡처는 이 값이 `0` 인 것을 확인한 뒤 찍어야
   * 알파가 캡처 시각에 종속되지 않는다 (ADR `20260628-756` §결정 7 Amendment 9).
   */
  getLodStats: () => {
    high: number;
    mid: number;
    low: number;
    override: LodOverride;
    fading: number;
  };
  /**
   * #388 — 마지막 `runLodPass` 에서 결정된 body 별 LOD 상세. dev overlay 시각화 용도.
   *
   * 각 항목:
   *  - `id`: body 식별자 (예: `'sun'`, `'mercury'`)
   *  - `level`: 결정된 LOD 단계
   *  - `screenCoverage`: `screenCoverageRadius` 결과 (pixel) — 화면 점유 반지름
   *  - `pxDiameter`: 시각 직경 추정 (`screenCoverage × 2`, pixel) — 사용자가 보는 크기 직관용
   *  - `cameraDistanceMeters`: 카메라-body 실세계 거리 (m) — #387 reviewer 권고 #1 의 actualCameraRadius 변별
   *
   * 빈 배열 반환 = `runLodPass` 미실행 (씬 초기화 직후 / dev overlay 가 frame 보다 빠르게 polling).
   * dev/prod 무관 노출 (overlay 컴포넌트가 prod 빌드에서 DCE 되므로 prod bundle 에 호출 코드 없음).
   *
   * **재할당 회피**: 반환 배열은 내부 버퍼 (frozen 아님). 호출자가 mutate 하면 안 됨 (read-only 계약).
   */
  getLodInfo: () => readonly LodBodyInfo[];
  /**
   * #1293 — body 별 화면 좌표 (CSS px) · 가시성 · 화면 반지름. 3D 이름 라벨 (DOM 오버레이) 용도.
   *
   * **pull API — 프레임 위상 멤버가 아니다.** 호출 시점의 `scene.getTransformMatrix()` 와 mesh 위치로 투영하므로
   * `scene.render()` 뒤 (같은 rAF 틱의 web 루프) 에 부르면 방금 그린 프레임과 일치한다. 프레임 위상
   * (`runFramePass`) · 렌더 루프 순서 계약 (ADR `20260907-1205`) 은 건드리지 않는다.
   *
   * 화면 반지름은 마지막 `runLodPass` 의 `screenCoverage` 를 CSS px 로 환산한 값이다 (최대 1 프레임 이전).
   * `runLodPass` 가 아직 돌지 않았으면 빈 배열이다.
   *
   * **재할당 회피**: 반환 배열·행은 내부 버퍼 (호출마다 in-place 갱신). 호출자는 mutate 금지 (read-only 계약).
   */
  getBodyScreenInfo: () => readonly BodyScreenInfo[];
  /**
   * #1319 — GPU 띠 입자 핸들. 소행성대 메시 (주 띠 + 힐다 + 트로이, 웜 그레이) 다. 카이퍼는 `getKuiperParticles`.
   * 아직 만들어지지 않았거나 (`asteroidBelt` false 이고 토글 전) CPU 구 경로(`?beltNbody=1`) 면 null. 진단 · 단위 테스트용.
   */
  getBeltParticles: () => BeltParticlesHandles | null;
  /**
   * #1319 PR2 — 카이퍼 띠 입자 핸들 (고전대 + 플루티노, 쿨 그레이 — ADR 결정 5). PR3 부터 생성 조건은 소행성대와
   * 독립이다 (`kuiperBelt` 옵션 · `setKuiperBeltVisible`). 없으면 null. 진단 · 단위 테스트용.
   */
  getKuiperParticles: () => BeltParticlesHandles | null;
  /**
   * #1329 — 혜성 꼬리 · 코마 핸들 (`kind: 'comet'` 전수, 데이터 순서). 아직 만들어지지 않았으면 (`cometTails` false)
   * 빈 배열. 진단 · 단위 테스트용 (ADR 20261010-1329).
   */
  getCometTails: () => readonly CometTailHandles[];
  /** #1335 — 태양 코로나 핸들. 아직 만들어지지 않았으면 null. 진단 · 단위 테스트용 (ADR 20261014-1335). */
  getSunCorona: () => SunCoronaHandles | null;
  /** #1428 — 태양 홍염 핸들. 아직 만들어지지 않았으면 null. 진단 · 단위 테스트용 (ADR 20261107-1428). */
  getSunProminences: () => SunProminencesHandles | null;
  /**
   * #1319 결정 2 — body `mesh.position` 이 마지막으로 쓰인 기준계 `(origin, scale)` 의 사본.
   * 띠 입자가 draw 직전에 읽는 값과 같은 원본이다. 진단 · 단위 테스트용.
   */
  getBodyReferenceFrame: () => BodyReferenceFrame;
  /**
   * #1360 결정 G3 — 장면이 이번 프레임에 쓴 「위성 배율을 곱하기 **전**」 모체 기준 위치 [m] 의 사본. 뿌리 천체 · 미등록 id 는
   * `[0, 0, 0]`. 위상 (G4) · 그림자 (PR2 · PR3) 의 물리 기하 입력이다. 진단 · 단위 테스트용.
   *
   * ⚠️ 위성 배율과 **독립이 아니다** — 배율이 어디서 곱해지는지에 의존한다 (정의부 주석).
   */
  getPhysicalLocal: (id: string) => Vec3Double;
  /**
   * #1360 PR2 결정 C2 (사용자 결정 Q-T (a)) — 식 그림자 검증용 토글 (기본 `true`). 같은 프레임 on/off 대조가 이 setter 로
   * 이뤄진다 — UI 토글은 두지 않는다. 값만 바꾸고 셰이더는 재컴파일하지 않는다 (`#define` 분기 없음 — 결정 R1).
   */
  setEclipseShadowsEnabled: (enabled: boolean) => void;
  getEclipseShadowsEnabled: () => boolean;
  /**
   * #1360 PR2 — 월식 수신 천체 (달) 머티리얼에 지금 쓰인 그림자 uniform 의 사본 (토글 반영 후 값). 진단 · 단위 테스트용.
   * #1366 — 머티리얼 값이라 **장면 공간**이다 (`a` · `axis` 의 z 가 판정식 출력의 반전). 길이 · 비율은 판정식과 같다.
   */
  getLunarEclipseShadowUniforms: () => EclipseShadowUniforms;
  /**
   * #1360 PR3 — 일식 수신 천체 (지구 — 달의 모체) 표면 · 구름 머티리얼에 지금 쓰인 그림자 uniform 의 사본 (토글 반영 후 값).
   * 진단 · 단위 테스트용. 장면 공간이다 (`a` · `axis` 의 z 가 빌더 출력의 반전). `k` 는 판정식 원뿔 파라미터와 같다.
   */
  getSolarEclipseShadowUniforms: () => EclipseShadowUniforms;
  dispose: () => void;
}

/**
 * #1293 — body 화면 투영 1행. 좌표는 캔버스 좌상단 원점 **CSS px** (`adaptToDeviceRatio` 물리 px 아님).
 */
export interface BodyScreenInfo {
  id: string;
  /** 화면 x (CSS px). `inFront === false` 면 의미 없음. */
  x: number;
  /** 화면 y (CSS px). `inFront === false` 면 의미 없음. */
  y: number;
  /** 화면 반지름 (CSS px) — `LodBodyInfo.screenCoverage` 의 CSS 환산 (bodyScale 과장 포함). */
  radius: number;
  /** 카메라 앞인가 (clip `w > 0`). */
  inFront: boolean;
  /** 카메라 앞 ∧ 중심이 캔버스 안. 라벨 표시의 필요조건. */
  onScreen: boolean;
  /** 카메라 ↔ body 중심 거리 (scene unit). body 끼리 앞뒤 비교 (라벨 가림 판정) 용 — 단위 환산 없음. */
  cameraDistance: number;
  /**
   * #1293 qa B1 — 렌더된 모체 구 안에 **완전히** 묻혀 어느 시점에서도 보이지 않는가 (`isSphereInsideSphere`).
   * bodyScale 로 과장된 모체가 가까운 위성 궤도를 삼키는 경우 (#1299 이전 목성 ↔ 이오). 모체 없는 body 는 false.
   */
  embeddedInParent: boolean;
}

/** #1373 PR2 결정 N2 — 별자리 라벨 기준점의 화면 투영 (`getConstellationScreenInfo`). */
export interface ConstellationScreenInfo {
  /** IAU 약어. */
  id: string;
  nameKo: string;
  /** 화면 x (CSS px). `inFront === false` 면 의미 없음. */
  x: number;
  /** 화면 y (CSS px). */
  y: number;
  /** 카메라 앞인가. */
  inFront: boolean;
  /** 카메라 앞 ∧ 기준점이 캔버스 안. */
  onScreen: boolean;
}

/** 저성능 모드에서 고른 천체를 그리는 법 (#1527) — `surface` 실제 표면, `plain` 무늬 없는 공. */
export type PickedBodyLook = 'surface' | 'plain';

/** 화면에 내보내는 메시의 종류 — LOD 3단에 무늬 없는 공을 더한 것. */
type LodVariant = LodLevel | 'plain';

/**
 * #388 — body 별 LOD raw 데이터. dev overlay (`lod-dev-overlay.tsx`) 시각화 + 회귀 진단 용도.
 *
 * `runLodPass` 가 매 프레임 갱신. `null` 좌표 (frustum 밖) 가 아닌 raw 결정 입력값을 보존하여
 * #387 reviewer non-blocking #1 (actualCameraRadius 변별) / #2 (pixelDiameter null 박제) 직접 해소.
 */
export interface LodBodyInfo {
  id: string;
  level: LodLevel;
  screenCoverage: number;
  pxDiameter: number;
  cameraDistanceMeters: number;
  /**
   * #393 — low variant (billboard) 의 alpha mask 적용 여부.
   *
   * - `true`: pxDiameter ≥ 4 — alpha mask 적용 (원형 disc 인지)
   * - `false`: pxDiameter < 4 — 4px fallback (사각형 quad, sub-pixel flickering 회피)
   * - `null`: low variant 아직 lazy-create 안 됨 또는 level ≠ 'low'
   *
   * ADR [`20260502-391-phase2-billboard.md`](../../docs/decisions/20260502-391-phase2-billboard.md) §결정 §"4px fallback 분기".
   * dev overlay 시각화 + 회귀 진단 용도.
   */
  billboardAlphaMask: boolean | null;
}

export type PhysicsEngineKind = 'kepler' | 'newton' | 'barnes-hut' | 'webgpu' | 'auto';

export interface SolarSystemSceneOptions {
  /** 초기 시각 (Julian Date, **장면 시계** — #1370). 기본: J2000.0 */
  initialJulianDate?: number;
  /** 궤도선 초기 가시성. 기본: true */
  showOrbitLines?: boolean;
  /** 물리 엔진 선택. 기본: 'kepler' (해석해). 'newton'은 #86에서 추가. */
  physicsEngine?: PhysicsEngineKind;
  /**
   * 소행성대 그룹(주 띠 + 힐다 + 트로이) 총수 — ADR 20261008-1319 결정 6 (기본 비율 3000:300:600 유지).
   * `ASTEROID_BELT_MAX_N` 으로 clamp. 생성 여부는 이 값이 아니라 `asteroidBelt` 가 정한다 (#1319 PR3).
   *  - GPU 경로: 0 또는 undefined 면 기본 수 (`BELT_DEFAULT_COUNTS` 의 세 그룹 합). 런타임 토글의 지연 생성도 같은 수.
   *  - CPU 구 경로 (`asteroidNbody`): 0 또는 undefined 면 만들지 않는다 (N-body 편입 수라 기본 수가 없다 — 현행 유지).
   * 카이퍼(고전대 + 플루티노) 는 이 수와 무관하게 기본 수다 (별도 토글 `kuiperBelt`).
   */
  asteroidBeltN?: number;
  /**
   * #1319 PR3 — 소행성대 메시를 **로드 시** 만든다 (ADR 결정 6). 기본 false. false 여도 런타임 토글
   * (`setAsteroidBeltVisible(true)`) 이 처음 켤 때 지연 생성한다.
   *
   * ⚠️ 렌더러 판정을 하지 않는다 — 소프트웨어 렌더 게이트 (결정 3) 는 호출자(web) 가 판정해 이 값으로만 전달한다
   * (ADR §교차검증 이견 수용 5 · `starfield` 옵션과 같은 레이어 분리).
   */
  asteroidBelt?: boolean;
  /** #1319 PR3 — 카이퍼 메시를 로드 시 만든다 (결정 6). 기본 false. 그 밖의 계약은 `asteroidBelt` 와 같다. */
  kuiperBelt?: boolean;
  /**
   * #1329 — 혜성 꼬리 · 코마 메시를 **로드 시** 만든다 (ADR 20261010-1329 결정 4 · 5). 기본 false.
   *
   * ⚠️ 렌더러 판정을 하지 않는다 — 소프트웨어 렌더 게이트 (결정 4) 와 `?comettails=force` 우회는 호출자(web) 가
   * 판정해 이 값으로만 전달한다 (`asteroidBelt` 와 같은 레이어 분리).
   */
  cometTails?: boolean;
  /**
   * #1335 — 태양 코로나 메시를 **로드 시** 만든다 (ADR 20261014-1335 결정 5 · 6). 기본 false. false 여도
   * `setSunCoronaVisible(true)` 가 처음 켤 때 지연 생성한다.
   *
   * ⚠️ 렌더러 판정을 하지 않는다 — 소프트웨어 렌더 게이트 (결정 5) 와 `?corona=force` 우회는 호출자(web) 가 판정해
   * 이 값으로만 전달한다 (`cometTails` 와 같은 레이어 분리).
   */
  sunCorona?: boolean;
  /**
   * #1412 — 태양 흑점을 **로드 시** 켠다 (ADR 20261025-1412 결정 5). 기본 false (core 보수 기본). 유효 조건은
   * `sunspots && surfaceDetail` — 흑점은 sun 절차 셰이더 (high · mid) 안에만 있다.
   *
   * ⚠️ 렌더러 판정을 하지 않는다 — 소프트웨어 렌더 게이트 (결정 5 · Q9) 는 호출자(web) 가 판정해 이 값으로만 전달한다.
   */
  sunspots?: boolean;
  /**
   * #1428 — 태양 플레어 · 홍염을 **로드 시** 켠다 (ADR 20261107-1428 결정 5). 기본 false (core 보수 기본). 홍염은 별도 메시라
   * `surfaceDetail` 과 무관하다 (`?surface=off` 에서도 있다). false 여도 `setFlaresVisible(true)` 가 처음 켤 때 지연 생성한다.
   *
   * ⚠️ 렌더러 판정을 하지 않는다 — 소프트웨어 렌더 게이트 (결정 5 · Q7) 는 호출자(web) 가 판정해 이 값으로만 전달한다.
   */
  flares?: boolean;
  /**
   * P4-A #165 — true면 소행성대를 N-body 엔진에 편입한다.
   * Kepler 경로에서는 무시. Newton/Barnes-Hut/WebGPU 선택 시 전체 N이 (행성+소행성)으로 커져
   * BH tree / GPU compute 가속 효과 실측 가능. 기본 false (기존 Kepler 해석해 경로 유지).
   */
  asteroidNbody?: boolean;
  /**
   * P5-A #178 — 1PN GR 보정 활성 (호환 boolean).
   * `true` → `'single-1pn'`, `false` → `'off'` 으로 매핑. Newton 엔진에만 적용.
   * @deprecated P6-C부터 `grMode` 사용 권장.
   */
  enableGR?: boolean;
  /**
   * P6-C #191 — GR 모드. 'off' / 'single-1pn' / 'eih'. 기본 'off'.
   * `enableGR` 와 함께 지정하면 `grMode` 가 우선.
   * Newton 엔진에만 적용 (Barnes-Hut/WebGPU 미지원).
   */
  grMode?: GrMode;
  /**
   * P7-B #207 — 적분기 종류. `'velocity-verlet'` (기본) 또는 `'yoshida4'`.
   * Newton 엔진에만 적용 (Barnes-Hut/WebGPU 는 자체 적분기 사용).
   * 런타임 스위치는 비지원 — 초기화 시점만 결정.
   */
  integrator?: IntegratorKind;
  /**
   * P9 #254 PR-2.5 — 행성 고리 렌더 경로.
   *   - `'shader'` (기본) — `densityProfile[]` uniform + GLSL 선형 보간 (Halo/Main/Gossamer 구분 가능)
   *   - `'fallback'` — M1 백업 (InstancedMesh 입자 분포). shader 실패 또는 수동 테스트용
   *   - `'placeholder'` — PR-1 단색 disk (회귀 검증용, 운영 권장하지 않음)
   * URL `?ring=fallback` 또는 `?ring=placeholder` 로 페이지 측에서 override 가능.
   */
  ringRenderMode?: 'shader' | 'fallback' | 'placeholder';
  /**
   * R1 #329 — body 별 시각 과장 배수 콜백 (DI).
   *
   * `apps/web/src/constants/body-scale.ts` 의 `getBodyScale` 같은 룩업을 주입.
   * 미주입 시 default `() => 1.0` (실측 그대로, 테스트 회귀 0).
   *
   * **레이어 의존 역전 방지**: `BODY_SCALE` 룩업은 `apps/web` 에 박제 (시각 과장 데이터 ≠ physics).
   * `packages/core` 가 직접 import 하지 않고 콜백으로 주입받아 데이터 모름.
   *
   * 적용 지점:
   *   1. `createBodyMesh` (high) / `createBodyMeshMid` (mid) 의 `diameter` 계산식
   *   2. `screenCoverageRadius` 입력 — effective radius (`body.radius × bodyScale`) 로 LOD 결정 정합
   *
   * **Phase 2 #333 — billboard variant 는 미적용**: `createBodyBillboard` 는 `bodyScale` 미곱.
   * 책임 분리 — sphere/mid 가 시각 과장 전담, billboard 는 sub-pixel draw call 절감 책임 단독.
   * ADR `20260425-r1-sun-visualization.md` §"Phase 2 결정 (#333)" amendment 참조.
   *
   * ADR `docs/decisions/20260425-r1-sun-visualization.md` §결정 3 후보 a.
   *
   * **R2+ 인계**: tier 차등 필요 시 `(bodyId: string, tier?: Tier) => number` 로 확장 가능.
   * 현재는 단일 인자 시그니처 (Q3=C 비-범위 가드 — tier 변경 자체에 손대지 않음).
   */
  bodyScale?: (bodyId: string) => number;

  /**
   * #444 — tier transition 윈도우 (`runTierTransition` detachControl ~ cleanup) 에서 도달한
   * 사용자 입력 (wheel/touchstart) 카운트 콜백. transition 종료 시점에 1회 호출 (count > 0 일 때만).
   *
   * 호출자 (sim-canvas / SimulationCore) 가 metrics 객체로 누적 → DevTools 노출
   * (`window.__simCore.metrics.tierTransitionInputDrops`). G8b (input 큐잉) 격상 결정 데이터.
   */
  onTierTransitionInputAttempts?: (count: number) => void;

  /**
   * #675 — glow pixel marker. 줌아웃 시 sub-pixel (시각 비식별) body 를 화면 고정 크기의
   * 둥근 글로우 픽셀로 표기 (ADR `20260613-675-glow-pixel-marker.md`).
   *
   * 기본값 **false** (core 라이브러리 보수 기본 — 기존 NullEngine 단위 테스트 무회귀).
   * **기본 ON 은 web 레이어 결정** — `parseMarkerMode` (apps/web) 기본값이 'glow' 이며
   * `?marker=off` 가 옵트아웃 (ADR §축 1). false 면 runLodPass 의 glow 분기가 무조건
   * inactive — 기존 동작과 100% 동일 (연산 0 수준).
   *
   * 동작 (true 일 때): low LOD (billboard) + 실 billboard 렌더 px (측정 pxDiameter ÷
   * bodyScale) < 4px 인 body (sun 포함 27 전수) 의 low variant quad 를 화면 고정 크기로
   * 역보정 + emissive boost. 판정 식·상수는 `glow-marker.ts` SSoT (PM 확정값 2026-06-13).
   */
  glowMarker?: boolean;

  /**
   * #675 — glow marker 의 모행성:위성 크기 비율 (PM 확정 기본 2:1).
   *
   * 위성 (parentId !== 'sun') 의 targetPx = GLOW_MARKER_TARGET_PX_PARENT / ratio.
   *  - 2 (기본): parent 4.5px / satellite 2.25px
   *  - `?ratio=` URL 파라미터로 디버그/후속 PM 튜닝 가능 (ADR §축 7 — 1~10 유한 수)
   *
   * glowMarker=false 면 미사용.
   */
  glowMarkerSatelliteRatio?: number;

  /**
   * #738 — 절차적 별 배경 + 은하수 띠 (`starfield.ts`).
   *
   * 기본값 **false** (core 라이브러리 보수 기본 — 기존 NullEngine 단위 테스트 무회귀, #675 레이어
   * 분리 정합). **기본 ON 은 web 레이어 결정** — `parseStarsVisible` (apps/web) 기본값이 true 이며
   * `?stars=off` 가 옵트아웃 (ADR §결정 7). false 면 starfield mesh 자체를 생성하지 않음 (연산 0).
   *
   * 동작 (true 일 때): `infiniteDistance=true` inverted sphere + 절차 fragment ShaderMaterial 을
   * clearColor 직후 1개 추가. floating-origin/tier/줌 불변 (엔진 레벨), `isPickable=false` (raycast
   * 비간섭), `renderingGroupId=0` (background queue — 모든 body/orbit/ring 이 그 위에 덮어씀).
   * ADR `docs/decisions/20260624-738-procedural-starfield.md`.
   *
   * #1373 — 별은 실측 카탈로그 쿼드 (`star-catalog.ts`) 가 그린다. 구는 은하수만 남았다. 카탈로그는
   * `starCatalogBaseUrl` 이 있을 때만 받는다 (이 옵션이 별 구를 만드는 시점 — 로드 또는 첫 ON).
   */
  starfield?: boolean;

  /**
   * #1373 — 별 카탈로그 (`star-catalog.bin`) 기준 URL (ADR `20261018-1373` 결정 D2 · T4). 예: `'/data/stars/'`.
   *
   * 미지정이면 fetch 하지 않는다 — 은하수만 보인다 (NullEngine 단위 테스트 무회귀, `surfaceMaskBaseUrl` 과 같은 레이어 분리:
   * core 는 web 라우팅을 모르고 파일명만 `STAR_CATALOG_FILE_NAME` 으로 갖는다). fetch 는 별 구가 처음 만들어질 때
   * (로드 `starfield` 또는 `setStarfieldVisible(true)`) 장면당 1회 — 소프트웨어 렌더는 web 이 별 구를 막으므로 받지 않는다 (R5).
   */
  starCatalogBaseUrl?: string;

  /**
   * #756 — 절차적 행성 표면 셰이더 (`procedural-planet-shader.ts`).
   *
   * 기본값 **false** (core 라이브러리 보수 기본 — 기존 NullEngine 단위 테스트 무회귀, #675/#738
   * 레이어 분리 정합). **기본 ON 은 web 레이어 결정** — `parseSurfaceVisible` (apps/web) 기본값이
   * true 이며 `?surface=off` 가 옵트아웃 (ADR §결정 4). false 면 `createBodyMesh`/`createBodyMeshMid`
   * 가 기존 StandardMaterial 경로를 그대로 탄다 (절차 셰이더 미적용 — 현행 동작 100% 복귀).
   *
   * 동작 (true 일 때): `SURFACE_TYPE_BY_BODY` 테이블 등록 body (등록 집합 = 그 테이블의 키) 의
   * high/mid variant 머티리얼을 절차 ShaderMaterial 로 교체 (base color = colorHint.hex 위 변조).
   * low (billboard) + tier-c (`forceOverride:'low'`, 고른 천체 제외 #1527) 는 자동 단색 (ADR §결정 3).
   * 미등록 body 는 같은 셰이더의 `Plain` 타입 (무늬 없음, #1445). ADR `docs/decisions/20260628-756-procedural-planet-surface.md`.
   */
  surfaceDetail?: boolean;

  /**
   * #1119 Amendment 4 — 지구 대륙 마스크 에셋 base URL (예: `'/textures/'`).
   *
   * 기본값 **undefined** (core 라이브러리 보수 기본 — `surfaceDetail` / `starfield` 동형 레이어
   * 분리). 미전달이면 셰이더의 `uMaskEnabled` 가 `0` 으로 고정돼 Amendment 3 시점 절차 경로와
   * **픽셀 동일**하고, 텍스처 fetch 자체가 발생하지 않는다 (NullEngine 단위 테스트 무회귀).
   *
   * **core 가 web 라우팅을 몰라야 하므로** 파일명만 코드 상수 테이블 (`SURFACE_MASK_BY_BODY`) 이
   * 보유하고 base URL 은 본 옵션으로 주입한다 (ADR §A4.3 결정 6 — 단방향 의존 유지).
   * `surfaceDetail=false` (`?surface=off`) 면 셰이더 자체가 생성되지 않아 본 옵션도 무효다.
   */
  surfaceMaskBaseUrl?: string;

  /**
   * #782 §A2 — 행성 self-rotation (자전).
   *
   * 기본값 **false** (core 라이브러리 보수 기본 — 기존 NullEngine 단위 테스트 무회귀, surfaceDetail
   * 동형). **기본 ON 은 web 레이어 결정** — `parseRotateEnabled` (apps/web) 기본값이 true 이며
   * `?rotate=off` 가 옵트아웃 (ADR §A2.3 결정 7). false 면 자전 정지 — 자전 도입 전 픽셀과 100% 동일
   * (snapshot 가드 격리).
   *
   * 동작 (true 일 때): `rotationPeriodHours` 데이터를 가진 body (조석 고정 천체 제외 — `TIDAL_LOCKS`) 의 host mesh 에
   * `rotationQuaternion = tilt(axialTilt) ∘ spin(spinAngle(jd))` 를 매 프레임 설정. 자전각은 jd 순수
   * 함수 (`(jd − epoch) × ω mod 2π`, 누적 금지 — frame-rate 독립·결정적). ring 있는 body 4개는
   * ring-anchor (비회전 tilt-only 노드) 로 ring disc 를 격리해 wobble 0 (ADR §A2.3 결정 1).
   * ⚠️ 지구만 `tilt(ε − π/2) ∘ spin(−ERA(jd))` — 실제 시각 기준 방향 (#1362, `self-rotation.ts`
   * `computeEarthOrientationQuaternion`).
   */
  selfRotation?: boolean;

  /**
   * #1215 — 지구 구름 레이어 (`cloud-layer.ts`, ADR `20260628-756` Amendment 10).
   *
   * 기본값 **false** (core 라이브러리 보수 기본 — `surfaceDetail` / `starfield` / `selfRotation` 동형
   * 레이어 분리). **기본 ON 은 web 레이어 결정** — `parseCloudsVisible` (apps/web) 기본값이 true 이며
   * `?clouds=off` 가 옵트아웃 (§A10.9 결정 8).
   *
   * **유효 조건 = `clouds && surfaceDetail`** — `?surface=off` 픽셀 diff `0` 계약 (D6) 이 구름도 함께
   * 꺼질 것을 요구한다. 비활성이면 구름 mesh **미생성** + 투명 정렬 함수 **미설치** — 구름 도입 전과
   * **같은 코드 경로**다 (`verify:1202` G6 재정의 §A10.10 의 전제).
   */
  clouds?: boolean;

  /**
   * #1226 — 지구 야간 도시 불빛 (표면 셰이더 혼입, ADR `20260628-756` Amendment 11).
   *
   * 기본값 **false** (core 라이브러리 보수 기본 — `clouds` 동형 레이어 분리). **기본 ON 은 web 레이어
   * 결정** — `parseNightLightsVisible` (apps/web) 기본값이 true 이며 `?nightlights=off` 가 옵트아웃.
   *
   * **유효 조건 = `nightLights && surfaceDetail`** (§A11.6) — `surfaceDetail=false` 면 절차 머티리얼이
   * 없으므로 구조적으로 성립한다. `clouds` 와 **독립**이다 (서로를 읽지 않는다). 비활성이면 같은 셰이더
   * 프로그램에서 `nightLightStrength = 0` 이라 합성이 정확한 no-op 이다.
   */
  nightLights?: boolean;

  /**
   * #1234 C2-H3 — 장면 구축 **단계 계측 훅** (계약 SSoT: `../engine/boot-phase.ts`).
   *
   * 구간이 **끝날 때마다** 그 구간 이름으로 호출된다. 소요 시간은 소비자가 직전 호출과의
   * 차로 계산한다 — core 는 시각을 재지 않는다. 미지정이면 호출 0 (도입 전과 같은 경로).
   *
   * 본 훅은 `bootstrapScene` 이 기다리는 `window.__solarScene` **노출 이전 구간**을 가르기
   * 위한 것이다. 장면 구축은 전부 동기라, 여기서 사라지는 시간은 자바스크립트 실행 시간
   * (mesh·머티리얼 생성 / 궤도 샘플링 / 물리 엔진 빌드) 이다.
   */
  onBootPhase?: BootPhaseHook;
}

/**
 * 태양계 씬 — JPL 궤도 요소 + Kepler 해석해로 천체 배치.
 *
 * B3 sun-earth 데모 씬을 대체한다 (데모 모듈 자체는 #844 에서 제거).
 * C4 (#16)에서 달 궤도 세부 조정, C5/C6에서 시간·카메라 시스템과 연동.
 */
export function createSolarSystemScene(
  scene: Scene,
  options: SolarSystemSceneOptions = {},
): SolarSystemSceneHandles {
  const {
    initialJulianDate = J2000_JD,
    showOrbitLines = true,
    physicsEngine = 'kepler',
    asteroidBeltN = 0,
    asteroidNbody = false,
    asteroidBelt: asteroidBeltAtLoad = false,
    kuiperBelt: kuiperBeltAtLoad = false,
    cometTails: cometTailsAtLoad = false,
    sunCorona: sunCoronaAtLoad = false,
    sunspots: sunspotsAtLoad = false,
    flares: flaresAtLoad = false,
    enableGR = false,
    grMode,
    integrator = 'velocity-verlet',
    ringRenderMode = 'shader',
    bodyScale = defaultBodyScale,
    onTierTransitionInputAttempts,
    glowMarker = false,
    glowMarkerSatelliteRatio = GLOW_MARKER_DEFAULT_SATELLITE_RATIO,
    starfield = false,
    starCatalogBaseUrl,
    surfaceDetail = false,
    surfaceMaskBaseUrl,
    selfRotation = false,
    clouds = false,
    nightLights = false,
    onBootPhase,
  } = options;
  // #1234 C2-H3 — 구간 종료 통지 (미주입 시 호출 0). 이름은 「방금 끝난 구간」이다.
  const phase = (name: string): void => onBootPhase?.(name);
  // #1370 — `initialJulianDate` 는 장면 시계 (UTC) 다. 위치 · 궤도선 · 띠 epoch · N-body 초기 상태는 TT 로 계산한다
  // (ADR `20261023-1370` §결정 P 진입점 1 — 초기값). 자전 · 구름은 첫 `updateAt(initialJulianDate)` 가 시계로 쓴다.
  const initialTtJd = clockJdToTt(initialJulianDate);
  // grMode 우선 — 미지정 시 enableGR (호환) 반영.
  const resolvedGrMode: GrMode = grMode ?? (enableGR ? 'single-1pn' : 'off');
  const SECONDS_PER_DAY = 86_400;

  const system = getSolarSystem();
  const bodiesById = new Map(system.bodies.map((b) => [b.id, b]));
  const meshes = new Map<string, Mesh>();
  const disposables: { dispose: () => void }[] = [];
  // 천체 데이터 로드 (첫 호출이면 JSON 파싱 + 파생값 계산, 이후는 모듈 캐시).
  phase('scene:system-data');

  // P12-A #298 — 활성 tier (ADR §1). 초기값 'solar' (전체 태양계 뷰).
  let activeTier: Tier = defaultInitialTier();
  const getTier = (): Tier => activeTier;

  // 배경 톤 — #845 simulation-core 와 동일 튜플 SSoT (color-utils, volt #69 숨은 상수).
  scene.clearColor = new Color4(...SCENE_CLEAR_COLOR_RGBA);

  // #738 — 절차적 별 배경 + 은하수 띠 (clearColor 위 background queue 레이어). 기본 false —
  // web 레이어가 `?stars=off` 옵트아웃으로 기본 ON 결정 (ADR §결정 7). infiniteDistance 가
  // floating-origin/tier/줌 불변을 엔진 레벨로 보장 → 별 추종 코드 0 (ADR §결정 1).
  //
  // #1265 §결정 3 — 핸들을 슬롯에 두어 런타임 토글이 같은 인스턴스를 켜고 끈다. 로드 분기 (`starfield`
  // 일 때만 생성) 와 생성 위치는 그대로다 — 슬롯 disposer 는 비어 있으면 no-op.
  let starfieldHandles: StarfieldHandles | null = starfield ? createStarfield(scene) : null;
  disposables.push({
    dispose: () => {
      starfieldHandles?.dispose();
      starfieldHandles = null;
    },
  });

  // #1373 — 실측 별 쿼드 (ADR 20261018-1373 결정 R1 · T3 · T4). `?stars=` 의 의미 (별 + 은하수) 는 그대로라
  // `setStarfieldVisible` 이 구와 쿼드를 함께 켜고 끈다. 쿼드는 카탈로그 fetch 완료 뒤 만들어지고 그 전엔 은하수만 보인다.
  //
  // 비동기 계약 (T4): fetch 는 장면당 1회 · 응답 시 장면이 dispose 됐으면 아무것도 만들지 않는다 · 만든 직후 **그 시점의**
  // 최신 의도 (`starfieldVisibleIntent`) 로 `setEnabled` (fetch 중 끈 토글이 응답 도착으로 다시 켜지지 않는다) · 실패는
  // `console.warn` 1회 + 은하수만 (재시도 없음 — 콘솔 에러 0 계약).
  let starfieldVisibleIntent = starfield;
  let starCatalogHandles: StarCatalogHandles | null = null;
  let starCatalogRequested = false;
  let starCatalogSceneDisposed = false;
  // #1373 PR2 — 파싱한 카탈로그는 별 쿼드와 별자리 선 (인덱스 결합 — 결정 D3) 이 함께 쓴다. 요청은 여전히 장면당 1회다.
  let starCatalog: StarCatalog | null = null;
  // 별 쿼드는 별 구가 한 번이라도 만들어진 뒤에만 만든다 — 별자리만 켠 로드 (`?stars=off&constellations=on`) 에서 카탈로그가
  // 도착해도 쿼드를 만들지 않고, 그 뒤 별 배경을 켤 때 만든다. 별자리를 쓰지 않는 경로는 PR1 과 같다 (요청 = 별 구 생성 시점).
  const ensureStarQuads = (): void => {
    if (starCatalog === null || starCatalogHandles !== null || starfieldHandles === null) return;
    starCatalogHandles = createStarCatalog(scene, starCatalog);
    starCatalogHandles.mesh.setEnabled(starfieldVisibleIntent);
  };
  /** 카탈로그 도착 시 소비자 (별 쿼드 · 별자리 선) 에 알린다. `ensureConstellationLines` 는 아래에서 정의된다. */
  const onStarCatalogReady: Array<() => void> = [];
  const requestStarCatalog = (): void => {
    if (starCatalogRequested || starCatalogBaseUrl === undefined) return;
    starCatalogRequested = true;
    const url = `${starCatalogBaseUrl}${STAR_CATALOG_FILE_NAME}`;
    void fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.arrayBuffer();
      })
      .then((buffer) => {
        if (starCatalogSceneDisposed || scene.isDisposed) return;
        const catalog = parseStarCatalog(buffer);
        if (!catalog) return;
        starCatalog = catalog;
        ensureStarQuads();
        for (const notify of onStarCatalogReady) notify();
      })
      .catch((err: unknown) => {
        if (starCatalogSceneDisposed) return;
        const message = err instanceof Error ? err.message : String(err);
        console.warn(`[star-catalog] ${url} 로드 실패 — 은하수만 표시한다 (${message})`);
      });
  };
  if (starfield) requestStarCatalog();
  disposables.push({
    dispose: () => {
      starCatalogSceneDisposed = true;
      starCatalogHandles?.dispose();
      starCatalogHandles = null;
    },
  });

  // #1373 PR2 — 별자리 선 (ADR 20261018-1373 결정 D3 · R6 · T1 · T4). 기본 꺼짐 — 로드 시 아무것도 받지 않는다 (web 이 첫
  // `setConstellationsVisible(true)` 를 보낼 때 요청). 비동기 계약은 별 쿼드 (T4) 와 같다: 파일마다 장면당 1회 · 응답 시 장면이
  // dispose 됐으면 만들지 않음 · 두 파일 (카탈로그 · 별자리) 이 모두 도착한 뒤 생성 · 생성 직후 최신 의도로 `setEnabled` ·
  // 실패는 `console.warn` 1회 (재시도 없음).
  let constellationsVisibleIntent = false;
  let constellationLines: ConstellationLinesHandles | null = null;
  let constellationEntries: ConstellationEntry[] | null = null;
  /** 결합 검사를 통과한 별자리 (라벨 대상) — 선 메시와 같은 시점에 정해진다. */
  let constellationLabels: Array<{
    entry: ConstellationEntry;
    dir: readonly [number, number, number];
  }> = [];
  let constellationsRequested = false;
  const ensureConstellationLines = (): void => {
    if (starCatalog === null || constellationEntries === null || constellationLines !== null)
      return;
    if (starCatalogSceneDisposed || scene.isDisposed) return;
    const valid = resolveConstellations(constellationEntries, starCatalog.count);
    // 생성 실패는 여기서 별자리 접두사로 경고한다 — 카탈로그가 별자리 파일보다 늦게 오면 이 함수는 카탈로그 fetch 의
    // `.then` 안에서 돌아, 잡지 않으면 `[star-catalog] … 로드 실패` 로 원인이 잘못 찍힌다 (PR #1376 리뷰 권고 4).
    // 별 쿼드는 그보다 먼저 만들어지므로 영향이 없다. 재시도는 없다 (두 파일은 장면당 1회씩만 도착한다).
    try {
      constellationLines = createConstellationLines(scene, starCatalog, valid);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      console.warn(`[constellations] 선 메시 생성 실패 — 별자리를 표시하지 않는다 (${message})`);
      return;
    }
    constellationLines.mesh.setEnabled(constellationsVisibleIntent);
    constellationLabels = valid.map((entry) => ({
      entry,
      dir: constellationLabelSceneDirection(entry),
    }));
  };
  onStarCatalogReady.push(ensureConstellationLines);
  const requestConstellations = (): void => {
    if (constellationsRequested || starCatalogBaseUrl === undefined) return;
    constellationsRequested = true;
    const url = `${starCatalogBaseUrl}${CONSTELLATIONS_FILE_NAME}`;
    void fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<unknown>;
      })
      .then((json) => {
        if (starCatalogSceneDisposed || scene.isDisposed) return;
        const entries = parseConstellations(json);
        if (!entries) return;
        constellationEntries = entries;
        ensureConstellationLines();
      })
      .catch((err: unknown) => {
        if (starCatalogSceneDisposed) return;
        const message = err instanceof Error ? err.message : String(err);
        console.warn(`[constellations] ${url} 로드 실패 — 별자리를 표시하지 않는다 (${message})`);
      });
  };
  disposables.push({
    dispose: () => {
      constellationLines?.dispose();
      constellationLines = null;
      constellationLabels = [];
    },
  });
  // 별 배경 (전체화면 절차 셰이더 머티리얼 1개). starfield=false 면 빈 구간.
  phase('scene:starfield');

  // 회귀 #372 fix — 행성 그림자측 인지 가능 ambient (AMBIENT_* 상수 SSoT, 단위 테스트 가드).
  // #773 — 절차 표면 셰이더가 이 HemisphericLight 식을 재현하므로 값은 PLANET_LIGHTING 으로도 전달.
  const ambient = new HemisphericLight(
    'hemi',
    new Vector3(AMBIENT_UP_DIR.x, AMBIENT_UP_DIR.y, AMBIENT_UP_DIR.z),
    scene,
  );
  ambient.intensity = AMBIENT_INTENSITY;
  ambient.groundColor = new Color3(
    AMBIENT_GROUND_COLOR_RGB.r,
    AMBIENT_GROUND_COLOR_RGB.g,
    AMBIENT_GROUND_COLOR_RGB.b,
  );

  // 태양 중심 포인트 라이트 (#773 — SUN_* 상수 SSoT, 절차 표면 셰이더와 공유).
  const sunLight = new PointLight('sun-light', new Vector3(0, 0, 0), scene);
  sunLight.intensity = SUN_INTENSITY;
  sunLight.diffuse = new Color3(SUN_DIFFUSE_RGB.r, SUN_DIFFUSE_RGB.g, SUN_DIFFUSE_RGB.b);

  // #773 Amendment 1 — 절차 표면 셰이더 광원 상수 묶음 (scene SSoT → createProceduralPlanetMaterial
  // 단방향 주입). PointLight/HemisphericLight 와 동일 값 (위 생성부) — 마법 숫자 중복 0 (volt #69).
  const planetLighting: PlanetLightingConstants = {
    sunIntensity: SUN_INTENSITY,
    sunDiffuse: [SUN_DIFFUSE_RGB.r, SUN_DIFFUSE_RGB.g, SUN_DIFFUSE_RGB.b],
    ambientIntensity: AMBIENT_INTENSITY,
    ambientGround: [
      AMBIENT_GROUND_COLOR_RGB.r,
      AMBIENT_GROUND_COLOR_RGB.g,
      AMBIENT_GROUND_COLOR_RGB.b,
    ],
    ambientSky: [AMBIENT_SKY_COLOR_RGB.r, AMBIENT_SKY_COLOR_RGB.g, AMBIENT_SKY_COLOR_RGB.b],
    ambientUp: [AMBIENT_UP_DIR.x, AMBIENT_UP_DIR.y, AMBIENT_UP_DIR.z],
  };
  // #773 — 태양 월드 위치 provider (scene-unit world). updateAt 가 매 프레임 sunLight.position 을
  // 갱신 (Floating Origin shift + tier scale 반영) → 셰이더 onBind 가 이 값으로 sunDir 계산.
  const sunPositionProvider = (): Vector3 => sunLight.position;
  // #773 — createBodyMesh/createBodyMeshMid 에 단방향 전달할 광원 배선 묶음 (surfaceDetail=true 일 때만 사용).
  const surfaceLightingArgs: SurfaceLightingArgs = {
    lighting: planetLighting,
    sunPositionProvider,
    // #1119 Amendment 4 — 마스크 base URL 단방향 주입 (미전달이면 절차 경로 고정).
    surfaceMaskBaseUrl,
    // #1226 Amendment 11 — 야간 도시 불빛 (유효 조건 `nightLights && surfaceDetail` — 이 묶음은
    // surfaceDetail=true 일 때만 소비된다). clouds 와 독립.
    nightLights,
    // #1360 결정 G4 — 달 위상 기준점 (물리 위치). 정의부 (`physicalPhaseAnchor`) 는 위치 버퍼 · `bodyFrame` 뒤에 있으므로
    // 화살표로 감싸 호출 시점에 읽는다 — onBind 는 draw 때만 불리고 장면 생성 중에는 불리지 않는다.
    sunDirectionAnchorProvider: (bodyId: string) => physicalPhaseAnchor(bodyId),
  };
  // 광원 (HemisphericLight + PointLight) + 셰이더 광원 상수 묶음.
  phase('scene:lights');

  // 각 바디 메쉬 생성 — Phase A: 생성 시점 tier 의 renderScale 로 실측 직경 계산 (ADR §주석 계약 §2).
  //
  // Tier 전환 시 mesh.scaling 을 **절대 값** `newScale / initialRenderScale` 로 설정한다.
  // 과거 `scaleInPlace(ratio)` 반복 호출은 부동소수점 누적 오차를 남겼다 (N2 권고).
  const bodyInitialRenderScale = activeTier; // 모든 body 가 동일 tier 로 생성됨 → Tier 만 기억하면 충분.
  for (const body of system.bodies) {
    const mesh = createBodyMesh(
      body,
      scene,
      activeTier,
      bodyScale,
      surfaceDetail,
      surfaceLightingArgs,
    );
    meshes.set(body.id, mesh);
  }
  // body high variant mesh 27개 + 머티리얼 생성. surfaceDetail=true 면 절차 표면
  // `ShaderMaterial` 과 `/textures/` 마스크 **요청**이 여기서 난다 (로드 완료는 비동기라
  // 이 구간에 포함되지 않는다 — 텍스처는 `__solarScene` 노출을 막지 않는다).
  phase('scene:body-meshes');

  // #782 §A2 — self-rotation 상태 (rotationPeriodHours 보유 body 만). selfRotation=false 면 빈 Map →
  // updateAt 자전 루프가 전체 skip (연산 0, 자전 정지 = 현행 픽셀 100% 복귀). ADR §A2.3 결정 5/7.
  const rotationStates = new Map<string, RotationState>();
  // ring-anchor: ring 있는 body 의 ring disc 를 host 자전에서 격리하는 비회전 tilt-only 노드
  // (ADR §A2.3 결정 1 — wobble 구조적 0). host 자전은 host mesh 에 직접, ring 은 이 anchor 자식으로.
  const ringAnchors = new Map<string, TransformNode>();
  // #1459 — 고리 면 법선 조회용. 한 천체의 고리 층은 모두 같은 면이라 첫 층만 둔다.
  const ringDiscs = new Map<string, Mesh>();
  // 자전각 quaternion 재사용 버퍼 (매 프레임 alloc 0 — cross-validate 고유 발견 1). body 별 out 은 각
  // mesh.rotationQuaternion 이 소유하므로 여기선 spin/tilt 중간 버퍼만 공유 (단일 프레임 순차 계산).
  const tmpSpinQuat = new Quaternion();
  const tmpTiltQuat = new Quaternion();
  const rotationEpoch = system.epoch;
  if (selfRotation) {
    for (const body of system.bodies) {
      // 조석 고정 천체는 아래 `tidalLocks` 가 방향을 정한다.
      if (TIDAL_LOCKS.some((lock) => lock.bodyId === body.id)) continue;
      const state = computeRotationState(body);
      if (state) {
        rotationStates.set(body.id, state);
        // host mesh 에 rotationQuaternion 을 쓰려면 초기화 필요 (Babylon 은 rotation Euler ↔ quaternion
        // 배타 — quaternion 설정 시 rotation Euler 무시). Identity 로 초기화 후 updateAt 이 매 프레임 갱신.
        const host = meshes.get(body.id);
        if (host) host.rotationQuaternion = Quaternion.Identity();
      }
    }
  }
  // #1512 · #1517 — 늘 같은 면을 상대로 향하는 천체. 자전을 끄면 (`?rotate=off`) 다른 천체처럼 회전하지 않는다.
  const tidalLocks = !selfRotation
    ? []
    : TIDAL_LOCKS.flatMap(({ bodyId, towardId, poleOrbitOf }) => {
        const host = meshes.get(bodyId);
        const orbit = poleOrbitOf && system.bodies.find((b) => b.id === poleOrbitOf)?.orbit;
        if (!host || !meshes.has(towardId) || (poleOrbitOf && !orbit)) return [];
        const pole = orbit
          ? orbitNormalInScene(orbit, new Vector3())
          : new Vector3(0, 0, toSceneZ(1));
        return [{ bodyId, towardId, pole, out: (host.rotationQuaternion = Quaternion.Identity()) }];
      });
  const tmpLockVectors = [new Vector3(), new Vector3(), new Vector3()] as const;
  /** 이번 시각의 위치로 상대를 향하는 방향을 다시 잡는다. 방향만 쓰므로 기준계 · 배율과 무관하다. */
  const syncTidalLocks = (): void => {
    const [toPartner, tmpPrime, tmpEast] = tmpLockVectors;
    for (const { bodyId, towardId, pole, out } of tidalLocks) {
      const from = worldPositions.get(bodyId);
      const to = worldPositions.get(towardId);
      if (!from || !to) continue;
      toPartner.set(to[0] - from[0], to[1] - from[1], toSceneZ(to[2] - from[2]));
      computeMutualLockQuaternion(toPartner, pole, tmpPrime, tmpEast, out);
    }
  };
  // 자전 상태 계산 (rotationPeriodHours 보유 body 한정 + 조석 고정 천체).
  phase('scene:self-rotation');

  // #1215 §A10.3 · §A10.6 · §A10.9 — 지구 구름 레이어. 유효 조건 `clouds && surfaceDetail` (결정 8).
  // 비활성이면 mesh 미생성 + 정렬 함수 미설치 → 구름 도입 전과 같은 코드 경로 (구조적 no-op).
  //  - 구조: earth host 의 **자식** shell (결정 1 — position·scaling·host 자전을 구조적으로 상속).
  //  - 정렬: 렌더링 그룹 0 투명 정렬을 **정렬 키 치환**으로 교체 (결정 4). host 계열 (host · mid · low ·
  //    구름) 은 host 의 `(alphaIndex, distance)` 로 치환되고 구름만 `rank 1` 이라 계열 블록 끝에 그려진다.
  //    lazy 생성 mid·low 는 `getVariantMesh` 생성 지점에서 계열에 등록한다 (런타임 ON 이전에 생성된 것은
  //    `setCloudsVisible` (a) 가 등록한다 — #1265).
  //    `null` 두 개는 RenderingGroup 생성자 기본값과 같다 (opaque · alphaTest → PainterSortCompare).
  const hostFamilies = new HostFamilyRegistry();
  let cloudLayer: CloudLayerHandles | null = null;
  // #1265 §결정 2 — 로드 경로의 본문을 **그대로** 두 클로저로 옮겼다. 로드는 같은 위치에서 1회 부르고,
  // 런타임 토글 (`setCloudsVisible`) 이 같은 함수를 다시 부른다 — 「런타임 ON = 로드 ON」 과
  // 「런타임 OFF = 로드 OFF」 가 구조로 성립하게 하는 것이 목적이다 (픽셀 계약 D5 · D6).
  const enableClouds = (): void => {
    const cloudBody = bodiesById.get(CLOUD_LAYER_BODY_ID);
    const cloudHost = meshes.get(CLOUD_LAYER_BODY_ID);
    if (!cloudBody || !cloudHost) return;
    const layer = createCloudLayer(
      scene,
      cloudBody,
      cloudHost,
      bodyInitialRenderScale,
      bodyScale,
      surfaceLightingArgs,
    );
    cloudLayer = layer;
    hostFamilies.registerHost(cloudHost);
    hostFamilies.registerMember(layer.mesh, cloudHost, CLOUD_SORT_RANK);
    // `_RenderSorted` 와 같은 카메라 (activeCamera.globalPosition, 부재 시 원점).
    const cameraFallback = Vector3.Zero();
    scene.setRenderingOrder(
      0,
      null,
      null,
      createHostFamilyTransparentSortCompare(
        hostFamilies,
        () => scene.activeCamera?.globalPosition ?? cameraFallback,
      ),
    );
  };
  // 로드 OFF 에서 부르면 no-op (정렬 함수를 건드리지 않는다 — 로드 OFF 의 dispose 경로 불변).
  // ⚠️ `setEnabled(false)` 로 대체하지 말 것 — 정렬 함수와 계열이 남아 로드 OFF 와 구조가 달라진다
  // (ADR `20260927-1265` 축 2 · `verify:1215` 헤더). `hostFamilies.clear()` 는 누적 방지 (§결정 2 교차검증 반영).
  const disableClouds = (): void => {
    if (!cloudLayer) return;
    scene.setRenderingOrder(0, null, null, null);
    cloudLayer.dispose();
    cloudLayer = null;
    hostFamilies.clear();
  };
  if (clouds && surfaceDetail) enableClouds();
  disposables.push({ dispose: disableClouds });
  // 지구 구름 shell (`clouds && surfaceDetail` 일 때만 mesh + 정렬 키 치환).
  phase('scene:clouds');

  // P11-B #289 — LOD mid/low variant lazy-create 저장소 (ADR 20260424-p11-b §축 4).
  //
  // mid (segments=12 low-poly sphere) / low (BILLBOARDMODE_ALL quad) 변형 메쉬는 **첫 전환 시점에**
  // 생성되어 `setEnabled(false)` 로 숨겨둔다. high variant (`meshes.get(id)`) 가 position/transform 의
  // 유일한 owner — mid/low 는 `parent = highMesh` 로 붙어 좌표 추종. `mesh.scaling` 은 high variant 만
  // 건드린다. **예외 1건 (ADR 20260613-675-glow-pixel-marker §축 2)**: low variant quad 는 glow marker
  // 의 화면 고정 크기 역보정 (`scaling = targetPx × bodyScale / pxDiameter`) 에 한해 자체 scaling 을
  // 사용한다. low quad 는 BILLBOARDMODE_ALL + parent 좌표 추종이므로 scaling 은 local 크기에만 작용 —
  // position owner 단일성 (계약의 본질) 은 불변. mid variant 는 여전히 금지.
  const midVariants = new Map<string, Mesh>();
  const lowVariants = new Map<string, Mesh>();
  /** 무늬 없는 공 — 저성능 모드에서 고른 천체 (#1527). 표면 셰이더를 쓰는 high · mid 와 따로 둔다. */
  const plainVariants = new Map<string, Mesh>();
  const bodyCurrentLod = new Map<string, LodVariant>();
  // LOD 집계 — getLodStats 반환 값 재사용 버퍼 (매 프레임 객체 할당 회피).
  const lodStats = { high: 0, mid: 0, low: 0, override: 'auto' as LodOverride, fading: 0 };
  // #388 — body 별 LOD raw 데이터 버퍼. runLodPass 가 매 프레임 in-place 갱신.
  // 배열 자체는 매 frame 동일 참조 — body 추가/제거 시에만 길이 조정. 행 객체도 mutable in-place.
  const lodInfo: LodBodyInfo[] = [];
  let lodOverride: LodOverride = 'auto';
  let pickedBodyLook: PickedBodyLook | undefined;
  // LOD cross-fade 상태 (ADR §축 3 — 200ms linear interp).
  // 각 body 의 전환 진행 상태 보관. `nowMs - startMs >= LOD_FADE_DURATION_MS` 이면 정착.
  interface LodFadeState {
    fromLevel: LodVariant;
    toLevel: LodVariant;
    startMs: number;
  }
  const lodFadeState = new Map<string, LodFadeState>();
  // ADR §축 3: UX 일관성 + headless 검증 안정화 (middle frame capture) 200ms 고정.
  const LOD_FADE_DURATION_MS = 200;

  // #675 — glow pixel marker: 현재 glow 상태인 body id 집합 (ADR 20260613-675 §축 1-3).
  // material (emissive) 토글은 상태 전이 시점 1회만 수행하기 위한 추적 (매 프레임 material 쓰기 회피
  // — Babylon shader cache 보존). glowMarker=false 면 본 Set 은 영구 비어있음 (연산 0 보장).
  const glowActiveBodies = new Set<string>();

  // P9 #254 PR-2.5 — rings 가 있는 행성에 shader 기반 3층 렌더.
  //   - 'shader' (기본): `densityProfile[]` uniform + GLSL 선형 보간
  //   - 'fallback': M1 InstancedMesh 입자 분포 (shader 실패 또는 `?ring=fallback`)
  //   - 'placeholder': PR-1 단색 disk (회귀 검증용)
  for (const body of system.bodies) {
    if (!body.rings || body.rings.length === 0) continue;
    const host = meshes.get(body.id);
    if (!host) continue;

    // R7 #641 — ring × bodyScale 결합 (ADR 20260610-r7 §축 2a, R7 유일 코어 인프라 확장).
    // body mesh 는 생성 시점 `× bodyScale` bake (createBodyMesh) 인데 ring disc 는 실반경 ×
    // renderScale 만이라, 미결합 시 saturn F ring outer (1.4018e8 m) 가 mesh 반경 (×48 =
    // 2.8929e9 m) 의 4.8% — 고리가 mesh 안에 완전히 묻힌다. host bodyScale 을 ring 반경에
    // rendering 시점 곱해 ring/body 비율 = 사실 비율 (saturn 2.326배) 자동 보존. 데이터 SSoT
    // (실측 km) 무수정. generic 결합이므로 jupiter ring 도 가시화 (R6 비-범위 해제 —
    // Behavior Change, ringAlphaHint 0.15 faint 처리로 PM "jupiter faint 대조" 충족).
    const hostBodyScale = bodyScale(body.id);
    const scaledRings = body.rings.map((r) => ({
      ...r,
      innerRadius: r.innerRadius * hostBodyScale,
      outerRadius: r.outerRadius * hostBodyScale,
    }));
    // R7 #641 §축 2b — 층별 colorHint → RGB tuple. 미지정 층은 undefined → DEFAULT `#887766` 폴백.
    const layerColors = body.rings.map((r) => {
      if (!r.colorHint?.hex) return undefined;
      const c = hexToColor3(r.colorHint.hex);
      return [c.r, c.g, c.b] as const;
    });

    // R8 #647 §축 2a — axial tilt (ring-only, 후보 A). 미지정 body 폴백 0 (jupiter 무회귀).
    // uranus 97.77° (세로 고리 — R8 핵심 showcase) / saturn 26.73° (R7 비-범위 동반 해소).
    const axialTiltRad = ((body.axialTiltDeg ?? 0) * Math.PI) / 180;

    let handles: RingPlaceholderHandles | RingShaderHandles;
    if (ringRenderMode === 'placeholder') {
      handles = createRingPlaceholder(scene, host, scaledRings, { tier: activeTier, axialTiltRad });
    } else {
      handles = createRingShaderMesh(scene, host, scaledRings, {
        forceFallback: ringRenderMode === 'fallback',
        tier: activeTier,
        layerColors,
        axialTiltRad,
        // R7 #641 §축 2c — ringAlphaHint (saturn 0.9 prominent / jupiter 0.15 faint).
        // 미지정 시 필드 생략 → shader 기본 0.6 (하위 호환).
        ...(body.ringAlphaHint !== undefined ? { ringAlpha: body.ringAlphaHint } : {}),
      });
    }
    disposables.push({ dispose: () => handles.dispose() });
    if (handles.meshes[0]) ringDiscs.set(body.id, handles.meshes[0]);

    // #782 §A2.3 결정 1 — ring wobble 격리. selfRotation + 이 body 가 자전하면 host mesh 가 spin 하는데
    // ring disc 가 host 자식이면 함께 spin → ring tilt 가 자전축 주위로 wobble (R8 세로 고리 붕괴).
    // ring-anchor (비회전 TransformNode) 로 ring disc 를 host 자전에서 격리한다: ring meshes 를 anchor
    // 자식으로 재parent (host 직속 해제) → host 자전 미상속. anchor 는 자체 rotation 0 이고 ring disc 는
    // 여전히 `rotation.x = RING_DISC_BASE_TILT_X + tiltRad` (tilt 보존 + #1130 기준면 보정). anchor 의 position/scaling 은 updateAt 이 host 값으로
    // 동기 (tier scale + origin shift 추종). host 자전(rotation) 만 상속 안 함 → wobble 구조적 0.
    // (cross-validate 이견 수용 1 의 scene graph 격리 — 역회전 보정 없이 구조로 해결.)
    if (selfRotation && rotationStates.has(body.id)) {
      const ringAnchor = new TransformNode(`${body.id}-ring-anchor`, scene);
      // 초기 host transform 복사 (첫 프레임 전 정합 — updateAt 이 이후 매 프레임 동기).
      ringAnchor.position.copyFrom(host.position);
      ringAnchor.scaling.copyFrom(host.scaling);
      for (const m of handles.meshes) m.parent = ringAnchor;
      ringAnchors.set(body.id, ringAnchor);
      disposables.push({ dispose: () => ringAnchor.dispose() });
    }
  }
  // 고리 (saturn/jupiter/uranus/neptune) — ring shader 머티리얼 + anchor 노드.
  phase('scene:rings');

  // 궤도선 — P12-A: tier 전환 시 재샘플링. 개별 Mesh 대신 LineSystem 하나로 통합해 draw call 감소 (#77).
  //
  // R4 #532 — ADR `20260520-r4-earth-moon-visualization.md` §결정 4:
  //   달 궤도 라인은 별도 LineSystem 으로 분리하여 earth focus 진입 시 색상 강조.
  //   - 일반 시점 (focusBodyIdForAssert !== 'earth'): MOON_ORBIT_COLOR_DEFAULT (Color3(0.30, 0.35, 0.50), #552 a11y 갱신 — WCAG 1.4.11 3.06:1 PASS)
  //   - earth focus 시점 (focusBodyIdForAssert === 'earth'): MOON_ORBIT_COLOR_EARTH_FOCUS (Color3(0.65, 0.7, 0.85)) — 명도 ~2.6배
  //   WebGL 한계로 LineSystem thickness 직접 조절 불가 → 색상 명도 강조로 ADR 의도 (시각 강조) 실현.
  //
  // #627 — satellite 궤도선 구조 결함 fix (ADR `20260606-627-satellite-orbit-structure-forensic.md` §5 옵션 A).
  //   R5 까지 moon 만 별도 LineSystem (parent 추적 + visual scale) 이었고 phobos/deimos/galilean 은
  //   sun 중심 `orbitLines` batch 로 처리 → parent 미추적 (position 0,0,0) + visual scale 미적용 →
  //   궤도선이 태양 원점에 잘못 렌더 (forensic 실측 vertex 54% 원점 밀집). moon 패턴을 parent 별
  //   `Map<string, LineSystem>` 으로 일반화 — earth/mars/jupiter 각 parent 의 모든 satellite 궤도를
  //   하나의 LineSystem 에 담고 (a) updateAt 에서 parent scene 좌표로 position 동기화 + (b)
  //   `getOrbitVisualScale(parentId)` scaling 적용. R7+ (titan/saturn moons) 자동 확장.
  let orbitLines: ReturnType<typeof MeshBuilder.CreateLineSystem> | null = null;
  // #627 — parentId → satellite 궤도 LineSystem (moon 의 'earth' 포함). moon 특수 케이스 제거.
  const satelliteOrbitLines = new Map<string, ReturnType<typeof MeshBuilder.CreateLineSystem>>();
  let orbitLinesVisible = showOrbitLines;
  /** #1501 — 샌드박스 실험. 있으면 위치 · 궤도 그림을 실험이 맡고, 사용자의 표시 · 엔진 설정은 그대로 보관된다. */
  let whatIf: { experiment: WhatIfExperiment; view: WhatIfViewHandles } | null = null;
  const orbitLinesShown = () => orbitLinesVisible && whatIf === null;

  // R4 #532 — moon orbit line 색상 SSoT (결정 4). #627 — moon 은 satelliteOrbitLines.get('earth').
  const MOON_ORBIT_COLOR_DEFAULT = new Color3(0.3, 0.35, 0.5); // #552 — WCAG 1.4.11 ≥ 3:1 (3.06:1) 충족. 톤 보존으로 EARTH_FOCUS 자연 그라데이션 유지
  const MOON_ORBIT_COLOR_EARTH_FOCUS = new Color3(0.65, 0.7, 0.85); // earth focus 강조 (~2.6배 명도)
  // #845 — planet 궤도선 색 SSoT (volt #69 숨은 상수). 과거 rebuildOrbitLines 의 리터럴과
  // 아래 satellite 기본색이 동일 튜플을 각자 선언 — 한쪽만 바꾸면 "동일 톤" 계약이 조용히 깨짐.
  const PLANET_ORBIT_COLOR = new Color3(0.25, 0.28, 0.4);
  // #627 — 일반 satellite 궤도선 색상 (moon 외 phobos/deimos/galilean). orbitLines (planet) 와 동일 톤.
  const SATELLITE_ORBIT_COLOR_DEFAULT = PLANET_ORBIT_COLOR;

  // #627 — parent 별 satellite 궤도 LineSystem 전체 안전 dispose (agy 보강 ① 다중 LineSystem
  // 라이프사이클). rebuildOrbitLines 재호출 + scene dispose 둘 다에서 호출되어 메모리 누수 차단.
  const disposeSatelliteOrbitLines = () => {
    for (const ls of satelliteOrbitLines.values()) ls.dispose();
    satelliteOrbitLines.clear();
  };

  // #1354 결정 V1 — 궤도 요소가 시간에 따라 도는 천체 (`rates` 보유 — 달) 를 담은 LineSystem. 현재 시각의 **평균 요소**
  // 타원으로 정점만 갱신한다 (`instance` — 재생성 금지: ADR 1265 결정 3 의 머티리얼 `uniqueId` 순서). 갱신 시점 =
  // 샘플링한 요소에서 Ω 또는 ϖ 가 `PRECESSING_ORBIT_LINE_THRESHOLD_RAD` 이상 돌았을 때 (시각 점프 포함 — 판정이 시각
  // 차가 아니라 요소 차라 점프도 같은 규칙에 걸린다).
  interface PrecessingOrbitLineGroup {
    readonly mesh: ReturnType<typeof MeshBuilder.CreateLineSystem>;
    /** LineSystem 의 선 순서대로의 천체 (율 없는 천체도 같은 LineSystem 에 있으면 함께 다시 샘플링 — 값은 불변). */
    readonly bodies: readonly LoadedCelestialBody[];
    /** 마지막으로 샘플링한 요소의 (Ω, ϖ) — 율 보유 천체만. */
    readonly sampled: Map<string, { node: number; perihelion: number }>;
  }
  let precessingOrbitLineGroups: PrecessingOrbitLineGroup[] = [];

  /**
   * 천체 1개의 궤도점 — 위성은 per-body 시각 배율을 곱한다 (R11 #721). `rebuildOrbitLines` 와 갱신이 같은 식을 쓴다.
   * #1366 — 샘플러는 데이터 공간 (순수 함수 계약) 이고, LineSystem 에 넣는 여기서 장면 좌표로 바꾼다 (`toSceneZ`).
   */
  const orbitLinePointsFor = (body: LoadedCelestialBody, jd: number): Vector3[] | null => {
    const sampled = sampleOrbitPoints(body, activeTier, jd);
    if (!sampled) return null;
    const pts = isSatelliteOrbit(body.parentId)
      ? sampled.map((p) => p.scale(getOrbitVisualScale(body.parentId!, body.id)))
      : sampled;
    for (const p of pts) p.z = toSceneZ(p.z);
    return pts;
  };

  /** 율 보유 천체의 현재 (Ω, ϖ) — 정규화하지 않은 연속값 (`elementsAt` 결과) 이라 차를 그대로 문턱과 비교한다. */
  const secularAnglesAt = (body: LoadedCelestialBody, jd: number) => {
    const el = elementsAt(body.orbit!, jd);
    return {
      node: el.longitudeOfAscendingNode,
      perihelion: el.longitudeOfAscendingNode + el.argumentOfPeriapsis,
    };
  };

  const registerPrecessingGroup = (
    mesh: ReturnType<typeof MeshBuilder.CreateLineSystem>,
    bodies: readonly LoadedCelestialBody[],
    jd: number,
  ) => {
    const sampled = new Map<string, { node: number; perihelion: number }>();
    for (const b of bodies) if (hasSecularRates(b)) sampled.set(b.id, secularAnglesAt(b, jd));
    precessingOrbitLineGroups.push({ mesh, bodies, sampled });
  };

  /**
   * #1354 결정 V1 — 율 보유 천체의 궤도선을 시각 `jd` 의 평균 요소로 갱신 (문턱을 넘은 그룹만). `updateAt` 이 매 프레임
   * 부른다 — 율 보유 천체가 없으면 그룹이 비어 연산 0.
   */
  const refreshPrecessingOrbitLines = (jd: number) => {
    for (const group of precessingOrbitLineGroups) {
      let stale = false;
      for (const [id, prev] of group.sampled) {
        const now = secularAnglesAt(bodiesById.get(id)!, jd);
        if (
          Math.abs(now.node - prev.node) >= PRECESSING_ORBIT_LINE_THRESHOLD_RAD ||
          Math.abs(now.perihelion - prev.perihelion) >= PRECESSING_ORBIT_LINE_THRESHOLD_RAD
        ) {
          stale = true;
          break;
        }
      }
      if (!stale) continue;
      const lines = group.bodies.map((b) => orbitLinePointsFor(b, jd)!);
      MeshBuilder.CreateLineSystem(group.mesh.name, { lines, instance: group.mesh }, scene);
      for (const id of group.sampled.keys()) {
        group.sampled.set(id, secularAnglesAt(bodiesById.get(id)!, jd));
      }
    }
  };

  const rebuildOrbitLines = (jd: number) => {
    // 기존 라인 제거 후 현재 tier 의 renderScale 로 재샘플링.
    precessingOrbitLineGroups = [];
    if (orbitLines) {
      orbitLines.dispose();
      orbitLines = null;
    }
    // #627 — satellite 궤도 LineSystem 전체 안전 dispose (agy 보강 ①). tier 전환마다 재호출되므로
    // Map 전체 순회 dispose 없이는 매 전환마다 LineSystem 누수.
    disposeSatelliteOrbitLines();

    // planet 궤도 (sun 중심) batch + parent 별 satellite 궤도 batch 분리 수집.
    const batches: Vector3[][] = [];
    const batchBodies: LoadedCelestialBody[] = [];
    // #627 — parentId → 해당 parent 의 satellite 궤도점 배열 묶음 (한 LineSystem 에 다수 satellite).
    const satellitePtsByParent = new Map<string, Vector3[][]>();
    const satelliteBodiesByParent = new Map<string, LoadedCelestialBody[]>();
    for (const body of system.bodies) {
      if (!body.orbit) continue;
      // defense-in-depth #5 (이슈 #439): R-Phase 미진입 body 는 본체가 점 수준이라
      // 궤도선만 그리면 시각 혼란. R_PHASE_BODY_ALLOWLIST SSoT 직접 참조 (BODY_SCALE 의존 역전 회피).
      if (!(R_PHASE_BODY_ALLOWLIST as readonly string[]).includes(body.id)) continue;
      // #1354 결정 V1 — 시각 `jd` 의 요소로 샘플링 (율 없는 천체는 시각 무관하게 같은 점). 위성은 per-body 시각
      //   배율까지 곱한 점이다 — 정점 갱신 (`refreshPrecessingOrbitLines`) 과 같은 함수 `orbitLinePointsFor`.
      const pts = orbitLinePointsFor(body, jd);
      if (!pts) continue;
      // #627 — satellite (parentId !== 'sun') 는 parent 별 별도 LineSystem (parent 추적 + visual scale).
      //   sampleOrbitPoints 는 parent 0 원점 기준 ellipse 점을 반환하므로 sun 중심 batch 에 넣으면
      //   태양 원점에 잘못 렌더된다 (forensic 결함). 분류 정책은 isSatelliteOrbit 단일 SSoT (단위 테스트 가드).
      if (isSatelliteOrbit(body.parentId)) {
        // R11 #721 — per-body orbit visual scale 적용 (점 좌표에 직접 곱).
        //   #627 까지는 parent 별 단일 LineSystem 의 `.scaling` 으로 visual scale 일괄 적용했으나,
        //   saturn 위성 4개 (값은 `orbit-visual-scale.ts` SSoT) 가 per-body 로 서로 다른
        //   scale 을 가지면서 같은 LineSystem 에 묶이면 단일 `.scaling` 으로 표현 불가.
        //   → 점 좌표 생성 시점에 per-body scale 을 곱하고 LineSystem `.scaling` 은 1.0 으로 통일.
        //   per-body 미정의 위성 (moon/galilean/titania/triton 등) 은 parent 룩업 fallback 으로 동일값 →
        //   기존 LineSystem `.scaling` × 동일 결과 (회귀 0). resolveWorld 의 mesh position 과 동일 scale 정합.
        //   ADR 20260620-721 §축 2 (Concrete Prediction "코드 0 보장 불가 축").
        //   #1354 — 곱셈은 `orbitLinePointsFor` 로 옮겼다 (위 `pts` 가 이미 배율 적용 점).
        const arr = satellitePtsByParent.get(body.parentId!) ?? [];
        arr.push(pts);
        satellitePtsByParent.set(body.parentId!, arr);
        const bodiesArr = satelliteBodiesByParent.get(body.parentId!) ?? [];
        bodiesArr.push(body);
        satelliteBodiesByParent.set(body.parentId!, bodiesArr);
      } else {
        batches.push(pts);
        batchBodies.push(body);
      }
    }
    if (batches.length > 0) {
      // #1354 — 율 보유 천체가 든 LineSystem 만 `updatable` (정점 갱신 대상). 그 밖은 생성 옵션이 현행 그대로다.
      const precessing = batchBodies.some(hasSecularRates);
      orbitLines = MeshBuilder.CreateLineSystem(
        'orbit-lines',
        precessing ? { lines: batches, updatable: true } : { lines: batches },
        scene,
      );
      if (precessing) registerPrecessingGroup(orbitLines, batchBodies, jd);
      // 일반 (planet) 궤도선. satellite orbit 은 satelliteOrbitLines 별도 SSoT.
      // 본 색상은 #552 a11y fix 비대상 (moon orbit 만 WCAG 1.4.11 격차였음).
      // #845 — 리터럴 → PLANET_ORBIT_COLOR SSoT (satellite 기본색과 동일 톤 계약 명시).
      orbitLines.color = PLANET_ORBIT_COLOR;
      orbitLines.isVisible = orbitLinesShown();
    }

    // #627 — parent 별 satellite 궤도 LineSystem 생성 (moon 패턴 일반화).
    for (const [parentId, ptsBatches] of satellitePtsByParent) {
      const groupBodies = satelliteBodiesByParent.get(parentId)!;
      const precessing = groupBodies.some(hasSecularRates);
      const ls = MeshBuilder.CreateLineSystem(
        `satellite-orbit-line-${parentId}`,
        precessing ? { lines: ptsBatches, updatable: true } : { lines: ptsBatches },
        scene,
      );
      if (precessing) registerPrecessingGroup(ls, groupBodies, jd);
      // 색상 — earth (moon) 는 a11y 강조 색상 (#552), 나머지 satellite 는 planet 톤.
      // earth 초기 색상은 default — focus 상태에 따라 setMoonOrbitHighlight 가 갱신.
      // (focusBodyIdForAssert TDZ 회피 위해 default 로 시작. tier 전환 후 setFocusOrigin 이
      //  setMoonOrbitHighlight('earth') 재호출해 강조 복원.)
      ls.color = parentId === 'earth' ? MOON_ORBIT_COLOR_DEFAULT : SATELLITE_ORBIT_COLOR_DEFAULT;
      ls.isVisible = orbitLinesShown();
      // R11 #721 — visual scale 은 위 점 좌표 생성 시점에 per-body 로 이미 곱해졌다 (scaledPts).
      //   #627 까지는 여기서 LineSystem `.scaling` 으로 일괄 적용했으나, saturn 위성 per-body scale
      //   (titan/rhea/enceladus/iapetus 4개 상이) 이 같은 LineSystem 에 묶이면 단일 `.scaling` 표현 불가.
      //   따라서 `.scaling` 은 1.0 (default) 유지 — 이중 적용 방지. resolveWorld mesh position 도 동일
      //   per-body scale 곱해진 좌표라 정합. ADR 20260620-721 §축 2.
      // position 은 parent 가 매 프레임 공전하므로 updateAt 루프에서 parent scene-unit 좌표로 동기화.
      // 초기 position 은 default (0,0,0) — 첫 updateAt 호출 시점에 갱신됨.
      satelliteOrbitLines.set(parentId, ls);
    }
  };

  /**
   * R4 #532 — moon orbit line 색상 강조 토글 (ADR §결정 4).
   *
   * earth focus 진입 / 해제 시 호출되어 moon orbit line 색상을 default ↔ earth-focus 강조 사이 전환.
   * rebuildOrbitLines 가 tier 전환 시 호출되어 초기값으로 재설정되므로, focus 변경 시점에 별도 호출 필요.
   */
  const setMoonOrbitHighlight = (focusedBodyId: string | null) => {
    // #627 — moon 궤도는 satelliteOrbitLines.get('earth') (parent='earth' LineSystem).
    const earthOrbitLine = satelliteOrbitLines.get('earth');
    if (!earthOrbitLine) return;
    earthOrbitLine.color =
      focusedBodyId === 'earth' ? MOON_ORBIT_COLOR_EARTH_FOCUS : MOON_ORBIT_COLOR_DEFAULT;
  };
  rebuildOrbitLines(initialTtJd);
  // 궤도선 — body 별 샘플링 (혜성 e≥0.6 은 256 seg) + LineSystem 빌드. 정점 수가 가장 많은 구간.
  phase('scene:orbit-lines');
  disposables.push({
    dispose: () => {
      orbitLines?.dispose();
      orbitLines = null;
      // #627 — satellite 궤도 LineSystem 전체 dispose (agy 보강 ① — Map 순회 안전 dispose).
      disposeSatelliteOrbitLines();
    },
  });

  // 재사용 버퍼 — 프레임당 Map/Vec3 재할당을 피한다 (#76).
  // Vec3Double은 readonly 튜플이라 내부 계산 버퍼는 mutable tuple로 유지.
  type MutVec3 = [number, number, number];
  const localPositions = new Map<string, MutVec3>();
  const worldPositions = new Map<string, MutVec3>();
  const ZERO: MutVec3 = [0, 0, 0];
  for (const body of system.bodies) {
    localPositions.set(body.id, [0, 0, 0]);
    worldPositions.set(body.id, [0, 0, 0]);
  }
  const resolved = new Set<string>();

  /**
   * `sun-light` PointLight 를 현재 origin/scale 기준 scene 좌표로 동기 (#1204).
   *
   * mesh.position 과 **완전히 같은 3단 변환** (ADR `20260422-floating-origin.md` §3:
   * world(m) → local(m, origin shift) → scene unit(× renderScale)) 을 쓴다. 광원은 셰이더
   * `uSunDirection = normalize(sunPos − meshAbsPos)` 의 한쪽 피연산자이므로 (`sunPositionProvider`
   * → `procedural-planet-shader.ts` onBind), mesh 와 **다른 기준계**에 있으면 그 차가 물리적으로
   * 무의미해진다.
   *
   * ## 왜 함수로 뽑았나 (#1204 회귀의 원인)
   *
   * 종전에는 이 수식이 `updateAt` 안에만 있었다. `setTier` 는 origin/scale 을 바꾼 뒤 mesh 와
   * ring-anchor 만 즉시 재계산하고 광원은 두고 갔고, `updateAt` 은 `timeChanged` 바인딩이라
   * (`sim-canvas.tsx` 의 `instance.on('timeChanged', …)`) tier 전환 프레임을 메우지 못한다.
   * 그 결과 T2(origin `[0,0,0]`, 태양이 Heliocentric 원점 근처라 광원 ≈ 원점) → T3(origin 이
   * focus body 로 이동, mesh 가 원점) 전환 프레임에서 **두 피연산자가 동시에 원점** → 그 차가
   * 영벡터가 된다. 셰이더가 이 값을 받으면 `ndl = dot(N, 0) ≡ 0` 이다.
   *
   * 지속 시간은 시간 재생 여부에 종속된다 — 실측(로컬, `?gpu=a&focus=earth`, 휠 -100):
   * 재생 중이면 다음 프레임 `updateAt` 이 정정해 **1 프레임**, `?speed=0` 이면 `TimeController.tick`
   * 이 `scale === 0` 에서 false 를 반환해 `timeChanged` 자체가 끊기므로 관측 종료 시점까지 **지속**된다.
   *
   * ## draw 도달 여부는 시나리오마다 반대다 (PR #1206 리뷰 B1 정정)
   *
   * 초판 주석은 「`earth` 절차 mesh 가 내내 `isVisible=false` 라 영벡터가 draw 에 도달하지 않는다」를
   * 위 재현 경로 **전체**의 사실로 적었다. 그것은 `pause` 에서만 참이다. 셰이더와 **같은 두 입력**
   * (`sunPositionProvider()` / `mesh.getAbsolutePosition()`) 을 절차 머티리얼 `onBindObservable` 에서
   * 계측했고, reviewer 1 회 + 본 브랜치 재현 1 회의 **독립 두 세션이 같은 결론**을 냈다:
   *
   *  - `play`  — `earth` 가 관측 전 프레임 `isVisible=true` 이고 머티리얼이 매 프레임 bind 된다.
   *              결함 주입판에서 **영벡터가 bind 시점에 도달**했다 (두 세션 각각 1 회, `tier="body"`,
   *              `mesh="earth"`). 즉 `play` 에서는 영벡터가 draw 에 닿는다.
   *  - `pause` — [#1205 이전 실측] `earth` 는 관측 전 프레임 `isVisible=false` 이고 `earth-lod-low`
   *              가 그려져 절차 머티리얼 bind 가 **0 회**였다. 영벡터가 draw 에 도달하지 않았다.
   *
   * 두 시나리오가 갈렸던 이유는 구조다 — LOD 가시성 선택도 `updateAt` 안에 있었으므로
   * `scale === 0` 이면 광원뿐 아니라 **LOD 도 함께 동결**됐다.
   *
   * ⚠️ **`pause` 쪽 전제는 #1205 로 해소됐다.** LOD 는 프레임 위상(`runFramePass`)으로 분리되어
   * 일시정지에서도 갱신되므로, 이제 `pause` 에서도 focus body 가 high LOD 로 착지해 절차 머티리얼이
   * bind 된다. 즉 위 「bind 0 회」는 **#1205 이전에만 참**이다. 반면 **광원은 여전히 시간 위상**에
   * 남아 있으므로 (`syncSunLightPosition` 은 `updateAt` 안) 아래 `setTier` 즉시 동기가 없으면
   * 영벡터가 `pause` 에서 지속된다 — 즉 본 함수의 존재 이유는 불변이고, 오히려 **`pause` 에서
   * 영벡터가 draw 에 도달하게 됐으므로 그 필요성이 커졌다**.
   *
   * ⚠️ **직관과 반대다**: 지속되는 쪽(`pause`)이 픽셀 무영향이고, 1 프레임인 쪽(`play`)이 화면에
   * 닿는다. `pause` 진입 후 캔버스 중앙 200×200 평균 휘도는 결함 주입판과 수정판이 같았다
   * (reviewer 실측 `meanLum 9.077` / `maxLum 21.0934`).
   *
   * 그래도 본 수정이 보장하는 범위는 **광원이 mesh 와 같은 기준계에 있다**까지다 — 밝기 자체는 재지
   * 않았다. `pause` 에서 절차 표면이 그려지지 않던 LOD 착지는 **#1205 에서 닫혔다**
   * (ADR `docs/decisions/20260907-1205-frame-phase-vs-time-phase.md`).
   *
   * 호출부가 둘로 갈린 것이 재발 조건이었으므로 수식을 여기 한 곳에만 둔다. 새 tier 경로가
   * 생기면 이 함수를 부르면 된다.
   *
   * origin 을 튜플이 아니라 **스칼라 3개**로 받는다. (a) 위 재사용 버퍼 주석(#76)의 「프레임당
   * 재할당 회피」를 지키고, (b) `updateAt` 이 넘기는 값은 진입 시 **스냅샷한** `ox/oy/oz` 라
   * 호출 시점의 `floatingOrigin.originOffset` 과 **다르다** — 그 사이 primary follow 의
   * `setOriginToBody` 가 `#originOffset` 을 **새 배열로 재할당**하기 때문이다
   * (`coords/floating-origin.ts`). in-place mutate 가 아니므로 배열을 미리 캡처해 두면 그 자체는
   * 스냅샷으로 남는다 — 위험한 것은 호출 지점에서 `originOffset` 을 **다시 읽는** 경로다
   * (#380 가드 C 순서). 배열을 넘기게 두면 무심코 그 재-read 값을 직접 넘겨 mesh 와 다른 기준계를
   * 쓰기 쉬우므로 신호를 남긴다.
   */
  const syncSunLightPosition = (ox: number, oy: number, oz: number, scale: number): void => {
    const sunWorld = worldPositions.get('sun') ?? ZERO;
    sunLight.position.set(
      (sunWorld[0] - ox) * scale,
      (sunWorld[1] - oy) * scale,
      toSceneZ((sunWorld[2] - oz) * scale),
    );
  };

  /**
   * #1318 — 궤도선 LineSystem 의 position 을 모체의 로컬 장면 좌표로 맞춘다 (body mesh 와 같은 기준계).
   *
   * 궤도점은 모체 원점 기준으로 샘플링된다 (`sampleOrbitPoints`). 따라서 LineSystem 을 모체 자리에 놓아야
   * 궤도선이 천체를 지난다:
   *  - 태양 중심 `orbitLines` (행성 · 왜소행성 · 혜성 · 소행성) → 태양 로컬 좌표
   *  - 위성 `satelliteOrbitLines` (#627) → 모체 로컬 좌표
   *
   * 결함 (#1318 실측): 종전에는 위성 쪽만 `updateAt` 에서 동기화하고 `orbitLines` 는 원점 (0,0,0) 에 두었다.
   * T1/T2 는 floating origin 이 [0,0,0] 이라 태양 로컬 = 원점이어서 드러나지 않았다. T3 (body) 포커스는
   * `setOriginToBody(focus)` 로 원점이 포커스 천체로 옮겨 가므로, 궤도선이 **포커스 천체 중심**으로 그려졌다
   * (천체-궤도선 거리 / 태양 거리 — 세레스 포커스 세레스 0.04 · 베스타 포커스 화성 0.15~0.30).
   *
   * 호출부는 body mesh.position 을 쓰는 두 곳과 같다 — 시간 위상 `updateAt` 과 `placeSceneInFrame` (기준계 변경).
   * `setTier` 는 `rebuildOrbitLines` 로 LineSystem 을 새로 만들어 position 이 (0,0,0) 으로 돌아가는데,
   * 일시정지 (`updateAt` 미발동) 중 tier 전환이면 다음 `updateAt` 까지 그 값이 남는다 — 위성 궤도선도
   * 같은 경로라 함께 여기서 맞춘다. origin 을 스칼라로 받는 이유는 `syncSunLightPosition` 과 같다.
   */
  const syncOrbitLinePositions = (ox: number, oy: number, oz: number, scale: number): void => {
    if (orbitLines) {
      const sunWorld = worldPositions.get('sun') ?? ZERO;
      orbitLines.position.set(
        (sunWorld[0] - ox) * scale,
        (sunWorld[1] - oy) * scale,
        toSceneZ((sunWorld[2] - oz) * scale),
      );
    }
    for (const [parentId, ls] of satelliteOrbitLines) {
      const parentWorld = worldPositions.get(parentId);
      if (parentWorld) {
        ls.position.set(
          (parentWorld[0] - ox) * scale,
          (parentWorld[1] - oy) * scale,
          toSceneZ((parentWorld[2] - oz) * scale),
        );
      }
    }
  };

  /**
   * #1319 결정 2 — body `mesh.position` 이 마지막으로 쓰인 기준계 `(origin, scale)` 스냅샷.
   *
   * 띠 입자는 draw 직전에 **이 값**을 읽는다 (`belt-particles.ts` 머리말). `floatingOrigin.originOffset` 을
   * 그때 다시 읽으면 안 된다 — `updateAt` 은 mesh 루프 **뒤에** primary follow 의 `setOriginToBody` 를 부르므로
   * (#380 가드 C) draw 시점의 `originOffset` 은 이미 다음 프레임 origin 이다 (`syncSunLightPosition` 주석과 같은 함정).
   *
   * 기록 지점은 body mesh.position 을 쓰는 두 곳뿐이다 — `updateAt` 루프 · `placeSceneInFrame` (`setTier` · `shiftFrame` 이 부른다).
   * 새 mesh.position 쓰기 경로가 생기면 `recordBodyFrame` 도 함께 불러야 한다.
   *
   * 초기값: 장면 생성 시점의 floating origin 은 [0,0,0] 이고 scale 은 초기 tier 값이다 — 첫 `updateAt` 이 덮어쓴다.
   */
  const bodyFrame: BodyReferenceFrame = {
    originX: 0,
    originY: 0,
    originZ: 0,
    scale: renderScaleForTier(activeTier),
  };
  const recordBodyFrame = (ox: number, oy: number, oz: number, scale: number): void => {
    bodyFrame.originX = ox;
    bodyFrame.originY = oy;
    bodyFrame.originZ = oz;
    bodyFrame.scale = scale;
  };

  /**
   * #1360 결정 G3 — `updateAt` 이 이번 프레임 위치를 어느 경로로 썼는가. `activeEngine` 만으로는 정할 수 없다 —
   * N-body 엔진을 골랐어도 엔진 인스턴스가 아직 없으면 `updateAt` 은 Kepler 경로로 떨어진다 (`updateAt` 첫 분기).
   */
  let positionSource: 'kepler' | 'nbody' = 'kepler';

  /**
   * #1360 결정 G3 — 장면이 이번 프레임에 쓴 「위성 배율을 곱하기 **전**」 모체 기준 위치 [m] 를 `out` 에 쓴다.
   *
   *  - Kepler 경로: `localPositions` — `resolveWorld` 가 `getOrbitVisualScale` 을 곱하기 **전** 값.
   *  - N-body 경로: 엔진 위치의 차 `world[id] − world[parent]` — 이 경로는 배율을 곱하지 않는다 (ADR 1341 Amendment 3).
   *
   * ⚠️ **이 함수는 위성 배율과 「독립」 이 아니다 — 배율이 어디서 곱해지는지에 의존한다** (#1354 교훈). 지금은 Kepler
   * 경로만 곱하므로 Kepler 는 곱하기 전 버퍼를, N-body 는 엔진 차를 읽는다. N-body 경로가 배율을 곱하게 바뀌면 N-body
   * 분기도 「곱하기 전」 값을 읽도록 함께 바뀌어야 한다. 이 의존은 `solar-system-scene-physical-phase.test.ts` (DoD D2 —
   * 배율 30 ↔ 1 에서 출력 비트 동일) 가 고정한다.
   */
  const physicalLocalInto = (id: string, out: MutVec3): MutVec3 => {
    const body = bodiesById.get(id);
    if (!body?.parentId) {
      out[0] = 0;
      out[1] = 0;
      out[2] = 0;
      return out;
    }
    if (positionSource === 'kepler') {
      const local = localPositions.get(id) ?? ZERO;
      out[0] = local[0];
      out[1] = local[1];
      out[2] = local[2];
      return out;
    }
    const world = worldPositions.get(id) ?? ZERO;
    const parentWorld = worldPositions.get(body.parentId) ?? ZERO;
    out[0] = world[0] - parentWorld[0];
    out[1] = world[1] - parentWorld[1];
    out[2] = world[2] - parentWorld[2];
    return out;
  };

  const tmpPhysicalLocal: MutVec3 = [0, 0, 0];
  const tmpPhaseAnchor = new Vector3();
  /**
   * #1360 결정 G4 — 절차 셰이더 `uSunDirection` 의 기준점 (장면 단위). 달만 물리 위치
   * `모체 메시 + physicalLocal × bodyFrame.scale` 을 돌려주고, 그 밖은 `null` (셰이더가 메시 위치를 쓴다 — 현행).
   *
   * 배율은 메시 위치에만 남고 위상은 배율 전 값을 쓴다 (principles §1 — rendering 시점 분리). 다른 위성은 메시
   * 위치 기준이라 화면 기하 위상이지만 범위 밖이다 — 「독립」 이 아니라 **미처리** (ADR §비-범위).
   *
   * `bodyFrame.scale` 은 메시 위치가 마지막으로 쓰인 배율이다 (`recordBodyFrame`) — 모체 메시 위치와 같은
   * 기준계라 차가 물리적으로 의미를 갖는다 (`syncSunLightPosition` 의 #1204 계약과 같은 논거).
   */
  const physicalPhaseAnchor = (bodyId: string): Vector3 | null => {
    if (!PHYSICAL_PHASE_BODY_IDS.has(bodyId)) return null;
    const parentId = bodiesById.get(bodyId)?.parentId;
    const parentMesh = parentId ? meshes.get(parentId) : undefined;
    if (!parentMesh) return null;
    physicalLocalInto(bodyId, tmpPhysicalLocal);
    const s = bodyFrame.scale;
    const p = parentMesh.getAbsolutePosition();
    // #1366 — physicalLocal 은 데이터 공간 변위라 장면 메시 위치에 더하기 전에 z 를 장면으로.
    tmpPhaseAnchor.set(
      p.x + tmpPhysicalLocal[0] * s,
      p.y + tmpPhysicalLocal[1] * s,
      p.z + toSceneZ(tmpPhysicalLocal[2]) * s,
    );
    return tmpPhaseAnchor;
  };

  /**
   * #1360 PR2 — 월식 그림자 상태. `computedLunarShadow` 는 이번 시각의 판정식 출력 (`updateAt` 이 프레임당 1회 갱신),
   * `appliedLunarShadow` 는 토글을 반영해 머티리얼에 실제로 쓴 값이다.
   *
   * 기하 입력 = 결정 G3 의 `physicalLocalInto` — 달은 `moon − earth`, 태양은 `−(earth − sun)` (지구 중심, 배율 전 [m]).
   * ⚠️ `physicalLocalInto` 와 같은 의존을 갖는다 — 위성 배율이 Kepler 경로에서만 곱해진다는 구조에 기대며, 「배율과 독립」
   * 이 아니다 (`solar-system-scene-eclipse-shadow.test.ts` 가 배율 30 ↔ 1 비트 동일로 고정한다).
   */
  let eclipseShadowsEnabled = true;
  const computedLunarShadow = noEclipseShadowUniforms();
  const appliedLunarShadow = noEclipseShadowUniforms();
  const noShadow = noEclipseShadowUniforms();
  const tmpEclipseMoon: MutVec3 = [0, 0, 0];
  const tmpEclipseSun: MutVec3 = [0, 0, 0];
  // 반경 = 위성 · 모체 · 체인 뿌리의 데이터 `radius` — 사건 판정과 **같은 함수** (`eclipseRadiiOf`). 없으면 그림자 없음.
  const lunarShadowRadii = eclipseRadiiOf(bodiesById, LUNAR_ECLIPSE_SHADOW_BODY_ID);
  // #1360 PR3 — 일식 수신 천체 = 달의 모체 (지구). 기하 입력 · 반경은 월식과 같다 (같은 삼체 · 같은 `eclipseRadiiOf`).
  const solarShadowReceiverId = bodiesById.get(LUNAR_ECLIPSE_SHADOW_BODY_ID)?.parentId ?? null;
  const computedSolarShadow = noEclipseShadowUniforms();
  const appliedSolarShadow = noEclipseShadowUniforms();

  /** 수신 천체의 high · mid 머티리얼에 `appliedLunarShadow` 를 쓴다 (low billboard · `?surface=off` 는 절차 머티리얼이 아니라 무시). */
  const writeLunarShadowTo = (mesh: Mesh | undefined) => {
    const material = mesh?.material;
    if (isProceduralPlanetMaterial(material))
      setEclipseShadowUniforms(material, appliedLunarShadow);
  };
  const applyLunarShadow = () => {
    copyEclipseShadowUniforms(
      eclipseShadowsEnabled ? computedLunarShadow : noShadow,
      appliedLunarShadow,
    );
    writeLunarShadowTo(meshes.get(LUNAR_ECLIPSE_SHADOW_BODY_ID));
    writeLunarShadowTo(midVariants.get(LUNAR_ECLIPSE_SHADOW_BODY_ID));
  };
  /**
   * #1360 PR3 — 일식 수신 천체 (지구) 의 high · mid 머티리얼에 `appliedSolarShadow` 를 쓴다. 구름은 {@link writeSolarShadowToCloud}
   * (구름 머티리얼은 절차 행성 머티리얼 집합 밖이라 따로 쓴다 — 결정 R3).
   */
  const writeSolarShadowTo = (mesh: Mesh | undefined) => {
    const material = mesh?.material;
    if (isProceduralPlanetMaterial(material))
      setEclipseShadowUniforms(material, appliedSolarShadow);
  };
  const writeSolarShadowToCloud = () => {
    if (cloudLayer) setEclipseShadowUniforms(cloudLayer.material, appliedSolarShadow);
  };
  const applySolarShadow = () => {
    copyEclipseShadowUniforms(
      eclipseShadowsEnabled ? computedSolarShadow : noShadow,
      appliedSolarShadow,
    );
    if (solarShadowReceiverId === null) return;
    writeSolarShadowTo(meshes.get(solarShadowReceiverId));
    writeSolarShadowTo(midVariants.get(solarShadowReceiverId));
    writeSolarShadowToCloud();
  };
  /**
   * #1360 PR2 — 이번 시각의 월식 그림자를 계산해 머티리얼에 쓴다. `updateAt` 의 위치 갱신 뒤 프레임당 1회 (시간 위상 — 값은
   * 시각 · 엔진 상태만의 함수이고 카메라와 무관하다. 그래서 프레임 위상 (`runFramePass`) 멤버가 아니다 — ADR 1205 §결정 2).
   * 머티리얼 쓰기를 onBind 가 아니라 여기서 하는 이유: onBind 는 Babylon `ShaderMaterial.bind` 의 uniform 업로드 **뒤**
   * (`_afterBind`) 에 불려 값이 다음 draw 에 반영된다 — 토글 · 시각 점프 직후 한 프레임이 이전 그림자로 그려진다.
   */
  const updateLunarShadow = () => {
    if (lunarShadowRadii) {
      physicalLocalInto(LUNAR_ECLIPSE_SHADOW_BODY_ID, tmpEclipseMoon);
      const parentId = bodiesById.get(LUNAR_ECLIPSE_SHADOW_BODY_ID)!.parentId!;
      physicalLocalInto(parentId, tmpEclipseSun);
      tmpEclipseSun[0] = -tmpEclipseSun[0];
      tmpEclipseSun[1] = -tmpEclipseSun[1];
      tmpEclipseSun[2] = -tmpEclipseSun[2];
      lunarEclipseShadowUniforms(
        tmpEclipseMoon,
        tmpEclipseSun,
        lunarShadowRadii,
        computedLunarShadow,
      );
      // #1366 — 판정식 · uniform 빌더는 데이터 공간 (순수 함수 계약). 셰이더는 장면 world normal 과 내적하므로 방향
      // 벡터 2개 (`a` · `axis` — 둘 다 극벡터) 를 장면으로 옮긴다. 길이 · 비율 (`k`) 은 반사에 불변이다.
      // 그림자 없음 (`mode 0`) 은 셰이더 합성이 항등이라 값을 그대로 둔다.
      if (computedLunarShadow.mode !== 0) {
        computedLunarShadow.a[2] = toSceneZ(computedLunarShadow.a[2]);
        computedLunarShadow.axis[2] = toSceneZ(computedLunarShadow.axis[2]);
      }
    }
    applyLunarShadow();
  };
  /**
   * #1360 PR3 — 이번 시각의 일식 그림자 (지구 수신) 를 계산해 지구 표면 · 구름 머티리얼에 쓴다. 호출 위치 · 이유는
   * {@link updateLunarShadow} 와 같다 (`updateAt` 위치 갱신 뒤 프레임당 1회 · onBind 는 한 프레임 늦다). 입력은 월식과 같은
   * `physicalLocalInto` (배율 전 위치) 이고, 같은 의존 (위성 배율이 Kepler 경로에서만 곱해진다) 을 갖는다.
   */
  const updateSolarShadow = () => {
    if (lunarShadowRadii) {
      // updateLunarShadow 가 이번 프레임에 채운 tmpEclipseMoon · tmpEclipseSun (지구 중심 달 · 태양, 데이터 공간) 을 다시 읽지
      // 않고 새로 만든다 — 호출 순서에 기대지 않게 한다.
      physicalLocalInto(LUNAR_ECLIPSE_SHADOW_BODY_ID, tmpEclipseMoon);
      physicalLocalInto(solarShadowReceiverId!, tmpEclipseSun);
      tmpEclipseSun[0] = -tmpEclipseSun[0];
      tmpEclipseSun[1] = -tmpEclipseSun[1];
      tmpEclipseSun[2] = -tmpEclipseSun[2];
      solarEclipseShadowUniforms(
        tmpEclipseMoon,
        tmpEclipseSun,
        lunarShadowRadii,
        computedSolarShadow,
      );
      // #1366 — 셰이더는 장면 world normal 과 내적하므로 극벡터 2개 (`a` = 달 위치 · `axis` = 태양 → 달) 의 z 를 장면으로.
      // `k` (원뿔 파라미터 — 길이 · 비율) 는 반사에 불변이다. 그림자 없음은 셰이더 합성이 항등이라 그대로 둔다.
      if (computedSolarShadow.mode !== 0) {
        computedSolarShadow.a[2] = toSceneZ(computedSolarShadow.a[2]);
        computedSolarShadow.axis[2] = toSceneZ(computedSolarShadow.axis[2]);
      }
    }
    applySolarShadow();
  };
  const setEclipseShadowsEnabled = (enabled: boolean) => {
    eclipseShadowsEnabled = enabled;
    applyLunarShadow();
    applySolarShadow();
  };

  // 소행성대 (#99).
  // #1319 — 두 경로로 갈린다 (ADR 20261008-1319 결정 1):
  //  - GPU Kepler 경로 (기본 켜짐 · `?belt=N`): N 쿼드 단일 메시 + 정점 셰이더 Kepler. 위치를 셰이더가 정하므로
  //    시간은 `updateAt` 의 uniform 1개, 기준계는 `bodyFrame` 스냅샷 (draw 직전 읽기).
  //  - CPU 구 경로 (`?beltNbody=1`, P4-A #165): ThinInstance 구 + engine state 편입. N-body 적분 위치는 Kepler
  //    셰이더로 표현할 수 없어 유지한다. origin 은 `bodyFrame` 으로 차감 (결함 (가) 수정).
  // #1319 PR3 — 로드 시 생성 여부는 `asteroidBelt` / `kuiperBelt` 옵션이 정하고 (web 이 소프트웨어 게이트를 적용해
  // 넘긴다 — 결정 3), 꺼진 채 로드한 것은 런타임 토글이 처음 켤 때 같은 생성 함수로 지연 생성한다 (결정 6).
  let asteroidBelt: AsteroidBeltHandles | null = null;
  let beltParticles: BeltParticlesHandles | null = null;
  let kuiperParticles: BeltParticlesHandles | null = null;
  // 위치 버퍼 초기화 (`localPositions`/`worldPositions`) + 태양광 동기 헬퍼 정의.
  phase('scene:position-buffers');
  // 소행성대 그룹 총수 (결정 6). 미지정 = 기본 수 — `scaleAsteroidBeltCounts(합)` 이 기본 3000:300:600 을 그대로 돌려준다.
  const asteroidBeltTotal =
    asteroidBeltN > 0
      ? Math.min(asteroidBeltN, ASTEROID_BELT_MAX_N)
      : ASTEROID_BELT_GROUPS.reduce((sum, g) => sum + BELT_DEFAULT_COUNTS[g], 0);
  const beltPlanets = beltPlanetsFromSystem(system);
  /**
   * 그룹 묶음 하나의 궤도 요소. 분포는 그룹 5종 생성기 (결정 4) — 목성 · 해왕성 요소는 장면과 같은 로더 데이터에서
   * 읽는다. 그룹마다 독립 난수 스트림이라 (`generateBeltPopulation` 계약) 다른 묶음의 수를 0 으로 둬도 이 묶음의
   * 요소는 함께 생성할 때와 같다 — 그래서 두 메시를 따로 (지연) 생성해도 분포가 로드 경로와 같다.
   */
  const generateBeltGroups = (counts: Partial<BeltCounts>): BeltPopulation =>
    generateBeltPopulation(
      BELT_POPULATION_SEED,
      { main: 0, hilda: 0, trojan: 0, kuiperClassical: 0, plutino: 0, ...counts },
      beltPlanets,
    );
  const collect = (
    population: BeltPopulation,
    groups: readonly (keyof BeltPopulation)[],
  ): BeltOrbit[] => groups.flatMap((g) => population[g]);
  /** 소행성대 메시 (주 띠 + 힐다 + 트로이). `epoch` = 생성 시점 장면 시각 (지연 생성이면 `currentJd`). */
  const createAsteroidBeltParticles = (epoch: number): BeltParticlesHandles => {
    const population = generateBeltGroups(scaleAsteroidBeltCounts(asteroidBeltTotal));
    return createBeltParticles(scene, {
      orbits: collect(population, ASTEROID_BELT_GROUPS),
      name: 'belt-particles',
      color: BELT_WARM_GRAY_RGB,
      // 힐다 (목성 3:2 공명군) 만 강조색 — 시각 구분 전용, 물리 색 아님 (사용자 결정 2026-10-09, PR #1324).
      // `collect` 와 같은 그룹 순서로 펼쳐 입자 인덱스가 맞는다.
      accentFlags: ASTEROID_BELT_GROUPS.flatMap((g) =>
        population[g].map(() => g === BELT_ACCENT_GROUP),
      ),
      seed: BELT_POPULATION_SEED,
      epoch,
      frameProvider: () => bodyFrame,
    });
  };
  /**
   * 카이퍼 메시 (고전대 + 플루티노). 수는 소행성대 N 과 묶지 않는다: 결정 6 이 N 을 소행성대 그룹에만 정의했고
   * 카이퍼는 별도 토글을 가진 독립 그룹이라 기본 수(Q1) 를 쓴다.
   */
  const createKuiperBeltParticles = (epoch: number): BeltParticlesHandles =>
    createBeltParticles(scene, {
      orbits: collect(
        generateBeltGroups({
          kuiperClassical: BELT_DEFAULT_COUNTS.kuiperClassical,
          plutino: BELT_DEFAULT_COUNTS.plutino,
        }),
        KUIPER_BELT_GROUPS,
      ),
      name: 'kuiper-particles',
      color: BELT_COOL_GRAY_RGB,
      // 밝기 스트림을 소행성대 메시와 분리 (같은 seed 면 두 메시의 밝기 수열이 같아진다).
      seed: BELT_POPULATION_SEED + KUIPER_BRIGHTNESS_SEED_OFFSET,
      epoch,
      frameProvider: () => bodyFrame,
    });
  if (asteroidBeltAtLoad && asteroidNbody && asteroidBeltN > 0) {
    asteroidBelt = createAsteroidBelt(scene, {
      n: asteroidBeltN,
      epoch: initialTtJd,
      // P12-A #298 B1 (#998 축 C) — 생성 시점 배치도 프레임 경로와 **동일 SSoT** 로 주입한다.
      // 이전에는 belt 모듈이 자기 init 에서 `1 / AU` 를 하드코딩해 초기 배치가 solar tier 정답의
      // 1/12.566 였다 (덮어쓰기 경로에 의존해야만 화면이 맞는 상태).
      sceneUnitPerMeter: renderScaleForTier(activeTier),
    });
    disposables.push({ dispose: () => asteroidBelt?.dispose() });
  } else if (asteroidBeltAtLoad) {
    beltParticles = createAsteroidBeltParticles(initialTtJd);
  }
  if (kuiperBeltAtLoad) kuiperParticles = createKuiperBeltParticles(initialTtJd);
  // 이견 수용 1 — 장면 dispose 시 메시 · 머티리얼 해제. 지연 생성분도 같은 변수에 담기므로 항상 등록한다.
  disposables.push({
    dispose: () => {
      beltParticles?.dispose();
      beltParticles = null;
      kuiperParticles?.dispose();
      kuiperParticles = null;
    },
  });
  // 소행성대 · 카이퍼 (로드 시 꺼져 있으면 빈 구간).
  phase('scene:asteroid-belt');

  // #1329 — 혜성 꼬리 · 코마 (ADR 20261010-1329). 혜성마다 메시 1 · ShaderMaterial 1.
  //  - 대상은 `kind: 'comet'` **전수** (하드코딩 금지 — 혜성이 추가되면 그대로 따라온다).
  //  - 기준계는 draw 직전 혜성 · 태양 mesh.position + `bodyFrame.scale` (결정 2) — 시간 위상에 아무것도 걸지 않는다.
  //  - ĥ (궤도면 법선) 는 여기서 1회 — 2체 Kepler 상수. N-body 경로에서도 상수로 둔다 (`comet-tail.ts` 머리말).
  //  - 생성 함수는 나중에 다시 부를 수 있는 형태다 — 표시 토글 (`setCometTailsVisible`) 이 처음 켤 때 지연 생성한다 (결정 5).
  let cometTails: CometTailHandles[] | null = null;
  const createCometTails = (): CometTailHandles[] => {
    const sunMesh = meshes.get('sun');
    if (!sunMesh) throw new Error('[comet-tail] 태양 mesh 없음');
    const tails: CometTailHandles[] = [];
    for (const body of system.bodies) {
      if (body.kind !== 'comet') continue;
      const headMesh = meshes.get(body.id);
      const parent = body.parentId ? bodiesById.get(body.parentId) : undefined;
      // 조용히 건너뛰지 않는다 — 「전 comet 커버」 계약 (교차검증 기각 7 의 구현 고정).
      if (!headMesh || !body.orbit || !parent) {
        throw new Error(`[comet-tail] ${body.id}: host mesh · 궤도 · 모천체 중 누락`);
      }
      tails.push(
        createCometTail(scene, {
          bodyId: body.id,
          headMesh,
          sunMesh,
          // #1366 — 궤도 법선은 축벡터라 단순 z 반전이 아니라 `(−x, −y, z)` (먼지 휨 `ĥ × axis` 방향 보존).
          orbitNormal: axialToScene(
            cometOrbitNormal(body.orbit, system.epoch, orbitMu(body, parent)),
          ),
          frameProvider: () => bodyFrame,
        }),
      );
    }
    return tails;
  };
  if (cometTailsAtLoad) cometTails = createCometTails();
  // 장면 dispose 시 메시 · 머티리얼 해제 (지연 생성분도 같은 변수).
  disposables.push({
    dispose: () => {
      for (const t of cometTails ?? []) t.dispose();
      cometTails = null;
    },
  });
  // 혜성 꼬리 (로드 시 꺼져 있으면 빈 구간).
  phase('scene:comet-tails');

  // #1335 — 태양 코로나 (ADR 20261014-1335). 태양 1개 = 메시 1 · ShaderMaterial 1.
  //  - 기준계는 draw 직전 태양 mesh.position + `bodyFrame.scale` (결정 2) — 시간 위상에 아무것도 걸지 않는다.
  //  - 반경 = `body.radius × bodyScale('sun')` × 기록 스케일 = sun high mesh 세계 반경 (DoD D4).
  //  - LOD 추종 (`isVisible`) 은 프레임 위상 (`runLodPass`) 이 쓴다 — 아래 `syncSunCoronaLodVisibility` (결정 4 의 1).
  //  - 생성 함수는 나중에 다시 부를 수 있는 형태다 — 표시 토글 (`setSunCoronaVisible`) 이 처음 켤 때 지연 생성한다 (결정 6).
  let sunCorona: SunCoronaHandles | null = null;
  const createSunCoronaForScene = (): SunCoronaHandles => {
    const sunMesh = meshes.get('sun');
    const sunBody = bodiesById.get('sun');
    if (!sunMesh || !sunBody) throw new Error('[sun-corona] 태양 mesh · 데이터 없음');
    return createSunCorona(scene, {
      sunMesh,
      radiusMeters: sunBody.radius * bodyScale('sun'),
      frameProvider: () => bodyFrame,
    });
  };
  // 결정 4 의 1 — 코로나 가시성 = 태양 rim 을 싣는 variant (high / mid) 가 보이는 동안만 (구름 shell 과 같은 식).
  // 호출 지점은 프레임 위상 (`runLodPass`) 과 지연 생성 직후뿐이다 — 코로나 자신의 observer 안에서 부르지 않는다.
  const syncSunCoronaLodVisibility = (corona: SunCoronaHandles): void => {
    corona.mesh.isVisible = corona.sunMesh.isVisible || midVariants.get('sun')?.isVisible === true;
  };
  if (sunCoronaAtLoad) sunCorona = createSunCoronaForScene();
  disposables.push({
    dispose: () => {
      sunCorona?.dispose();
      sunCorona = null;
    },
  });
  // 태양 코로나 (로드 시 꺼져 있으면 빈 구간).
  phase('scene:sun-corona');

  // #1412 — 태양 흑점 (ADR 20261025-1412). 새 메시 · 새 옵저버 0 — 기록 대상은 sun high · mid 의 기존 절차 머티리얼이다.
  //  - 전체 목록은 jd 의 함수라 시간 위상 (`updateAt`) 이 만든다 (결정 2 갱신 위상). 셰이더에 올리는 `spots` · `spotCount` 는
  //    그중 카메라에 보이는 것이라 (#1519) 프레임 위상도 쓴다 — 시각이 멈춰도 시점은 움직인다.
  //  - 가시도 (`spotVisibility` · `activityVisibility`, 결정 3 감쇠) 는 시각이 멈춰도 갱신돼야 하므로 프레임 위상 (`runFramePass`) 이 쓴다.
  //  - mid variant 는 LOD 첫 전환 때 지연 생성되므로 머티리얼을 저장하지 않고 쓸 때마다 찾는다. 처음 본 머티리얼은 프레임
  //    위상에서 장면 버퍼를 묶는다 (`setArray4` 는 참조 저장 — 이후 버퍼 제자리 갱신이 그대로 업로드된다).
  //  - 해제: 머티리얼 dispose 와 함께 사라진다. 버퍼 · 상태는 장면 클로저 소유.
  //
  // #1428 — 태양 플레어 (ADR 20261107-1428 결정 4). 같은 sun 셰이더 · 같은 위상 배치다 (목록 = 시간 위상, 가시도 = 프레임 위상).
  //  - 흑점 목록은 `surfaceDetail && (흑점 켬 || 플레어 켬)` 일 때 **1 회** 만들어 흑점 uniform 과 플레어 생성기가 공유한다
  //    (§교차검증 합의 4 — 플레어 생성기는 흑점 생성기를 부르지 않는다). 흑점 uniform 은 흑점이 켜졌을 때만 쓴다 — 그래서
  //    `?sunspots=off` 에서도 플레어 자리가 있다.
  //  - 플레어 꺼짐 (`?flares=off` · 소프트웨어 렌더 게이트 · 표시 토글) 이면 `flareCount = 0` — 셰이더 루프 첫 반복에서 빠진다 (D5).
  let sunspotsEnabled = sunspotsAtLoad;
  let flaresEnabled = flaresAtLoad;
  let sunspotCount = 0;
  let flareCount = 0;
  const sunspotUniforms = new Array<number>(4 * SUNSPOT_MAX).fill(0);
  // #1519 — 그중 카메라에 보이는 것만 모은 목록. 셰이더에는 이것을 묶는다 (프레임 위상이 쓴다).
  const visibleSpotUniforms = new Array<number>(4 * SUNSPOT_MAX).fill(0);
  let visibleSpotCount = 0;
  const sunViewScratch = new Vector3();
  const flareUniforms = new Array<number>(4 * MAX_SUN_FLARES).fill(0);
  const flareParamUniforms = new Array<number>(4 * MAX_SUN_FLARES).fill(0);
  const sceneSpots = createHeliographicSpots();
  const sunspotBoundMaterials = new WeakSet<object>();
  const sunspotVisibility = createSunspotVisibilityState();
  const flareVisibility = createActivityVisibilityState();
  const sunActivityVisibility = createActivityVisibilityState();
  /** 보이는 흑점만 모은다 — 시간 위상 (목록이 바뀜) 과 프레임 위상 (카메라가 움직임) 이 부른다. */
  const collectVisibleSunspots = (): void => {
    const sunMesh = meshes.get('sun');
    const camera = scene.activeCamera;
    let radiusOverDistance = 1;
    if (sunMesh && camera) {
      camera.globalPosition.subtractToRef(sunMesh.position, sunViewScratch);
      const distance = sunViewScratch.length();
      const radius = (bodiesById.get('sun')?.radius ?? 0) * bodyScale('sun') * bodyFrame.scale;
      if (distance > 0 && radius > 0) {
        radiusOverDistance = radius / distance;
        sunViewScratch.scaleInPlace(1 / distance);
      }
    }
    visibleSpotCount = collectVisibleSpots(
      sunspotUniforms,
      sunspotCount,
      sunViewScratch,
      radiusOverDistance,
      visibleSpotUniforms,
    );
  };
  const bindSunspotMaterial = (material: unknown): void => {
    if (!isSunSurfaceMaterial(material)) return;
    if (!sunspotBoundMaterials.has(material)) {
      material.setArray4('spots', visibleSpotUniforms);
      material.setArray4('flares', flareUniforms);
      material.setArray4('flareParams', flareParamUniforms);
      sunspotBoundMaterials.add(material);
    }
    material.setFloat('spotCount', visibleSpotCount);
    material.setFloat('flareCount', flareCount);
  };
  /**
   * 시간 위상 — 장면 시계 jd 의 흑점 · 플레어 목록을 기록한다 (`surfaceDetail = false` 면 셰이더가 없어 no-op).
   * 흑점 생성기 호출은 둘 중 하나라도 켜져 있을 때 1 회다 (§교차검증 합의 4).
   */
  const writeSunspots = (clockJd: number): void => {
    if (!surfaceDetail) return;
    const spotTotal =
      sunspotsEnabled || flaresEnabled ? generateHeliographicSunspots(clockJd, sceneSpots) : 0;
    sunspotCount = sunspotsEnabled
      ? writeSunspotUniformsFromSpots(sceneSpots, spotTotal, sunspotUniforms)
      : 0;
    flareCount = flaresEnabled
      ? writeSunFlareUniforms(clockJd, sceneSpots, spotTotal, flareUniforms, flareParamUniforms)
      : 0;
    collectVisibleSunspots();
    bindSunspotMaterial(meshes.get('sun')?.material);
    bindSunspotMaterial(midVariants.get('sun')?.material);
  };
  const syncSunspotMaterialFrame = (
    material: unknown,
    visibility: number,
    activityFade: number,
    flareFade: number,
  ): void => {
    if (!isSunSurfaceMaterial(material)) return;
    if (!sunspotBoundMaterials.has(material)) bindSunspotMaterial(material);
    material.setFloat('spotCount', visibleSpotCount);
    material.setFloat('spotVisibility', visibility);
    material.setFloat('activityVisibility', activityFade);
    material.setFloat('flareVisibility', flareFade);
  };

  // #1428 — 태양 홍염 (ADR 20261107-1428 결정 1 · 3 · 5). 태양 1개 = 메시 1 · ShaderMaterial 1 (draw call +1).
  //  - 루프 (정점 버퍼) 는 jd 의 함수라 시간 위상 (`updateAt`) 이 쓴다 — 일시정지 중 갱신 0.
  //  - 감쇠 가시도 (`uVisibility`) 는 프레임 위상 (`syncSolarActivityFrame`) 이 쓴다 — `surfaceDetail` 과 무관 (별도 메시).
  //  - LOD 추종 (`isVisible`) 은 코로나와 같은 자리 · 같은 식 (프레임 위상 LOD 적용부), 토글은 `setEnabled` (결정 5).
  //  - 기준계는 코로나와 같다 — draw 직전 태양 mesh.position + `bodyFrame.scale` (ADR 1335 결정 2).
  let sunProminences: SunProminencesHandles | null = null;
  const prominenceVisibility = createActivityVisibilityState();
  const createSunProminencesForScene = (): SunProminencesHandles => {
    const sunMesh = meshes.get('sun');
    const sunBody = bodiesById.get('sun');
    if (!sunMesh || !sunBody) throw new Error('[sun-prominences] 태양 mesh · 데이터 없음');
    return createSunProminences(scene, {
      sunMesh,
      radiusMeters: sunBody.radius * bodyScale('sun'),
      frameProvider: () => bodyFrame,
    });
  };
  // 코로나 `syncSunCoronaLodVisibility` 와 같은 식 — 태양 rim 을 싣는 variant (high / mid) 가 보이는 동안만.
  const syncSunProminencesLodVisibility = (prominences: SunProminencesHandles): void => {
    prominences.mesh.isVisible =
      prominences.sunMesh.isVisible || midVariants.get('sun')?.isVisible === true;
  };
  /** 시간 위상 — 장면 시계 jd 의 홍염 루프를 기록한다. 꺼져 있으면 (토글 off · 미생성) 건너뛴다 — 켤 때 즉시 기록한다. */
  const writeProminences = (clockJd: number): void => {
    if (!sunProminences || !sunProminences.mesh.isEnabled(false)) return;
    sunProminences.writeAt(clockJd);
  };
  if (flaresAtLoad) sunProminences = createSunProminencesForScene();
  disposables.push({
    dispose: () => {
      sunProminences?.dispose();
      sunProminences = null;
    },
  });
  phase('scene:sun-prominences');

  /**
   * 프레임 위상 — 태양 활동 효과의 감쇠 가시도 (ADR 1428 결정 3 · ADR 1412 결정 3). 매 프레임이라 할당 0 (배열 · 이터레이터 없음).
   * 세 단계 (#1428 §교차검증 합의 5 — 실행 조건 분리): 홍염은 별도 메시라 **조건 없이**, 흑점 · 플레어는 sun 셰이더가 있을
   * 때만 (`surfaceDetail`). 상태의 `step` 은 토글과 무관하게 매 프레임 진행한다 — 켜는 순간의 가시도가 직전 재생 속도를 반영한다.
   */
  const syncSolarActivityFrame = (): void => {
    const nowMs = performance.now();
    const prominenceFade = stepActivityVisibility(
      prominenceVisibility,
      PROMINENCE_CYCLES_PER_DAY,
      currentClockJd,
      nowMs,
    );
    sunProminences?.setFadeVisibility(prominenceFade);

    if (!surfaceDetail) return;
    const visibility = stepSunspotVisibility(sunspotVisibility, currentClockJd, nowMs);
    const activityFade = stepActivityVisibility(
      sunActivityVisibility,
      SUN_ACTIVITY_CYCLES_PER_DAY,
      currentClockJd,
      nowMs,
    );
    collectVisibleSunspots();
    // 플레어 계수 `c = 1/(2 · 15 분)` = 48 /일 (ADR 1428 결정 3 · 축 4) — `1h` 보임 · `1d` 감쇠.
    const flareFade = stepActivityVisibility(
      flareVisibility,
      FLARE_CYCLES_PER_DAY,
      currentClockJd,
      nowMs,
    );
    syncSunspotMaterialFrame(meshes.get('sun')?.material, visibility, activityFade, flareFade);
    syncSunspotMaterialFrame(midVariants.get('sun')?.material, visibility, activityFade, flareFade);
  };

  // #1341 — 궤적 trail (ADR 20261015-1341 결정 T1 ~ T10). 기본 꺼짐 — 로드 시 아무것도 만들지 않는다 (결정 T10).
  //  - 점 출처: Kepler 해석해, E 등간격, 무상태 (`trail-sampling.ts`). 대상 = 궤도선과 같은 집합 (결정 T9).
  //  - 정점 기록은 body `mesh.position` 을 쓰는 **두 지점** (`updateAt` · `placeSceneInFrame`) 에서만 — `syncTrails` (결정 T3).
  //    Floating Origin 이동 이벤트는 쓰지 않는다 (축 T2 (c) 기각 — 메시보다 한 프레임 먼저 옮겨진다).
  //  - 가시성 (`setEnabled`) 은 명령 (`setTrailsVisible` · `setPhysicsEngine`) 에서만 (결정 T7). observer 없음.
  let trailLines: TrailLinesHandles | null = null;
  /** 사용자 의도 (표시 토글). 실제 표시는 의도 ∧ Kepler 엔진 (결정 T8). */
  let trailsVisible = false;
  /** 결정 T5 — 직전 0 아닌 배속의 부호. 초기값 = 재생 방향. */
  let trailDirection: TrailDirection = 1;
  // 사양 · world 버퍼는 처음 켤 때 만든다 — 꺼져 있으면 계산 0 (DoD D7).
  let trailSpecs: TrailBodySpec[] | null = null;
  let trailWorld: Float64Array | null = null;
  const ensureTrailSpecs = (): TrailBodySpec[] =>
    (trailSpecs ??= createTrailBodySpecs(system.bodies, R_PHASE_BODY_ALLOWLIST));
  const createTrailLinesForScene = (): TrailLinesHandles => {
    const specs = ensureTrailSpecs();
    trailWorld = new Float64Array(3 * trailVertexCount(specs));
    return createTrailLines(
      scene,
      specs.map((spec) => {
        // 색 = 천체 colorHint (결정 T6 · Q-T8). 미지정 fallback 은 body mesh 와 같은 값.
        const c = hexToColor3(bodiesById.get(spec.id)?.colorHint?.hex ?? '#888888');
        return { pointCount: spec.segments + 1, color: [c.r, c.g, c.b] as const };
      }),
    );
  };
  /** 지금 정점을 갱신해야 하는가 — 메시가 있고 · 의도가 켜짐이고 · Kepler 엔진. */
  const trailsActive = (): boolean =>
    trailLines !== null && trailsVisible && activeEngine === 'kepler';
  /**
   * #1341 결정 T3 — trail 정점을 body `mesh.position` 과 같은 기준계 `(origin, scale)` 로 기록한다.
   *
   * 호출부는 `syncOrbitLinePositions` 와 같은 두 곳 (`updateAt` · `placeSceneInFrame`) + 명령 시 1회 동기 (`bodyFrame` 값 —
   * 마지막으로 메시에 쓴 기준계, §교차검증 합의 1). 시각은 `currentJd` — `worldPositions` 가 계산된 시각과 같다.
   * origin 을 스칼라로 받는 이유는 `syncSunLightPosition` 과 같다 (스냅샷 값만 받는다).
   */
  const syncTrails = (ox: number, oy: number, oz: number, scale: number): void => {
    if (!trailsActive()) return;
    const lines = trailLines!;
    const specs = ensureTrailSpecs();
    const world = trailWorld!;
    let offset = 0;
    for (let i = 0; i < specs.length; i += 1) {
      let spec = specs[i]!;
      // #1354 결정 V1 — 율 보유 천체 (달 · 8행성 — #1406) 는 사양 (p · q · M₀ · epoch) 을 현재 시각 요소로 다시 만든다.
      //   점 수는 같다 — 이심률이 `HIGH_ECCENTRICITY_THRESHOLD` (0.6) 를 넘나들지 않아 선분 수가 불변이라 정점 배치 · 오프셋이
      //   그대로다 (8행성 e 최대 수성 `0.2056`, `|ė| ≤ 0.00051/세기` — ADR 1406 결정 C 궤적 계약, 가드 없이 주석으로 둔다).
      const body = bodiesById.get(spec.id)!;
      if (hasSecularRates(body)) {
        spec = createTrailBodySpec(body, bodiesById.get(spec.parentId)!, currentJd)!;
        specs[i] = spec;
      }
      const parentWorld = worldPositions.get(spec.parentId) ?? ZERO;
      const headWorld = worldPositions.get(spec.id) ?? ZERO;
      offset +=
        3 *
        sampleTrailWorld(
          spec,
          currentJd,
          trailDirection,
          TRAIL_ORBIT_FRACTION,
          parentWorld,
          headWorld,
          world,
          offset,
        );
    }
    // body mesh.position 과 같은 식 — float64 뺄셈 · 곱 후 float32 저장 (머리 정점 = 메시 위치, DoD D2 · D4).
    const out = lines.positions;
    for (let i = 0; i < offset; i += 3) {
      out[i] = (world[i]! - ox) * scale;
      out[i + 1] = (world[i + 1]! - oy) * scale;
      out[i + 2] = toSceneZ((world[i + 2]! - oz) * scale);
    }
    lines.commit();
  };
  /** 명령 시 1회 동기 — 마지막으로 메시에 쓴 기준계 (`bodyFrame`) 로 (§교차검증 합의 1). */
  const syncTrailsToLastBodyFrame = (): void => {
    syncTrails(bodyFrame.originX, bodyFrame.originY, bodyFrame.originZ, bodyFrame.scale);
  };
  /** 결정 T7 · T8 — 가시성 반영. 명령 핸들러 (`setTrailsVisible` · `setPhysicsEngine`) 만 부른다. */
  const applyTrailsEnabled = (): void => {
    if (trailsVisible && activeEngine === 'kepler' && whatIf === null) {
      trailLines ??= createTrailLinesForScene();
      trailLines.mesh.setEnabled(true);
      syncTrailsToLastBodyFrame();
      return;
    }
    trailLines?.mesh.setEnabled(false);
  };
  disposables.push({
    dispose: () => {
      trailLines?.dispose();
      trailLines = null;
    },
  });

  // #1341 PR2 — 두 천체 거리 자의 화면 선 (ADR 20261015-1341 결정 R1 · R2). 로드 시 아무것도 만들지 않는다.
  //  - 끝점 = 기준점 A · 현재 선택 B 의 body `mesh.position` 과 같은 식 · 같은 입력 (`worldPositions` · 기록 기준계).
  //  - 정점 기록은 trail 과 같은 두 지점 (`updateAt` · `placeSceneInFrame`) + 명령 (`setRuler`) 시 1회 — `syncRuler` (결정 R2).
  //    Floating Origin 이동 이벤트는 쓰지 않는다 (축 T2 (c) 기각과 같은 이유).
  //  - 가시성 (`setEnabled`) 은 명령 (`setRuler`) 에서만 (결정 R2 — 결정 T7 과 같은 규칙). observer 없음.
  //  - 엔진 게이트 없음 — 끝점이 메시 위치 그 자체라 N-body 에서도 메시와 어긋나지 않는다 (trail 결정 T8 과 다르다).
  let rulerLine: RulerLineHandles | null = null;
  /** 유효한 쌍일 때만 non-null (둘 다 메시 보유 · 서로 다름). `setRuler` 만 쓴다. */
  let rulerPair: readonly [string, string] | null = null;
  /**
   * #1341 결정 R2 — 자 선 끝점을 body `mesh.position` 과 같은 기준계 `(origin, scale)` 로 기록한다.
   * 호출부는 `syncTrails` 와 같은 두 곳 (`updateAt` · `placeSceneInFrame`) + `setRuler` 명령 시 1회 (`bodyFrame` 값).
   */
  const syncRuler = (ox: number, oy: number, oz: number, scale: number): void => {
    if (rulerLine === null || rulerPair === null) return;
    const out = rulerLine.positions;
    for (let end = 0; end < 2; end += 1) {
      const world = worldPositions.get(rulerPair[end]!) ?? ZERO;
      // body mesh.position 과 같은 식 — float64 뺄셈 · 곱 후 float32 저장 (끝점 = 메시 위치, DoD E4).
      out[3 * end] = (world[0] - ox) * scale;
      out[3 * end + 1] = (world[1] - oy) * scale;
      out[3 * end + 2] = toSceneZ((world[2] - oz) * scale);
    }
    rulerLine.commit();
  };
  /** 명령 시 1회 동기 — 마지막으로 메시에 쓴 기준계 (`bodyFrame`) 로 (§교차검증 합의 1). 새 기준계를 만들지 않는다. */
  const syncRulerToLastBodyFrame = (): void => {
    syncRuler(bodyFrame.originX, bodyFrame.originY, bodyFrame.originZ, bodyFrame.scale);
  };
  disposables.push({
    dispose: () => {
      rulerLine?.dispose();
      rulerLine = null;
    },
  });

  // Newton / Barnes-Hut / WebGPU 경로 — 세 엔진 모두 동일 advance/positions 인터페이스 (positions는
  // WebGPU의 경우 마지막 readback 캐시 — 몇 프레임 지연 허용).
  let activeEngine: PhysicsEngineKind = physicsEngine;
  let newtonEngine: MoonSafeNBodyEngine | WebGpuNBodyEngine | null = null;
  // #1370 척도 불변식 (ADR `20261023-1370` §결정 P 진입점 1): `currentJd` · `newtonLastJd` 는 **TT**, `currentClockJd` 는
  // **장면 시계** 다. `updateAt` 이 끝나면 `currentJd === clockJdToTt(currentClockJd)`. N-body 전환 (`buildNewton(currentJd)`) 과
  // Kepler 복귀 (`updateAt(currentClockJd)`) 는 이 두 변수만 읽는다 — 섞으면 ΔT (≈69 s) 가 두 번 더해지거나 빠진다.
  let newtonLastJd = initialTtJd;
  let currentJd = initialTtJd;
  let currentClockJd = initialJulianDate;
  let newtonIdIndex: Map<string, number> | null = null;
  // P4-A #165 — 소행성대가 N-body에 편입된 경우 flat positions 버퍼에서의 시작 인덱스.
  // (행성 개수). belt 미편입 시 -1.
  let asteroidStartIndex = -1;

  const massMultipliers = new Map<string, number>();
  /** 마지막으로 만든 엔진의 천체 질량 — 질량을 다시 바꿀 때 위성 속도를 얼마나 맞출지의 기준. */
  let lastEngineMasses: Float64Array | null = null;
  const moonParentOf = (id: string): string | null => {
    const parentId = bodiesById.get(id)?.parentId;
    return isSatelliteOrbit(parentId) ? parentId : null;
  };
  /** @param motion 이어받을 위치 · 속도 (엔진 `positions()` · `velocities()`). 생략하면 `jd` 의 궤도 요소에서 시작한다. */
  const buildNewton = (
    jd: number,
    kind: 'newton' | 'barnes-hut' | 'webgpu' = 'newton',
    motion?: { positions: Float64Array; velocities: Float64Array },
  ) => {
    const onRails =
      motion !== undefined && newtonEngine instanceof MoonSafeNBodyEngine && newtonEngine.onRails;
    newtonEngine?.dispose();
    const planetState = buildInitialState(system, jd);
    // 이어받는 속도는 직전 질량에, 새로 만든 속도는 데이터 질량에 맞춰져 있다 (아래 위성 속도 보정의 기준).
    const velocityMasses = (motion && lastEngineMasses) ?? Float64Array.from(planetState.masses);
    // 질량 배수 적용 (#107) — 초기 상태 생성 후 엔진에 주입.
    for (const [id, mul] of massMultipliers) {
      const idx = planetState.ids.indexOf(id);
      if (idx >= 0) planetState.masses[idx] = (planetState.masses[idx] ?? 0) * mul;
    }

    // P4-A #165 — 소행성대 편입. asteroidNbody=true이고 belt가 있을 때만.
    let initial = planetState;
    asteroidStartIndex = -1;
    if (asteroidNbody && asteroidBelt && asteroidBelt.n > 0) {
      const sun = system.bodies.find((b) => b.id === 'sun');
      // #845 — 리터럴 1.98892e30 을 shared `SOLAR_MASS` SSoT 로 교체 (volt #69 숨은 상수).
      const sunMu = GRAVITATIONAL_CONSTANT * (sun?.mass ?? SOLAR_MASS);
      const ast = asteroidBelt.getNbodyState(jd, sunMu);
      const pN = planetState.ids.length;
      const aN = ast.masses.length;
      const totalN = pN + aN;
      const ids = [...planetState.ids, ...Array.from({ length: aN }, (_, i) => `asteroid-${i}`)];
      const masses = new Float64Array(totalN);
      const positions = new Float64Array(3 * totalN);
      const velocities = new Float64Array(3 * totalN);
      masses.set(planetState.masses, 0);
      masses.set(ast.masses, pN);
      positions.set(planetState.positions, 0);
      positions.set(ast.positions, 3 * pN);
      velocities.set(planetState.velocities, 0);
      velocities.set(ast.velocities, 3 * pN);
      initial = { ids, masses, positions, velocities };
      asteroidStartIndex = pN;
    }
    if (motion) initial = { ...initial, ...motion };
    // #1501 — 모행성 질량이 바뀌어도 위성이 궤도에 남게 한다.
    rescaleMoonVelocities(initial, velocityMasses, moonParentOf);
    lastEngineMasses = initial.masses;

    if (kind === 'webgpu') {
      const engine = scene.getEngine();
      if (!isWebGpuEngine(engine)) {
        throw new WebGpuUnavailableError(
          'scene engine is not WebGPU — auto fallback에서 처리 필요',
        );
      }
      newtonEngine = new WebGpuNBodyEngine(initial, engine, {
        moonParentOf,
        onSettled: () => updateAt(currentClockJd),
      });
    } else if (kind === 'barnes-hut') {
      newtonEngine = new MoonSafeNBodyEngine(initial, {
        create: (state, maxSubstepSeconds) =>
          new BarnesHutNBodyEngine(state, { maxSubstepSeconds }),
        moonParentOf,
        onRails,
        costFactor: BARNES_HUT_COST_FACTOR,
      });
    } else {
      newtonEngine = new MoonSafeNBodyEngine(initial, {
        create: (state, maxSubstepSeconds) =>
          new NBodyEngine(state, { grMode: resolvedGrMode, integrator, maxSubstepSeconds }),
        moonParentOf,
        onRails,
        costFactor: newtonCostFactor(resolvedGrMode, integrator),
      });
    }
    newtonIdIndex = new Map(initial.ids.map((id, i) => [id, i]));
    newtonLastJd = jd;
  };
  const disposeNewton = () => {
    newtonEngine?.dispose();
    newtonEngine = null;
    newtonIdIndex = null;
  };
  if (physicsEngine === 'newton' || physicsEngine === 'barnes-hut' || physicsEngine === 'webgpu') {
    buildNewton(initialTtJd, physicsEngine);
  }
  // N-body 엔진 빌드 (kepler 경로면 빈 구간. webgpu 경로는 compute 파이프라인 생성 포함).
  phase('scene:physics-engine');
  disposables.push({ dispose: disposeNewton });

  // P12-C #298 — viewMode 필드 + setViewMode API 제거 (단일 모드 전환, #288 연계 close).

  // P12-A #298 — tier 전환. 즉시 모든 body mesh 직경 재계산 + orbit line 재샘플링.
  //
  // [P12-B Phase B (#298)] — camera.radius 300ms ExponentialEase interp 추가 (`runTierTransition`).
  // scale (mesh scaling / orbit line) 은 여전히 **즉시** 적용 — `radius_old / oldScale == radius_new / newScale`
  // 실거리 보존으로 apparent size 불변 (tier-transition.ts 수식 유도 주석 참조). 입력 500ms 잠금 +
  // visibilitychange resume 으로 UX 안전장치 박제.
  //
  // [#1232 — ADR 380 §Amendment 3] 위 300ms interp 는 이제 focus-entry (`preserveFocusDistance=false`)
  // 경로 한정이다. 줌 crossing (`updateTierByCamera → setTier(_, true)`, free-fly 포함) 은
  // `runTierTransition` 이 radius 를 **즉시 대입**하고 cleanup 을 **동기 호출**한다 — 아래
  // `tierTransitionInProgress = true` 는 그 호출 안에서 onComplete 로 다시 false 가 되고,
  // `pendingTierCleanup` 에는 이미 released 된 (idempotent) cleanup 이 담긴다. 순서상 문제 없음
  // (lock 을 호출 **전에** 세우므로 onComplete 의 false 가 마지막 쓰기다). 줌 관성 누적기의 tier
  // 단위 환산 (`rescaleZoomInertiaForTier`) 도 경로 무관하게 그 안에서 한 번 일어난다.
  //
  // N2 권고 반영: 매 tier 전환마다 `scaling.scaleInPlace(ratio)` 누적은 부동소수점 drift 위험.
  // 대신 mesh 가 생성된 **초기 tier** 의 renderScale 기준으로 **절대** scaling 을 계산한다.
  //   mesh diameter(actual) = base × initialScale × mesh.scaling
  //   원하는 diameter       = base × newScale
  //   ⇒ mesh.scaling        = newScale / initialScale
  // rings 는 host mesh 의 자식이므로 host.scaling 이 바뀌면 ring radius 도 같은 배수로 확대 (B1).
  //
  // [P12-C #298 — M1 하드닝] 연쇄 전환 race 방지: 이전 `runTierTransition` 의 cleanup 을
  // 클로저 변수에 보관해 다음 전환 진입 시 먼저 호출한다. 미해제 fallback timer 가 두 번째
  // 전환 중 `releaseControl` 을 조기 발동해 입력 잠금이 느슨해지는 edge case 를 제거
  // (Phase B PR #304 Reviewer M1). `cleanup` 은 idempotent (`released` 플래그).
  let pendingTierCleanup: (() => void) | null = null;

  /** 소행성대 CPU 경로 (`?beltNbody=1`) 의 인스턴스 위치를 현재 시각 · `bodyFrame` 으로 쓴다. GPU 경로는 draw 직전에 읽으므로 무관하다. */
  const syncAsteroidBelt = (): void => {
    if (asteroidBelt) {
      // P12-A #298 B1 — 현 tier 의 renderScale 을 매 프레임 주입. tier 전환 시 다음 프레임에 자동 반영.
      // #1319 결정 2 — origin 도 함께: `bodyFrame` 은 메시가 놓인 기준계다 (primary follow 이전).
      if (
        asteroidStartIndex >= 0 &&
        newtonEngine &&
        (activeEngine === 'newton' || activeEngine === 'barnes-hut' || activeEngine === 'webgpu')
      ) {
        const flat = newtonEngine.positions();
        asteroidBelt.writeWorldPositions(flat, asteroidStartIndex, asteroidBelt.n, bodyFrame);
      } else {
        asteroidBelt.updateAt(currentJd, bodyFrame);
      }
    }
  };

  /**
   * 천체와 그 부속 (광원 · 궤도선 · trail · 자 · 고리 축) 을 기준계 `(origin, scale)` 에 지금 다시 놓는다.
   *
   * `updateAt` (시간 위상) 은 일시정지 중 돌지 않으므로, 기준계를 바꾸는 쪽이 직접 부른다 — `setTier` · `shiftFrame`.
   */
  const placeSceneInFrame = (ox: number, oy: number, oz: number, scale: number): void => {
    for (const [id, world] of worldPositions) {
      const mesh = meshes.get(id);
      if (!mesh) continue;
      mesh.position.set(
        (world[0] - ox) * scale,
        (world[1] - oy) * scale,
        toSceneZ((world[2] - oz) * scale),
      );
      mesh.computeWorldMatrix(true);
    }
    // #1319 결정 2 — 띠 입자가 같은 기준계를 쓰도록 기록. 시간이 멈춰 있어도 (`updateAt` 미발동) 다음 draw 의
    // 띠가 새 tier 스케일 · origin 을 따른다 (결함 (나) — 일시정지 중 tier 전환 시 solar 스케일 고착).
    recordBodyFrame(ox, oy, oz, scale);

    // #1204 — 광원도 **같은 프레임에** 새 origin/scale 로 재계산. 위 mesh 루프와 한 쌍이다:
    // 셰이더 `uSunDirection` 은 `sunLight.position − mesh.absolutePosition` 이라 둘 중 하나만
    // 새 기준계로 옮기면 그 차가 무의미해진다. T2 → T3 전환에서는 두 값이 동시에 원점이 되어
    // 방향이 영벡터로 붕괴했다 (실측: 재생 중 1 프레임 / `speed=0` 이면 지속).
    // `updateAt` 은 `timeChanged` 바인딩이라 이 프레임을 메우지 못한다 (아래 ring-anchor 와 같은
    // 논거 — 동형 결함을 ring 에서 먼저 고친 것은 아래 주석이 적은 대로 **PR #785 reviewer 권고 1**
    // 의 fix 다. #782 Amendment 2-i 는 위상 도입 쪽이라 이 즉시 동기 자체의 출처가 아니다).
    // 수식·재현·측정 한계는 `syncSunLightPosition` 정의부 주석이 SSoT.
    syncSunLightPosition(ox, oy, oz, scale);
    // #1318 — 궤도선도 같은 프레임에 새 origin/scale 로. `rebuildOrbitLines` 가 방금 position (0,0,0) 으로
    // 새로 만들었으므로, 일시정지 중 tier 전환이면 이 호출이 없을 때 다음 `updateAt` 까지 어긋난 채 남는다.
    syncOrbitLinePositions(ox, oy, oz, scale);
    // #1341 결정 T3 — trail 도 같은 프레임 · 같은 기준계로 (일시정지 중 tier 전환에서 머리가 천체를 놓치지 않게).
    syncTrails(ox, oy, oz, scale);
    // #1341 결정 R2 — 자 선도 같은 프레임 · 같은 기준계로 (일시정지 중 tier 전환에서 끝점이 천체를 놓치지 않게).
    syncRuler(ox, oy, oz, scale);
    // #1501 — 떠돌이별도 같은 프레임 · 같은 기준계로.
    whatIf?.view.commit();

    // #782 Amendment 2-i fix (PR #785 reviewer 권고 1 / qa 실측) — ring-anchor 를 setTier 에서도 즉시 동기.
    // updateAt 의 ring-anchor 동기 블록 (#845 라인 앵커화) 은 `timeChanged` 바인딩이라 speed=0 (pause)
    // 중 tier 전환 시 미발동 → ring-anchor 가 구 tier scale/position 으로 stale (ring/host 스케일
    // mismatch, 실측 drift 최대 1733% = ring 이 body 대비 28배 어긋난 채 렌더). setTier 는 pause 무관
    // 경로이므로 여기서 host 값으로 즉시 동기해야 tier 전환 즉시 ring 이 body 와 스케일 정합
    // (updateAt 의 ring-anchor 동기 블록과 동일 수식).
    // ring host 4개 한정 (ringAnchors 는 selfRotation + 자전 ring body 만 보유). host.position 은 위 루프가,
    // scaling 은 호출자가 먼저 확정한 상태 (rotation 은 제외 — anchor 는 비회전으로 wobble 0 유지).
    for (const [id, anchor] of ringAnchors) {
      const host = meshes.get(id);
      if (!host) continue;
      anchor.position.copyFrom(host.position);
      anchor.scaling.copyFrom(host.scaling);
    }
  };

  /**
   * 카메라가 보던 지점을 기준계 `from` 에서 지금 기준계 (`bodyFrame`) 로 옮긴다 — 같은 실제 위치를 계속 본다.
   * `target` 에 새 벡터를 대입하면 Babylon 이 각을 다시 센다 — 값만 바꾼다.
   */
  const carryCameraTarget = (cam: ArcRotateCamera, from: Readonly<BodyReferenceFrame>): void => {
    const { originX, originY, originZ, scale } = bodyFrame;
    cam.target
      .scaleInPlace(scale / from.scale)
      .addInPlaceFromFloats(
        (from.originX - originX) * scale,
        (from.originY - originY) * scale,
        toSceneZ((from.originZ - originZ) * scale),
      );
  };

  /**
   * #1474 — floating origin 을 `(x, y, z)` 로 옮기면서 장면과 카메라를 **같은 양만큼** 함께 옮긴다. 화면은 그대로다.
   *
   * origin 만 옮기면 메시는 다음 `updateAt` 에서야 따라가고 카메라는 끝내 이전 기준계에 남는다 — 정지 중에는 카메라가 원점에서
   * 수십 AU 떨어진 채 천체를 봐 깊이 정밀도가 무너지고 (3D 클릭 실패), 재생하는 순간 천체만 새 자리로 가 화면에서 사라졌다.
   *
   * 뷰 행렬도 바로 갱신한다 — 다음 렌더 전에 도는 LOD 판정이 새 메시 위치를 옛 카메라로 재지 않게.
   */
  const shiftFrame = (x: number, y: number, z: number): void => {
    const from = { ...bodyFrame };
    floatingOrigin.setOriginToBody([x, y, z]);
    if (from.originX === x && from.originY === y && from.originZ === z) return;
    placeSceneInFrame(x, y, z, from.scale);
    syncAsteroidBelt();
    const cam = scene.activeCamera;
    if (!cam || !isArcRotateCamera(cam)) return;
    carryCameraTarget(cam, from);
    scene.updateTransformMatrix(true);
  };

  /**
   * #408 F2 — runTierTransition 진행 중 tier 재판정 lock.
   *
   * `controller.focusOn` 의 cam-target tween 보간과 매 프레임 `updateTierByCamera` 가 race 를 일으켜
   * inner → body → inner oscillate 발생. transition 진행 중에는 `updateTierByCamera` 가 no-op 하도록
   * 전환 시작 시 true, cleanup 완료 시 false.
   *
   * idempotent 보장: `runTierTransition` 의 cleanup 은 정상 종료 / fallback timer / visibilitychange
   * 어느 경로로도 정확히 1회만 발동 (`released` 플래그). onComplete 콜백도 동일하게 1회만 호출.
   *
   * ADR `docs/decisions/20260504-focus-tier-oscillate-fix.md` §결정 2.
   */
  let tierTransitionInProgress = false;
  const setTier = (tier: Tier, preserveFocusDistance = false) => {
    if (tier === activeTier) return;
    // 가드 G8a (#380 G8 fix) — tier 전환 결정 직후 즉시 입력 잠금.
    // ADR `docs/decisions/20260509-380-zoom-camera-freeze-forensic.md` §Amendment 2026-05-11 §G8a.
    //
    // setTier 진입 후 mesh.scaling / boundingInfo / origin shift / mesh.position 루프 등
    // 수 ms 작업 동안 wheel/pinch 입력이 ArcRotateCamera native handler 에 도달해 `radius` 를
    // 직접 변경하면, 곧이어 시작될 tween 의 시작값과 충돌해 jitter (사용자 D-T2 양상 B) 발생.
    // 본 가드는 **준비 작업 시작 전** 입력을 차단하여 race 윈도우를 0 ms 로 축소.
    //
    // 가드 B (위 `tierTransitionInProgress` 플래그 — #845 라인 앵커화) 와 직교 — 본 가드는 입력 자체를
    // scene 차원에서 차단, 가드 B 는 매 프레임 tier 재판정에서 setTier 재진입 차단.
    // runTierTransition 내부의 detachControl 은 idempotent 흡수.
    scene.detachControl();
    const oldScale = renderScaleForTier(activeTier);
    activeTier = tier;
    const newScale = renderScaleForTier(activeTier);
    const initialScale = renderScaleForTier(bodyInitialRenderScale);
    const absoluteScaling = newScale / initialScale;
    for (const mesh of meshes.values()) {
      mesh.scaling.setAll(absoluteScaling);
      // P12-B #298 — scaling 변경 즉시 boundingSphere.radiusWorld 가 새 값을 반영하도록 강제 갱신.
      // runTierTransition 이 focusMesh.boundingSphere.radiusWorld 로 `×5` 공식을 계산하므로
      // 여기서 world matrix 를 동기 계산해두지 않으면 다음 프레임 전까지 이전 값 반환.
      mesh.computeWorldMatrix(true);
    }
    rebuildOrbitLines(currentJd);
    // R4 #532 — tier 전환으로 moon orbit line 이 재생성되어 default 색상 초기화됨.
    // focus 가 earth 라면 강조 복원 (ADR §결정 4).
    setMoonOrbitHighlight(focusBodyIdForAssert);

    // #313 M2 — P12 ADR §Q10 Amendment 구현 정합성. tier 전환 시 origin 을 대칭 처리.
    //  - T1/T2 진입 → [0,0,0] reset (T1/T2 에서 매 프레임 FO overhead 제거)
    //  - T3 진입 + focus 있음 → setOriginToBody(focusWorld) 즉시 동기 (QA 회귀 수정: 비대칭 처리 시
    //    runTierTransition 이 focusMesh.absolutePosition 을 이전 origin 기준으로 읽어 카메라 target
    //    mismatch 발생 — PR #315 QA A1 119.9px / V5 296px 퇴행 재현)
    //  - T3 진입 + focus 없음 (free-fly) → null (기존 origin 유지, 다음 updateAt 의 safety net 이 처리)
    const originTarget = computeFloatingOriginForTier(tier, focusBodyIdForAssert, (id) =>
      worldPositions.get(id),
    );
    if (originTarget !== null) {
      if (originTarget[0] === 0 && originTarget[1] === 0 && originTarget[2] === 0) {
        floatingOrigin.reset();
      } else {
        floatingOrigin.setOriginToBody(originTarget);
      }
    }

    // origin 과 newScale 기준으로 mesh.position 즉시 재계산 — `runTierTransition` 이 읽는
    // `focusMesh.absolutePosition` (tier-transition.ts (2-b) focus target 즉시 동기화 단계 —
    // #845 라인 앵커화) 이 새 tier 좌표계여야 카메라 target 정합.
    // updateAt 의 mesh.position 루프와 동일 수식 (의도된 duplication — `placeSceneInFrame`).
    const [ox, oy, oz] = floatingOrigin.originOffset;
    const frameBefore = { ...bodyFrame };
    placeSceneInFrame(ox, oy, oz, newScale);

    // Phase B — camera dolly interp. scene.activeCamera 가 ArcRotateCamera 가 아니면 skip.
    // (e.g. 테스트 셋업 / 비정상 초기화 경로). 통상 경로는 setupArcRotateCamera 에서 항상 ArcRotateCamera.
    //
    // focus 가 있으면 해당 mesh 전달 — runTierTransition 이 `boundingRadius × 5` (V5 달성 공식) 로
    // 목표 radius 계산. 없으면 실거리 보존 수식 fallback (free-fly 전환 경로).
    const cam = scene.activeCamera;
    if (cam && isArcRotateCamera(cam)) {
      // P12-C M1 — 이전 전환의 fallback timer / visibility listener 를 먼저 정리.
      // 이전 cleanup 이 아직 살아있다면 그 onComplete 가 호출되어 tierTransitionInProgress 가
      // 일시 false 가 되지만, 바로 아래에서 새 transition 진입과 함께 다시 true 로 set 되므로 안전.
      pendingTierCleanup?.();
      const focusMesh = focusBodyIdForAssert ? meshes.get(focusBodyIdForAssert) : undefined;
      // #1478 — 자유 시점의 줌 crossing. 포커스가 있으면 아래 전환이 target 을 천체에 맞추지만, 없으면 옛 단위 · 옛 원점의
      // 숫자가 그대로 남아 보던 곳을 잃는다. 천체 선택 · 전체 보기 (`preserveFocusDistance` 거짓) 는 아래에서 radius 와 함께 옮긴다.
      if (!focusMesh && preserveFocusDistance) carryCameraTarget(cam, frameBefore);
      const targetBefore = cam.target.clone();
      const radiusBefore = cam.radius;
      // #408 F2 — lock 진입. updateTierByCamera 가 transition 중 no-op.
      tierTransitionInProgress = true;
      pendingTierCleanup = runTierTransition({
        scene,
        camera: cam,
        oldScale,
        newScale,
        // focusMesh 를 조건부 spread — exactOptionalPropertyTypes 대응 (undefined 명시 금지).
        ...(focusMesh ? { focusMesh } : {}),
        // #818 — 줌 crossing 진입 시 실거리/apparent-size 보존 재프레이밍 (focusMesh 있을 때만 유효).
        preserveFocusDistance,
        // durationMs / lockMs 기본값 (300 / 500) 사용 — ADR §결정 §주석 계약 §5.
        // #408 F2 — cleanup 완료 시 lock 해제. runTierTransition 의 released 플래그 기반
        // idempotent (정상 종료 / fallback timer / visibilitychange 어느 경로로도 1회만 호출).
        onComplete: () => {
          tierTransitionInProgress = false;
        },
        // #444 — tier transition 윈도우에서 도달한 사용자 입력 시도 횟수. G8b 격상 결정 데이터.
        // 콜백은 transition 종료 시점에 1회 호출 (count > 0 일 때만). 호출자 (SimulationCore) 의
        // metrics 객체로 누적 전달.
        ...(onTierTransitionInputAttempts
          ? { onInputAttempts: onTierTransitionInputAttempts }
          : {}),
      });
      // #1530 — 천체를 고르거나 전체 보기로 갈 때는 뒤이은 카메라 이동 (`focusOn` · `reset`) 이 지금 값에서 출발한다. 옛 단위의 숫자를
      // 남기면 위성 표면 바로 앞이나 수천 AU 밖에서 출발하므로, 직전에 보던 자리를 새 단위로 옮겨 둔다.
      if (!preserveFocusDistance) {
        cam.target.copyFrom(targetBefore);
        carryCameraTarget(cam, frameBefore);
        cam.radius = computeTargetRadius(radiusBefore, oldScale, newScale);
        // 직전 휠 · 끌기의 남은 관성은 버린다 (배율 0) — 도착 거리에 더해져 더 가까이 선다.
        rescaleZoomInertiaForTier(cam, 1, 0);
        rescalePanInertiaForTier(cam, 1, 0);
        scene.updateTransformMatrix(true);
      }
    }
  };

  const updateTierByCamera = (
    cameraFromSunMeters: number,
    cameraFromFocusMeters: number,
    freeFlyAnchorBodyId?: string | null,
  ): Tier => {
    // #408 F2 — transition 진행 중에는 재판정 no-op. cam-target tween 보간 race 차단.
    // lock 해제 후 다음 frame 에서 정상 재판정 (focus body 가 정착된 시점).
    if (tierTransitionInProgress) {
      return activeTier;
    }
    // #704 (ADR §5 옵션 c) — 판정 좌표 기준 선택. kind 룩업은 Core `bodiesById` 가 소유(이견 3):
    //  1. 활성 focus 있음 → focus body kind + cameraFromFocus (기존 경로).
    //  2. focus 없음 + free-fly anchor 있음(body tier 진입) → anchor kind + cameraFromFocus(=anchor 거리).
    //     외행성 위성(io=5.2AU)은 cameraFromSun 이 항상 solar 영역이라 tierFromCameraDistance 경로가
    //     body→solar 직행 escalate 하던 회귀를, anchor 기준으로 위성 근방 탐색을 보존한다(외/내행성 통일).
    //  3. focus/anchor 모두 없음 → cameraFromSun (free-fly 탐색 = 자유 시점).
    const referenceBodyId = focusBodyIdForAssert ?? freeFlyAnchorBodyId ?? null;
    const referenceKind = referenceBodyId ? (bodiesById.get(referenceBodyId)?.kind ?? null) : null;
    // #818 — 매 프레임 줌 crossing 재판정. tierFromFocus 에 activeTier 전달 → planet body↔inner
    // 경계 히스테리시스(±15%) 로 경계 flip-flop 차단. setTier(nextTier, true) → 줌 crossing 은
    // 실거리/apparent-size 보존 재프레이밍(catapult runaway 진동 차단).
    const nextTier = referenceKind
      ? tierFromFocus(referenceKind, cameraFromFocusMeters, activeTier)
      : tierFromCameraDistance(cameraFromSunMeters, activeTier);
    if (nextTier !== activeTier) {
      setTier(nextTier, true);
    }
    return activeTier;
  };

  /**
   * #408 F1 — focusOn 진입 시 final tier 사전 결정 + setTier (의존 역전 (c) 채택).
   *
   * `tierFromFocus(body.kind, cameraDistMeters)` 으로 final tier 를 결정한 뒤 필요 시 `setTier`.
   * `setTier` 가 origin shift / mesh.scaling / runTierTransition 까지 처리하므로 본 함수는 wrapper.
   *
   * 호출 시점 (sim-canvas `syncFocusToScene`):
   *   solar.setFocusOrigin(bodyId)
   *   solar.applyFocusTier(bodyId, cameraDistMeters)   ← 여기
   *   controller.focusOn({ mesh })
   *
   * 이렇게 하면 controller.focusOn 의 cam-target tween 보간 시작 전에 이미 final tier 가 정착되어
   * 보간 중간 frame 의 tierFromFocus 재판정이 동일 tier 를 반환 → setTier no-op → race 차단.
   *
   * @param bodyId focus 대상 body id
   * @param cameraDistMeters focus body 로부터 카메라 목표 거리 (m)
   * @returns 적용 (또는 현재) tier
   *
   * ADR `docs/decisions/20260504-focus-tier-oscillate-fix.md` §결정 1.
   */
  const applyFocusTier = (bodyId: string, cameraDistMeters: number): Tier => {
    const body = bodiesById.get(bodyId);
    if (!body) return activeTier;
    const finalTier = tierFromFocus(body.kind, cameraDistMeters);
    if (finalTier !== activeTier) {
      setTier(finalTier);
    }
    return finalTier;
  };

  // P11-A #288 — Floating Origin 인스턴스 (scene-scoped).
  //
  // - Primary trigger: `setFocusOrigin(bodyId)` 가 focus 전환 시 origin 을 body 월드 좌표로 이동.
  // - Secondary trigger: `updateAt` 말미에서 `fo.update(cameraWorldMeters)` safety net (1 AU).
  // - mesh.position 할당은 `fo.toLocal(world)` 경유 — ADR §3 주석 계약 아래 박제.
  //
  // Zustand store / Rust engine / worldPositions 는 Heliocentric 절대 좌표 유지 — ADR §3 불변식.
  const floatingOrigin = new FloatingOrigin(FLOATING_ORIGIN_THRESHOLD_METERS);
  // DoD β dev-only assert 용 — 현재 focus body id 추적. `null` 이면 자유 탐색 (assert 스킵).
  let focusBodyIdForAssert: string | null = null;
  // 마지막으로 고른 천체 — 자유 시점으로 바꿔도 남는다. 지우면 움직이는 순간 점으로 줄어든다 (#1527).
  let pickedBodyId: string | null = null;
  const setFocusOrigin = (bodyId: string) => {
    const world = worldPositions.get(bodyId);
    if (!world) return;
    focusBodyIdForAssert = bodyId;
    pickedBodyId = bodyId;
    // T1/T2 는 origin 을 [0,0,0] 에 둔다 (P12 ADR §Q10 Amendment). body tier 로 들어가는 경우는 `setTier` 가 옮긴다.
    if (activeTier === 'body') shiftFrame(world[0], world[1], world[2]);
    // R4 #532 — earth focus 진입 시 moon orbit line 강조 (ADR §결정 4).
    setMoonOrbitHighlight(bodyId);
  };
  // P12-A #298 — focus 해제 (reset) 시 tier 는 free-fly 경로로 전환.
  //
  // R-Phase #510 H6 fix — focus 해제는 **tier 까지 default 복원**해야 한다.
  // 이전: focusBodyIdForAssert = null 만 → tier (focus 시 sub-tier) + origin (focus body 위치) 잔존.
  // 잔존 상태에서 sim-canvas 가 controller.reset(35) Animation 시작하면 매 프레임
  // updateTierByCamera 가 잘못된 tier 판정 → setTier 트리거 → tier-transition.ts (2) pending tween
  // 취소 단계 (#845 라인 앵커화) 의
  // stopAnimation 이 cam-reset-radius/target 까지 stop + computeTargetRadius(35, oldScale, newScale)
  // 로 radius 폭증 (forensic 실측: 35 → 688,901 ≈ ×19,683).
  //
  // setTier(defaultInitialTier()) 호출은 내부에서 floatingOrigin.reset() (T1/T2 경로) 도 자동
  // 동반하므로 origin 도 함께 복원. focus 진입 시 applyFocusTier + setFocusOrigin 의 대칭.
  const clearFocus = () => {
    focusBodyIdForAssert = null;
    pickedBodyId = null;
    setTier(defaultInitialTier());
    // R4 #532 — focus 해제 시 moon orbit line 강조 해제 (ADR §결정 4).
    setMoonOrbitHighlight(null);
  };

  // #509 — 자유시점 진입. focus tracking 만 해제 (tier/origin 보존).
  // clearFocus 와 분리된 이유는 free-fly UX 가 "현재 시점 그대로 자유 탐색" 의도이므로
  // tier/origin 까지 default 복원하면 사용자 시점이 깨짐 (예: venus 가까이 → 갑자기 solar 뷰).
  const detachFocus = () => {
    focusBodyIdForAssert = null;
    // R4 #532 — 자유시점 진입 시도 moon orbit line 강조 해제 (focus 상태 아님).
    setMoonOrbitHighlight(null);
  };

  // P10-D #263 — Newton 엔진 state 에서 body pos/vel 직접 추출 (timeScale 내성).
  // WebGPU 엔진은 속도를 되읽지 않는다 → null 반환.
  // Kepler 경로·엔진 미활성 시 null 반환 → 호출자 fallback.
  const getBodyState = (
    id: string,
    parentId: string,
  ): { pos: [number, number, number]; vel: [number, number, number] } | null => {
    if (id === parentId) return null;
    // WebGPU 는 속도를 되읽지 않는다 — 본 동기 API 미지원.
    if (!(newtonEngine instanceof MoonSafeNBodyEngine) || !newtonIdIndex) return null;
    const idx = newtonIdIndex.get(id);
    const parentIdx = newtonIdIndex.get(parentId);
    if (idx == null || parentIdx == null) return null;
    const positions = newtonEngine.positions();
    const velocities = newtonEngine.velocities();
    const pos: [number, number, number] = [
      (positions[3 * idx] ?? 0) - (positions[3 * parentIdx] ?? 0),
      (positions[3 * idx + 1] ?? 0) - (positions[3 * parentIdx + 1] ?? 0),
      (positions[3 * idx + 2] ?? 0) - (positions[3 * parentIdx + 2] ?? 0),
    ];
    const vel: [number, number, number] = [
      (velocities[3 * idx] ?? 0) - (velocities[3 * parentIdx] ?? 0),
      (velocities[3 * idx + 1] ?? 0) - (velocities[3 * parentIdx + 1] ?? 0),
      (velocities[3 * idx + 2] ?? 0) - (velocities[3 * parentIdx + 2] ?? 0),
    ];
    return { pos, vel };
  };

  /**
   * 시간 위상 진입점 — 인자는 **장면 시계** JD 다 (`TimeController` · store · URL `t`). #1370 — 위치 계산은 여기서 한 번 바꾼 TT
   * (`ttJd`) 로 하고, 자전 · 구름 드리프트만 시계 (`clockJd`) 로 한다 (ADR `20261023-1370` §결정 P 진입점 1).
   */
  const updateAt = (clockJd: number) => {
    const ttJd = clockJdToTt(clockJd);
    currentClockJd = clockJd;
    currentJd = ttJd;
    if (whatIf) {
      placeByExperiment(ttJd, whatIf);
      positionSource = 'kepler';
    } else if (
      (activeEngine === 'newton' || activeEngine === 'barnes-hut' || activeEngine === 'webgpu') &&
      newtonEngine &&
      newtonIdIndex
    ) {
      const dtSec = (ttJd - newtonLastJd) * SECONDS_PER_DAY;
      if (dtSec !== 0) {
        newtonEngine.advance(dtSec);
        newtonLastJd = ttJd;
      }
      const flat = newtonEngine.positions();
      positionSource = 'nbody';
      for (const body of system.bodies) {
        const idx = newtonIdIndex.get(body.id);
        const world = worldPositions.get(body.id)!;
        if (idx == null) {
          world[0] = 0;
          world[1] = 0;
          world[2] = 0;
          continue;
        }
        world[0] = flat[3 * idx] ?? 0;
        world[1] = flat[3 * idx + 1] ?? 0;
        world[2] = flat[3 * idx + 2] ?? 0;
      }
    } else {
      updateAtKepler(ttJd);
      positionSource = 'kepler';
    }

    // 가드 C (#380 G3 fix) — Floating Origin primary follow sub-frame 이동.
    // ADR `docs/decisions/20260509-380-zoom-camera-freeze-forensic.md` §결정 §가드 C.
    //
    // ## 변경 전 race 분기 (G3)
    //
    // 이전 순서: (a) setOriginToBody → (b) mesh.position 갱신 → (c) Babylon render → (d)
    // cam.globalPosition 산출 → (e) updateTierByCamera 가 (d) 로 tier 재판정.
    // T3 body + focus 활성 시 (a) 가 origin 을 매 프레임 W_N 으로 점프시키지만, (d) 의
    // cam.globalPosition 은 ArcRotateCamera 가 alpha/beta/radius/target 으로 산출 — target
    // 이 mesh.absolutePosition 추적이 1 frame 지연되면 (e) 가 shift 전 좌표로 tier 판정 →
    // 매 프레임 tier oscillate → setTier 매 프레임 발동 → detachControl race window 누적 →
    // 최종 freeze.
    //
    // ## fix 사양 (mesh.position 갱신 후 setOriginToBody)
    //
    // 새 순서: (a') mesh.position 갱신 (이전 origin 기준) → (b') setOriginToBody → (c') 다음
    // frame 의 mesh.position 은 새 origin 기준. 한 frame 내에서 mesh.position 과 origin 이
    // 같은 reference frame 으로 정합 → cam.globalPosition 도 일관 → tier 재판정 race 차단.
    //
    // Floating Origin 계약 (ADR `docs/decisions/20260422-floating-origin.md` §3):
    //   - `world` (worldPositions): Heliocentric 절대 좌표 (m) — Rust engine / Zustand store 와 동일
    //   - `local = floatingOrigin.toLocal(world)` : scene 삽입 직전 origin shift 적용 (m)
    //   - `mesh.position` : scene unit (S_z(local × renderScaleForTier(activeTier)))
    //     #1366 — `S_z` 는 장면 경계 z 반전 (`coords/scene-handedness.ts` `toSceneZ`). 데이터는 오른손 황도, Babylon 장면은
    //     왼손계라 그대로 넣으면 화면이 황도면 기준 거울상이 된다. origin 은 데이터 공간 — 뺀 **뒤** 반전한다.
    //     장면 → 데이터 역변환 (`fromSceneZ`) 지점: 아래 free-fly safety net · `runLodPass` 카메라 · web tier 판정.
    // 이 3단 변환을 우회하여 `world * SCENE_UNIT_PER_METER` 를 직접 할당하면 float32 jitter regression
    // 재발 (#271 재현). 아래 루프 수정 시 이 주석 계약 유지 필수. P12-A 부터 SCENE_UNIT_PER_METER 는
    // `renderScaleForTier(activeTier)` 로 교체 — ADR §결정 §1 R4 DoD.
    const origin = floatingOrigin.originOffset;
    const ox = origin[0];
    const oy = origin[1];
    const oz = origin[2];
    const sceneUnitPerMeter = renderScaleForTier(activeTier);
    for (const [id, world] of worldPositions) {
      const mesh = meshes.get(id);
      if (!mesh) continue;
      // float64 뺄셈 (큰 수 - 큰 수 = 작은 수) 을 먼저 수행 후 float32 scene unit 변환.
      // RTE(Relative-to-Eye) 원리 — double precision 유지 후 결과만 float32 cast.
      mesh.position.set(
        (world[0] - ox) * sceneUnitPerMeter,
        (world[1] - oy) * sceneUnitPerMeter,
        toSceneZ((world[2] - oz) * sceneUnitPerMeter),
      );
    }
    // #1319 결정 2 — 위 루프가 쓴 기준계를 띠 입자용으로 기록 (아래 primary follow 가 origin 을 옮기기 전 값).
    recordBodyFrame(ox, oy, oz, sceneUnitPerMeter);
    // #1360 PR2 · PR3 — 월식 · 일식 그림자 (이번 시각 · 이번 위치 경로의 배율 전 위치). 방향 · 비율만이라 기준계와 무관하다.
    updateLunarShadow();
    updateSolarShadow();

    // #627 — satellite orbit line position 동기화 (moon 패턴 일반화, ADR §5 옵션 A 구현 절차 3).
    // satellite orbit ellipse 점은 sampleOrbitPoints 가 parent 0 원점 기준으로 산출.
    // parent (earth/mars/jupiter) 가 sun 주위를 매 프레임 공전하므로 각 satellite 궤도 LineSystem 의
    // position 을 parent scene-unit 좌표로 동기 (parent 추적). satellite mesh 위치는 worldPositions 가
    // sun 중심 좌표라 위 루프에서 처리됨 (별도 처리 불필요).
    // #1318 — 태양 중심 `orbitLines` 도 같은 헬퍼에서 태양 로컬 좌표로 동기 (T3 floating origin 정합).
    syncOrbitLinePositions(ox, oy, oz, sceneUnitPerMeter);
    // #1354 결정 V1 — 율 보유 천체 (달 · 8행성) 궤도선을 현재 시각 평균 요소로 (문턱을 넘을 때만 정점 갱신).
    refreshPrecessingOrbitLines(ttJd);
    // #1341 결정 T3 — trail 정점도 위 mesh 루프와 같은 스냅샷 기준계로 (아래 primary follow 가 origin 을 옮기기 전 값).
    syncTrails(ox, oy, oz, sceneUnitPerMeter);
    // #1341 결정 R2 — 자 선 끝점도 같은 스냅샷 기준계로.
    syncRuler(ox, oy, oz, sceneUnitPerMeter);

    // #1501 — 바뀐 길의 끝과 떠돌이별을 천체와 같은 기준계로.
    whatIf?.view.commit();

    // #1412 결정 2 — 흑점 목록 (장면 시계 — 자전과 같은 축, ADR 1370 §결정 P) · #1428 결정 4 — 같은 목록에서 플레어.
    // 감쇠는 프레임 위상 몫.
    writeSunspots(clockJd);
    // #1428 결정 1 — 홍염 루프 (장면 시계 — 흑점과 같은 축). 감쇠는 프레임 위상 몫.
    writeProminences(clockJd);

    // #782 §A2.3 결정 5 — self-rotation (자전). rotationStates 는 selfRotation=true 일 때만 채워지므로
    // selfRotation=false 면 이 루프 전체 skip (연산 0, 자전 정지 = 현행 픽셀 100% 복귀).
    //
    // ⚠️ position 루프 (위, `:1213` 계약) 는 mesh.position 만 건드리고 rotation 을 절대 건드리지 않는다
    // (§A2.2-2 실측). 자전은 여기서 rotationQuaternion 만 설정 — position 과 TRS 분해 상 독립 (충돌 0).
    // 자전각 = jd 순수 함수 (누적 아님) → frame-rate 독립·timeScale 자동 연동·결정적 재현.
    if (rotationStates.size > 0) {
      for (const [id, state] of rotationStates) {
        const mesh = meshes.get(id);
        if (!mesh || !mesh.rotationQuaternion) continue;
        // host mesh 에 tilt ∘ spin quaternion 직접 (mid variant 는 parent 상속으로 자동 동기 회전).
        // #1370 — 자전은 장면 시계 (≈ UT1 — 지구 ERA #1362). 위치의 TT 와 섞지 않는다.
        computeSpinQuaternion(
          clockJd,
          rotationEpoch,
          state,
          tmpSpinQuat,
          tmpTiltQuat,
          mesh.rotationQuaternion,
        );
      }
      // #1215 §A10.8 결정 6·7 — 구름 상대 자전. host 자전과 **같은 루프 · 같은 epoch · 같은 게이트**
      // (`rotationStates.has`). `?rotate=off` 면 이 블록 전체가 skip 되어 구름은 identity 로 남는다
      // (구조적 상속 — 결정적 가드 783 / 1119 / 1202 의 `rotate=off` 전제 보존).
      if (cloudLayer && rotationStates.has(CLOUD_LAYER_BODY_ID)) {
        applyCloudDrift(cloudLayer, clockJd, rotationEpoch);
      }
      // ring-anchor 동기 — ring disc 를 host 자전에서 격리 (wobble 0). host 의 position/scaling 만
      // 복사 (rotation 제외) → ring 은 host 자전 미상속, tilt 만 (ring disc `rotation.x = RING_DISC_BASE_TILT_X + tiltRad`).
      // ring host 4개 한정 (ringAnchors 는 자전하는 ring body 만 보유). tier scale = host.scaling 추종.
      for (const [id, anchor] of ringAnchors) {
        const host = meshes.get(id);
        if (!host) continue;
        anchor.position.copyFrom(host.position);
        anchor.scaling.copyFrom(host.scaling);
      }
    }

    syncTidalLocks();

    // Floating Origin primary follow (ADR §1-B 확장) — **mesh.position 갱신 후 발동**.
    //
    // focus body 는 태양을 공전하므로 매 프레임 world 좌표가 바뀐다. origin 을 고정하면
    // 다음 프레임에 focus body 가 local 에서 멀어져 jitter 재발 → 매 프레임 origin 을
    // 현재 focus body 의 world 로 따라가게 한다. `setOriginToBody` 가 변화 없으면 no-op
    // 반환하므로 listener 는 델타가 0 인 프레임에는 호출되지 않는다. 궤적 trail 은 listener 가 아니다 —
    // 위 `syncTrails` 가 mesh 루프와 같은 스냅샷 기준계로 이미 기록했다 (ADR 1341 결정 T3).
    //
    // #313 M2 — P12 ADR §Q10 Amendment: T3 (body) 에서만 활성. T1/T2 는 setTier 가 origin 을
    // 리셋해 [0,0,0] 유지 → 아래 primary follow skip 으로 매 프레임 setOriginToBody 호출 제거.
    //
    // #380 가드 C — 본 호출이 mesh.position 루프 **이후** 에 위치하는 것이 핵심 race 차단.
    // 이 순서를 역전하면 G3 분기 재발 — 위 주석 계약 SSoT 참조.
    if (activeTier === 'body' && focusBodyIdForAssert) {
      const focusWorld = worldPositions.get(focusBodyIdForAssert);
      if (focusWorld) {
        floatingOrigin.setOriginToBody([focusWorld[0], focusWorld[1], focusWorld[2]]);
      }
    }

    // P12-A #298 — body mesh.scaling 은 1 로 고정 (kind 차등 / 거리 의존 과장 제거).
    // 실측 반경 × tier renderScale 은 이미 `createBodyMesh` + tier 전환 시 `setTier` 의 scaling.setAll 에서 처리.
    // (P12-C #298 — viewMode 분기 삭제: 단일 모드)
    const cam = scene.activeCamera;

    // Sun light — worldPositions['sun'] 도 Heliocentric 절대 좌표 (m). Floating Origin shift + tier scale 반영.
    // #1204 — 수식 SSoT 는 `syncSunLightPosition` (setTier 의 tier 전환 즉시 재계산과 공유).
    syncSunLightPosition(ox, oy, oz, sceneUnitPerMeter);

    // P11-A #288 — safety net (ADR §1-A). focus 가 없는 free-fly 탐색 중 카메라가 1 AU 이상
    // 이동하면 origin 을 카메라 위치로 추가 shift. 장면과 카메라도 같은 프레임에 함께 옮긴다 (#1474 `shiftFrame`).
    //
    // #292 회귀 가드: focus 활성 상태에서 safety net 이 primary origin (`setFocusOrigin` 의
    // `setOriginToBody` — #845 라인 앵커화) 을 덮어쓰면 originOffset 이 카메라 월드 좌표를 추적 → ADR §3
    // Heliocentric 계약 위배. focus 가 없는 free-fly 탐색에만 safety net 적용한다.
    //
    // #313 M2 — P12 ADR §Q10 Amendment: T3 (body) 에서만 활성. T1/T2 는 renderScale 이 작아
    // 카메라 이동이 AU 단위여도 sub-pixel → safety net skip + origin [0,0,0] 유지. 매 프레임
    // metersPerSceneUnit 환산 + floatingOrigin.update() + AU 곱셈 3회 overhead 제거 (#294 회귀 주범 후보).
    if (cam && !focusBodyIdForAssert && activeTier === 'body') {
      // cam.globalPosition 은 scene unit. P12-A 이후 1 unit 크기는 tier 별 상이 — 환산 factor 는
      // 현재 tier 의 renderScale 역수 (1/sceneUnitPerMeter). fo 는 m 단위 계약.
      const metersPerSceneUnit = sceneUnitPerMeter > 0 ? 1 / sceneUnitPerMeter : AU;
      // 전환 도중 자유 시점으로 들어오면 마지막 렌더 뒤에 target 이 크게 옮겨져 있다 — `globalPosition` 을 지금 값으로.
      cam.getViewMatrix(true);
      const cameraLocalMeters = [
        cam.globalPosition.x * metersPerSceneUnit,
        cam.globalPosition.y * metersPerSceneUnit,
        fromSceneZ(cam.globalPosition.z) * metersPerSceneUnit,
      ] as const;
      // local → world = local + current origin (shift 전 기준)
      const cameraWorldMeters: [number, number, number] = [
        cameraLocalMeters[0] + ox,
        cameraLocalMeters[1] + oy,
        cameraLocalMeters[2] + oz,
      ];
      // #1474 — origin 만 옮기면 카메라 local 이 그대로라 매 프레임 다시 걸려 origin 이 달아난다.
      if (floatingOrigin.update(cameraWorldMeters)) {
        const [x, y, z] = floatingOrigin.originOffset;
        shiftFrame(x, y, z);
      }
    }

    // P11-A #288 DoD β v2 — dev 빌드 assert: **focus body** local 좌표 절대값 ≤ 1e5 m (100 km).
    // `process` 는 브라우저 번들 런타임에 없을 수 있어 runtime guard 사용. Next.js webpack 이 `process.env.NODE_ENV`
    // 를 빌드 타임 치환 → prod bundle 에서는 `'development' !== 'production'` 이 false 가 되어 DCE.
    // SSR / 테스트 환경은 `globalThis.process` 유/무 가드로 안전 접근.
    //
    // 카메라 local 불포함 (2026-04-22 재정정): Floating Origin 의 목적은 렌더 대상(mesh) 의 scene
    // 좌표 jitter 해소. 카메라는 focus body 를 관찰하기 위해 수 AU 떨어진 위치가 정상이며, 카메라
    // local 에 1e5 m 제한을 두면 T3 body tier (P12 단일 모드) 가 물리적으로 동작 불가. float32 jitter 는
    // mesh local (작은 값) 에서만 발생하므로 카메라 local 은 Three.js/Babylon 내부 부동소수점 관리에
    // 위임한다. ADR 20260422-floating-origin.md §6-β / §Amendments 2026-04-22 참조.
    //
    // #313 M2 reviewer 권고 — T3 (body) 에서만 assert 활성. T1/T2 는 `floatingOrigin.reset()` 으로
    // origin=[0,0,0] 유지 → focus body local = 절대 월드 좌표 (지구 = 1 AU ≈ 1.5e11 m) 로 항상 ≥1e5
    // 임계 초과 → dev 빌드 console.error spam 발생. assert 자체가 T3 primary follow 불변식 검증 목적
    // 이므로 T1/T2 에서는 무의미. primary follow / safety net 가드와 동일 조건으로 통일.
    if (floatingOriginAssertEnabled() && cam && activeTier === 'body') {
      const focusId = focusBodyIdForAssert;
      const focusWorld = focusId ? worldPositions.get(focusId) : null;
      if (focusWorld) {
        // #380 가드 C 후속 fix — 가드 C 가 setOriginToBody 호출을 mesh.position 루프 후로
        // 옮겼기 때문에 updateAt 진입 시 스냅샷한 ox/oy/oz (#845 라인 앵커화) 는 *변경 전
        // origin* 이다. assert 는 *변경 후*
        // origin 기준으로 focus body local 좌표를 검증해야 mercury 같이 멀리 있는 body 의
        // 첫 frame stale origin 박제로 인한 console.error spam (CI verify:378-focus FAIL 원인)
        // 을 회피. originOffset 은 setOriginToBody 호출 시 mutate 되므로 다시 읽음.
        const currentOrigin = floatingOrigin.originOffset;
        const fx = focusWorld[0] - currentOrigin[0];
        const fy = focusWorld[1] - currentOrigin[1];
        const fz = focusWorld[2] - currentOrigin[2];
        const focusLocalMax = Math.max(Math.abs(fx), Math.abs(fy), Math.abs(fz));
        if (focusLocalMax >= 1e5) {
          console.error(
            `[floating-origin] focus body '${focusId}' local 좌표 초과 (≥1e5m): ${fx},${fy},${fz}`,
          );
        }
      }
    }

    // #1205 — LOD 분기 hook 은 여기 있었다. **프레임 위상 (`runFramePass`) 으로 이동**했다.
    // `updateAt` 은 `timeChanged` 바인딩이라 일시정지에서 등록 시 1회 (#1308) 외에는 돌지 않는데, LOD 는 카메라
    // 종속이라 시간이 멈춰도 갱신돼야 한다. 여기 남겨두면 재생 중 2×/프레임이 되므로 호출을
    // 남기지 않는다. hook 책임 서술은 `runFramePass` 정의부로 함께 옮겼다.
    // ADR `docs/decisions/20260907-1205-frame-phase-vs-time-phase.md`.
    //
    // ⚠️ **바로 위 「2×/프레임」 계약은 이 주석만이 지킨다 — 의식적 기각이다** (PR #1208 R3).
    // 여기에 `runLodPass(cam)` 를 되돌려도 [실측] `verify:1205-pause-lod` 는 출력까지 완전히
    // 동일한 채 exit `0` 이다. 살아 있었다는 증거는 `getTransformMatrix`/frame `4.000 → 5.000`
    // 뿐인데, 그것은 Babylon 내부 카운터라 무관한 변경에도 움직여 가드로 삼으면 false-positive
    // 생성기가 된다. 기각 근거 5축과 **무효 조건**(프레임 위상 멤버가 2개째로 늘면 재판정)은
    // 위 ADR §비-범위 「2×/프레임 금지 계약의 가드 — 검토 후 기각」.
    // 계약의 나머지 절반(프레임 위상 자신이 프레임당 1회)은 단위 층이 닫는다 —
    // `packages/core/src/engine/simulation-core-frame-pass.test.ts`.

    // 소행성대 업데이트.
    // #1319 — GPU 경로는 시간 uniform 만 갱신한다 (위치는 셰이더, 기준계는 draw 직전 `bodyFrame` 읽기).
    beltParticles?.updateAt(ttJd);
    kuiperParticles?.updateAt(ttJd);
    // P4-A #165 — N-body 편입 경로: 엔진이 이미 advance 됐으니 flat positions에서 읽어 ThinInstance에 반영.
    // 그 외(`?beltNbody=1` + Kepler 엔진): 기존 해석해 경로 유지.
    syncAsteroidBelt();
  };

  // P11-B #289 — LOD 분기 / variant lazy-create / alpha blend.
  //
  // 매 updateAt 에서 한 번 호출. body 개수 O(N) 선형이며 태양계 100+ body 기준 프레임당 몇 마이크로초.
  // 내부 정책:
  //  - variant (mid / low) 는 lazy-create: 첫 전환 시점에 생성 → 초기 로딩 비용 분산 (ADR 교차검증 반영)
  //  - 정착 상태는 `bodyCurrentLod` 에서 읽고, 변경 감지 시 `lodFadeState` 로 200ms cross-fade 시작
  //  - fade 중에는 fromVariant.alpha=1→0, toVariant.alpha=0→1. 종료 프레임에 fromVariant.setEnabled(false)
  const runLodPass = (camera: { getViewMatrix?: unknown; globalPosition: Vector3 }) => {
    lodStats.high = 0;
    lodStats.mid = 0;
    lodStats.low = 0;
    lodStats.override = lodOverride;
    // #388 — body 별 raw 데이터 버퍼 인덱스. system.bodies 길이 변동 없음 (정적 SSoT).
    let lodInfoIndex = 0;

    // view × projection 결합 행렬. Babylon `scene.getTransformMatrix()` 는 `viewMatrix × projectionMatrix` 의
    // column-major 16 원소 Float32Array (`.m` 필드). 카메라 타입 관계없이 scene 단위로 호출 가능.
    const vp = scene.getTransformMatrix();
    const vpArr = vp.m;
    const viewportHeight = scene.getEngine().getRenderHeight() || 800;

    // #379 fix — screenCoverageRadius 의 edge offset 을 camera-up basis 로 박제.
    // viewMatrix 는 world-to-view 변환. invert 결과의 col 1 = world space camera-up basis.
    // edge offset 을 cameraUp 으로 두면 NDC y 변화가 주성분 → viewportHeight 환산이 정확.
    // (cameraRight 면 NDC x 가 주성분이 되어 perspective anisotropy 로 viewportWidth 환산 필요)
    // 매 프레임 1회 계산 후 모든 body 에 재사용 (성능 영향 0).
    //
    // 첫 frame 에 scene._viewMatrix 가 lazy 초기화 안 된 경우 null 가능 — fallback `[0, 1, 0]`
    // 으로 두면 world-up 근사. ArcRotateCamera default 자세에서 cameraUp 이 world-up 의
    // view-forward 성분 제거 후 정규화된 형태라 ±10% 이내. 두 번째 frame 부터 정확한 invView 사용.
    const viewMatrix = scene.getViewMatrix();
    let cameraUpWorld: [number, number, number] = [0, 1, 0];
    if (viewMatrix && typeof viewMatrix.clone === 'function') {
      const invView = viewMatrix.clone().invert();
      const ivm = invView.m;
      cameraUpWorld = [ivm[4] ?? 0, ivm[5] ?? 1, ivm[6] ?? 0];
    }

    const now = performance.now();

    // 카메라 월드 좌표 (m) — mesh 의 world (worldPositions) 와 동일 좌표계에서 거리 계산.
    // scene 카메라 globalPosition 은 scene unit → sceneUnitPerMeter 로 역환산.
    const sceneUnitPerMeter = renderScaleForTier(activeTier);
    const metersPerSceneUnit = sceneUnitPerMeter > 0 ? 1 / sceneUnitPerMeter : 1;
    // 메시가 **실제로 놓인** 기준계를 읽는다 (`originOffset` 아님 — `updateAt` 의 primary follow 가 메시를 놓은 뒤 옮긴 다음 프레임
    // 값이다). 섞으면 화면 크기가 어긋난다 (#1472 카론 실종).
    const origin = [bodyFrame.originX, bodyFrame.originY, bodyFrame.originZ] as const;
    // camera.globalPosition 은 local (floating origin 적용된 scene unit). 월드 m 환산 = local(m) + origin.
    const camWorldX = camera.globalPosition.x * metersPerSceneUnit + origin[0];
    const camWorldY = camera.globalPosition.y * metersPerSceneUnit + origin[1];
    // #1366 — 장면 z → 데이터 z (`fromSceneZ`). 아래 거리 · 위치는 데이터 공간, `screenCoverageRadius` 입력만 장면 공간.
    const camWorldZ = fromSceneZ(camera.globalPosition.z) * metersPerSceneUnit + origin[2];

    for (const body of system.bodies) {
      const world = worldPositions.get(body.id);
      const highMesh = meshes.get(body.id);
      if (!world || !highMesh) continue;

      // 카메라-body 실세계 거리 (m).
      const dx = world[0] - camWorldX;
      const dy = world[1] - camWorldY;
      const dz = world[2] - camWorldZ;
      const cameraDistanceMeters = Math.sqrt(dx * dx + dy * dy + dz * dz);

      // R1 #329 — LOD 결정에 사용하는 effective radius 는 `body.radius × bodyScale`.
      // sun (× 75) 같이 시각 과장된 body 는 화면 점유가 실제로 큰 픽셀이므로 high LOD 가 자연스럽다.
      // ADR `20260425-r1-sun-visualization.md` §결정 4 (축 4 후보 α).
      // #675 — bodyScale 값을 변수로 hoisting: glow marker 발동 판정 (실 billboard px 환산) 에서
      // 재사용. glowMarker=false 경로의 호출 횟수/결과는 기존과 동일 (semantic 불변).
      const bodyScaleVal = bodyScale(body.id);
      const effectiveRadius = body.radius * bodyScaleVal;
      // body 의 local 좌표 (m, FO 적용된) — screenCoverageRadius 에 전달할 scene 좌표 basis.
      // #1366 — `vpArr` · `cameraUpWorld` 가 장면 공간이라 z 를 장면으로 (메시 위치와 같은 식).
      const coverageRadiusAt = (at: readonly [number, number, number]) =>
        screenCoverageRadius(
          [at[0] - origin[0], at[1] - origin[1], toSceneZ(at[2] - origin[2])],
          effectiveRadius,
          sceneUnitPerMeter,
          vpArr,
          viewportHeight,
          cameraUpWorld,
        );
      const coverage = coverageRadiusAt(world);
      // 고른 천체의 위성일 때만 모행성 자리에서도 잰다 (#1530).
      const parentWorld =
        body.parentId !== null && body.parentId !== 'sun' && body.parentId === focusBodyIdForAssert
          ? worldPositions.get(body.parentId)
          : undefined;

      const isFocused = focusBodyIdForAssert === body.id;
      const baselineLevel = lodFromScreenCoverage({
        body,
        cameraDistanceMeters,
        screenCoverage: coverage,
        isFocused,
        override: lodOverride,
      });

      // #546 — parent-focus aware satellite LOD floor + 4 px guard (외부 가드 후처리, SRP 단방향).
      // ADR `docs/decisions/20260524-546-satellite-billboard-visibility-forensic.md` §5 §결정.
      //
      // - earth focus + moon (parentId='earth') → low → mid 승격 (사용자 형태 인지 충족)
      // - earth focus + mercury (parentId='sun') → 가드 비활성 (행성 분기 — Q3=(c))
      // - default sun 시점 → 가드 비활성 (Q2=(a) — moonScale 200 의도 보존)
      // - 모행성 자리에서 잰 직경 < 4 px → low 유지 (alpha mask Amendment 1 보호, cross-validate 이견 수용 #1 · #1530)
      //
      // 호출 시퀀스: lod.ts 가 baseline 반환 → 본 가드 후처리 → effective level 출력
      // (Split-brain SRP 회피 — lod.ts 입력 무영향, 출력만 후처리). agy 이견 수용 #2.
      const guardedLevel = applySatelliteVisibilityGuard({
        parentId: body.parentId,
        focusedBodyId: focusBodyIdForAssert,
        baselineLodLevel: baselineLevel,
        pxDiameter: coverage * 2,
        ...(parentWorld ? { pxDiameterAtParent: coverageRadiusAt(parentWorld) * 2 } : {}),
      });
      // #1527 — 고른 천체는 강제에서 뺀다. 무늬 없는 공은 집계에서 mid 로 센다.
      //   공이 표시 점보다 작아지는 거리에서는 점으로 둔다 — 공으로 남기면 1 px 아래로 줄어 사라진다.
      const look =
        lodOverride !== 'auto' &&
        pickedBodyId === body.id &&
        coverage * 2 >= GLOW_MARKER_ACTIVATION_PX_DIAMETER
          ? pickedBodyLook
          : undefined;
      const nextVariant: LodVariant =
        look === undefined ? guardedLevel : look === 'plain' ? 'plain' : 'high';
      const nextLevel: LodLevel = nextVariant === 'plain' ? 'mid' : nextVariant;

      const prevLevel = bodyCurrentLod.get(body.id);
      if (prevLevel !== nextVariant) {
        // 전환 시작 — 200ms cross-fade 등록. mid/low variant 는 lazy-create.
        if (prevLevel !== undefined) {
          lodFadeState.set(body.id, {
            fromLevel: prevLevel,
            toLevel: nextVariant,
            startMs: now,
          });
        }
        bodyCurrentLod.set(body.id, nextVariant);
      }

      // variant visibility / alpha 갱신. fade 중이면 alpha interp, 정착이면 단일 variant.
      applyLodVariantState(body, highMesh, nextVariant, now);
      // #1215 §A10.7 결정 5 — 구름 가시성 = rim 을 싣는 variant (high / mid) 가 보이는 동안만.
      // `isVisible` 은 자식에게 상속되지 않고 host 는 `setEnabled(true)` 를 유지하므로, 처리 없으면 low
      // 에서도 그려진다 (실측 `29144 / 29144 px`). ⚠️ **프레임 위상** (여기) 에 둔다 — `updateAt` (시간
      // 위상) 에 두면 일시정지 중 LOD 가 바뀌어도 구름이 얼어붙는다 (#1205 클래스).
      if (cloudLayer && cloudLayer.host === highMesh) {
        cloudLayer.mesh.isVisible =
          highMesh.isVisible || midVariants.get(body.id)?.isVisible === true;
      }
      // #1335 결정 4 의 1 — 코로나도 같은 자리 · 같은 식 (low = bodyScale 미적용 billboard 에서 꺼진다). 쓰는 주체가 코로나
      // 메시 밖 (프레임 위상) 이라 재활성 경로가 산다. 메시가 없으면 (로드 OFF · 소프트웨어 미생성) 건너뛴다 (§교차검증 합의 2).
      if (sunCorona && sunCorona.sunMesh === highMesh) syncSunCoronaLodVisibility(sunCorona);
      // #1428 결정 1 — 홍염도 같은 자리 · 같은 식 (ADR 1335 결정 4 그대로).
      if (sunProminences && sunProminences.sunMesh === highMesh) {
        syncSunProminencesLodVisibility(sunProminences);
      }

      // 집계.
      if (nextLevel === 'high') lodStats.high += 1;
      else if (nextLevel === 'mid') lodStats.mid += 1;
      else lodStats.low += 1;

      // #391 Phase 2 — billboard alpha mask 4px fallback 토글 (cross-validate 이견 수용 #1).
      // ADR `docs/decisions/20260502-391-phase2-billboard.md` §결정 §"4px fallback 분기".
      //  - pxDiameter ≥ 4px: alpha mask 적용 (원형 disc 인지)
      //  - pxDiameter < 4px: alpha mask 바이패스 (사각형 quad 유지) — sub-pixel flickering 회피
      //
      // low variant 가 lazy-create 된 후에만 의미 있음. 미생성 시 토글 skip.
      // billboard fade 중에도 정확한 mask 상태 유지 — fade 는 material.alpha (0~1) 를 건드리지만
      // opacityTexture 자체는 별개 채널. fade 종료 후에도 fallback 상태가 보존됨.
      const pxDiameter = coverage * 2;
      const lowVariantMesh = lowVariants.get(body.id);

      // #675 — glow pixel marker 발동 판정 (순수 함수 — ADR 20260613-675-glow-pixel-marker §축 6).
      // 판정 식 (발동 임계 실 billboard px 환산 / off-frustum 가드 / 2:1 크기 계층 / emissive 계층)
      // 전부 glow-marker.ts 에 박제 — scene 은 mesh/material 적용만 담당.
      // glowMarker=false (`?marker=off`) 면 무조건 inactive — 기존 동작 100% 보존 (연산 0 수준).
      const glow = resolveGlowMarker({
        glowMarker,
        nextLevel,
        pxDiameter,
        bodyScaleVal,
        parentId: body.parentId,
        kind: body.kind,
        satelliteRatio: glowMarkerSatelliteRatio,
      });

      if (lowVariantMesh) {
        const lowMat = lowVariantMesh.material as StandardMaterial | null;
        if (lowMat) {
          // #675 — glow 중에는 radial gradient alpha mask 를 강제 적용해 "둥근 글로우 점" 형상 유지.
          // (4px fallback 의 사각 quad 는 glow 마커로 부적합 — 기존 동작은 glow.active=false 면 불변)
          const wantsMask = glow.active || shouldApplyBillboardAlphaMask(pxDiameter);
          // 매 프레임 호출되므로 토글 변경이 있을 때만 material 갱신 (Babylon shader cache 보존).
          // opacityTexture 의 boolean 비교는 reference equality — null 또는 동일 인스턴스 비교.
          const hasMask = lowMat.opacityTexture !== null && lowMat.opacityTexture !== undefined;
          if (wantsMask !== hasMask) {
            if (wantsMask) {
              lowMat.opacityTexture = getOrCreateBillboardAlphaMask(scene);
              lowMat.transparencyMode = 1; // ALPHATEST
            } else {
              lowMat.opacityTexture = null;
              lowMat.transparencyMode = 0; // OPAQUE
            }
          }
        }
      }

      // #675 — glow pixel marker 적용 (화면 고정 크기 역보정 + emissive boost).
      //
      // 주석 계약 예외 1건 (ADR 20260613-675-glow-pixel-marker §축 2): low variant quad 에 한해
      // glow marker 의 화면 고정 크기 역보정 scaling 사용 — 본 파일 변수 선언부 주석 계약의 개정문 참조.
      //
      // scaling = glow.scale = targetPx × bodyScale / pxDiameter (산식·클램프는 glow-marker.ts SSoT).
      // scaling 은 매 프레임 갱신 (줌 변화 연속 추종), material (emissive) 쓰기는 상태 전이 시 1회만
      // (glowActiveBodies Set 추적 — Babylon shader cache 보존, ADR §축 1-3 fps 영향 0 근거).
      if (glowMarker) {
        const wasGlow = glowActiveBodies.has(body.id);
        if (glow.active && lowVariantMesh) {
          lowVariantMesh.scaling.setAll(glow.scale);
          if (!wasGlow) {
            glowActiveBodies.add(body.id);
            const mat = lowVariantMesh.material as StandardMaterial | null;
            if (mat) {
              // createBodyBillboard 의 non-star emissive (c×0.3) 대비 boost — "빛나는" 인상.
              // 계층값 (parent 1.6 / satellite 2.0) 은 glow-marker.ts PM 확정값 SSoT.
              const c = hexToColor3(body.colorHint?.hex ?? '#888888');
              mat.emissiveColor = c.scale(
                resolveGlowMarkerEmissiveScaleForColor(body.kind, glow.emissiveScale, c),
              );
            }
          }
        } else if (wasGlow) {
          // low 이탈 (LOD 경계) — 원복. popping 은 명시 수용 (ADR §축 3 — 발동/해제 경계가 LOD low
          // 경계와 일치해 기존 200ms LOD cross-fade 가 마스킹. 히스테리시스는 dead-code 가드로 기각).
          glowActiveBodies.delete(body.id);
          if (lowVariantMesh) {
            lowVariantMesh.scaling.setAll(1);
            const mat = lowVariantMesh.material as StandardMaterial | null;
            if (mat) {
              const c = hexToColor3(body.colorHint?.hex ?? '#888888');
              // createBodyBillboard 기본값 원복 — star full emissive / non-star ×0.3 (SSoT 대조는
              // glow-marker.test.ts 가 박제).
              mat.emissiveColor = c.scale(resolveGlowMarkerRestoreEmissiveScale(body.kind));
            }
          }
        }
      }

      // #388 — body 별 raw 데이터 박제. lodInfo 버퍼는 매 프레임 in-place 갱신 (객체 재할당 회피).
      // 시각 직경 추정 (pxDiameter) = coverage × 2 — screenCoverageRadius 가 반지름이므로 직경은 두 배.
      //
      // #393 — billboard alpha mask 상태 박제 (low variant 만 의미 있음, null 외 경우 dev overlay 표시).
      // pxDiameter 와 shouldApplyBillboardAlphaMask 임계 (4px) 비교 결과를 즉시 노출 — 4px fallback
      // 트리거 / mask 적용 / sphere 분기 모두 시각화 가능.
      const billboardAlphaMask: boolean | null =
        nextLevel === 'low' && lowVariants.has(body.id)
          ? shouldApplyBillboardAlphaMask(pxDiameter)
          : null;
      const existing = lodInfo[lodInfoIndex];
      if (existing) {
        existing.id = body.id;
        existing.level = nextLevel;
        existing.screenCoverage = coverage;
        existing.pxDiameter = pxDiameter;
        existing.cameraDistanceMeters = cameraDistanceMeters;
        existing.billboardAlphaMask = billboardAlphaMask;
      } else {
        lodInfo.push({
          id: body.id,
          level: nextLevel,
          screenCoverage: coverage,
          pxDiameter,
          cameraDistanceMeters,
          billboardAlphaMask,
        });
      }
      lodInfoIndex += 1;
    }
    // body 가 줄었을 가능성 — trailing slot 잘라내기 (현재 시스템에선 정적이지만 미래 안전).
    if (lodInfo.length > lodInfoIndex) lodInfo.length = lodInfoIndex;

    // #1205 — cross-fade 진행 중 body 수. 위 루프의 `applyLodVariantState` 가 종료된 fade 를
    // `lodFadeState` 에서 지우므로, 루프 뒤의 size 가 곧 "아직 진행 중" 개수다.
    //
    // 왜 노출하는가: 프레임 위상 분리로 **일시정지에서도 fade 가 wall-clock 으로 진행**하게 됐다
    // (`LOD_FADE_DURATION_MS` 는 `performance.now()` 기준). 즉 `?speed=0` 스냅샷을 레벨 전이
    // 직후 200ms 안에 찍으면 알파가 캡처 시각에 종속된다 — #1205 이전에는 정지에서 fade 가 통째로
    // 얼어 있어 이 창이 없었다. 캡처 측이 `getLodStats().fading === 0` 을 정착 조건으로 확인하도록
    // 노출한다 (ADR `20260628-756` §결정 7 Amendment 9 / `20260907-1205` §결과).
    lodStats.fading = lodFadeState.size;
  };

  /**
   * body 의 현재 LOD 상태를 variant mesh 에 반영.
   *
   * 전환 중 (lodFadeState 에 등록) 이면 fromVariant.alpha + toVariant.alpha 양방향 interp.
   * 정착 상태면 해당 variant 만 setEnabled(true) + alpha=1.
   */
  const applyLodVariantState = (
    body: LoadedCelestialBody,
    highMesh: Mesh,
    level: LodVariant,
    nowMs: number,
  ) => {
    const fade = lodFadeState.get(body.id);
    if (fade) {
      const elapsed = nowMs - fade.startMs;
      if (elapsed >= LOD_FADE_DURATION_MS) {
        // fade 종료 — from variant hide, to variant show (alpha=1).
        lodFadeState.delete(body.id);
        hideVariantEntirely(body, highMesh, fade.fromLevel);
        showVariantEntirely(body, highMesh, fade.toLevel);
        return;
      }
      const t = elapsed / LOD_FADE_DURATION_MS;
      // alpha linear interp. to: 0→1, from: 1→0.
      const fromAlpha = 1 - t;
      const toAlpha = t;
      setVariantAlpha(body, highMesh, fade.fromLevel, fromAlpha, true);
      setVariantAlpha(body, highMesh, fade.toLevel, toAlpha, true);
      return;
    }
    // 정착 상태 — level 만 보이기.
    showVariantEntirely(body, highMesh, level);
    // 나머지 variant 는 숨기기.
    for (const other of ['high', 'mid', 'low', 'plain'] as LodVariant[]) {
      if (other !== level) hideVariantEntirely(body, highMesh, other);
    }
  };

  const getVariantMesh = (body: LoadedCelestialBody, highMesh: Mesh, level: LodVariant): Mesh => {
    if (level === 'high') return highMesh;
    if (level === 'plain') {
      let m = plainVariants.get(body.id);
      if (!m) {
        m = createBodyMesh(body, scene, bodyInitialRenderScale, bodyScale);
        m.name = m.id = `${body.id}-lod-plain`;
        m.parent = highMesh;
        plainVariants.set(body.id, m);
        hostFamilies.registerMember(m, highMesh, HOST_FAMILY_RANK);
      }
      return m;
    }
    // ADR `20260424-tier-naming-policy.md` §Prediction 1 Amendment 금지 조건 준수 — variant factory 는
    // `bodyInitialRenderScale` 로 diameter 를 고정하고, tier 전환으로 인한 크기 변화는 parent highMesh
    // 의 `scaling = newScale / initialScale` 에서 자동 상속된다. `activeTier` 를 전달하면 생성 시점에
    // 이미 parent scaling 이 반영된 값 위에 `renderScaleForTier(activeTier)` 가 한 번 더 곱해져 이중
    // scale 이 발생 (리뷰 #321 Blocking 2 지적).
    if (level === 'mid') {
      let m = midVariants.get(body.id);
      if (!m) {
        m = createBodyMeshMid(
          body,
          scene,
          bodyInitialRenderScale,
          highMesh,
          bodyScale,
          surfaceDetail,
          surfaceLightingArgs,
        );
        midVariants.set(body.id, m);
        // #1360 PR2 — lazy 생성된 달 mid 에 현재 그림자 (`appliedLunarShadow`) 를 지금 쓴다. 값을 갱신하는 시간 위상
        // (`updateAt`) 은 일시정지 중 돌지 않으므로, 이 쓰기가 없으면 일시정지 중 생성된 mid 는 다음 시각 변경까지 생성
        // 기본값 (그림자 없음) 으로 그려진다 — 지우지 말 것 (`solar-system-scene-eclipse-shadow.test.ts` lazy mid 단언).
        if (body.id === LUNAR_ECLIPSE_SHADOW_BODY_ID) writeLunarShadowTo(m);
        // #1360 PR3 — 일식 수신 천체 (지구) 의 lazy mid 도 같은 이유로 생성 즉시 쓴다.
        if (body.id === solarShadowReceiverId) writeSolarShadowTo(m);
        // #1215 §A10.6 — lazy 생성 variant 를 host 계열 식별자 집합에 등록 (계열 host 가 아니면 no-op).
        hostFamilies.registerMember(m, highMesh, HOST_FAMILY_RANK);
      }
      return m;
    }
    // low
    let m = lowVariants.get(body.id);
    if (!m) {
      m = createBodyBillboard(body, scene, bodyInitialRenderScale, highMesh, bodyScale);
      lowVariants.set(body.id, m);
      // #1215 §A10.6 (b) — low billboard 도 계열이다 (fade 중 투명 큐 진입 · host 자식 원점 · 중심 동일).
      hostFamilies.registerMember(m, highMesh, HOST_FAMILY_RANK);
    }
    return m;
  };

  const showVariantEntirely = (body: LoadedCelestialBody, highMesh: Mesh, level: LodVariant) => {
    const m = getVariantMesh(body, highMesh, level);
    // isVisible 로 렌더 여부만 제어 — setEnabled(true/false) 는 parent-child 전파 때문에
    // high variant 에 쓰면 자식(mid/low) 도 렌더 중단됨 (리뷰 #321 Blocking 1 지적).
    m.setEnabled(true);
    m.isVisible = true;
    setVariantAlpha(body, highMesh, level, 1, false);
  };

  const hideVariantEntirely = (body: LoadedCelestialBody, highMesh: Mesh, level: LodVariant) => {
    // parent-child 전파 차단을 위해 `isVisible` 로만 렌더 여부 토글. `setEnabled` 는 자식 variant 로
    // 전파되어 mid/low 가 정착 상태여도 함께 숨겨지는 버그 유발 (리뷰 #321 Blocking 1).
    // - high: 반드시 `setEnabled(true)` 유지 (mid/low 의 parent 로 transform 공급)
    // - mid/low: `isVisible=false` 로 통일. `setEnabled(false)` 사용 금지
    if (level === 'high') {
      highMesh.isVisible = false;
      return;
    }
    const variants = { mid: midVariants, low: lowVariants, plain: plainVariants }[level];
    const m = variants.get(body.id);
    if (m) m.isVisible = false;
  };

  const setVariantAlpha = (
    body: LoadedCelestialBody,
    highMesh: Mesh,
    level: LodVariant,
    alpha: number,
    _duringFade: boolean,
  ) => {
    const m = getVariantMesh(body, highMesh, level);
    m.setEnabled(true);
    m.isVisible = true;
    const mat = m.material;
    if (mat && 'alpha' in mat) {
      (mat as { alpha: number }).alpha = alpha;
    }
    // fade 중에는 둘 다 보여야 하므로 isVisible 유지. 정착 시 hideVariantEntirely 로 반대편 숨김.
  };

  /**
   * #1205 — **프레임 위상**. 렌더 루프가 매 프레임 1회 구동한다 (`SimulationCore.setFramePassHandler`).
   *
   * `updateAt` (시간 위상) 과 달리 `timeChanged` 에 바인딩되지 않으므로 **일시정지에서도 돈다.**
   * 카메라만 움직이는 프레임의 갱신 소유자이며, ADR
   * `docs/decisions/20260907-1205-frame-phase-vs-time-phase.md` §결정 2 의 멤버십 3조건
   * (카메라/뷰포트 종속 · 시간이 멈춰도 의미 있음 · 멱등) 을 전건 충족하는 것만 들어온다.
   * **멤버는 `runLodPass` 와 `syncSolarActivityFrame` (#1412 · #1428) 둘이다.** 늘리기 전에 그 3조건 판정을 ADR 에 박제할 것.
   * `syncSolarActivityFrame` 의 판정은 ADR 1205 Amendment 1 (조건 2 만 충족 — 조건 1 · 3 은 명시 예외, 근거는 ADR 1412 결정 2 · 3).
   * 그 안의 보이는 흑점 고르기 (#1519, ADR 20270102-1519) 는 3조건을 모두 충족한다.
   * #1428 (ADR 20261107-1428 결정 3) 에서 `syncSunspotFrame` 을 개명하고 효과별 감쇠 (흑점 · 홍염, PR2 플레어) 를 함께 진행한다 —
   * 멤버 수는 그대로 2 다. 홍염 단계는 `surfaceDetail` 과 무관하게, 흑점 단계는 `surfaceDetail` 일 때만 돈다 (§교차검증 합의 5).
   *
   * 아래 hook 책임 서술은 #1205 이전 `updateAt` 안 P11-B #289 hook 자리에 있던 것을 옮겨온 것이다.
   *
   * 선행 ADR `20260424-tier-naming-policy.md` §Prediction 1 Amendment — 본 파일에 LOD 분기 hook 추가는
   * 예외 허용. 금지 조건 (mesh.position 수식 / renderScaleForTier 적용 지점 / Tier 상수 / activeTier
   * 의미 / FloatingOrigin 상호작용 / setTier origin 로직) 은 본 hook 에서 건드리지 않음.
   *
   * hook 책임:
   *  1. 각 body 의 `screenCoverageRadius` 계산 → `lodFromScreenCoverage` 로 LOD 결정
   *  2. LOD 변경된 body 는 `lodFadeState` 에 200ms cross-fade 등록
   *  3. variant visibility / alpha 갱신
   *  4. 집계 `lodStats` 갱신 (dev overlay 용)
   */
  const runFramePass = () => {
    const cam = scene.activeCamera;
    if (cam) {
      runLodPass(cam);
    }
    // #1412 결정 3 · #1428 결정 3 — 태양 활동 감쇠 (LOD 뒤 — 이번 프레임에 지연 생성된 mid variant 머티리얼도 같은 프레임에 묶인다).
    syncSolarActivityFrame();
  };

  // P11-B #289 — LOD API 외부 노출.
  const setLodOverride = (level: LodOverride, look?: PickedBodyLook) => {
    lodOverride = level;
    pickedBodyLook = look;
    lodStats.override = level;
  };
  const getLodStats = () => lodStats;
  // #388 — body 별 LOD raw 데이터 노출. dev overlay 가 frame 간격으로 polling.
  const getLodInfo = (): readonly LodBodyInfo[] => lodInfo;

  // #1293 — 라벨용 화면 투영 (pull). lodInfo 행을 따라가며 high mesh 위치를 지금의 view × projection 으로
  // 투영한다. high mesh 가 position 의 유일한 owner 라 (위 variant 주석 계약) LOD 단계와 무관하게 중심이 같다.
  const bodyScreenInfo: BodyScreenInfo[] = [];
  // 렌더된 구 반지름 (scene unit) — high mesh 의 **실제** 크기: 생성 지름 (`body-mesh-factory` 의 실측 반경 ×
  // 생성 tier renderScale × bodyScale) 의 반 = 로컬 bbox `extendSize.x`, 여기에 tier 전환 scaling (`setTier`) 을 곱한다.
  // 산식을 다시 쓰지 않고 메시에서 읽는 이유: `?bodyScaleP=` 등 크기 결정 경로가 바뀌어도 그린 크기와 어긋나지 않게.
  const renderedSphereRadius = (m: {
    getBoundingInfo(): { boundingBox: { extendSize: Vector3 } };
    absoluteScaling: Vector3;
  }): number => m.getBoundingInfo().boundingBox.extendSize.x * Math.abs(m.absoluteScaling.x);
  const screenPointScratch: ScreenPoint = { x: 0, y: 0, inFront: false };
  const getBodyScreenInfo = (): readonly BodyScreenInfo[] => {
    const engine = scene.getEngine();
    // CSS px = 엔진 px × hardwareScalingLevel (`adaptToDeviceRatio` 면 1/DPR — Babylon `resize` 의 역).
    const cssPerEnginePx = engine.getHardwareScalingLevel();
    const cssWidth = engine.getRenderWidth() * cssPerEnginePx;
    const cssHeight = engine.getRenderHeight() * cssPerEnginePx;
    const vpArr = scene.getTransformMatrix().m;
    const cam = scene.activeCamera?.globalPosition;
    let n = 0;
    for (const info of lodInfo) {
      const mesh = meshes.get(info.id);
      if (!mesh) continue;
      const p = mesh.getAbsolutePosition();
      projectToScreen(p.x, p.y, p.z, vpArr, cssWidth, cssHeight, screenPointScratch);
      const { x, y, inFront } = screenPointScratch;
      const onScreen = inFront && isInsideViewport(x, y, cssWidth, cssHeight);
      const radius = info.screenCoverage * cssPerEnginePx;
      const cameraDistance = cam ? Vector3.Distance(cam, p) : 0;
      const parentId = bodiesById.get(info.id)?.parentId;
      const parentMesh = parentId ? meshes.get(parentId) : undefined;
      const embeddedInParent =
        parentMesh !== undefined &&
        isSphereInsideSphere(
          p,
          renderedSphereRadius(mesh),
          parentMesh.getAbsolutePosition(),
          renderedSphereRadius(parentMesh),
        );
      const row = bodyScreenInfo[n];
      if (row) {
        row.id = info.id;
        row.x = x;
        row.y = y;
        row.radius = radius;
        row.inFront = inFront;
        row.onScreen = onScreen;
        row.cameraDistance = cameraDistance;
        row.embeddedInParent = embeddedInParent;
      } else {
        bodyScreenInfo.push({
          id: info.id,
          x,
          y,
          radius,
          inFront,
          onScreen,
          cameraDistance,
          embeddedInParent,
        });
      }
      n += 1;
    }
    if (whatIf && cam) {
      const perPx = (2 * Math.tan((scene.activeCamera?.fov ?? 0.8) / 2)) / cssHeight;
      for (const { id, mesh } of whatIf.view.markers) {
        const p = mesh.position;
        projectToScreen(p.x, p.y, p.z, vpArr, cssWidth, cssHeight, screenPointScratch);
        const { x, y, inFront } = screenPointScratch;
        const cameraDistance = Vector3.Distance(cam, p);
        bodyScreenInfo[n] = {
          id,
          x,
          y,
          radius: mesh.scaling.x / Math.max(cameraDistance * perPx, Number.MIN_VALUE),
          inFront,
          onScreen: inFront && isInsideViewport(x, y, cssWidth, cssHeight),
          cameraDistance,
          embeddedInParent: false,
        };
        n += 1;
      }
    }
    if (bodyScreenInfo.length > n) bodyScreenInfo.length = n;
    return bodyScreenInfo;
  };

  // #1373 PR2 결정 N2 — 별자리 라벨 기준점 투영 (pull). 무한 원거리 기준점 = 카메라 위치 + 장면 방향 × 반지름 (선 메시의
  // `infiniteDistance` 와 같은 배치). `getBodyScreenInfo` 와 같은 행렬 · CSS 환산.
  const constellationScreenInfo: ConstellationScreenInfo[] = [];
  const getConstellationScreenInfo = (): readonly ConstellationScreenInfo[] => {
    const cam = scene.activeCamera?.globalPosition;
    if (!constellationsVisibleIntent || constellationLines === null || !cam) {
      constellationScreenInfo.length = 0;
      return constellationScreenInfo;
    }
    const engine = scene.getEngine();
    const cssPerEnginePx = engine.getHardwareScalingLevel();
    const cssWidth = engine.getRenderWidth() * cssPerEnginePx;
    const cssHeight = engine.getRenderHeight() * cssPerEnginePx;
    const vpArr = scene.getTransformMatrix().m;
    let n = 0;
    for (const { entry, dir } of constellationLabels) {
      projectToScreen(
        cam.x + dir[0] * STAR_CATALOG_RADIUS,
        cam.y + dir[1] * STAR_CATALOG_RADIUS,
        cam.z + dir[2] * STAR_CATALOG_RADIUS,
        vpArr,
        cssWidth,
        cssHeight,
        screenPointScratch,
      );
      const { x, y, inFront } = screenPointScratch;
      const onScreen = inFront && isInsideViewport(x, y, cssWidth, cssHeight);
      const row = constellationScreenInfo[n];
      if (row) {
        row.id = entry.id;
        row.nameKo = entry.nameKo;
        row.x = x;
        row.y = y;
        row.inFront = inFront;
        row.onScreen = onScreen;
      } else {
        constellationScreenInfo.push({
          id: entry.id,
          nameKo: entry.nameKo,
          x,
          y,
          inFront,
          onScreen,
        });
      }
      n += 1;
    }
    if (constellationScreenInfo.length > n) constellationScreenInfo.length = n;
    return constellationScreenInfo;
  };

  const updateAtKepler = (jd: number) => {
    // 1) 각 바디의 부모-로컬 좌표 계산 (부모가 없으면 (0,0,0))
    for (const body of system.bodies) {
      const buf = localPositions.get(body.id)!;
      if (!body.orbit || !body.parentId) {
        buf[0] = 0;
        buf[1] = 0;
        buf[2] = 0;
        continue;
      }
      const parent = bodiesById.get(body.parentId);
      if (!parent) continue;
      // #1305 — 위성은 μ = G(M_parent + m) (2체 상대 궤도). 태양 직속은 G·M_sun 유지. `orbitMu` SSoT —
      // Newton 초기 상태 (`buildInitialState`) · 정보 카드 거리 (`body-distance.ts`) 와 같은 식.
      // #1354 결정 M4 — 위치는 `parentRelativePositionAt` 단일 함수 (체인 위치 `resolveBodyChainPosition` 과 같은 함수).
      //   달은 `lunarTheory` 이론 위치 (#1404), 그 밖은 `positionAt(orbit, jd, orbitMu)` 그대로 (비트 동일).
      const grandparent = parent.parentId == null ? null : bodiesById.get(parent.parentId);
      const p = parentRelativePositionAt(body, parent, grandparent, jd);
      buf[0] = p[0];
      buf[1] = p[1];
      buf[2] = p[2];
    }

    // 2) 월드 절대 좌표 — 부모 체인 누적 (태양이 원점)
    resolved.clear();
    const resolveWorld = (id: string): MutVec3 => {
      if (resolved.has(id)) return worldPositions.get(id) ?? ZERO;
      const body = bodiesById.get(id);
      if (!body) return ZERO;
      const local = localPositions.get(id) ?? ZERO;
      const world = worldPositions.get(id)!;
      if (!body.parentId) {
        world[0] = local[0];
        world[1] = local[1];
        world[2] = local[2];
      } else {
        // R4 #539 Amendment 2 — parent-satellite orbit visual scale 적용 (rendering 시점만).
        // 실측 데이터 SSoT (`solar-system.json` semiMajorAxis 등) 보존 + mesh radius
        // 박제값 (BODY_SCALE) 보존 양립을 위한 시각 분리. earth-moon 기본값 30.
        // ADR `20260520-r4-earth-moon-visualization.md` §Amendment 2 §결정.
        // R11 #721 — body.id 2번째 인자 전달로 per-body 룩업 우선 (saturn 위성 enceladus/rhea/
        // titan/iapetus — 값은 `orbit-visual-scale.ts` SSoT). per-body 미정의 위성은 parent 룩업 fallback (회귀 0). ADR 20260620-721 §축 2.
        const visualScale = getOrbitVisualScale(body.parentId, body.id);
        const parentWorld = resolveWorld(body.parentId);
        world[0] = parentWorld[0] + local[0] * visualScale;
        world[1] = parentWorld[1] + local[1] * visualScale;
        world[2] = parentWorld[2] + local[2] * visualScale;
      }
      resolved.add(id);
      return world;
    };
    for (const body of system.bodies) resolveWorld(body.id);
    // 메쉬 위치·광원 업데이트는 호출자(updateAt)가 worldPositions에서 공통 수행.
  };

  /**
   * #1501 — 실험 위치. 태양을 도는 천체는 실험이 정하고, 위성은 Kepler 궤도 (시각 배율 포함) 그대로 모행성을 따라간다.
   */
  const placeByExperiment = (ttJd: number, { experiment, view }: NonNullable<typeof whatIf>) => {
    updateAtKepler(ttJd);
    const thrown = experiment.thrownIds;
    experiment.advanceTo(ttJd, view.sample);
    for (const id of thrown) {
      if (experiment.hasFallen(id)) view.removeThrown(id, true);
    }
    const shift = new Map<string, MutVec3>();
    for (const { id, position } of experiment.bodies) {
      const world = worldPositions.get(id);
      if (!world) continue;
      shift.set(id, [position[0] - world[0], position[1] - world[1], position[2] - world[2]]);
      world[0] = position[0];
      world[1] = position[1];
      world[2] = position[2];
    }
    for (const body of system.bodies) {
      const moved = isSatelliteOrbit(body.parentId) ? shift.get(body.parentId) : undefined;
      if (!moved) continue;
      const world = worldPositions.get(body.id)!;
      for (let c = 0; c < 3; c += 1) world[c]! += moved[c]!;
    }
  };

  const applyOrbitLinesShown = () => {
    const shown = orbitLinesShown();
    if (orbitLines) orbitLines.isVisible = shown;
    // #627 — 모든 satellite orbit line 도 동일하게 가시성 토글 (moon 패턴 일반화).
    for (const ls of satelliteOrbitLines.values()) ls.isVisible = shown;
  };
  const setOrbitLinesVisible = (visible: boolean) => {
    orbitLinesVisible = visible;
    applyOrbitLinesShown();
  };

  // #1265 §결정 3 — 없을 때만 생성, 이후 `setEnabled`. 매번 재생성하면 머티리얼 `uniqueId` 가 커져 그룹 0
  // 불투명 큐 (`PainterSortCompare` = `material.uniqueId` 순) 순서가 로드와 달라진다. 순서가 로드와 다른
  // 경우는 「`starfield=false` 로드 후 첫 ON」 하나로 한정된다 (ADR §받아들인 비용 R1 — 가드 D8p 가 전제 감시).
  //
  // ⚠️ 이 setter 는 렌더러를 묻지 않는다 — 소프트웨어 렌더 (#745 fps 계약) 에서 별을 막는 **유일한 지점은
  // web 의 가용성 검사**다. 계약 D9 「`disabled`」 는 `aria-disabled="true"` + 클릭 no-op 으로 해석한다
  // (2026-09-27 사용자 확정 — 네이티브 `disabled` 는 Tab 순서에서 빠져 D14 키보드 순회를 CI 에서 채울 수
  // 없다). 즉 버튼이 포커스·클릭을 받으므로, web 이 가용성 검사 없이 이 명령을 보내면 별이 생성된다.
  // #1373 T3 — 별 쿼드도 같은 의도를 따른다. 카탈로그는 첫 ON 에서 요청되고 (장면당 1회), 도착하면 그때의 의도로 켜진다.
  const setStarfieldVisible = (visible: boolean) => {
    starfieldVisibleIntent = visible;
    if (visible) {
      starfieldHandles ??= createStarfield(scene);
      starfieldHandles.mesh.setEnabled(true);
      starCatalogHandles?.mesh.setEnabled(true);
      // #1373 PR2 — 별자리가 먼저 카탈로그를 받아 둔 경우 (`?stars=off` 로드) 여기서 쿼드를 만든다.
      ensureStarQuads();
      requestStarCatalog();
      return;
    }
    starfieldHandles?.mesh.setEnabled(false);
    starCatalogHandles?.mesh.setEnabled(false);
  };

  // #1373 PR2 결정 T1 · T4 — 별자리. 첫 ON 에서 두 파일을 요청하고 (장면당 1회씩), 도착하면 그때의 의도로 켜진다.
  const setConstellationsVisible = (visible: boolean) => {
    constellationsVisibleIntent = visible;
    if (visible) {
      constellationLines?.mesh.setEnabled(true);
      requestStarCatalog();
      requestConstellations();
      return;
    }
    constellationLines?.mesh.setEnabled(false);
  };

  // #1319 PR3 — 띠 런타임 토글 (ADR 20261008-1319 결정 6). 별 배경과 같은 수명 계약: 없을 때만 생성, 이후 `setEnabled`
  // (dispose 는 장면 dispose 때만 — 이견 수용 1). 지연 생성의 epoch 는 현재 장면 시각이라 `uDays = 0` 에서 시작해
  // 일시정지 중에 켜도 다음 시간 위상을 기다리지 않고 지금 위치에 그린다 (#1205 클래스 — 시간 위상 비의존).
  // 기준계는 draw 직전 `bodyFrame` 을 읽으므로 생성 시점과 무관하다 (결정 2).
  // ⚠️ 렌더러를 묻지 않는다 — 소프트웨어 렌더 (결정 3) 차단의 유일한 지점은 web 의 가용성 검사다 (`setStarfieldVisible` 동형).
  const setAsteroidBeltVisible = (visible: boolean) => {
    // CPU 구 경로는 N-body 엔진 state 에 편입돼 있어 재생성하지 않는다 — 호스트 메시 가시성만 바꾼다.
    if (asteroidBelt) {
      asteroidBelt.mesh.setEnabled(visible);
      return;
    }
    if (visible) {
      beltParticles ??= createAsteroidBeltParticles(currentJd);
      beltParticles.mesh.setEnabled(true);
      return;
    }
    beltParticles?.mesh.setEnabled(false);
  };
  const setKuiperBeltVisible = (visible: boolean) => {
    if (visible) {
      kuiperParticles ??= createKuiperBeltParticles(currentJd);
      kuiperParticles.mesh.setEnabled(true);
      return;
    }
    kuiperParticles?.mesh.setEnabled(false);
  };

  // #1329 PR2 — 혜성 꼬리 런타임 토글 (ADR 20261010-1329 결정 5). 띠와 같은 수명 계약: 없을 때만 생성, 이후 `setEnabled`.
  // 생성 시점과 무관하게 기준계 · 활동도는 draw 직전 mesh 위치에서 다시 계산된다 (결정 2 — 시간 위상 비의존).
  const setCometTailsVisible = (visible: boolean) => {
    if (visible) {
      cometTails ??= createCometTails();
      for (const t of cometTails) t.mesh.setEnabled(true);
      return;
    }
    for (const t of cometTails ?? []) t.mesh.setEnabled(false);
  };

  // #1335 결정 6 — 태양 코로나 런타임 토글. 혜성 꼬리와 같은 수명 계약: 없을 때만 생성, 이후 `setEnabled`.
  // 지연 생성 직후 LOD 가시성을 한 번 맞춘다 (다음 프레임 위상까지 low 에서 코로나가 남지 않게).
  const setSunCoronaVisible = (visible: boolean) => {
    if (visible) {
      if (!sunCorona) {
        sunCorona = createSunCoronaForScene();
        syncSunCoronaLodVisibility(sunCorona);
      }
      sunCorona.mesh.setEnabled(true);
      return;
    }
    sunCorona?.mesh.setEnabled(false);
  };

  // #1412 결정 2 수명주기 · 결정 5 — 흑점 런타임 토글. 끄기 = `spotCount = 0`, 켜기 = 현재 장면 시각 목록 즉시 기록.
  const setSunspotsVisible = (visible: boolean) => {
    if (sunspotsEnabled === visible) return;
    sunspotsEnabled = visible;
    writeSunspots(currentClockJd);
  };

  // #1428 결정 5 — 플레어 · 홍염 런타임 토글. 코로나와 같은 수명 계약 (없을 때만 생성, 이후 `setEnabled`) + 지연 생성 직후
  // (a) 현재 장면 시각으로 루프 기록 · (b) LOD 가시성 1 회 (§교차검증 합의 6). 다시 켤 때도 그 사이 시각이 바뀌었을 수 있어
  // 즉시 기록한다 (흑점 `setSunspotsVisible` 「켜기 = 현재 시각 즉시 기록」 선례).
  const setFlaresVisible = (visible: boolean) => {
    // 플레어 (sun 셰이더) — 켜기 = 현재 장면 시각 목록 즉시 기록, 끄기 = `flareCount = 0` (흑점 토글과 같은 수명주기).
    if (flaresEnabled !== visible) {
      flaresEnabled = visible;
      writeSunspots(currentClockJd);
    }
    if (visible) {
      if (!sunProminences) {
        sunProminences = createSunProminencesForScene();
        syncSunProminencesLodVisibility(sunProminences);
      }
      sunProminences.mesh.setEnabled(true);
      sunProminences.writeAt(currentClockJd);
      return;
    }
    sunProminences?.mesh.setEnabled(false);
  };

  // #1341 결정 T7 · T10 — 궤적 trail 런타임 토글. 기본 꺼짐 · 처음 켤 때 지연 생성 · 이후 `setEnabled`.
  const setTrailsVisible = (visible: boolean) => {
    trailsVisible = visible;
    applyTrailsEnabled();
  };
  // #1341 결정 T5 — 방향은 배속 부호. 0 (일시정지) 은 직전 부호 유지. 바뀌면 즉시 1회 동기 (§교차검증 합의 1).
  const setTrailDirection = (timeScale: number) => {
    if (!Number.isFinite(timeScale) || timeScale === 0) return;
    const next: TrailDirection = timeScale > 0 ? 1 : -1;
    if (next === trailDirection) return;
    trailDirection = next;
    syncTrailsToLastBodyFrame();
  };

  // #1341 결정 R1 · R2 — 거리 자 선. 유효 쌍이면 지연 생성 · 켬 · 즉시 1회 동기, 아니면 끔.
  const setRuler = (anchorId: string | null, targetId: string | null) => {
    rulerPair =
      anchorId !== null &&
      targetId !== null &&
      anchorId !== targetId &&
      meshes.has(anchorId) &&
      meshes.has(targetId)
        ? [anchorId, targetId]
        : null;
    if (rulerPair === null) {
      rulerLine?.mesh.setEnabled(false);
      return;
    }
    rulerLine ??= createRulerLine(scene);
    rulerLine.mesh.setEnabled(true);
    syncRulerToLastBodyFrame();
  };

  // #1265 §결정 2 — 런타임 구름 토글. ON 은 로드 경로 함수 (`enableClouds`) 에 **런타임 전용 2단계**를 더한다.
  const setCloudsVisible = (visible: boolean) => {
    // 유효 조건 `clouds && surfaceDetail` 동형 — 표면이 없으면 구름을 얹을 host 셰이더 계열이 없다.
    // 계약 D10 (`?surface=off` 에서 구름 토글은 `aria-disabled` + 클릭 no-op — 2026-09-27 재조정) 의 core 쪽
    // 방어 심층이다: web 가용성 검사가 뚫려 명령이 와도 구름 mesh 가 생기지 않는다.
    if (!surfaceDetail) return;
    // 멱등 — 같은 상태 요청에 생성·dispose 를 반복하지 않는다 (누수 0 계약 D6 의 전제).
    if (visible === (cloudLayer !== null)) return;
    if (!visible) {
      disableClouds();
      return;
    }
    enableClouds();
    const layer = cloudLayer;
    if (!layer) return;
    // (a) 이미 lazy 생성된 earth mid·low 를 계열에 편입 — 구름이 없던 동안 생성된 variant 는 host 미등록으로
    //     `registerMember` 가 `false` 를 반환해 빠져 있다 (로드 ON 에서는 생성 지점이 등록한다).
    //     ⚠️ 현 기하에서는 등록 유무가 정렬 키를 바꾸지 않아 **픽셀 무영향**이다 (mid 는 host 와 중심이
    //     같고 core 는 mesh 의 `alphaIndex` 를 대입하지 않는다 — 정렬 함수가 읽는 값은 전부 기본값이다).
    //     이 등록을 지키는 것은 단위 테스트뿐이고 픽셀 가드 `verify:1265` D6f 는 못 잡는다 (PR #1267 변이 MV-4).
    //     가드가 초록이라고 dead code 로 지우지 말 것 — variant 에 `alphaIndex` 를 주거나 중심을 옮기는 변경이 들어오면 차이가 드러난다.
    for (const variant of [
      midVariants.get(CLOUD_LAYER_BODY_ID),
      lowVariants.get(CLOUD_LAYER_BODY_ID),
      plainVariants.get(CLOUD_LAYER_BODY_ID),
    ]) {
      if (variant) hostFamilies.registerMember(variant, layer.host, HOST_FAMILY_RANK);
    }
    // (b) 구름 상대 자전 즉시 동기 — 드리프트는 시간 위상 (`updateAt`) 에만 있어 일시정지 중 켜면 identity
    //     로 남는다 (#1205 클래스 — ADR 1205 §결정 2). 게이트는 `updateAt` 과 같은 `rotationStates.has`.
    //     가시성 (`isVisible`) 은 프레임 위상 (`runFramePass`) 이 렌더 직전 매 프레임 쓰므로 여기서 불요.
    // #1370 — 구름 드리프트는 자전과 같은 장면 시계 (`currentClockJd`).
    if (rotationStates.has(CLOUD_LAYER_BODY_ID))
      applyCloudDrift(layer, currentClockJd, rotationEpoch);
    // (c) #1360 PR3 — 새 구름 머티리얼은 그림자 없음 기본값으로 생긴다. 일식 uniform 갱신은 시간 위상 (`updateAt`) 에만 있어
    //     일시정지 중 켜면 다음 시각 변경까지 구름이 그림자 위에서 밝게 남는다 — 지금 쓴다 (위 (b) 와 같은 #1205 클래스).
    //     로드 경로 (`enableClouds` 직접 호출) 는 그 뒤 첫 `updateAt` 이 쓴다.
    writeSolarShadowToCloud();
  };

  // #1265 §결정 4 — 불빛 상태는 `surfaceLightingArgs.nightLights` 하나다 (lazy mid 가 이 객체를 참조로
  // 읽는다). 이미 있는 머티리얼은 절차 행성 머티리얼만 uniform 을 바꾼다 — 대상 판정은 생성 조건의 사본이
  // 아니라 생성 함수가 등록한 집합 (`isProceduralPlanetMaterial`). 구름 머티리얼은 불빛을 읽지 않는다.
  const setNightLightsVisible = (visible: boolean) => {
    // 유효 조건 `nightLights && surfaceDetail` 의 조문 동형. 관측 가능한 효과는 없다 — 표면 off 면 절차
    // 머티리얼이 없고 `surfaceLightingArgs` 도 소비되지 않는다.
    if (!surfaceDetail) return;
    surfaceLightingArgs.nightLights = visible;
    const strength = resolveNightLightStrength(visible);
    for (const variants of [meshes, midVariants]) {
      for (const mesh of variants.values()) {
        const material = mesh.material;
        if (isProceduralPlanetMaterial(material)) material.setFloat('nightLightStrength', strength);
      }
    }
  };

  const setPhysicsEngine = (kind: PhysicsEngineKind) => {
    if (kind === activeEngine) return;
    // P3-B #146 — webgpu 직접 활성화. UI 어댑터(sim-canvas resolveEngine)가
    // capability/auto 분기를 처리한 후 진입한다. 미지원 환경 진입 시 throw.
    const effective: PhysicsEngineKind =
      kind === 'kepler' || kind === 'newton' || kind === 'barnes-hut' || kind === 'webgpu'
        ? kind
        : 'newton';
    if (effective === 'newton' || effective === 'barnes-hut' || effective === 'webgpu') {
      buildNewton(currentJd, effective);
    } else {
      disposeNewton();
    }
    const previousEngine = activeEngine;
    activeEngine = effective;
    // #1341 PR #1343 리뷰 차단 1 — N-body → Kepler 복귀 시 Kepler 위치 · 메시를 현재 시각으로 다시 쓴다 (기존 시간 위상
    // 경로 재사용 — 새 기준계 없음). 이것이 없으면 일시정지 중 복귀에서 `worldPositions` 가 N-body 물리 위치 (위성 시각
    // 배율 미적용, ADR 1341 1-A) 로 남아, trail 머리 (= 그 값) 와 몸통 (Kepler × 시각 배율) 이 다른 모델에서 나온다 —
    // 위성 첫 선분이 정상의 90 ~ 313 배 (리뷰 실측). 재생 중이면 다음 tick 이 같은 일을 하므로 결과가 같다.
    // #1370 — `updateAt` 인자는 장면 시계다 (`currentJd` 는 TT — 넘기면 ΔT 가 두 번 더해진다).
    if (effective === 'kepler' && previousEngine !== 'kepler') updateAt(currentClockJd);
    // #1341 결정 T8 — N-body 엔진이면 trail 을 끄고, Kepler 로 돌아오면 사용자 의도대로 다시 켠다 (명령 경로).
    applyTrailsEnabled();
  };
  const getPhysicsEngine = () => activeEngine;

  /** 실험 동안 숨기는 띠 — 입자는 실제 태양계의 궤도를 돌므로 실험과 맞지 않는다. 끝나면 켜져 있던 것만 되켠다. */
  let hiddenBelts: Array<{ setEnabled(on: boolean): void }> = [];
  const endWhatIf = () => {
    whatIf?.view.dispose();
    whatIf = null;
    for (const mesh of hiddenBelts) mesh.setEnabled(true);
    hiddenBelts = [];
  };
  const setWhatIfExperiment = (
    request: { setup: WhatIfSetup; highlightId: string } | null,
    clockJd: number,
  ): void => {
    endWhatIf();
    if (request) {
      const experiment = new WhatIfExperiment(system, clockJdToTt(clockJd), request.setup);
      const sun = bodiesById.get('sun')!;
      whatIf = {
        experiment,
        view: createWhatIfView(scene, {
          system,
          experiment,
          highlightId: request.highlightId,
          highlightPath: request.setup.kind !== 'throw',
          starRadiusMeters: sun.radius * bodyScale('sun'),
          frameProvider: () => bodyFrame,
        }),
      };
      hiddenBelts = [asteroidBelt?.mesh, beltParticles?.mesh, kuiperParticles?.mesh].filter(
        (mesh) => mesh?.isEnabled(false) === true,
      ) as typeof hiddenBelts;
      for (const mesh of hiddenBelts) mesh.setEnabled(false);
    }
    applyOrbitLinesShown();
    updateAt(clockJd);
    applyTrailsEnabled();
  };
  const getWhatIfOrbit: SolarSystemSceneHandles['getWhatIfOrbit'] = (bodyId) =>
    whatIf?.experiment.orbitOf(bodyId) ?? null;
  const getWhatIfElapsedDays = () => whatIf?.experiment.elapsedDays ?? null;
  const whatIfThrow: WhatIfThrowHandles = {
    pointAt: (xPx, yPx) => {
      const camera = scene.activeCamera;
      const engine = scene.getEngine();
      if (!camera) return null;
      const scaling = engine.getHardwareScalingLevel();
      const height = engine.getRenderHeight() * scaling;
      const perPx = (2 * Math.tan(camera.fov / 2)) / height;
      const right = (xPx - (engine.getRenderWidth() * scaling) / 2) * perPx;
      const up = (height / 2 - yPx) * perPx;
      const ray = camera
        .getDirection(Vector3.Forward())
        .add(camera.getDirection(Vector3.Right()).scale(right))
        .add(camera.getDirection(Vector3.Up()).scale(up));
      const { originX, originY, originZ, scale } = bodyFrame;
      const from = camera.globalPosition;
      const t = (toSceneZ(-originZ * scale) - from.z) / ray.z;
      if (!(t > 0) || !Number.isFinite(t)) return null;
      return [(from.x + ray.x * t) / scale + originX, (from.y + ray.y * t) / scale + originY, 0];
    },
    aim: (spec) => {
      if (!whatIf) return null;
      const prediction = spec && whatIf.experiment.predict(spec);
      whatIf.view.showAim(spec && prediction && { id: spec.id, path: prediction.path });
      return prediction;
    },
    launch: (spec, radiusPx) => {
      if (!whatIf) return;
      whatIf.view.showAim(null);
      whatIf.experiment.throwBody(spec);
      whatIf.view.addThrown(spec.id, radiusPx);
    },
    remove: (id) => {
      whatIf?.experiment.remove(id);
      whatIf?.view.removeThrown(id, false);
    },
    hasFallen: (id) => whatIf?.experiment.hasFallen(id) ?? false,
  };
  disposables.push({ dispose: endWhatIf });

  /**
   * 바뀐 질량으로 엔진을 다시 만든다. 진행 중이던 위치 · 속도를 이어받는다 — 궤도 요소에서 다시 시작하면 그때까지의 섭동이
   * 사라져 천체가 그 시각의 Kepler 위치로 튄다. WebGPU 는 대상이 아니다 (속도 readback 이 비동기, UI 도 질량 조절을 막는다).
   */
  const rebuildNewtonWithMasses = () => {
    if (activeEngine !== 'newton' && activeEngine !== 'barnes-hut') return;
    const running = newtonEngine as MoonSafeNBodyEngine | null;
    buildNewton(
      currentJd,
      activeEngine,
      running ? { positions: running.positions(), velocities: running.velocities() } : undefined,
    );
  };
  const setBodyMassMultiplier = (bodyId: string, multiplier: number) => {
    const clamped = Math.max(0.01, Math.min(1000, multiplier));
    if (clamped === 1) massMultipliers.delete(bodyId);
    else massMultipliers.set(bodyId, clamped);
    rebuildNewtonWithMasses();
  };
  const resetMassMultipliers = () => {
    massMultipliers.clear();
    rebuildNewtonWithMasses();
  };

  // tier/focus/LOD/updateAt 등 클로저 정의 구간 — 정의만 하므로 상시 ~0 이어야 한다.
  // 0 이 아니게 되면 그 사이에 실행 코드가 들어왔다는 신호다.
  phase('scene:api-closures');

  // 초기 시점 적용
  updateAt(initialJulianDate);
  // 첫 `updateAt` — 전 body 위치 해석 + mesh/궤도선 좌표 반영 (프레임 경로와 같은 함수).
  phase('scene:initial-update');

  const getRingNormal = (id: string): Vector3 | null => {
    const disc = ringDiscs.get(id);
    if (!disc) return null;
    disc.computeWorldMatrix(true);
    // disc 의 local 법선은 Z 다 (ring-shader `RING_DISC_BASE_TILT_X`). 양면이라 부호가 없으므로 황도 북쪽 면으로 맞춘다.
    const normal = disc.getDirection(Vector3.Forward()).normalize();
    return normal.z * SCENE_Z_SIGN < 0 ? normal.negate() : normal;
  };

  // R4 #539 Amendment 3 — body id → parentId lookup (focus multiplier 분기 입력).
  // sim-canvas syncFocusToScene 의 식 후보 2 적용 SSoT. id 미존재 시 undefined 반환.
  const getBodyParentId = (id: string): string | null | undefined => {
    return bodiesById.get(id)?.parentId;
  };

  return {
    meshes,
    updateAt,
    runFramePass,
    setOrbitLinesVisible,
    setWhatIfExperiment,
    getWhatIfOrbit,
    getWhatIfElapsedDays,
    whatIfThrow,
    setStarfieldVisible,
    setCloudsVisible,
    setNightLightsVisible,
    setAsteroidBeltVisible,
    setKuiperBeltVisible,
    setCometTailsVisible,
    setSunCoronaVisible,
    setSunspotsVisible,
    setFlaresVisible,
    setTrailsVisible,
    setTrailDirection,
    getTier,
    setTier,
    updateTierByCamera,
    getBodyState,
    getBodyParentId,
    getRingNormal,
    setPhysicsEngine,
    getPhysicsEngine,
    setBodyMassMultiplier,
    resetMassMultipliers,
    readShaderTimings: () => {
      if (newtonEngine && 'readShaderTimings' in newtonEngine) {
        return (newtonEngine as WebGpuNBodyEngine).readShaderTimings();
      }
      return null;
    },
    floatingOrigin,
    setFocusOrigin,
    applyFocusTier,
    clearFocus,
    detachFocus,
    setLodOverride,
    getLodStats,
    getLodInfo,
    getBodyScreenInfo,
    getBeltParticles: () => beltParticles,
    getKuiperParticles: () => kuiperParticles,
    getCometTails: () => cometTails ?? [],
    getSunCorona: () => sunCorona,
    getSunProminences: () => sunProminences,
    getTrailLines: () => trailLines,
    getTrailBodySpecs: () => ensureTrailSpecs(),
    setRuler,
    getRulerLine: () => rulerLine,
    setConstellationsVisible,
    getConstellationLines: () => constellationLines,
    getConstellationScreenInfo,
    getBodyReferenceFrame: () => ({ ...bodyFrame }),
    getPhysicalLocal: (id: string) => {
      const out: MutVec3 = [0, 0, 0];
      return physicalLocalInto(id, out);
    },
    setEclipseShadowsEnabled,
    getEclipseShadowsEnabled: () => eclipseShadowsEnabled,
    getLunarEclipseShadowUniforms: () =>
      copyEclipseShadowUniforms(appliedLunarShadow, noEclipseShadowUniforms()),
    getSolarEclipseShadowUniforms: () =>
      copyEclipseShadowUniforms(appliedSolarShadow, noEclipseShadowUniforms()),
    dispose: () => {
      ambient.dispose();
      sunLight.dispose();
      for (const d of disposables) d.dispose();
      for (const m of meshes.values()) {
        m.material?.dispose();
        m.dispose();
      }
      // P11-B #289 — lazy-create 된 LOD variant mesh 정리.
      for (const m of midVariants.values()) {
        m.material?.dispose();
        m.dispose();
      }
      for (const m of lowVariants.values()) {
        m.material?.dispose();
        m.dispose();
      }
      for (const m of plainVariants.values()) {
        m.material?.dispose();
        m.dispose();
      }
      midVariants.clear();
      lowVariants.clear();
      plainVariants.clear();
      meshes.clear();
      // #391 Phase 2 — scene 공유 alpha mask 텍스처 정리 (cross-validate 이견 수용 #2).
      // ADR `docs/decisions/20260502-391-phase2-billboard.md` §결정 §"공유 텍스처 dispose 책임".
      // billboard material 들이 모두 dispose 된 후 호출 (참조 정리 후 텍스처 해제 순서 보장).
      disposeBillboardAlphaMask(scene);
      // #1119 Amendment 4 — scene 공유 대륙 마스크 텍스처 + placeholder 정리 (같은 순서 규약:
      // 셰이더 머티리얼이 전부 dispose 된 뒤 텍스처 해제).
      disposeSurfaceMaskTextures(scene);
      disposeEarthRegionTexture(scene);
    },
  };
}

/**
 * P12-B #298 — Babylon `ArcRotateCamera` 런타임 가드.
 *
 * runTierTransition 은 `camera.radius` interp 을 수행하므로 ArcRotateCamera 여야 한다.
 * 통상 운영 경로에서는 `setupArcRotateCamera` 로 초기화되어 true 이지만, 비정상
 * 초기화 / jsdom 테스트 / FreeCamera 교체 경로 대비 방어 가드. `Camera` base 와 구분용으로
 * `radius` / `target` / `attachControl` 표면 존재만 확인.
 */
function isArcRotateCamera(cam: unknown): cam is ArcRotateCamera {
  if (!cam || typeof cam !== 'object') return false;
  const c = cam as Record<string, unknown>;
  return typeof c.radius === 'number' && typeof c.attachControl === 'function';
}

/**
 * R1 #329 — body 별 시각 과장 배수 default 콜백.
 *
 * 옵션 미주입 시 모든 body 가 실측 그대로 (1.0). 본 default 는 `createSolarSystemScene` 호출자가
 * `apps/web/src/constants/body-scale.ts` 의 `getBodyScale` 을 주입하지 않은 경우 회귀 0 보장.
 */
function defaultBodyScale(_bodyId: string): number {
  return 1.0;
}
