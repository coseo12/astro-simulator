/**
 * P12-B #298 — Tier 전환 애니메이션 (Q8=8D 배선 원리)
 *
 * ADR: `docs/deprecated/decisions/20260423-display-relative-scale-unification.md` §3 후보 D
 *   (#998 축 C dead reference 정정 — 파일은 2026-04-25 roadmap reset 으로 `docs/deprecated/` 로
 *   이동. 배선 원리는 코드 잔존 + 현행 유지. 계약 정본은 `./tier.ts` 머리말.)
 *
 * ## 배선 원리 (apparent size 불변)
 *
 * Phase A 는 tier 전환 시 mesh.scaling 과 orbit line 을 즉시 `newScale/oldScale` 배수로
 * 확대했다. 그러나 카메라 radius 가 그대로라면 body 가 화면을 가득 채우거나 (scale up)
 * 사라지는 (scale down) flicker 가 발생한다. Phase B 는 다음 수식으로 apparent size 보존:
 *
 *   ratio = renderScale_new / renderScale_old
 *   radius_new = radius_old / ratio         ← scene unit 관점 시야각 불변
 *   apparent_px(body) = focal_length × (body.radius_m × renderScale) / camera.radius
 *                     = const  (ratio 상쇄)
 *
 * mesh.scaling 과 orbit line 은 setTier 가 **즉시** 적용 (rebuild) 하고, camera.radius 만
 * 300ms ExponentialEase 로 interp. 이 구성이 "apparent size 는 즉각 변하지만 카메라가 rollback
 * 하지 않은 상태" 를 피하면서 "scene unit 관점 시야각은 불변" 을 만족시킨다.
 *
 * ## 안전장치 (ADR §3 Medium)
 *
 *  1. **Pending tween 취소** — user focusOn 직후 tier 경계를 넘으면 radius 애니메이션 2개
 *     충돌 가능. 진입 시 `scene.getAnimatableByTarget(camera)` 로 pending 취소 후 재시작.
 *  2. **이중 attachControl 안전장치** — `onAnimationEnd` 콜백 + `setTimeout(lockMs)` fallback.
 *     Babylon Animation 은 탭 비활성 (document.hidden) 에서 frame callback 미발생 → fallback
 *     timer 가 반드시 발동해 영구 잠금 방지. `attachControl` 은 idempotent.
 *  3. **visibilitychange resume** — `document.visibilitychange` 에서 resume 시 강제
 *     attachControl. handler idempotent. 구독은 시작 시, 해제는 정리 경로 (animation end).
 *  4. **minZ 재조정** — `radius_new` 가 이전 minZ 이하로 clamp 되면 apparent size 수식이 깨짐.
 *     전환 전 `cam.minZ = radius_new × 0.01` 로 선행 조정 (V5 clamp 충돌 방어).
 *
 * ## #1232 — 줌 crossing 경로는 tween 없이 즉시 대입 (ADR 380 §Amendment 3)
 *
 * 위 "camera.radius 만 300ms interp" 는 이제 **focus-entry 경로 (`preserveFocusDistance=false`)
 * 한정**이다. 줌 crossing (`preserveFocusDistance=true`) 은 `radiusOld` 와 `targetRadius` 가 같은
 * 실거리의 서로 다른 단위 표기라 보간할 대상이 없고, 구 단위 `radiusOld` 에서 출발하는 tween 은
 * (a) 전환 프레임에 구 단위 radius 를 한 프레임 렌더 (earth 줌인 실측 `5.2e-6 AU` — 지구 내부),
 * (b) 다음 프레임 `_checkLimits` 가 가드 A floor 로 clamp (`0.019381 AU`) 하는 흔들림을 만들었다.
 * 그래서 이 경로는 `camera.radius = targetRadius` 를 즉시 대입하고 cleanup 을 동기 호출한다.
 *
 * 또 전환은 경로 무관하게 **줌 관성 누적기**를 새 tier 단위로 환산한다
 * (`rescaleZoomInertiaForTier`). 누적기는 scene unit 이라 환산 없이 tier 를 넘으면 줌아웃 시
 * 카메라가 날아간다 (실측 정착 `×6.39`).
 */

import {
  Animation,
  EasingFunction,
  ExponentialEase,
  type ArcRotateCamera,
  type Mesh,
  type Scene,
  type Vector3,
} from '@babylonjs/core';

// #790 — focus body 시각 반경 기반 lowerRadiusLimit 하한 (camera-controller SSoT).
// camera-controller.ts 는 로컬 import 가 없어 본 방향 import 는 순환 없음.
import { computeFocusLowerRadiusFloor, resolveMeshVisualRadius } from './camera-controller.js';

