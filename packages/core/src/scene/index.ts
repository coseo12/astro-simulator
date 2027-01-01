/**
 * Scene 모듈.
 *
 * Babylon 씬 관리, 카메라 컨트롤러, 천체 메쉬 생성/업데이트.
 * 본격 Scene Graph는 C3/C6 (#15, #18)에서 구현.
 */

export {
  setupArcRotateCamera,
  // #1390 Amendment 1 — 고정 시점 각 (`ecliptic-oblique` 시점의 SSoT).
  DEFAULT_CAMERA_ALPHA,
  DEFAULT_CAMERA_BETA,
  ZOOM_DELTA_PERCENTAGE,
  PANNING_DELTA_PERCENTAGE,
  WASD_DELTA_PERCENTAGE,
  MAX_MOVE_STEP,
  computePanningSensibility,
  setPanningEnabled,
  attachWasdControl,
} from './camera.js';
export type { ArcCameraOptions, WasdControlHandle, WasdCoefficients } from './camera.js';
export {
  CameraController,
  FOCUS_USER_RADIUS_MULTIPLIER,
  FOCUS_USER_RADIUS_MIN_PADDING,
  // #790 — focus body 시각 반경 기반 lowerRadiusLimit 하한 (mesh 내부 진입 암전 차단).
  FOCUS_LOWER_RADIUS_SURFACE_MARGIN,
  computeFocusLowerRadiusFloor,
  // #1459 — 햇빛 시점의 모행성 가림 판정 (회전과 무관한 보이는 반경).
  resolveMeshVisualRadius,
  // #1390 Amendment 1 — 고정 시점 각 → `viewDirection`.
  arcAnglesToViewDirection,
} from './camera-controller.js';
export type { CameraView, FocusTarget, ViewDirectionLike } from './camera-controller.js';
// R4 #539 Amendment 3 — satellite focus multiplier 분기 SSoT.
export {
  FOCUS_USER_RADIUS_MULTIPLIER_SATELLITE,
  resolveFocusMultiplier,
} from './focus-multiplier.js';
// #1299 — 위성 궤도 시각 배율 조회. web 의 실제 bodyScale 과 결합한 마진 가드
// (`apps/web/src/constants/satellite-orbit-margin.test.ts`) 가 소비한다.
export { getOrbitVisualScale } from './orbit-visual-scale.js';
export { enableLogarithmicDepth } from './log-depth.js';
export { createSolarSystemScene } from './solar-system-scene.js';
export type {
  SolarSystemSceneHandles,
  WhatIfThrowHandles,
  SolarSystemSceneOptions,
  PhysicsEngineKind,
  BodyScreenInfo,
  ConstellationScreenInfo,
} from './solar-system-scene.js';
// P12-A #298 — Tier 엔진 (Display-Relative Scale Unification).
export {
  renderScaleForTier,
  tierFromFocus,
  tierFromCameraDistance,
  initialTier,
  TIER_HYSTERESIS,
} from './tier.js';
export type { Tier } from './tier.js';
// P12-B #298 — Tier 전환 애니메이션 (Q8=8D camera dolly + 입력 잠금).
export { runTierTransition, computeTargetRadius, computeNewMinZ } from './tier-transition.js';
export type { TierTransitionOptions } from './tier-transition.js';
export { createAsteroidBelt } from './asteroid-belt.js';
export type { AsteroidBeltHandles, AsteroidBeltOptions } from './asteroid-belt.js';
// #1319 — 띠 입자 GPU Kepler 경로 (ADR 20261008-1319).
export { createBeltParticles, BELT_PARTICLE_PX } from './belt-particles.js';
export type {
  BeltParticlesHandles,
  BeltParticlesOptions,
  BodyReferenceFrame,
} from './belt-particles.js';
// #1329 — 혜성 꼬리 · 코마 (ADR 20261010-1329).
export {
  createCometTail,
  cometActivity,
  cometTailFrame,
  COMET_ACTIVITY_ONSET_AU,
  COMET_ION_TAIL_LENGTH_1AU,
} from './comet-tail.js';
export type { CometTailHandles, CometTailUniforms, CometTailFrame } from './comet-tail.js';
// #1335 — 태양 코로나 (ADR 20261014-1335).
export {
  createSunCorona,
  sunCoronaFrame,
  SUN_CORONA_MESH_NAME,
  CORONA_OUTER_RHO,
} from './sun-corona.js';
export type { SunCoronaHandles, SunCoronaUniforms, SunCoronaFrame } from './sun-corona.js';
// #1412 — 태양 흑점 (ADR 20261025-1412). 생성기 · 변환기는 Babylon 비의존, 기록기는 sun 셰이더 소유.
export {
  SUNSPOT_MAX,
  SUN_AXIS_SCENE,
  createHeliographicSpots,
  generateHeliographicSunspots,
  heliographicToScene,
  sunspotEffectiveHz,
} from './sunspots.js';
export type { HeliographicSpots } from './sunspots.js';
export { SUNSPOT_SIZE_EXAGGERATION, writeSunspotUniforms } from './sun-shader.js';
// #1428 — 태양 홍염 (ADR 20261107-1428). 생성기 · 기하 기록기는 Babylon 비의존. 감쇠 상태기계는 효과 공용.
export {
  PROMINENCE_MAX,
  SUN_PROMINENCES_MESH_NAME,
  createProminenceList,
  generateProminences,
  prominenceApex,
} from './sun-prominences.js';
export type { ProminenceList, SunProminencesHandles } from './sun-prominences.js';
export { activityEffectiveHz } from './activity-visibility.js';
// #1341 — 궤적 trail (ADR 20261015-1341). 샘플러는 Babylon 비의존.
export { TRAIL_LINES_MESH_NAME } from './trail-lines.js';
export type { TrailLinesHandles } from './trail-lines.js';
export { TRAIL_ORBIT_FRACTION } from './trail-sampling.js';
export type { TrailBodySpec, TrailDirection } from './trail-sampling.js';
// #1341 PR2 — 두 천체 거리 자의 화면 선 (ADR 20261015-1341 결정 R2).
export { RULER_LINE_MESH_NAME } from './ruler-line.js';
export type { RulerLineHandles } from './ruler-line.js';
// #1319 PR2 — 띠 입자 분포 생성기 (ADR 20261008-1319 결정 4, Babylon 비의존).
export {
  BELT_DEFAULT_COUNTS,
  beltPlanetsFromSystem,
  generateBeltPopulation,
  scaleAsteroidBeltCounts,
} from './belt-population.js';
export type {
  BeltCounts,
  BeltGroup,
  BeltOrbit,
  BeltPlanets,
  BeltPopulation,
} from './belt-population.js';
export { createRingPlaceholder } from './ring-placeholder.js';
export type { RingPlaceholderHandles, RingPlaceholderOptions } from './ring-placeholder.js';
export {
  createRingShaderMaterial,
  createRingShaderMesh,
  createRingInstancedMesh,
} from './ring-shader.js';
export type {
  RingShaderParams,
  RingShaderHandles,
  CreateRingShaderOptions,
} from './ring-shader.js';
// #738 — 절차적 별 배경 + 은하수 띠 (infiniteDistance inverted sphere + fragment ShaderMaterial).
export { createStarfield } from './starfield.js';
export type { StarfieldHandles, CreateStarfieldOptions } from './starfield.js';
export { createGravitationalLensing } from './gravitational-lensing.js';
export type { LensingHandles, BlackHoleOptions } from './gravitational-lensing.js';
// #713 — canvas 클릭/터치 → body 선택 (raycast picking) 순수 헬퍼.
// #719 — resolvePickedBodyIds (복수형, ray 깊이순 dedup) + PICK_CYCLE_SAME_POS_PX (cycle 임계).
export {
  resolvePickedBodyId,
  resolvePickedBodyIds,
  PICK_SCREEN_THRESHOLD_PX,
  CLICK_DRAG_THRESHOLD_PX,
  CLICK_DRAG_THRESHOLD_PX_TOUCH,
  PICK_CYCLE_SAME_POS_PX,
} from './body-picking.js';
export type { ResolvePickOptions } from './body-picking.js';