/**
 * focus 대상 mesh 에서 카메라까지의 목표 radius 배수 — `meshBoundingRadius × N`.
 *
 * 기준 viewport 1280×800, Babylon default fov 0.8 rad. V5 DoD "지구 세로 40% ±5% (304~336px)"
 * 달성 공식 유도:
 *
 *   pixel = mesh_diameter × render_h / (2 × radius × tan(fov / 2))
 *         = (2 × boundingR × N) / N × render_h / (2 × (boundingR × N) × tan(fov/2))
 *   ⇒ pixel = render_h / (N × tan(fov / 2))
 *   ⇒ N = render_h / (target_pixel × tan(fov / 2))
 *       = 800 / (320 × tan(0.4)) = 800 / (320 × 0.4228) ≈ **5.91**
 *
 * 실측 검증:
 *   - ×5.0 → 357px (상한 336 초과)
 *   - ×5.3 → 340px (상한 336 초과)
 *   - ×5.9 → 320 근사 (V5 DoD 중앙 ±5%)
 *
 * camera-controller.ts 의 기존 `focusOn` (`×5`) 은 **user-trigger 경로 한정 유지** — 본 상수는
 * tier 전환 시 `runTierTransition` 의 focusMesh 경로 전용. fov/viewport 이 변하면 수식으로 재튜닝.
 *
 * #834 계약: 이 `× 5.9` (V5 세로 40%) 는 **줌 crossing body-tier 근접 관찰** 경로 전용이다.
 * **focus-entry (URL/클릭) 는 `focusOn` 의 `× 5` → 실거리 0.1 AU 초과 → inner 궤도 맥락 ~21%**
 * 로 별도 정착한다 (의도된 궤도 맥락, 회귀 아님 — #834 NO-OP 실측 재검증). 즉 focus-entry 는
 * 애초에 이 상수를 거치지 않으며, V5 40% 는 focus-entry 계약이 아니었다.
 */
const FOCUS_RADIUS_MULTIPLIER = 5.9;

/**
 * Tier 전환 전용 ExponentialEase — module-level 에서 1회 생성 후 공유.
 *
 * [P12-C #298 — m3 하드닝] 함수형 모듈 특성상 `runTierTransition` 호출마다 `new ExponentialEase()`
 * 재생성은 오버헤드가 무시할 수준이지만, `camera-controller.ts` 가 생성자에서 1회 생성 후 `#easing`
 * 필드로 재사용하는 패턴과의 **일관성 nit** 으로 hoisting (Phase B PR #304 Reviewer m3).
 * easing 함수는 stateless — 공유 안전.
 */
const TIER_TRANSITION_EASE = (() => {
  const ease = new ExponentialEase();
  ease.setEasingMode(EasingFunction.EASINGMODE_EASEOUT);
  return ease;
})();

/**
 * Camera dolly 목표 radius 계산 (Q8=8D apparent size 불변 수식).
 *
 * ## 수식 유도 — world-unit 실거리 보존
 *
 *   camera.radius 는 scene unit. 실거리 m = camera.radius / renderScale
 *   전환 전후 "사용자가 관찰하는 실거리" 를 보존해야 자연스럽다:
 *     radius_old / oldScale == radius_new / newScale
 *   ⇒ radius_new = radius_old × (newScale / oldScale)
 *
 * ## apparent size 불변 의미
 *
 *   mesh.diameter_scene (Phase A setTier 가 `scaling = newScale/initialScale`) =
 *     body.radius_m × newScale (초기 생성 직경 × scaling).
 *   apparent_px ∝ mesh.diameter_scene / camera.radius
 *     = (body.radius_m × newScale) / (radius_old × newScale / oldScale)
 *     = (body.radius_m × oldScale) / radius_old
 *     = 전환 전 apparent_px  ← 불변 성립
 *
 * ## ADR 서술 정합성
 *
 *   ADR §3 표기 `ratio = renderScale_new / renderScale_old, radius_new = radius_old / ratio` 는
 *   ratio 를 **역수** 로 해석할 때만 본 수식과 동일해진다. 본 구현은 직관적인 "scene unit
 *   비례 확대" 방향으로 정의 — 실거리 보존 관점에서 architect 의 V5 달성 의도와 정합.
 *   architect 설계안의 V5 hard fail 승격 근거 "수식 버그 감지 센서" 는 본 방향이 맞을 때
 *   자동 충족되도록 기능.
 *
 * ## 부동소수점 안정성
 *
 *   oldScale 이 매우 작을 때 (T1 solar = 8.4e-11) 나눗셈 전 곱셈 조합 `(r × new) / old` 이
 *   `r × (new/old)` 보다 double-precision 안정. T1→T3 (ratio ≈ 3e5) 같은 극단값에서도
 *   radius_old 가 30 전후의 정상 값이면 문제없음.
 *
 * @param radiusOld 전환 전 camera.radius (scene unit)
 * @param oldScale 전환 전 renderScale (m → scene unit)
 * @param newScale 전환 후 renderScale
 * @returns 전환 후 목표 radius (scene unit)
 */
export function computeTargetRadius(radiusOld: number, oldScale: number, newScale: number): number {
  return (radiusOld * newScale) / oldScale;
}

/**
 * #1232 — 줌 관성 누적기를 새 tier 단위로 환산한다 (ADR 380 §Amendment 3 A3.3 / A3.5-2).
 *
 * `@babylonjs/core@9.19.0` 의 휠 줌 관성은 `camera.movement.zoomAccumulatedPixels` 에 쌓여
 * 매 프레임 `movement._zoomVelocity` (`protected`, scene unit / ms) 로 적분된다. 둘 다 **scene
 * unit** 이라 tier 전환으로 renderScale 이 16,299 배 바뀌면 같은 잔량이 전혀 다른 실거리가 된다
 * (body→inner 줌아웃에서 잔량이 새 radius 의 수백 배 → 카메라가 날아감, 실측 정착 `×6.39`).
 *
 * 환산 계수의 SSoT 는 `computeTargetRadius` 다 — radius 와 관성이 **같은 산술**로 옮겨져야
 * 실거리 보존이 성립한다.
 *
 * ⚠️ 공개 `camera.inertialRadiusOffset` setter 로 환산하면 **조용히 실패**한다. getter 는 레거시
 * 필드가 0 이면 `zoomDeltaCurrentFrame` 을 돌려주는 호환 창구이고, setter 는 **0 을 쓸 때만**
 * `resetZoomVelocity()` 를 부른다 — 곱한 값을 쓰면 레거시 필드에 값이 하나 더 얹힐 뿐
 * `_zoomVelocity` 는 구 단위로 계속 돈다 (실측 `×778`, 환산 없음 `×717` 과 같은 급). 그래서 내부
 * 필드를 직접 쓴다. 필드 존재는 단위 테스트 (NullEngine 실 `ArcRotateCamera`) 가 fail-fast 로 핀한다.
 *
 * 회전 누적기 (rad) 는 스케일 무관이라 건드리지 않는다. 패닝 누적기는 `rescalePanInertiaForTier` 가 맡는다.
 */
export function rescaleZoomInertiaForTier(
  camera: ArcRotateCamera,
  oldScale: number,
  newScale: number,
): void {
  // 내부 필드 접근 — 타입 정의상 protected / 비공개라 구조 타입으로 좁혀 읽고 쓴다.
  const internals = camera as unknown as {
    movement?: { _zoomVelocity?: unknown; zoomAccumulatedPixels?: unknown };
    _inertialRadiusOffset?: unknown;
  };
  const movement = internals.movement;
  if (movement) {
    if (typeof movement._zoomVelocity === 'number') {
      movement._zoomVelocity = computeTargetRadius(movement._zoomVelocity, oldScale, newScale);
    }
    if (typeof movement.zoomAccumulatedPixels === 'number') {
      movement.zoomAccumulatedPixels = computeTargetRadius(
        movement.zoomAccumulatedPixels,
        oldScale,
        newScale,
      );
    }
  }
  if (typeof internals._inertialRadiusOffset === 'number') {
    internals._inertialRadiusOffset = computeTargetRadius(
      internals._inertialRadiusOffset,
      oldScale,
      newScale,
    );
  }
}

/**
 * #1478 — 패닝 관성 누적기를 새 tier 단위로 환산한다. 줌 관성과 같은 이유다 (scene unit).
 *
 * 자유 시점에서 끌면서 줌아웃해 tier 를 넘으면, 옛 단위의 잔량이 새 단위에서 수 AU 가 되어 카메라가 날아간다. focus 진입
 * 직후에도 끌던 잔량이 남아 있을 수 있어 경로를 가리지 않고 환산한다. 필드 존재는 단위 테스트가 핀한다.
 */
export function rescalePanInertiaForTier(
  camera: ArcRotateCamera,
  oldScale: number,
  newScale: number,
): void {
  const ratio = newScale / oldScale;
  const { movement } = camera as unknown as {
    movement?: { _panVelocity?: Vector3; panAccumulatedPixels?: Vector3 };
  };
  movement?._panVelocity?.scaleInPlace(ratio);
  movement?.panAccumulatedPixels?.scaleInPlace(ratio);
  camera.inertialPanningX *= ratio;
  camera.inertialPanningY *= ratio;
}

/**
 * minZ 재조정 권장값 — V5 clamp 충돌 방어.
 *
 * `cam.minZ = radius_new × 0.01` (ADR architect 설계안 위험 #3).
 * radius_new 가 현 minZ 이하로 떨어지면 apparent size 수식이 Babylon lowerRadiusLimit 에
 * clamp 되어 수식 의도가 깨진다. 전환 전에 미리 minZ 를 낮춰두면 정상 구간 내 동작.
 *
 * floor 는 1e-6 — 과도한 near-plane 축소로 log-depth 가 무의미해지는 구간 회피.
 */