// #402 — R-Phase Body Focus Allowlist SSoT 노출 경로.
//
// ⚠️ 본 scene namespace 에는 의도적으로 re-export 하지 않는다.
//    `scene as sceneApi` namespace 경유 import 시 turbopack module dep graph 가
//    `solar-system-scene.ts` → `nbody-engine.ts` → `physics_wasm.js` (`__dirname`) 평가를
//    trigger 하여 SSR 500 회귀 (라운드 1 PR #407 + 라운드 2 실측 재현).
//    `focus-quick-buttons.tsx` 는 SSR 평가 대상이며 `next/dynamic({ssr:false})` 보호 부재
//    (app-shell.tsx 직접 import). 반면 sim-canvas 는 sim-canvas.dynamic.tsx 가 SSR 차단 → 안전.
//
//    SSoT 노출은 `packages/core/src/index.ts` 에 named export 로 직접 박제:
//      `import { isRPhaseFocusable } from '@astro-simulator/core'`
//
//    내부 (simulation-core.ts) 는 relative path 직접 import:
//      `import { isRPhaseFocusable } from '../scene/r-phase-allowlist.js'`
//
//    ADR `20260504-r-phase-allowlist-guard.md` §Amendment 결정 D1 정신 보존
//    (sub-path export 폐기) + 라운드 2 실측 회귀 메커니즘 보강 박제.
// #1501 — 샌드박스 「만약에 실험」.
export { PASSING_STAR_ID } from '../physics/what-if-experiment.js';
export type {
  ThrowPrediction,
  ThrowSpec,
  WhatIfOrbit,
  WhatIfSetup,
} from '../physics/what-if-experiment.js';
export type { OrbitSummary } from '../physics/orbit-summary.js';