export function computeNewMinZ(targetRadius: number): number {
  const FLOOR = 1e-6;
  return Math.max(FLOOR, targetRadius * 0.01);
}

/**
 * Tier 별 lowerRadiusLimit 권장값 — 가드 A (#380 G1 fix).
 *
 * ADR `docs/decisions/20260509-380-zoom-camera-freeze-forensic.md` §결정 §가드 A SSoT.
 *
 * ## 배경 (G1 분기)
 *
 * `setupArcRotateCamera` 의 default `lowerRadiusLimit = 0.5` (scene unit) 는 tier 별로 실거리
 * 의미가 100,000 배 차이 (renderScale 비대칭):
 *  - T1 solar: 0.5 unit ≈ 0.04 AU (수성 궤도 안쪽)
 *  - T2 inner: 0.5 unit ≈ 0.0022 AU (지구-달 거리 ~ 0.5)
 *  - **T3 body: 0.5 unit ≈ 20 km** ← 지구 표면 근접 시 카메라가 mesh 에 박히는 wall 형성
 *
 * T3 진입 후 mesh boundingSphere (지구 ~160 unit) 표면까지 줌인하려 하면 0.5 unit 에서 clamp,
 * "줌인 후 freeze" 의 직접 원인 분기 (G1).
 *
 * ## 사양
 *
 *  - T1/T2: 사용자 줌인 한계는 mesh 직경 수준이면 충분 → `targetRadius * 0.01` 수준
 *  - T3 body: 표면까지 자유 접근 → `max(newMinZ, targetRadius * 0.01)` ≈ mesh 표면 도달 가능
 *
 * #380 이전 구현의 한 방향 완화 (`lowerRadiusLimit > targetRadius` 시만 낮춤 — 현재는 본
 * 헬퍼의 가드 A 로 대체, #845 라인 앵커화) 는
 * 누적 drift 의 부수효과 + 줌 freeze 와는 직교. 호출처 (`runTierTransition`) 는 이 값을 focus body 가 없는 전환에만
 * 쓰고, 종전 한계보다 (실제 거리로) 멀어지지 않게 자른다 (#1466).
 *
 * @param targetRadius 전환 후 카메라 목표 radius (scene unit)
 * @param newMinZ 전환 후 minZ (computeNewMinZ 반환값)
 * @returns 전환 후 lowerRadiusLimit (scene unit)
 */
export function computeLowerRadiusLimit(targetRadius: number, newMinZ: number): number {
  // targetRadius * 0.01 — mesh 표면 (T3) 까지 또는 정상 줌인 한계 (T1/T2).
  // newMinZ 와 동일한 0.01 비율 — 두 값이 동기 변동하여 V5 clamp 정합성 보존.
  // floor: newMinZ — lowerRadiusLimit 이 minZ 보다 작으면 카메라가 near-plane 안쪽으로 박혀
  // 정합 깨짐 (Babylon 내부 clamp 가 보장하지 않음).
  return Math.max(newMinZ, targetRadius * 0.01);
}

/**
 * `runTierTransition` 옵션.
 */
export interface TierTransitionOptions {
  /** Babylon scene — detachControl/attachControl, animatable 조회에 필요 */
  scene: Scene;
  /** ArcRotateCamera — radius interp 대상 */
  camera: ArcRotateCamera;
  /** 전환 전 renderScale (m → scene unit) */
  oldScale: number;
  /** 전환 후 renderScale */
  newScale: number;
  /**
   * focus body mesh (있다면). Phase A 의 setTier 시점 scaling 이 이미 newScale 로 적용된 상태여야 한다.
   * 있으면 `desiredRadius = mesh.boundingSphere.radiusWorld × FOCUS_RADIUS_MULTIPLIER` 로 V5 달성 공식 사용.
   * 없으면 실거리 보존 수식 `radius_old × (newScale / oldScale)` fallback.
   */
  focusMesh?: Mesh;
  /**
   * #818 — focus 중 **줌 crossing** 으로 진입한 tier 전환인지 여부 (기본 false).
   *
   * `false` (focus-entry — `applyFocusTier` / `clearFocus`): focusMesh 경로에서 기존 V5 달성 공식
   * (`boundingR × FOCUS_RADIUS_MULTIPLIER`) 로 재프레이밍. 사용자가 body 를 클릭/URL 진입할 때
   * 화면 중앙에 적당히 크게(지구 세로 40% V5 DoD) 잡는 연출.
   *
   * `true` (줌 crossing — `updateTierByCamera`): focusMesh 경로에서도 `computeTargetRadius`
   * (실거리/apparent-size 보존) 로 목표 radius 산출. 사용자가 휠로 줌인하다 tier 경계(0.1 AU)를
   * 넘을 때 `boundingR × 5.9` 재프레이밍이 카메라를 mesh 규모의 수백만 unit 밖으로 catapult 시켜
   * `cameraFromFocus` 가 다시 경계 밖으로 튀어 tier 역판정 → 무한 진동(runaway)하던 회귀를 차단한다.
   * apparent size 가 불변이라 crossing 이 seamless — floor 까지 연속 줌인.
   *
   * 어느 경우든 `focusMeshVisualRadius` floor(#790) + target 동기화는 그대로 유지된다.
   * focusMesh 부재(free-fly) 경로에는 영향 없음(항상 `computeTargetRadius`).
   *
   * #1232 — `true` 는 **tween 없이 즉시 대입** 경로다 (focusMesh 유무 무관 — free-fly tier 전환도
   * `updateTierByCamera → setTier(_, true)` 라 여기로 온다). `camera.radius = targetRadius` 후
   * cleanup 을 동기 호출하므로, **`runTierTransition` 이 반환하기 전에 cleanup 이 끝난다** —
   * `onComplete` (호출자의 `tierTransitionInProgress = false`) · `attachControl` · fallback timer
   * 해제 · visibilitychange 해제가 모두 호출 안에서 일어난다. 즉 `tierTransitionInProgress` 는
   * 호출 안에서 켜졌다 꺼진다. 반환되는 cleanup 은 이미 released 라 재호출은 no-op (idempotent).
   */
  preserveFocusDistance?: boolean;
  /** 전환 시간 (ms). 기본 300 */
  durationMs?: number;
  /** 입력 잠금 최대 시간 (ms). 기본 500 — durationMs + fallback 마진 */
  lockMs?: number;
  /**
   * #408 F2 — transition 종료 (cleanup) 시점에 1회 호출되는 idempotent 콜백.
   *
   * `solar-system-scene.ts:setTier` 가 `tierTransitionInProgress` 플래그를 해제하기 위해 주입.
   * 정상 종료 (onAnimationEnd) / fallback timer / visibilitychange 어느 경로로 cleanup 이 발동해도
   * 본 콜백은 정확히 1회만 호출된다 (`released` 플래그 기반 idempotent).
   *
   * ADR `docs/decisions/20260504-focus-tier-oscillate-fix.md` §결정 2 (i) 채택.
   */
  onComplete?: () => void;
  /**
   * #444 — tier transition 윈도우 (detachControl ~ cleanup) 에서 도달한 사용자 입력 (wheel/touchstart)
   * 개수. G8a (input lock) 의 UX 비용 정량화 — 일정 운영 후 분포 관찰 → G8b (큐잉) 격상 결정 데이터.
   *
   * 본 콜백은 transition 종료 시점에 1회 호출되며, `count` 는 해당 transition 윈도우 내 발생한 시도 횟수.
   * 카운트 0 이면 호출 안 함 (호출자 누적 부담 최소화).
   */
  onInputAttempts?: (count: number) => void;
}

/**
 * Tier 전환 애니메이션 한 번 실행. 기존 `setTier` 에서 mesh scaling / orbit rebuild 는
 * 즉시 처리되었다는 전제. 본 함수는 **camera.radius dolly + 입력 잠금 + 줌 관성 단위 환산** 을 책임.
 *
 * 경로별 종료 시점 (#1232):
 *  - `preserveFocusDistance=true` (줌 crossing / free-fly 전환): tween 없이 radius 즉시 대입 →
 *    **반환 전에 cleanup 이 동기로 끝난다** (`onComplete` 정확히 1회 포함).
 *  - `preserveFocusDistance=false` (focus-entry): 300ms tween → 정상 종료 / fallback timer /
 *    visibilitychange 중 먼저 도달한 경로가 cleanup.
 *
 * @returns cleanup 함수 — 테스트 / 강제 해제 목적. 내부 타이머 + visibility listener 해제.
 *   즉시 대입 경로에서는 이미 released 상태라 호출해도 no-op.
 */
export function runTierTransition(opts: TierTransitionOptions): () => void {
  const {
    scene,
    camera,
    oldScale,
    newScale,
    focusMesh,
    preserveFocusDistance = false,
    durationMs = 300,
    lockMs = 500,
    onComplete,
    onInputAttempts,
  } = opts;

  // 가드 G8a (#380 G8 fix) — transition 결정 직후 detachControl 즉시 발동 (defense-in-depth).
  // ADR `docs/decisions/20260509-380-zoom-camera-freeze-forensic.md` §Amendment 2026-05-11 §G8a.
  //
  // 카메라 제어권 명시 주석 (cross-validate F7 권고 반영):
  //  - `runTierTransition` 진입 시점부터 cleanup 발동까지 카메라 입력은 **scene 차원 차단**
  //  - `releaseControl` 의 `attachControl` 은 정상 종료 / fallback timer / visibilitychange 어느
  //    경로로도 정확히 1회 발동 (released 플래그)
  //  - 호출자 (`setTier`) 가 진입 *전에* detachControl 을 선행 호출해도 본 호출은 idempotent —
  //    Babylon `Scene.detachControl()` 은 이미 detached 상태에서도 안전
  //
  // 이전 코드는 아래 (3) 단계 위치에서 호출했으나, mesh.boundingInfo 계산 / camera.target
  // copyFrom / pending tween 취소 등 수 ms 작업 사이 wheel/pinch race 윈도우 존재. 본 가드는
  // 이 윈도우를 **0 ms 로 축소** — runTierTransition 진입 즉시 입력 차단.
  scene.detachControl();

  // #1232 (ADR 380 §Amendment 3 A3.5-2) — 줌 관성 누적기를 새 tier 단위로 환산. **경로 무관**
  // (focus-entry 포함 — scale 이 바뀌면 누적기의 단위도 바뀐다). renderScale 을 바꾸는 경로는
  // `setTier → runTierTransition` 하나뿐이라 여기 한 곳이 두 호출처 (줌 crossing · focus 진입)
  // 를 모두 덮는다. `camera-controller.focusOn` 은 scale 을 안 바꾸고 누적기에도 쓰지 않는다
  // (그 부재가 단위 테스트로 고정돼 있다 — 쓰면 이 환산을 되돌리는 #790 클래스 회귀).
  rescaleZoomInertiaForTier(camera, oldScale, newScale);
  rescalePanInertiaForTier(camera, oldScale, newScale);

  // #444 — 입력 시도 카운트. transition 윈도우 (detachControl ~ cleanup) 에서 도달한 wheel/touchstart
  // 이벤트 개수. capture phase + passive (스크롤 차단 안 함). cleanup 시 removeEventListener.
  let inputAttempts = 0;
  const onInputAttempt = () => {
    inputAttempts += 1;
  };
  const doc: Document | undefined = typeof document !== 'undefined' ? document : undefined;
  doc?.addEventListener('wheel', onInputAttempt, { capture: true, passive: true });
  doc?.addEventListener('touchstart', onInputAttempt, { capture: true, passive: true });

  const radiusOld = camera.radius;
  // focusMesh 가 있으면 V5 달성 공식 (boundingRadius × 5) 사용. setTier 시점에 scaling 이 이미 newScale
  // 반영된 상태이므로 boundingSphere.radiusWorld 도 새 tier 기준.
  // 없으면 실거리 보존 수식 fallback (free-fly tier 전환 등 focus 없는 경로).
  let targetRadius: number;
  // #790 — focusMesh 경로에서 시각 반경 하한 산출용 (회전 불변 — resolveMeshVisualRadius).
  // 없으면 null (free-fly 전환 등 floor 미적용).
  let focusMeshVisualRadius: number | null = null;
  if (focusMesh) {
    // #378 옵션 B — boundingInfo 갱신 강제 (defense-in-depth, ADR 가설 4).
    // setTier 가 mesh.scaling 을 newScale 로 갱신했더라도 boundingSphere.radiusWorld 가
    // 다음 frame 의 world matrix recompute 전까지 잔존 값을 반환하는 timing race 가능.
    // venus 관찰 모드 회귀의 가장 그럴듯한 단일 원인 (ADR §결정 근거 3, 연구 모드 정상의 메커니즘
    // = panel resize → engine.resize() → 자연 boundingInfo 갱신 → H4 회피).
    // solar-system-scene.ts `setTier` 의 mesh.scaling 루프가 이미 모든 mesh 의
    // computeWorldMatrix(true) 를 호출하지만, 호출 순서 / 다른 부수효과 race 시 안전망.
    focusMesh.computeWorldMatrix(true);
    focusMesh.refreshBoundingInfo();
    const boundingInfo = focusMesh.getBoundingInfo();
    const meshRadius = boundingInfo.boundingSphere.radiusWorld;
    focusMeshVisualRadius = resolveMeshVisualRadius(focusMesh);
    // #818 — 줌 crossing (preserveFocusDistance) 은 실거리/apparent-size 보존, focus-entry 는
    // V5 달성 공식(boundingR × 5.9) 재프레이밍. 어느 쪽이든 아래 floor(#790) 는 동일 적용.
    targetRadius = preserveFocusDistance
      ? computeTargetRadius(radiusOld, oldScale, newScale)
      : Math.max(meshRadius * FOCUS_RADIUS_MULTIPLIER, meshRadius + 0.01);
  } else {
    targetRadius = computeTargetRadius(radiusOld, oldScale, newScale);
  }

  // (1) minZ 재조정 — radius_new 가 minZ clamp 에 걸리지 않도록 선행 (V5 보장).
  //     maxZ 는 log-depth 전제로 충분 (1e14). minZ 만 낮춘다.
  const newMinZ = computeNewMinZ(targetRadius);
  if (newMinZ < camera.minZ) {
    camera.minZ = newMinZ;
  }
  // 가드 A (#380 G1 fix · #1466 개정) — lowerRadiusLimit 을 새 tier 에 맞춘다.
  // ADR `docs/decisions/20260509-380-zoom-camera-freeze-forensic.md` §결정 §가드 A.
  //
  // 이전 코드는 `targetRadius < lowerRadiusLimit` 일 때만 한 방향 완화 → 누적 drift + T3 body
  // 진입 시 default `lowerRadiusLimit = 0.5` (≈ 20 km) 가 mesh 표면 (수 km) 줌인 wall 형성.
  // 본 가드는 tier 진입 시점마다 한계를 새 tier 단위로 다시 정한다.
  //
  // #1466 — 거리의 1% 를 그대로 쓰면 멀리 (126 AU) 한 번에 갔을 때 한계가 1.26 AU 로 올라가 tier 경계보다 멀어진다.
  // 경계를 다시 넘을 수 없으니 한계도 내려오지 않아 천체로 돌아갈 수 없다. 그래서 전환이 한계를 더 멀게 만들지 않게 한다.
  if (camera.lowerRadiusLimit != null) {
    // focus body 가 있으면 시각 반경 × 1.05 만 쓴다 (#790 — 표면 안쪽으로 들어가면 암전). `focusOn` 과 같은 식이어야 한다 —
    // 어느 한쪽만 다르면 나머지 경로가 되돌린다. 없으면 #380 의 1% 와 종전 한계 (같은 실제 거리) 중 가까운 쪽이다.
    const nextLowerLimit =
      focusMeshVisualRadius != null
        ? computeFocusLowerRadiusFloor(focusMeshVisualRadius, targetRadius)
        : Math.min(
            computeLowerRadiusLimit(targetRadius, newMinZ),
            computeTargetRadius(camera.lowerRadiusLimit, oldScale, newScale),
          );
    camera.lowerRadiusLimit = Math.max(camera.minZ, nextLowerLimit);
  }

  // (2) Pending tween 취소 — user focusOn 직후 tier 경계를 넘을 때 애니메이션 충돌 방지.
  //
  //     radius + target 모두 취소한다. 이유:
  //     - focusOn 이 설정한 target tween 은 **tier 전환 전 mesh.position** (구 renderScale 좌표) 으로
  //       interp 중. tier 전환 직후 mesh.position 이 새 renderScale 로 재할당됨 (solar-system-scene
  //       의 updateAt 경로). 기존 target tween 을 놔두면 과도기 target 에 고정 → A1 편차 발생.
  //     - 대신 본 함수가 새 mesh.absolutePosition 으로 target 을 **즉시 재설정** (아래 (3) 단계).
  //       focusOn 의 300ms target tween 은 시각적으로 거의 완료 시점이므로 순간 jump 무시 가능.
  //
  //     `scene.stopAnimation(camera, animationName)` 은 특정 이름 animation 만 취소.
  for (const name of [
    'cam-radius',
    'cam-reset-radius',
    'tier-transition-radius',
    'cam-target',
    'cam-reset-target',
  ]) {
    scene.stopAnimation(camera, name);
  }

  // (2-b) focusMesh 있으면 camera.target 을 mesh 새 월드 좌표로 **즉시 동기화**.
  //       focusOn 이 구 renderScale 기준 좌표로 tween 중이던 것을 취소하고 새 좌표로 jump.
  //       target 은 ArcRotateCamera 기준 기본 Vector3 — setTarget() 로 직접 할당.
  if (focusMesh) {
    focusMesh.computeWorldMatrix(true);
    const worldPos = focusMesh.absolutePosition;
    // camera.target 은 Vector3. Vector3 의 copyFrom 으로 값 복사 (새 객체 할당 회피).
    camera.target.copyFrom(worldPos);
  }

  // (3) 입력 잠금은 **함수 진입 시 가드 G8a (`scene.detachControl()`) 에서 이미 발동**.
  //     본 단계는 release 단계와의 대칭성 표시만 — Babylon detachControl 은 idempotent 이므로
  //     본 단계가 호출되지 않아도 race 윈도우는 0 ms 로 보장됨.

  let released = false;
  const releaseControl = () => {
    if (released) return;
    released = true;
    // #444 — 입력 시도 listener 해제 + 콜백. released 플래그 안에 있어 정확히 1회.
    doc?.removeEventListener('wheel', onInputAttempt, { capture: true });
    doc?.removeEventListener('touchstart', onInputAttempt, { capture: true });
    if (inputAttempts > 0 && onInputAttempts) {
      try {
        onInputAttempts(inputAttempts);
      } catch {
        // 호출자 콜백 throw 해도 transition lifecycle 보존.
      }
    }
    // attachControl 은 idempotent 하지만 scene 이 dispose 된 edge case 대비 try 감싸기.
    try {
      scene.attachControl();
    } catch {
      // scene dispose 후 호출 — 안전하게 무시.
    }
    // #408 F2 — onComplete 콜백 호출 (released 플래그 안에 있어 정확히 1회 호출).
    // 정상 종료 / fallback timer / visibilitychange 어느 경로로 cleanup 이 발동해도 idempotent.
    // 콜백 자체가 throw 해도 attachControl 은 이미 완료되어 release 상태가 보존되도록
    // try/catch 로 격리.
    if (onComplete) {
      try {
        onComplete();
      } catch {
        // 호출자 onComplete 가 throw 해도 transition lifecycle 은 안전하게 종료.
      }
    }
  };

  // (4) Fallback timer — onAnimationEnd 미호출 (탭 비활성 / 오류) 시 강제 해제.
  const fallbackHandle = setTimeout(releaseControl, lockMs);

  // (5) visibilitychange 핸들러 — fallback timer 와 이중 방어 (defense-in-depth).
  //     실 런타임에서는 `setTimeout(releaseControl, lockMs=500)` 이 선행 발동해 visibility 이벤트
  //     도달 시점에 이미 `released=true` 인 경우가 지배적이지만, 둘 중 **먼저 도달한 쪽이 release**
  //     하고 다른 쪽은 idempotent 로 흡수. 탭 즉시 복귀 시 fallback 을 기다리지 않고 attach 를
  //     앞당기는 효과도 겸함 (UX jitter 최소화).
  //     document 는 브라우저 환경 only — SSR / jsdom 환경에선 globalThis.document 가 없거나 제한.
  // #444 — `doc` 는 위 입력 시도 listener 등록 단계에서 이미 선언됨 (재선언 금지).
  const onVisibilityChange = () => {
    if (doc && !doc.hidden) {
      releaseControl();
    }
  };
  doc?.addEventListener('visibilitychange', onVisibilityChange);

  // (6) 애니메이션 시작 — module-level `TIER_TRANSITION_EASE` (ExponentialEase EASEOUT) 공유.
  //     easing 은 stateless 하므로 재사용 안전 (m3 hoisting).
  const FRAMES_PER_SECOND = 60;
  const totalFrames = Math.max(1, Math.round((durationMs / 1000) * FRAMES_PER_SECOND));

  const cleanup = () => {
    clearTimeout(fallbackHandle);
    doc?.removeEventListener('visibilitychange', onVisibilityChange);
    releaseControl();
  };

  // #1232 (ADR 380 §Amendment 3 A3.5-1, 후보 4) — 줌 crossing 경로는 tween 없이 즉시 대입.
  //   `radiusOld` 와 `targetRadius` 는 같은 실거리의 구/신 단위 표기라 보간할 대상이 없다. tween 은
  //   첫 적용이 **다음 프레임 animate()** 라 이 프레임 (setTier 는 onBeforeRender — camera.update
  //   다음) 에 구 단위 radius 가 그대로 렌더되고 (지구 내부 `5.2e-6 AU`), 다음 프레임 구 단위 시작값이
  //   가드 A floor 에 clamp 된다 (`0.019381 AU`). 즉시 대입은 같은 onBeforeRender 안에서 radius 를
  //   새 단위로 바꿔 두 프레임을 모두 없애고, radius 를 덮어쓰는 tween 이 없어 관성이 경계를 넘어
  //   이어진다. 후보 3 (창 동안 limits 확장) · 후보 5 (시작값 환산) 는 전환 프레임을 못 막아 기각.
  //   targetRadius ≥ lowerRadiusLimit 는 가드 A (`target×0.01` 이하) 와 #790 floor
  //   (`min(visual×1.05, target)`) 가 둘 다 target 이하라 성립 → 대입 직후 clamp 없음.
  //   cleanup 동기 호출 — released 계약 그대로 onComplete 1회 · attachControl · timer · listener 해제.
  if (preserveFocusDistance) {
    camera.radius = targetRadius;
    cleanup();
    return cleanup;
  }

  Animation.CreateAndStartAnimation(
    'tier-transition-radius',
    camera,
    'radius',
    FRAMES_PER_SECOND,
    totalFrames,
    radiusOld,
    targetRadius,
    Animation.ANIMATIONLOOPMODE_CONSTANT,
    TIER_TRANSITION_EASE,
    () => {
      // onAnimationEnd — 정상 종료 경로. fallback timer 취소 + listener 해제 + attachControl.
      cleanup();
    },
  );

  return cleanup;
}
