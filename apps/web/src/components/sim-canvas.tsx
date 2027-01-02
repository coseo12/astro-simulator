'use client';

import {
  SimulationCore,
  scene as sceneApi,
  gpu as gpuApi,
  coords as coordsApi,
  ephemeris as ephemerisApi,
  isAbsoluteFocusView,
  isRPhaseFocusable,
  type EventFocusView,
} from '@astro-simulator/core';
import type { CameraView, FocusTarget, ViewDirectionLike } from '@astro-simulator/core/scene';
import { AU } from '@astro-simulator/shared';
// #713 — canvas 클릭/터치 picking. PointerEventTypes 는 web Babylon (^9) 에서 직접 import.
import { PointerEventTypes, Vector3 } from '@babylonjs/core';
import type { Tier } from '@astro-simulator/core/scene';
import type {
  BodyScreenInfoFn,
  BodyStateFn,
  CameraSyncSurface,
  ConstellationScreenInfoFn,
  WhatIfApi,
} from '@/core/sim-context';
// P12-A #298 — Tier 엔진 유틸 (renderScaleForTier) 는 sceneApi 네임스페이스에 이미 re-export 되어 있다.
// `sceneApi.renderScaleForTier` 로 접근한다 (별도 import 불필요, 아래 onBeforeRender 에서 사용).
import { attachCoreToStore } from '@/core/core-adapter';
import { parseIntegratorKind } from '@/core/parse-integrator';
import { parseGrMode } from '@/core/parse-gr-mode';
import { parseLodLevel } from '@/core/parse-lod-level';
import { parseGpuTier } from '@/core/parse-gpu-tier';
import { parseGlowMarkerRatio, parseMarkerMode } from '@/core/parse-marker-mode';
import { parseOrbitsVisible } from '@/core/parse-orbits-mode';
import { parseStarsVisible, resolveStarfieldVisible } from '@/core/parse-stars-mode';
import { parseSurfaceVisible } from '@/core/parse-surface-mode';
import { parseRotateEnabled } from '@/core/parse-rotate-mode';
import { parseCloudsVisible } from '@/core/parse-cloud-mode';
import { parseBeltParam, parseKuiperVisible, resolveBeltAtLoad } from '@/core/parse-belt-mode';
import { parseCometTailsParam, resolveCometTailsAtLoad } from '@/core/parse-comet-tails-mode';
import { parseCoronaParam, resolveCoronaAtLoad } from '@/core/parse-corona-mode';
import { parseSunspotsVisible, resolveSunspotsAtLoad } from '@/core/parse-sunspots-mode';
import { parseFlaresVisible, resolveFlaresAtLoad } from '@/core/parse-flares-mode';
import { parseTrailsVisible } from '@/core/parse-trails-mode';
import { parseConstellationsVisible } from '@/core/parse-constellations-mode';
import { parseNightLightsVisible } from '@/core/parse-night-lights-mode';
import { parseEventsVisible } from '@/core/parse-events-mode';
import { parseLabelsVisible } from '@/core/parse-labels-mode';
import { detectSoftwareRenderer } from '@/core/detect-software-renderer';
// #1234 C3-B — renderer 문자열 합성 + late-arrival 판정 (CI 미도달 분기라 순수 함수 + 단위 테스트).
import {
  isLateSoftwareRendererArrival,
  resolveRendererString,
} from '@/core/resolve-renderer-string';
import { detectGpuTier, type GpuTier } from '@/core/detect-gpu-tier';
// #1435 — tier 판정용 렌더러 신호 (3상태 + gl.RENDERER 폴백). #745 게이트 입력과 분리.
import {
  EMPTY_WEBGL_RENDERER_READOUT,
  readWebglRendererStrings,
  resolveTierRendererIsSoftware,
  type WebglRendererReadout,
} from '@/core/tier-renderer-signal';
import { SimCommandProvider } from '@/core/sim-context';
import {
  auToSceneUnit,
  resolveDistanceRange,
  type CameraDistanceRange,
} from './layout/scale-control-utils';
import { BodyLabels, type LabelDragThresholdPx } from './layout/body-labels';
import { useSimStore, type FocusViewRequest } from '@/store/sim-store';
import { indexBodies } from '@/lib/body-distance';
import { isFocusInExpandedPopup } from '@/lib/expanded-popup';
import {
  OVERVIEW_MIN_DISTANCE,
  overviewDistance,
  overviewView,
  type OverviewFrame,
} from '@/lib/overview-view';
import { currentSandboxDistanceAu } from '@/lib/sandbox/framing';
import { ECLIPTIC_NORTH_VIEW_UP, sunlitView, toParentOverOrbit } from '@/lib/sunlit-view';
import { getBodyScale, getBodyScaleForP, DEFAULT_BODY_SCALE_P } from '@/constants/body-scale';
import { parseBodyScaleP } from '@/core/parse-body-scale-p';
import { parseStartJd } from '@/core/parse-start-jd';
// #1234 C2-H3 — 부팅 단계 계측 (dev 전용 기록기. prod 에서는 호출이 즉시 반환하고
// `window.__bootPhases` 는 정의되지 않는다 — boot-phases.ts §계약).
import { markBootPhase, nextBootChain } from '@/core/boot-phases';
import { render as renderApi } from '@astro-simulator/core';
import { useEffect, useRef, useState, type ReactNode } from 'react';

/**
 * #745 — WebGL renderer 문자열을 **임시 canvas** 로 동기 추출.
 *
 * `unmasked` (`UNMASKED_RENDERER_WEBGL`) 는 소프트웨어 렌더 (swiftshader/llvmpipe/swrast) 감지의
 * 주(primary) 신뢰 소스. CI swiftshader 는 WebGL2 경로 (WebGPU 미지원) 이고 RENDERER 에
 * `SwiftShader` 문자열이 확실히 포함된다 (실측 확정). 임시 canvas 는 Babylon engine lifecycle
 * 결합도 0 — 실측상 임시 canvas 와 실 engine context 가 동일 SwiftShader 를 반환한다
 * (ADR §Amendment 2 agy Q3 수용). 추출 실패 시 `unmasked: null` (보수적 — 별 표시).
 *
 * #1435 — 같은 임시 컨텍스트에서 `gl.RENDERER` (`basic`) 도 읽는다 (확장이 비었을 때만). tier 판정
 * 전용 폴백이다 (ADR 20261118-1435 §5 Q2 (c)). 호출마다 컨텍스트를 하나 만들므로 마운트 effect 안의
 * memo (`getWebglRendererReadout`) 로 **1회만** 부른다 — tier 체인과 scene 체인이 공유한다.
 */
function probeWebglRenderer(): WebglRendererReadout {
  if (typeof document === 'undefined') return EMPTY_WEBGL_RENDERER_READOUT;
  try {
    const canvas = document.createElement('canvas');
    const gl =
      (canvas.getContext('webgl2') as WebGL2RenderingContext | null) ??
      (canvas.getContext('webgl') as WebGLRenderingContext | null);
    return readWebglRendererStrings(gl);
  } catch {
    // context 생성/확장 실패 — 보수적으로 둘 다 null (별 표시 유지 · tier 는 판독 불가 → c).
    return EMPTY_WEBGL_RENDERER_READOUT;
  }
}

/**
 * 캔버스 tabindex SSoT — 0 (DOM 순서 그대로 Tab 순회에 참여).
 *
 * 양수 tabindex 는 요소를 sequential focus order 의 맨 앞으로 끌어올려 DOM 순서와 어긋난 Tab 순서를
 * 만든다 (WCAG 2.4.3). Babylon 은 기본 1 을 쓰므로 `engine.canvasTabIndex` 로 덮어써야 한다.
 *
 * ## 업스트림 문서와의 관계 — Babylon 업그레이드 시 재검토 트리거 (#889)
 *
 *   PR #886 리뷰 시점(`@babylonjs/core` **9.2.1**)의 공식 d.ts 주석은
 *   `Engines/abstractEngine.d.ts:369` 에서 *"**1 is the minimum value** to set to be able to capture
 *   keyboard events"* 라고 권고해 본 프로젝트의 `0` 채택과 **정면 상충**했다. 실무적으로 `tabindex=0`
 *   도 포커서블이라 키 이벤트는 정상이며, 반증 근거는 headful 실측(`W` hold 900ms → 이동량 20.875)
 *   과 `verify:699-freefly-unified` / `verify:848-modal-focus` S7(`tabindex === '0'` 단언) PASS 다.
 *
 *   **9.19.0 (#851 / PR #921 업그레이드) 재확인 결과 — 업스트림이 문구를 개정해 상충이 해소됐다.**
 *   현행 선언은 `Engines/abstractEngine.pure.d.ts:377` 로 이동했고 문구는
 *   *"Any value >= 0 makes the canvas focusable to capture keyboard events and adds it to the tab
 *   order; use -1 to keep it focusable programmatically but out of the tab order"* — 즉 `0` 을
 *   명시적으로 허용한다. 본 채택은 이제 공식 문서와 정합.
 *
 *   다만 **기본값 1 과 되돌림 동작은 그대로**여서 본 override 는 여전히 필수다:
 *   `Engines/abstractEngine.pure.js:1036` (`this.canvasTabIndex = 1`) +
 *   `Inputs/scene.inputManager.js:149` (`canvas.tabIndex = engine.canvasTabIndex` — `_processPointerMove`
 *   내부라 포인터가 캔버스 위에서 움직일 때마다 재적용).
 *
 *   → Babylon 메이저 업그레이드 시 위 **3 경로(문서 문구 / 기본값 / InputManager 되돌림)** 를 재확인할 것.
 */
const CANVAS_TAB_INDEX = 0;

/** #1501 — 실험 중 한 프레임이 반영하는 실제 시간의 상한. 1초 1년에서 약 37일치 계산이다. */
const WHAT_IF_MAX_TICK_SECONDS = 0.1;

/**
 * #1313 — 라벨 위 탭 ↔ 드래그 임계. 캔버스 클릭 선택 (아래 `onPointerObservable` 의 `dragThreshold`) 과 같은 core 상수다
 * — 같은 손짓이 라벨 위와 캔버스 위에서 다르게 판정되지 않게 한다.
 */
const LABEL_DRAG_THRESHOLD_PX: LabelDragThresholdPx = {
  mouse: sceneApi.CLICK_DRAG_THRESHOLD_PX,
  touch: sceneApi.CLICK_DRAG_THRESHOLD_PX_TOUCH,
};

/**
 * #848 — 캔버스 자동 refocus 로부터 **보호할** 포커스 요소 셀렉터 (WCAG 2.4.3 Focus Order).
 *
 * 기존 가드는 텍스트 입력(`INPUT`/`TEXTAREA`/contentEditable)만 보호했다. 그래서 Tab 으로
 * 단축 바 버튼이나 감도 슬라이더까지 이동한 키보드 사용자가 **마우스를 캔버스 위로 스치기만 해도**
 * 포커스를 잃었다 (포인터를 쓰지 않는 사용자에게도 마우스가 캔버스 영역에 놓여 있으면 발생).
 */
const FOCUS_PRESERVE_SELECTOR =
  'a[href], button, input, select, textarea, [role="slider"], [tabindex]:not([tabindex="-1"])';

/**
 * 캔버스 refocus 시 현재 포커스를 유지해야 하는가.
 *
 * ## 판정 축 = "포커스가 키보드로 도달했는가" (`:focus-visible`)
 *
 *   #699 가 refocus 를 도입한 이유는 **마우스로** 사이드바 버튼을 누른 뒤 WASD/화살표가 죽는
 *   문제였다. 즉 보존해야 할 것은 *키보드* 포커스뿐이고, 마우스 클릭으로 생긴 포커스는 오히려
 *   캔버스로 되돌려야 한다. 브라우저는 이 구분을 `:focus-visible` 로 이미 제공한다 —
 *   자체 modality 추적을 만들지 않고 플랫폼 primitive 를 쓴다.
 *
 *   그래서 (a) "free-fly 활성 중으로 한정" 안은 채택하지 않았다: 화살표 키 카메라 회전은
 *   free-fly 가 아닌 관찰/focus 모드에서도 캔버스 포커스를 요구하므로, free-fly 한정 가드는
 *   비-free-fly 경로의 키보드 회전을 죽인다. 본 함수는 (b) interactive 요소 전반 가드다.
 *
 * ## 알려진 경계 — mixed-modality `:focus-visible` 잔류는 **의도된 trade-off** (#889)
 *
 *   Tab 으로 버튼에 도달(`:focus-visible=true`) → **같은 버튼**을 마우스로 클릭 → 포커스가 이동하지
 *   않으므로 Chrome 이 `:focus-visible` 을 true 로 유지 → 이후 캔버스를 스쳐도 focus 를 회수하지
 *   못한다 (그 상태에서 ArrowLeft 800ms 유지 시 alpha Δ=0).
 *
 *   qa 가 `develop` A/B 대조로 실측했다 (PR #886, detached `origin/develop` 3927c6b, 같은 스크립트):
 *   Esc 닫힘 후 focus·`W` 결과는 양쪽 동일하고, **유일한 차이는 "마우스 스침으로 키보드 focus 를
 *   뺏던 경로가 사라진 것" 하나**다. 그리고 그것이 #848 완료 기준 3(focus 탈취 가드)이 **요구한
 *   동작 자체**다 → 버그가 아니라 의도된 trade-off 로 확정한다. 근거 3축:
 *
 *     1. 회복 경로가 자명 — 캔버스 1회 클릭이면 즉시 복구 (ArrowLeft Δ=4.616 실측)
 *     2. #699 원 신고 경로(순수 마우스 클릭 → 캔버스 회수)는 `verify:848-modal-focus` S6 이 커버
 *     3. 반대편 손실(키보드 사용자의 포커스를 마우스 스침이 탈취)이 더 크다
 *
 *   S6 은 **순수 마우스 경로만** 양성 대조군으로 세운다 — 키를 한 번이라도 누르면 Chrome 의 modality
 *   가 keyboard 로 바뀌어 시나리오 전제가 깨지기 때문이다(가드 스크립트 자체 주석). 즉 본 경계는
 *   가드 커버리지 **밖**이며, 관련 회귀 신고가 오면 "이미 알고 있는 경계" 로 즉시 분류한다.
 */
export function shouldPreserveFocus(active: HTMLElement): boolean {
  // 텍스트 입력 — 입력 중 문자 유실 방지 (#699 기존 가드 유지).
  if (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable) {
    return true;
  }
  // 모달 열림 중에는 캔버스가 포커스를 가져가면 focus trap 이 무의미해진다 (#848 모달 계약).
  if (active.closest('[data-modal-open="true"]') !== null) return true;
  // #1380 — 펼쳐진 비모달 팝업의 트리거 또는 본체 안 포커스는 **입력 방식과 무관하게** 보존한다. 판정은 ARIA 계약만 보므로
  // 대상은 `aria-expanded` + `aria-controls` 계약을 가진 팝업 전부다 (목록 · 근거는 `lib/expanded-popup.ts`). 「⋯」 오버플로를
  // 뺀 나머지 (사건 패널 · 표시 패널 · 천체 메뉴 · 모드 메뉴) 는 「포커스가 트리거 · 팝업을 둘 다 벗어나면 닫힘」 규칙이라,
  // 이 보호가 없으면 캔버스가 포커스를 가져갈 때 포인터가 캔버스를 스치기만 해도 닫힌다 (#1380 이전 앞 셋이 실제로 그랬다 —
  // 사건 패널은 필터를 끄면 패널이 줄어 멈춘 포인터 아래로 캔버스가 들어왔다). 「⋯」 는 blur 로 닫히지 않아 그 결함은 없었지만
  // 같은 보존을 받는다 — 캔버스 pointerdown · sm 이상 확장으로 닫히므로 보존이 영구화되지 않는다. 팝업이 열린
  // 동안 캔버스 키보드 조작은 캔버스 클릭으로 돌아온다 — 클릭은 팝업을 닫고 (패널 밖 pointerdown) Babylon 이 캔버스에
  // 포커스를 준다. 팝업이 닫혀 있으면 이 분기는 거짓이라 #699 의 마우스 클릭 포커스 회수는 그대로다.
  if (isFocusInExpandedPopup(active)) return true;
  if (!active.matches(FOCUS_PRESERVE_SELECTOR)) return false;
  try {
    return active.matches(':focus-visible');
  } catch {
    // `:focus-visible` 미지원 브라우저 — a11y 를 우선해 보존 쪽으로 판정한다.
    // (프로젝트 요구 사양이 WebGPU 이므로 실제 도달 불가 경로.)
    return true;
  }
}

/**
 * #1390 Amendment 1 — 절대 방향 시점 (`isAbsoluteFocusView`) → 시점 방향 (대상 → 카메라). 대상과 무관하므로 개요에도 쓴다.
 * 상대 시점 (`facing-parent`) 은 대상 메시가 있어야 해서 여기서는 셈하지 않는다 (`undefined` — 호출부가 따로 셈한다).
 * 절대 시점은 현재 1종 (`ecliptic-oblique` — 투어의 고정 각) 이다. 2번째가 생기면 여기에 `view → 각` 분기를 더한다.
 */
export function absoluteViewDirection(view: EventFocusView): ViewDirectionLike | undefined {
  if (!isAbsoluteFocusView(view)) return undefined;
  return sceneApi.arcAnglesToViewDirection({
    alpha: sceneApi.DEFAULT_CAMERA_ALPHA,
    beta: sceneApi.DEFAULT_CAMERA_BETA,
  });
}

/** #1360 PR2 — `facing-parent` 시점의 위쪽 기울기 (모체 방향에서 카메라 +Y 쪽으로) [rad]. rendering-only 구도 상수. */
const FOCUS_VIEW_TILT_RAD = (15 * Math.PI) / 180;
/** 모체 방향이 카메라 위 방향과 거의 평행하면 기울이지 않는다 (기울일 축의 길이 하한). */
const FOCUS_VIEW_TILT_MIN_AXIS = 1e-6;
/** #1390 PR3 — `from-sun` · 햇빛 시점 (#1459) 의 기준 천체 (태양 메시 id). */
const SUN_BODY_ID = 'sun';
/** #1483 — 개요 시점의 방위를 정하는 천체. */
const EARTH_BODY_ID = 'earth';
/**
 * #1390 PR3 (Amendment 2) — `from-sun` 시점의 화면 위 = 황도 북극 (데이터 +Z → 장면 `S_z`, #1366 — 장면 −Z). 장면 기본 위 (+Y) 는
 * 황도면 **안**이라 태양 → 지구 선 (황도면 안) 을 따라 보면 황도 북극이 화면 옆으로 눕고, 지점 (至點) 에는 그 선이 +Y 와 거의 평행해
 * 카메라 `beta` 한계 (0.01 rad) 에 걸린다 (실측 — 사이각 0.189°, 북극 화면각 ±89.75°).
 */
const FROM_SUN_VIEW_UP = ECLIPTIC_NORTH_VIEW_UP;

/** {@link resolveFocusView} 가 읽는 장면 — 천체 world 위치 (Floating Origin 이후 절대 장면 좌표) · 모체 id. */
export interface FocusViewScene {
  positionOf: (bodyId: string) => ViewDirectionLike | null;
  parentIdOf: (bodyId: string) => string | null;
}

/** {@link resolveEntryView} 가 더 읽는 장면 — 고리 면 법선 · 보이는 반경 (#1459). */
export interface EntryViewScene extends FocusViewScene {
  ringNormalOf: (bodyId: string) => ViewDirectionLike | null;
  /** 회전과 무관한 보이는 반경 (`resolveMeshVisualRadius`). bounding sphere 는 실제보다 크고 자전에 따라 흔들린다. */
  visualRadiusOf: (bodyId: string) => number;
  /** 위성 → 모행성의 공전 한 바퀴 표본 (`toParentOverOrbit`). */
  toParentOverOrbit: (bodyId: string, toParentNow: ViewDirectionLike) => ViewDirectionLike[];
}

/**
 * 포커스 시점 요청 → 카메라 시점 방향 (대상 → 카메라 world) · 화면 위 방향 (#1360 PR2 결정 C3 · #1390 Amendment 1 · 2). 요청 소비
 * (store 비우기) 는 호출부가 한다. 대상이 이번 포커스 body 가 아니면 `undefined` (요청을 버린다).
 * - 절대 시점 (`ecliptic-oblique`) — 대상과 무관한 고정 방향 ({@link absoluteViewDirection}).
 * - `facing-parent` — 모체 쪽 반구. 지구 → 달 방향은 위성 배율과 무관하게 물리 방향 그대로라 (배율은 반경 방향 스칼라) 메시 위치의
 *   차로 충분하다 (지구 → 태양은 배율 없음). 카메라 위 (+Y) 쪽으로 기울인다 (아래).
 * - `from-sun` (#1390 PR3) — 모체 대신 태양 쪽이고 기울이지 않는다 (원반 중심 = 태양 직하점 — ADR 1-F). 화면 위 = 황도 북극.
 */
export function resolveFocusView(
  request: FocusViewRequest,
  bodyId: string | null,
  scene: FocusViewScene,
): Pick<FocusTarget, 'viewDirection' | 'viewUp'> | undefined {
  if (request.bodyId !== bodyId) return undefined;
  // #1390 Amendment 1 — 절대 방향 시점은 대상과 무관하다 (`absoluteViewDirection`).
  const absolute = absoluteViewDirection(request.view);
  if (absolute !== undefined) return { viewDirection: absolute };
  if (bodyId === null) return undefined;
  const fromSun = request.view === 'from-sun';
  const referenceId = fromSun ? SUN_BODY_ID : scene.parentIdOf(bodyId);
  const target = scene.positionOf(bodyId);
  const reference = referenceId ? scene.positionOf(referenceId) : null;
  if (!target || !reference) return undefined;
  const toParent = new Vector3(
    reference.x - target.x,
    reference.y - target.y,
    reference.z - target.z,
  ).normalize();
  if (fromSun) return { viewDirection: toParent, viewUp: FROM_SUN_VIEW_UP };
  // 정확히 모체 방향이면 카메라가 「대상 ↔ 모체」 선 위에 놓여 거리 자 선 (기준점 = 지구) 이 카메라를 관통해 화면에
  // 한 줄로 늘어진다 (실 Chrome 실측). 카메라 위 (+Y) 쪽으로 조금 기울여 지구 쪽 반구를 보면서 선은 지구 쪽으로
  // 물러나게 한다. 위 방향과 평행 (극) 이면 기울일 축이 정의되지 않아 그대로 둔다.
  const up = toParent.clone().scaleInPlace(-toParent.y);
  up.y += 1;
  const upLength = up.length();
  if (upLength < FOCUS_VIEW_TILT_MIN_AXIS) return { viewDirection: toParent };
  return {
    viewDirection: toParent
      .scaleInPlace(Math.cos(FOCUS_VIEW_TILT_RAD))
      .addInPlace(up.scaleInPlace(Math.sin(FOCUS_VIEW_TILT_RAD) / upLength)),
  };
}

const subtract = (a: ViewDirectionLike, b: ViewDirectionLike): ViewDirectionLike => ({
  x: a.x - b.x,
  y: a.y - b.y,
  z: a.z - b.z,
});

/** #1459 — 장면에서 햇빛 구도 (`sunlitView`) 의 입력을 모은다. 위치를 모르면 `undefined`. */
function resolveSunlitView(
  bodyId: string,
  cameraDistance: number,
  scene: EntryViewScene,
): CameraView | undefined {
  const body = scene.positionOf(bodyId);
  const sun = scene.positionOf(SUN_BODY_ID);
  if (!body || !sun) return undefined;
  const parentId = scene.parentIdOf(bodyId);
  const parent = parentId !== null && parentId !== SUN_BODY_ID ? scene.positionOf(parentId) : null;
  return sunlitView({
    toSun: subtract(sun, body),
    ringNormal: scene.ringNormalOf(bodyId),
    parent:
      parentId !== null && parent
        ? {
            toParentOverOrbit: scene.toParentOverOrbit(bodyId, subtract(parent, body)),
            parentRadius: scene.visualRadiusOf(parentId),
            bodyRadius: scene.visualRadiusOf(bodyId),
            cameraDistance,
          }
        : null,
  });
}

/**
 * #1459 §4-6 — 천체 포커스 진입의 시점. 시점 요청 (식 · 투어) → 태양이면 지금 시점 유지 → 햇빛 구도 순서다.
 * 태양과 구도를 정할 수 없는 입력은 지금 시점 (`settledView`) 을 **명시해서** 돌려준다 — 생략하면 화면 위가 +Y 로 되돌아가 화면이 돈다.
 */
export function resolveEntryView(
  request: FocusViewRequest | null,
  bodyId: string,
  cameraDistance: number,
  scene: EntryViewScene,
  settledView: () => CameraView,
): Pick<FocusTarget, 'viewDirection' | 'viewUp'> {
  const requested = request ? resolveFocusView(request, bodyId, scene) : undefined;
  if (requested) return requested;
  if (bodyId === SUN_BODY_ID) return settledView();
  return resolveSunlitView(bodyId, cameraDistance, scene) ?? settledView();
}

/**
 * 개요 복귀 reset (#1390 Amendment 1). 개요 시점 요청 (`bodyId: null`) 이 있으면 소비한다. 대상이 있는 요청은 그 포커스 진입이
 * 소비하도록 남긴다. #1459 §4-4 — 요청이 없어도 늘 첫 화면 시점 (#1483 `overviewView` — 지금 지구 위치 기준) 으로 돌아온다. 햇빛
 * 시점에서 각을 두고 돌아오면 태양계가 옆에서 납작하게 보인다. `overview` 가 `undefined` 면 (지구 위치를 모름) 고정 각으로 돌아온다.
 */
export function resetCameraToOverview(
  controller: {
    reset: (
      radius?: number,
      target?: undefined,
      viewDirection?: ViewDirectionLike,
      viewUp?: ViewDirectionLike,
    ) => void;
  },
  overview: OverviewFrame | undefined,
  store: Pick<typeof useSimStore, 'getState'> = useSimStore,
): void {
  const request = store.getState().focusViewRequest;
  let viewDirection: ViewDirectionLike | undefined;
  if (request !== null && request.bodyId === null) {
    store.getState().setFocusViewRequest(null);
    viewDirection = absoluteViewDirection(request.view);
  }
  // 투어 개요 단계는 요청한 고정 각 · 고정 거리 (화면 위 +Y) 그대로다.
  if (viewDirection === undefined && overview !== undefined) {
    controller.reset(overview.distance, undefined, overview.viewDirection, overview.viewUp);
    return;
  }
  controller.reset(
    OVERVIEW_MIN_DISTANCE,
    undefined,
    viewDirection ?? absoluteViewDirection('ecliptic-oblique'),
  );
}

/** #1483 — 장면의 지금 지구 위치와 화면 비율 (폭 / 높이) 로 개요 시점과 카메라 거리 (#1495) 를 정한다. 위치를 모르면 `undefined`. */
export function resolveOverviewView(
  scene: Pick<FocusViewScene, 'positionOf'>,
  aspect: number,
  verticalFovRad: number,
): OverviewFrame | undefined {
  const sun = scene.positionOf(SUN_BODY_ID);
  const earth = scene.positionOf(EARTH_BODY_ID);
  const view = sun && earth ? overviewView(subtract(earth, sun), aspect < 1) : undefined;
  return view && { ...view, distance: overviewDistance(aspect, verticalFovRad) };
}

/**
 * Babylon 캔버스 + Core 초기화.
 * 캔버스 위의 UI는 children/overlay에서 렌더 — 이 컴포넌트는 엔진 lifecycle에만 집중.
 */
export function SimCanvas({ children }: { children?: ReactNode }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const coreRef = useRef<SimulationCore | null>(null);
  // P12-A #298 N1 — onBeforeRender observer 중복 등록 방지용 cleanup 핸들.
  // HMR / 컴포넌트 remount 시 scene 이 살아있을 수 있어 관찰자 누수 방지.
  const tierObserverCleanupRef = useRef<(() => void) | null>(null);
  const [core, setCore] = useState<SimulationCore | null>(null);
  // #400 ADR 20260512-au-slider-semantics — ScaleControl 양방향 sync 용 camera + tier getter.
  // sim-canvas 의 `instance.start().then(...)` 내부에서 setupArcRotateCamera + createSolarSystemScene
  // 이 완료되면 setCameraTierApi 로 끌어올린다. SimCommandProvider 가 children 에 전달.
  // - camera: `onViewMatrixChangedObservable` 구독 + `radius` 읽기 (mutate 금지)
  // - getActiveTier: `solar.getTier` 직접 전달 — 호출 시점 active tier snapshot 반환
  // - getBodyState: #847 — `solar.getBodyState` 직접 전달. osculating 훅이 context 경유 소비
  //   (dev 전용 `window.__solarScene` 우회 제거 — prod 정적 폴백 퇴행 해소)
  const [cameraTierApi, setCameraTierApi] = useState<{
    camera: CameraSyncSurface;
    getActiveTier: () => Tier;
    getCameraDistanceRange: () => CameraDistanceRange;
    getBodyState: BodyStateFn;
    // #1293 — 라벨 오버레이 (`BodyLabels`) 용 화면 투영 pull API.
    getBodyScreenInfo: BodyScreenInfoFn;
    // #1373 PR2 — 별자리 라벨 기준점 투영 pull API (같은 오버레이가 한 배치 패스에서 쓴다 — 결정 N1).
    getConstellationScreenInfo: ConstellationScreenInfoFn;
    // #1501 — 샌드박스 실험.
    whatIf: WhatIfApi;
  } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (coreRef.current && !coreRef.current.disposed) return;

    // #1234 C2-H3 — 이 effect 의 계측 체인. dev StrictMode 는 초기화를 **두 번** 돌리고 두
    // 체인이 동시에 진행하므로 (로컬 실측 — 한 페이지에 엔진 2개), 체인을 나눠야 구간 소요가
    // 남의 체인과의 차로 오염되지 않는다.
    const bootChain = nextBootChain();
    const markPhase = (name: string): void => markBootPhase(name, bootChain);
    // 첫 눈금. `atMs` 가 곧 「문서 네비게이션 → 초기화 effect 진입」 경과라,
    // 번들 로드/하이드레이션이 느린 것과 장면 구축이 느린 것이 이 값 하나로 갈린다.
    markPhase('web:effect-start');

    // P3-0 #124 — WebGPU capability 감지 (마운트 시 1회). 사용자가 webgpu/auto
    // 엔진을 요청했는데 미지원이면 콘솔 경고 + HUD notice + newton 폴백 안내.
    //
    // #738 Amendment — 단일 Promise 를 두 async chain (capability 감지 / scene 생성) 이 공유한다.
    // GPU tier 는 이 then 에서 LOD 강제/알림에 쓰이고, scene 콜백은 WebGPU adapterInfo (별 배경
    // 소프트웨어 렌더 보조 감지 — #745) 를 **2순위 폴백**으로 쓴다. 두 경로가 별개로
    // detectGpuCapability() 를 호출하면 adapter 요청이 2회 발생 + 결과 비결정 (race) → 동일
    // Promise 공유로 SSoT 1회 (#677 race 윈도우 차단).
    //
    // #1234 C3-B — **공유는 유지하되 「대기」를 끊는다.** 아래 scene 체인은 이 Promise 의 settle
    // 을 더 이상 기다리지 않고 `gpuCapSnapshot` 을 **그 시점 값**으로 읽는다 (§C3-B 주석 참조).
    //
    // #1234 C2 2단계 — 계측 훅 주입. 실패 표본이 `web:effect-start` 다음에서 20 초를 넘겼고,
    // 그 사이 코드가 이 호출 하나다. 훅이 없으면 「requestAdapter 호출 전」/「호출했고 미결」/
    // 「settle 했는데 그 뒤가 느림」이 **같은 스냅샷** (마크 부재) 으로 보인다.
    // `markPhase` 는 prod 에서 즉시 반환하는 no-op 이라 조건 분기 없이 상시 전달한다.
    const gpuCapPromise = gpuApi.detectGpuCapability(markPhase);

    // #1234 C3-B — 「지금까지 알려진 capability」. `null` = 아직 안 왔다.
    // scene 체인이 **대기 대신 조회**하는 창구이며, 아래 `gpuCapPromise.then` 이 채운다.
    let gpuCapSnapshot: Awaited<typeof gpuCapPromise> | null = null;
    // scene 구축 시 확정한 renderer 문자열. `undefined` = 아직 구축 전 / `null` = 구축했는데
    // 1순위(WebGL UNMASKED)도 2순위(adapterInfo)도 비어 있었다. late-arrival 판정에 쓴다.
    let sceneRendererString: string | null | undefined;

    // #1435 — 임시 WebGL 컨텍스트 판독의 마운트 단위 memo. tier 체인 (`gpuCapPromise.then`) 과
    // scene 체인 중 어느 쪽이 먼저 도는지는 비결정적이라, 먼저 부른 쪽이 만들고 다른 쪽은 재사용한다
    // — #1435 이전 (scene 체인만 1회) 대비 컨텍스트 증가 0.
    let webglRendererReadout: WebglRendererReadout | undefined;
    const getWebglRendererReadout = (): WebglRendererReadout =>
      (webglRendererReadout ??= probeWebglRenderer());

    // #738 — GPU tier 판정 SSoT (URL ?gpu= override > detectGpuTier 자동 감지). LOD 강제/알림용.
    // (#745 부터 별 배경 비활성은 tier 가 아닌 소프트웨어 렌더 감지 기준 — resolveGpuTier 와 무관.)
    // #1435 — WebGPU 미지원이면 렌더러 3상태를 넘긴다 (하드웨어 → b · 소프트웨어/판독 불가 → c).
    // WebGPU 지원 경로는 detectGpuTier 가 이 값을 읽지 않으므로 판독하지 않는다 — 임시 컨텍스트
    // 생성 시점이 #1435 이전과 같게 남는다 (WebGPU 픽셀 불변, ADR §5 구현 DoD 3).
    const resolveGpuTier = (cap: Awaited<typeof gpuCapPromise>): GpuTier => {
      const gpuUrlParam = new URLSearchParams(window.location.search).get('gpu');
      const parsedGpu = parseGpuTier(gpuUrlParam);
      if (parsedGpu !== 'auto') return parsedGpu;
      const rendererIsSoftware = cap.webgpu
        ? null
        : resolveTierRendererIsSoftware(getWebglRendererReadout());
      return detectGpuTier({
        webgpu: { supported: cap.webgpu, adapterInfo: cap.adapterInfo ?? null },
        rendererIsSoftware,
        hardwareConcurrency: navigator.hardwareConcurrency ?? 0,
        navigator: { userAgent: navigator.userAgent, maxTouchPoints: navigator.maxTouchPoints },
      });
    };

    gpuCapPromise.then((cap) => {
      // #1234 C2-H3 — `detectGpuCapability()` (내부에서 `navigator.gpu.requestAdapter()`) 종료.
      // 기존 체인 **안쪽**에 둔다 — 새 `.then` 을 달면 거부 시 unhandled rejection 이 새로 생긴다.
      markPhase('web:gpu-capability');
      // #1234 cross-validate — 언마운트 뒤 도착분 차단. 상한이 걸리면 이 콜백이 최대 12 s 늦게
      // 오는데, `useSimStore` 는 전역이라 **폐기된 마운트의 결과가 살아있는 마운트의 알림을
      // 덮어쓴다** (dev StrictMode 이중 마운트의 첫 체인이 정확히 이 경우다). `instance.start()`
      // 체인의 `if (cancelled …) return` (`:407`) 과 같은 계약을 이 체인에도 건다.
      // 마크는 **위에서** 이미 남겼다 — 진단은 취소된 체인에서도 남아야 원인이 보인다.
      if (cancelled) return;
      // #1234 C3-B — scene 체인의 조회 창구를 채운다. 마크보다 **뒤**에 두면 안 된다는 제약은
      // 없으나, 이 대입이 실패할 수 없는 한 줄이라 진단 마크 바로 뒤가 읽기 좋다.
      gpuCapSnapshot = cap;
      // late-arrival — scene 이 **이미** 구축됐고 그때 renderer 문자열을 **아무 소스에서도**
      // 못 얻었다면 (`sceneRendererString === null`), 지금 도착한 2순위가 판정을 뒤집었을 수
      // 있다. 자동 되돌림은 하지 않는다 (별 배경 mesh 를 뒤늦게 dispose 하는 것이 fill-rate
      // 비용보다 위험하다 — #745 는 과잉 비활성 회귀가 원래 문제였다). 대신 **조용히 지나가지
      // 않게** 경고 + 마크를 남겨 진단 가능하게 둔다.
      if (isLateSoftwareRendererArrival(sceneRendererString, cap.adapterInfo?.description)) {
        markPhase('web:gpu-capability-late-software');
        console.warn(
          '[gpu] 소프트웨어 렌더 보조 감지가 장면 구축 뒤에 도착 — 별 배경 비활성(#745)이 이번 ' +
            '세션에는 반영되지 않았습니다.',
          cap.adapterInfo?.description,
        );
      }
      const requested = useSimStore.getState().physicsEngine;
      const wantsGpu = requested === 'webgpu' || requested === 'auto';
      if (!cap.webgpu) {
        // 항상 경고: 향후 P3-A/B 활성화 시 진단에 도움.

        console.warn('[gpu] WebGPU 미지원:', cap.reason);
        if (wantsGpu) {
          useSimStore.getState().setEngineNotice({
            key: 'webgpu-fallback',
            message: `WebGPU 미지원 — ${cap.reason ?? 'unknown'} · Newton로 폴백.`,
          });
        }
      } else if (cap.adapterInfo) {
        // eslint-disable-next-line no-console
        console.info('[gpu] adapter:', cap.adapterInfo);
      }

      // P11-C #290 — GPU tier 감지 + 프로파일 적용 + Graceful Degradation 알림.
      //
      // P7-D/P7-E 의 모바일 best-effort 분기를 tier 프로파일 감지로 승격. 기존 키
      // `mobile-webgpu-best-effort` 는 `tier-c-graceful-degradation` 으로 치환되며
      // WebGPU 미지원 데스크톱 중 **소프트웨어 렌더 또는 렌더러 판독 불가**도 tier-c 경로에
      // 포함된다 (ADR §위험 2 + 알림 키 SSoT §1). 하드웨어 렌더로 판독된 WebGPU 미지원 데스크톱은
      // #1435 부터 tier-b 다 — LOD 거리 판정 · 태양 효과가 WebGPU 와 같고 알림도 뜨지 않는다
      // (ADR 20261118-1435 §5 Q1 A · Q4).
      //
      // 감지 순서 (ADR §결정 §1 축 1 — 분기 2 는 ADR 20261118-1435 가 부분 개정):
      //   1. URL `?gpu=a|b|c` 가 있으면 tier 강제 (invalid 는 'auto' 폴백 + console.warn)
      //   2. 그 외 → `detectGpuTier(input)` 자동 감지 (WebGPU 미지원이면 렌더러 3상태 포함)
      //   3. tier-c 시 LOD 'low' 강제 + 알림 키 'tier-c-graceful-degradation' 표시
      //
      // SSR 디폴트는 `GPU_TIER_SSR_DEFAULT='b'` 중립. hydration 후 실측으로 덮어쓴다.
      if (typeof navigator !== 'undefined') {
        // #738 — tier 판정 SSoT (resolveGpuTier) 사용. LOD 강제/알림용 (별 배경 비활성은 #745 부터
        // 소프트웨어 렌더 감지 기준 — tier 와 분리).
        const detectedTier: GpuTier = resolveGpuTier(cap);

        // browser-verify / dev overlay 에서 감지 tier 확인 가능하도록 전역 노출.
        Object.defineProperty(window, '__gpuTier', {
          configurable: true,
          value: detectedTier,
          writable: false,
        });

        // tier-c → 자동 억제 (ADR §축 5 후보 A — DoD #5).
        //   - LOD 'low' 강제 (단, URL `?lod=` 가 있으면 URL 우선)
        //   - 알림 키 'tier-c-graceful-degradation' 표시
        //   - 프로파일의 파티클/shadow/post-proc 축은 소비처가 0 이다 (#845 정정 — 실제 억제는
        //     LOD 하나, ADR 20261118-1435 §1 판독 2)
        if (detectedTier === 'c') {
          const profile = renderApi.TIER_PROFILES.c;
          const lodParam = new URLSearchParams(window.location.search).get('lod');
          const hasLodOverride = lodParam !== null && lodParam !== '';
          if (!hasLodOverride && profile.lod.forceOverride) {
            // LOD 'low' 강제 — 적용 경로 2중화 (#677 forensic fix).
            //
            // 본 then (capability 감지) 과 instance.start().then (handler 등록 + 플래그 읽기) 은
            // 별개 async chain 이라 완료 순서가 비결정적이다:
            //  (1) 감지가 먼저 → window 플래그 박제 → handler 등록 시점 읽기가 적용 (기존 P11-B 경로)
            //  (2) scene 초기화가 먼저 → 플래그 읽기 시점이 이미 지나가 강제 low 영구 유실 →
            //      auto LOD (sun high + mid sphere) 렌더 → CI fps-baseline-guard flaky FAIL
            //      (#677 — glow 무관. develop push run 27412497611 desktop 28.1 FPS 선행 사례.
            //      headless/저속 환경에서 requestAdapter 가 느릴 때 발현)
            // 방향 (2) 를 command 직접 발행으로 커버 — handler 미등록이면 no-op (방향 (1) 이 처리),
            // 양 경로 동시 적용은 idempotent. 회귀 가드: browser-verify-glow-marker.mjs 축 6.
            Object.defineProperty(window, '__gpuTierForceLod', {
              configurable: true,
              value: profile.lod.forceOverride,
              writable: false,
            });
            coreRef.current?.command({ type: 'setLodOverride', level: profile.lod.forceOverride });
          }
          useSimStore.getState().setEngineNotice({
            key: 'tier-c-graceful-degradation',
            message:
              '저성능 환경 감지 — 시각 효과가 자동 축소됩니다. (URL ?gpu=b|a 로 수동 상향 가능)',
          });
        }
      }
    });

    // #1234 C2-H3 — 엔진/어댑터 구간 계측 훅 주입. `markBootPhase` 는 prod 에서 즉시 반환하는
    // no-op 이라 (boot-phases.ts §계약) 조건 분기 없이 상시 전달한다.
    const instance = new SimulationCore(canvas, {
      onBootPhase: markPhase,
      // #1444 — 셰이더 변환기를 앱에서 직접 제공한다 (값은 next.config.mjs 가 빌드 때 넣는다).
      shaderCompilerBaseUrl: process.env.NEXT_PUBLIC_SHADER_COMPILER_BASE_URL,
      // #1469 — URL `?t=` 의 시각, 없으면 접속한 순간에서 시작한다. 투어는 컨트롤러가 그 시각으로 옮긴다.
      initialJulianDate: parseStartJd(window.location.search, new Date()),
    });
    // Babylon이 기본 tabindex=1을 설정 — a11y(WCAG 2.4.3) 권고상 양수 금지.
    // 아래 `canvasTabIndex` 지정과 **이중 방어** — 여기 setAttribute 만으로는 engine 기동 전
    // 초기값만 잡는다 (실제 되돌림은 InputManager 가 한다. 상세는 아래 주석).
    canvas.setAttribute('tabindex', '0');
    // #699 — 캔버스 키보드 포커스 복원 (ADR §5-6, cross-validate 고유 발견 3).
    // WASD 키 입력은 canvas 가 키보드 포커스를 가져야 attachWasdControl 의 activeElement 가드를
    // 통과한다. 사이드바 버튼(탐색/focus 등) 클릭 후 그 버튼이 포커스를 가져가면 WASD 가 무반응
    // → pointer 가 canvas 위로 진입할 때 자동으로 canvas 에 포커스를 되돌린다. named handler +
    // 아래 cleanup 에서 removeEventListener (HMR/unmount 리스너 누수 방지).
    const refocusCanvas = () => {
      const active = document.activeElement;
      if (active === canvas) return;
      if (active instanceof HTMLElement && shouldPreserveFocus(active)) return;
      canvas.focus();
    };
    canvas.addEventListener('pointerenter', refocusCanvas);
    coreRef.current = instance;
    setCore(instance);
    // P7-C #208 — browser-verify 스크립트에서 카메라/씬 조작이 필요할 때 사용.
    // 테스트 목적 전역 노출 (프로덕션에도 노출되나 민감 데이터 아님).
    Object.defineProperty(window, '__simCore', {
      configurable: true,
      value: instance,
      writable: false,
    });
    const detach = attachCoreToStore(instance);

    let cancelled = false;
    let unsubEngine: (() => void) | null = null;
    // #704 — free-fly 감도 zoom/zoomoutFactor push 구독 해제 핸들 (cleanup 에서 호출).
    let unsubSensitivity: (() => void) | null = null;
    // #738 — createSolarSystemScene 의 starfield 옵션은 GPU 환경에 의존한다 (#745: 소프트웨어
    // 렌더면 fill-rate graceful degradation 으로 스킵).
    //
    // #1234 C3-B — **주석 계약 갱신.** 도입 당시 이 자리는 `Promise.all([instance.start(),
    // gpuCapPromise])` 였고 주석은 「scene 콜백 진입 시점에 gpuCap 이 확정돼야 한다」고 선언했다.
    // 그 선언이 본 이슈의 증상을 만들었다: `detectGpuCapability()` 안의 `requestAdapter()` 가
    // 미결이면 **장면 구축 전체가 그것을 기다려** `__solarScene` 이 영영 노출되지 않는다.
    //
    // 실제 의존은 그 선언보다 훨씬 약하다 [직접 재확인 — 아래 `rendererString` 산출부]:
    // scene 체인이 `gpuCap` 에서 읽는 것은 **`adapterInfo?.description` 한 필드**이고, 그것도
    // **2순위 폴백**이다 (1순위는 동기 `probeWebglRenderer()` 의 `unmasked`). 그래서 계약을 이렇게
    // 바꾼다 — **scene 체인은 gpuCap 의 settle 을 기다리지 않는다. 그 시점까지 도착한 값을
    // `gpuCapSnapshot` 으로 읽고, 안 왔으면 1순위만으로 판정한다.**
    //
    // 늦게 도착할 때의 동작:
    //  - 1순위가 값을 줬다 (CI swiftshader 포함 — 실측 96/96 에서 `adapterInfo` 는 애초에
    //    `undefined` 였다) → 2순위는 **원래 안 읽힌다**. 동작 변화 0.
    //  - 1순위가 `null` 이었다 → `detectSoftwareRenderer(null) === false` = 별 표시 유지. 이는
    //    #745 가 이미 못박은 **보수적 기본값**이지 새 동작이 아니다. 뒤늦게 도착한 2순위가 이
    //    판정을 뒤집었을 경우에만 위 `gpuCapPromise.then` 이 경고 + 마크를 남긴다.
    //
    // #677 race 윈도우는 재발하지 않는다. **근거는 `Promise.all` 도, 단일 Promise 공유도
    // 아니다** (#1238 리뷰 R5 — 그렇게 적었던 것의 정정. 단일 공유가 막는 것은 「어댑터 2회
    // 호출 / 결과 비결정」이라는 **다른 축**이고, 그건 그대로 유지된다 —
    // `detectGpuCapability()` 는 여전히 마운트당 1회다).
    //
    // #677 이 막는 것은 **순서 race** 다 — capability `.then` 과 handler 등록 중 어느 쪽이
    // 먼저 끝나는지가 비결정적이라는 것. 그걸 실제로 덮는 것은 #677 fix 의 **2중 경로**다
    // (위 tier-c 분기: `__gpuTierForceLod` 플래그 + `coreRef.current?.command(...)`). 두 순서가
    // 모두 덮인다 — capability 가 먼저면 command 가 no-op 이고 아래 `applyLodWithTierForce`
    // 가 **매 진입마다** 플래그를 재참조해 적용하며, handler 가 먼저면 command 가 먹는다
    // (`coreRef.current = instance` 는 `:351` 의 **동기** 대입이라 그 시점 이후 항상 유효하다).
    // ⚠️ 그래서 그 2중 경로는 **중복이 아니다**. 한쪽을 지우면 #677 이 재발한다.
    // 회귀 가드: `browser-verify-glow-marker.mjs` 축 6.
    instance
      .start()
      .then(() => {
        // #1234 C2-H3 — 엔진 기동이 끝난 시점. C3-B 이후로는 GPU capability 를 **더 이상 기다리지
        // 않으므로** 이 구간은 엔진 기동 하나만 잰다 (도입 시점의 「둘 중 늦은 쪽」이 아니다).
        // capability 가 언제 왔는지는 `web:gpu-capability` 의 `atMs` 로 따로 읽는다.
        markPhase('web:start-awaited');
        if (cancelled || !instance.scene) return;
        // #848 — 위 `setAttribute('tabindex','0')` 의 **주석 계약 drift 정정**.
        //
        // Babylon `InputManager._processPointerMove` 가 포인터가 캔버스 위에서 움직일 때마다
        // `canvas.tabIndex = engine.canvasTabIndex` 로 되돌린다 (기본 1). 즉 init 시점의 1회
        // setAttribute 는 **첫 마우스 이동에 즉시 무효화** 됐고, "양수 금지" 계약은 선언만 남고
        // 실제로는 tabindex=1 로 운영돼 왔다 (본 이슈에서 CDP AX 실측으로 발견).
        //
        // 양수 tabindex 는 해당 요소를 sequential focus order 의 **맨 앞** 으로 끌어올려 DOM 순서와
        // 어긋난 Tab 순서를 만든다 (WCAG 2.4.3 Focus Order) — 본 이슈가 다루는 바로 그 축이다.
        // engine 쪽 SSoT 를 0 으로 바꿔 InputManager 가 써넣는 값 자체를 교정한다.
        if (instance.engine) instance.engine.canvasTabIndex = CANVAS_TAB_INDEX;
        canvas.setAttribute('tabindex', String(CANVAS_TAB_INDEX));
        sceneApi.enableLogarithmicDepth(instance.scene);
        // P4-D #166 — bench 전용. `?gpuTimer=1` 진입 시 GPU frame time 측정 활성화
        // + window에 최근 평균 노출 (bench 스크립트가 폴링). 미지원 환경은 null 유지.
        const gpuTimerParam = new URLSearchParams(window.location.search).get('gpuTimer');
        if (gpuTimerParam === '1') {
          const enabled = instance.enableGpuTimer();
          Object.defineProperty(window, '__gpuFrameTimeMs', {
            configurable: true,
            get: () => instance.readGpuFrameTimeMs(),
          });
          // 디버그 가시화 — Babylon caps + instrumentation 원시값
          Object.defineProperty(window, '__gpuTimerDebug', {
            configurable: true,
            get: () => instance.debugGpuTimer(),
          });
          // eslint-disable-next-line no-console
          console.info('[gpu-timer] enable=', enabled, 'caps=', instance.debugGpuTimer());
        }
        const camera = sceneApi.setupArcRotateCamera(instance.scene, {
          radius: OVERVIEW_MIN_DISTANCE,
        });
        const controller = new sceneApi.CameraController(camera, instance.scene, () =>
          solar.meshes.values(),
        );
        // #693 — free-fly 패닝 활성 상태. free-fly 진입(detachToFreeFly) 시 true, focus/reset
        // (syncFocusToScene) 시 false. onBeforeRender 가 이 플래그를 읽어 free-fly 중에만 radius
        // 비례 panningSensibility 를 매 프레임 재산출(줌 일관성, ADR §결정 2). 토글 SSoT 는
        // sceneApi.setPanningEnabled 1곳.
        let freeFlyActive = false;
        // #699 — free-fly 진입 시점 카메라 radius 스냅샷 (sun anomaly 구조적 차단 — ADR §5-2).
        //
        // [문제] focus 후 free-fly 진입 시 다음 onBeforeRender 의 updateTierByCamera 가
        // tierFromCameraDistance 로 tier 를 재판정해 즉시 escalate → runTierTransition 의 실거리
        // 보존 산식(radius_new = radius_old × newScale/oldScale)이 발화해 진입 radius 를 덮어쓴다
        // (sun 25.3→463.9 = 18× 줌아웃 / io 158386→35 = #631 강제 pull-back). 둘 다 "진입 시점 시점
        // 보존"(#509)을 깬다.
        // [구조적 차단] "진입 직후 1회 억제"(첫 프레임 후 휠 1칸에 snap-back 위험)를 폐기하고,
        // **진입 radius 기준 임계**로 tier escalation 을 gate 한다 — 사용자가 진입 radius 보다 유의미
        // 하게 **줌아웃**(radius 증가)할 때만 escalate 허용. 줌인/소폭 변동은 tier 유지 → 진입 radius
        // 보존 + snap-back 0. (ADR §5-2 "이후 사용자 줌 시에만 정상 escalate".)
        let freeFlyEntryRadius: number | null = null;
        // #704 (ADR `20260618-704-body-tier-zoomout-jump.md` §5 옵션 c) — free-fly 진입 시점 **body
        // tier anchor** (탐색 시작 body id). body tier(위성 focus)에서 free-fly 진입한 경우에만 설정.
        //
        // [회귀] 외행성계 위성(io=목성계 5.2AU) focus → free-fly → 줌아웃 시, detachFocus 가 focus
        // tracking 을 해제(focusBodyIdForAssert=null)하면 updateTierByCamera 가 tierFromCameraDistance
        // (cameraFromSun) 경로를 탄다. io 는 cameraFromSun 이 본질적으로 solar 영역(5.2AU > solarUpper
        // 3AU)이라 줌아웃하면 즉시 body→solar 직행 escalate → rescale 급락(158386→0.53, ×3.35e-6).
        // earth/default(inner/solar)는 cameraFromSun 이 정상 클램프되어 무회귀(#704 B-1).
        //
        // [fix] anchor 가 설정되면 escalation gate 가 updateTierByCamera 에 anchor id 를 전달 → Core 가
        // cameraFromSun 대신 anchor(위성) 기준 tierFromFocus 로 판정 → 위성 kind('moon')는 항상 body
        // 반환 → 줌아웃해도 body tier 유지(위성 근방 탐색 보존, escalate 0). 외/내행성 위성 무관 동일
        // (이견 4). 줌아웃 상한은 entryRadius×zoomoutFactor 가 차단(#631 허공 방지 계승). 진입 tier 가
        // body 가 아니면(earth/default) null → 기존 cameraFromSun 경로 유지(#704 B-1 무회귀).
        let freeFlyAnchorBodyId: string | null = null;
        // #699 — free-fly WASD/QE 키보드 이동 핸들 (#696 PR #698 통합 재구현 — 계수 0.015).
        // free-fly 진입 시 setEnabled(true), focus/reset 시 setEnabled(false)(focus follow 충돌
        // 회피). 패닝(#693)과 동일 freeFlyActive 토글 SSoT 를 공유한다 — 입력 채널만 별개(키 vs 드래그).
        // reset/focus 진입 시 clearKeys 로 눌림 키 잔류 방지(키업 유실 대비). unmount/HMR 시 detach.
        // #704 — WASD 계수 getter pull (매 프레임 store 최신값). 슬라이더로 wasd 감도를 키 hold 중
        // 변경해도 즉시 반영(스냅샷 아님 — ADR §결정 1 축 1-A). maxStep 은 1차 비노출이라 const 고정.
        const wasdControl = sceneApi.attachWasdControl(camera, instance.scene, () => ({
          wasd: useSimStore.getState().freeFlySensitivity.wasd,
          maxStep: sceneApi.MAX_MOVE_STEP,
        }));
        // camera dispose 시 WASD observer/blur 리스너 해제 (HMR/StrictMode 재마운트 누수 방지 —
        // #693 contextmenu handler onDisposeObservable 선례).
        camera.onDisposeObservable.add(() => wasdControl.detach());
        // #1234 C2-H3 — 로그 깊이 활성 + 카메라/컨트롤러/WASD 배선까지.
        markPhase('web:camera-setup');
        // #699 — free-fly 줌아웃 상한 (허공 대체 처리 — ADR §5-3). 진입 시 강제 줌아웃(#631) 대신
        // 사용자가 줌아웃할 때 빈 공간 도달 직전에서 멈춘다.
        //
        // [tier-relative 설계] radius 는 tier 별 renderScale 에 종속(solar≈35 ↔ body≈158386)이라
        // **고정 scene-unit 상한은 tier 마다 의미가 달라** 진입 radius 를 잘못 clamp 한다(body tier
        // 158386 을 4000 으로 강제 = io 강제 pull-back 재현). 따라서 상한을 **진입 radius 비례**로 둔다:
        //   upperRadiusLimit = entryRadius × FREE_FLY_ZOOMOUT_FACTOR
        // 진입 radius 보존(clamp 없음) + factor 만큼 줌아웃 허용(그 사이 tier escalation gate 가
        // 임계 초과 시 escalate → 새 tier 에서 radius 재산정). escalation 후(gate 해제)에는 solar
        // 개요 상한(SOLAR_ZOOMOUT_LIMIT)으로 좁혀 빈 공간 진입을 차단한다.
        // #704 — 줌아웃 배율은 store 사용자 감도 (default 5 = FREE_FLY_ZOOMOUT_FACTOR_DEFAULT).
        // 진입 시 1회 산정이라, free-fly 활성 중 슬라이더 변경은 아래 store 구독이 즉시 재산정한다
        // (ADR §결정 1 줌아웃 실시간 반영 — agy 이견 수용). 함수로 매 사용 시점 store 최신값 pull.
        const getZoomoutFactor = () => useSimStore.getState().freeFlySensitivity.zoomoutFactor;
        // tier escalation 후 solar 개요에서의 줌아웃 상한 (scene unit). solar renderScale 에서 1 unit ≈ 0.0795 AU.
        // #1319 PR3 (ADR 20261008-1319 결정 7) — 1000 → 1600. 1000 (카메라 거리 79.6 AU) 에서는 부팅 기울기 기준
        // 카이퍼 고전대 45 AU 원이 61% 만 화면에 들어왔다 (실측 1-F). 1600 (127.3 AU) 에서 45 · 48 AU 원 100%.
        // ⚠️ 이 상한은 **free-fly 에서 tier 가 실제로 escalate 한 뒤에만** 적용된다 (아래 onBeforeRender 분기). 기본
        // 진입 화면 (포커스 없음 · free-fly 아님) 의 휠 줌아웃 상한은 `DEFAULT_UPPER_RADIUS_LIMIT` (1e14) 이라
        // 거기서는 이 값과 무관하게 카이퍼까지 줌아웃할 수 있다.
        const SOLAR_ZOOMOUT_LIMIT = 1600;
        const DEFAULT_UPPER_RADIUS_LIMIT = camera.upperRadiusLimit ?? 1e14;
        // #699 — setupArcRotateCamera 기본 lowerRadiusLimit (focusOn 이 대상 천체의 표면 기준으로 바꾼 것을
        // free-fly 진입 시 원복하기 위한 SSoT — ADR §5-2 sun anomaly 차단 (a)).
        const DEFAULT_LOWER_RADIUS_LIMIT = 0.5;
        // ── #850 URL 파싱 주석 계약 (감사 권고 즉시 발효, 코드 변경 0) ────────────────────────
        // 신규 URL 파라미터는 `apps/web/src/core/parse-*.ts` 모듈을 신설하고 이 블록 안에서만 읽는다.
        // `new URLSearchParams` 신규 호출 금지 (#850 감사 — 현행 22회 재파싱의 성장 중단).
        // 기존 22회의 레지스트리 수렴은 #850 Phase 3 범위 — 본 계약은 그때까지 증가만 차단한다.
        // ─────────────────────────────────────────────────────────────────────────────────────
        // #1319 PR3 — 소행성대 · 카이퍼 (ADR 20261008-1319 결정 6). 종전 `?belt=` 인라인 파싱을 파서로 옮겼다 —
        // URL 파싱 객체 생성은 종전과 같은 1회 (#850 계약: 증가 0) 이고 같은 객체에서 `?kuiper=` 도 읽는다.
        // 기본 켜짐 (미지정) · `off` 꺼짐 · 숫자 `N ≥ 1` = 수 + 강제 생성 · `0` 꺼짐. clamp 상한은 core 상수.
        const beltUrl = new URLSearchParams(window.location.search);
        const beltMode = parseBeltParam(beltUrl.get('belt'));
        const kuiperParamVisible = parseKuiperVisible(beltUrl.get('kuiper'));
        // #1329 — 혜성 꼬리 · 코마 (ADR 20261010-1329 결정 4). 같은 파싱 객체에서 읽는다 (#850 계약: 증가 0).
        // 미지정 켜짐 · `off` 꺼짐 · `force` 켜짐 + 소프트웨어 렌더 게이트 우회 (CI 셰이더 실행 경로).
        const cometTailsMode = parseCometTailsParam(beltUrl.get('comettails'));
        // #1335 — 태양 코로나 (ADR 20261014-1335 결정 5). 같은 파싱 객체에서 읽는다 (#850 계약: 증가 0).
        // 미지정 켜짐 · `off` 꺼짐 · `force` 켜짐 + 소프트웨어 렌더 게이트 우회 (CI 셰이더 실행 경로 — Q7).
        const coronaMode = parseCoronaParam(beltUrl.get('corona'));
        // #1412 — 태양 흑점 (ADR 20261025-1412 결정 5). 같은 파싱 객체에서 읽는다 (#850 계약: 증가 0).
        // 미지정 켜짐 · `off` 꺼짐 (`force` 없음 — CI 강제 셀을 만들지 않는다). 표시 패널 토글 (PR2) 은 아래 핸들러 등록 블록.
        const sunspotsParamVisible = parseSunspotsVisible(beltUrl.get('sunspots'));
        // #1428 — 태양 플레어 · 홍염 (ADR 20261107-1428 결정 5). 같은 파싱 객체에서 읽는다 (#850 계약: 증가 0).
        // 미지정 켜짐 · `off` 꺼짐 (`force` 없음 — Q7). 표시 패널 토글 (PR3) 은 아래 핸들러 등록 블록.
        const flaresParamVisible = parseFlaresVisible(beltUrl.get('flares'));
        // #1341 — 궤적 trail (ADR 20261015-1341 결정 T10). 같은 파싱 객체에서 읽는다 (#850 계약: 증가 0).
        // 기본 꺼짐 · `on` 옵트인. 로드 시 생성하지 않고 아래 핸들러 등록 블록에서 의도만 scene 에 넘긴다 (지연 생성).
        const trailsParamVisible = parseTrailsVisible(beltUrl.get('trails'));
        // #1373 PR2 — 별자리 (ADR 20261018-1373 결정 T1). 같은 파싱 객체에서 읽는다 (#850 계약: 증가 0).
        // 기본 꺼짐 · `on` 옵트인. 로드 시 생성하지 않고 아래 핸들러 등록 블록에서 의도 ∧ 환경만 scene 에 넘긴다 (지연 생성).
        const constellationsParamVisible = parseConstellationsVisible(
          beltUrl.get('constellations'),
        );
        // `beltN` = **명시** 수만 (미지정 = 0). 아래 엔진 자동 선택 (`auto` → N ≥ 1000 이면 webgpu/barnes-hut) 과
        // N-body 편입 수는 종전 의미 그대로 명시 수만 본다 — 기본 켜짐이 물리 엔진 선택을 바꾸면 안 된다.
        const beltN = beltMode.count ?? 0;
        // P4-A #165 — ?beltNbody=1 옵트인 시 소행성대를 N-body 엔진에 편입.
        // BH tree / GPU compute 가속 효과를 실측 가능케 한다. 기본 false로 기존 Kepler 경로 유지.
        const beltNbodyParam = new URLSearchParams(window.location.search).get('beltNbody');
        const asteroidNbody = beltNbodyParam === '1';
        // P3-B #146 — webgpu 활성화. 미지원 환경이면 webgpu 요청도 barnes-hut로 폴백.
        // auto: WebGPU 가능 + N≥1000이면 webgpu, 가능하지만 N<1000이면 newton(오버헤드 회피),
        //       WebGPU 미지원이면 N≥1000이면 barnes-hut, 아니면 newton.
        const isWebGpu = (instance.scene?.getEngine() as { isWebGPU?: boolean })?.isWebGPU === true;
        const resolveEngine = (
          k: ReturnType<typeof useSimStore.getState>['physicsEngine'],
        ): 'kepler' | 'newton' | 'barnes-hut' | 'webgpu' => {
          if (k === 'kepler') return 'kepler';
          if (k === 'newton') return 'newton';
          if (k === 'barnes-hut') return 'barnes-hut';
          if (k === 'webgpu') {
            if (!isWebGpu) {
              useSimStore.getState().setEngineNotice({
                key: 'webgpu-fallback',
                message: 'WebGPU 미지원 — Barnes-Hut로 폴백.',
              });
              return 'barnes-hut';
            }
            return 'webgpu';
          }
          // auto
          if (isWebGpu && beltN >= 1000) return 'webgpu';
          if (beltN >= 1000) return 'barnes-hut';
          return 'newton';
        };
        // P5-A #178 / P6-C #191 / P7-E #210 — ?gr URL 옵트인.
        // `parseGrMode` 로 분리 (parseIntegratorKind 선례) — 대소문자 무시, 별칭 동일.
        const grParam = new URLSearchParams(window.location.search).get('gr');
        const grMode = parseGrMode(grParam);
        // P7-B #207 — ?integrator=yoshida4 / velocity-verlet(verlet 별칭) 파싱.
        // 실험적 옵트인 — 기본값 VV 유지, 디버그/검증 목적의 URL 파라미터.
        const integratorParam = new URLSearchParams(window.location.search).get('integrator');
        const integrator = parseIntegratorKind(integratorParam);
        // HUD 배지 + browser-verify 스크립트용 전역 노출.
        Object.defineProperty(window, '__simIntegrator', {
          configurable: true,
          value: integrator,
          writable: false,
        });
        useSimStore.getState().setIntegrator(integrator);
        // P9 #254 PR-3 — ?mass=jupiter×N URL 옵트인 (D7 Osculating 동적 검증용).
        //   형식: `?mass=jupiter×2` / `?mass=jupiter*1.5` / `?mass=jupiter=0.5` (× * = 모두 허용)
        //   효과: Jupiter 질량 배수 변경 → Galilean 위성 궤도반경 자연 감소/증가 관찰
        //   (Osculating 1Hz polling 이 변화 반영 — SatelliteInfoPanel 의 `a` 값 동적 갱신).
        //   ADR `docs/decisions/20260420-p9-galilean-laplace-rings.md` §R2, §재검토 조건 #7.
        const massParam = new URLSearchParams(window.location.search).get('mass');
        if (massParam) {
          // jupiter×N / jupiter*N / jupiter=N — 세 구분자 모두 허용 (URL 인코딩 편의).
          const match = massParam.match(/^jupiter[×*=]([\d.]+)$/);
          if (match) {
            const multiplier = Number(match[1]);
            if (Number.isFinite(multiplier) && multiplier > 0) {
              useSimStore.getState().setMassMultiplier('jupiter', multiplier);
            }
          }
        }
        // P9 #254 PR-2.5 — ?ring=shader|fallback|placeholder URL 옵트인.
        //   shader (기본): `densityProfile[]` uniform + GLSL 선형 보간 (Halo/Main/Gossamer 구분)
        //   fallback: M1 InstancedMesh 입자 분포 (shader 실패 시 자동 전환 또는 수동 테스트)
        //   placeholder: PR-1 단색 disk (회귀 검증)
        const ringParam = new URLSearchParams(window.location.search).get('ring');
        const ringRenderMode: 'shader' | 'fallback' | 'placeholder' =
          ringParam === 'fallback' || ringParam === 'placeholder' ? ringParam : 'shader';
        // #675 — glow pixel marker 기본 ON + `?marker=off` 옵트아웃 (ADR 20260613-675 §축 1).
        const markerParam = new URLSearchParams(window.location.search).get('marker');
        const markerMode = parseMarkerMode(markerParam);
        // #675 — ?ratio= glow marker 모행성:위성 비율 (PM 확정 기본 2:1, 디버그용 — ADR §축 7).
        const ratioParam = new URLSearchParams(window.location.search).get('ratio');
        const glowMarkerRatio = parseGlowMarkerRatio(ratioParam);
        // #738 — 별 배경 기본 ON + `?stars=off` 옵트아웃 (ADR 20260624-738 §결정 7).
        const starsParam = new URLSearchParams(window.location.search).get('stars');
        const starsParamVisible = parseStarsVisible(starsParam);
        // #738 Amendment (PR #742) / #745 Amendment 2 — 소프트웨어 렌더 (swiftshader/llvmpipe/swrast)
        // 에서는 별 배경을 생성하지 않는다 (fill-rate graceful degradation). 전체화면 절차 fragment
        // shader 가 소프트웨어 렌더에서 fill-rate 치명타 (CI desktop ~13fps, baseline 49.9 대비 진짜
        // 회귀). #745 정정: Amendment 1 은 비활성 기준을 tier-c (WebGPU 미지원 데스크톱 전부 — 소프트웨어
        // + WebGL2 하드웨어 무구분) 로 잡아 하드웨어 가속 PC 에서도 별이 사라지는 과잉 비활성 회귀 →
        // 진짜 기준인 소프트웨어 렌더로 정정. renderer 추출: WebGL UNMASKED 1차/주 (CI swiftshader 확실
        // 감지 — fps 무회귀 핵심 제약) + WebGPU adapterInfo.description 보조 OR (빈 {} 라 신뢰 낮음).
        // 결정식 SSoT = resolveRendererString + resolveStarfieldVisible + detectSoftwareRenderer
        // (셋 다 순수 함수 + 단위 테스트 가드 — #1234 C3-B 에서 첫 항목이 추가됐다).
        // #1234 C3-B — 2순위는 `gpuCap`(대기 결과) 이 아니라 `gpuCapSnapshot`(그 시점 도착분)
        // 이다. 아직 안 왔으면 `null` 로 떨어지고, 그 결말은 #745 가 못박은 보수적 기본값
        // (= 별 표시 유지) 이다. 합성식이 순수 함수인 이유는 **이 분기가 CI 에서 도달하지
        // 않기 때문**이다 (swiftshader 는 1순위가 항상 값을 준다) — `resolve-renderer-string.ts`
        // §왜 순수 함수로 빼는가. `sceneRendererString` 은 late-arrival 판정용 기록.
        // #1435 — 1순위는 memo 의 `unmasked` (종전 `extractWebglRendererString()` 반환값과 같다).
        // `basic` (gl.RENDERER) 은 tier 판정 전용이라 여기서는 쓰지 않는다 — #745 게이트 입력 불변.
        const rendererString = resolveRendererString(
          getWebglRendererReadout().unmasked,
          gpuCapSnapshot,
        );
        sceneRendererString = rendererString;
        const isSoftwareRenderer = detectSoftwareRenderer(rendererString);
        // #1234 C2-H3 — `probeWebglRenderer()` 는 UNMASKED_RENDERER 를 읽으려고 **별도
        // WebGL 컨텍스트를 하나 더 만든다**. 엔진 컨텍스트 생성과 같은 자원을 쓰므로 이 구간을
        // 엔진 구간과 따로 재지 않으면 둘이 한 덩어리로 뭉친다.
        // #1435 — 판독은 memo 라 tier 체인 (WebGPU 미지원 시) 이 먼저 만들었으면 이 구간은 재사용만
        // 잰다. 그 경우 컨텍스트 생성 비용은 `web:gpu-capability` 뒤 tier 체인 쪽에 실린다.
        markPhase('web:renderer-detect');
        const starfieldVisible = resolveStarfieldVisible(starsParamVisible, !isSoftwareRenderer);
        // #756 — 절차적 행성 표면 셰이더 기본 ON + `?surface=off` 옵트아웃 (ADR 20260628-756 §결정 4).
        // starfield 와 달리 전체화면 fill 이 아닌 body 표면만 → tier-c 는 forceOverride:'low' 가
        // 자동 우회 (low variant = 단색, 고른 천체 제외 #1527. 별도 software 감지 불필요 — ADR §결정 3).
        const surfaceParam = new URLSearchParams(window.location.search).get('surface');
        const surfaceVisible = parseSurfaceVisible(surfaceParam);
        // #782 — 행성 self-rotation (자전) 기본 ON + `?rotate=off` 옵트아웃 (ADR 20260628-756 §A2.3 결정 7).
        // off 면 자전 정지 = 자전 도입 전 픽셀 100% 복귀 (snapshot 가드 격리). 자전각은 jd 순수 함수라
        // `?t=<jd>&speed=0` 로 결정적 재현 가능 (rotate=on 이어도 verify 는 프레임 독립 캡처).
        const rotateParam = new URLSearchParams(window.location.search).get('rotate');
        const rotateEnabled = parseRotateEnabled(rotateParam);
        // #1215 — 지구 구름 레이어 기본 ON + `?clouds=off` 옵트아웃 (ADR 20260628-756 §A10.9 결정 8).
        // core 유효 조건은 `clouds && surfaceDetail` — `?surface=off` 면 이 값과 무관하게 꺼진다.
        const cloudsParam = new URLSearchParams(window.location.search).get('clouds');
        const cloudsVisible = parseCloudsVisible(cloudsParam);
        // #1226 — 지구 야간 도시 불빛 기본 ON + `?nightlights=off` 옵트아웃 (ADR 20260628-756 §A11.6).
        // core 유효 조건은 `nightLights && surfaceDetail`. `?clouds=` 와 독립이다.
        const nightLightsVisible = parseNightLightsVisible(
          new URLSearchParams(window.location.search).get('nightlights'),
        );
        // #1293 — 3D 이름 라벨 기본 ON + `?labels=off` 옵트아웃. web 전용 (DOM 오버레이) 이라 core 옵션이 아니라
        // 아래 표시 토글 블록에서 store 에만 싣는다.
        const labelsVisible = parseLabelsVisible(
          new URLSearchParams(window.location.search).get('labels'),
        );
        // #1347 — 타임바 시간 이벤트 마커 기본 ON + `?events=off` 옵트아웃 (ADR 20261016-1347 결정 D7). web 전용 (타임바 DOM) 이라
        // 라벨과 같이 아래 표시 토글 블록에서 store 에만 싣는다. 사건 계산은 가용성 (`displayCapabilities`) 이 열린 뒤에만
        // 시작하므로 (`time-events.tsx` 의 `useTimeEventsGate` · `useTimeEvents`), 이 값이 먼저 store 에 들어가 `off` 로드에서는 계산이 0회다 (결정 D3).
        const eventsVisible = parseEventsVisible(
          new URLSearchParams(window.location.search).get('events'),
        );
        // #762 — 천체 압축 곡선 지수 p (default 0.5 sqrt). `?bodyScaleP=0.55` 로 D-T2 실시간 튜닝.
        // URL 부재 시 default p 의 getBodyScale 콜백 그대로 (모듈 로드 시 1회 산출된 BODY_SCALE).
        // ADR 20260629-762 §5 결정 2.7.
        const bodyScalePParam = new URLSearchParams(window.location.search).get('bodyScaleP');
        const bodyScaleP = parseBodyScaleP(bodyScalePParam);
        const bodyScaleFn =
          bodyScaleP === DEFAULT_BODY_SCALE_P ? getBodyScale : getBodyScaleForP(bodyScaleP);
        // browser-verify / dev overlay 에서 별 가시성 + software 감지 결과 확인용 전역 노출.
        // CI(software) 에서 __starfieldVisible=false / 하드웨어에서 true assertion (fps 회귀 전 조기 검출).
        Object.defineProperty(window, '__starfieldVisible', {
          configurable: true,
          value: starfieldVisible,
          writable: false,
        });
        Object.defineProperty(window, '__isSoftwareRenderer', {
          configurable: true,
          value: isSoftwareRenderer,
          writable: false,
        });
        // #1234 C2-H3 — 카메라 셋업 + free-fly 배선 + URL 파라미터 파싱까지의 동기 구간.
        markPhase('web:scene-preamble');
        const solar = sceneApi.createSolarSystemScene(instance.scene, {
          // #1234 C2-H3 — 장면 구축 내부 세분 (scene:* 마크). prod no-op.
          onBootPhase: markPhase,
          physicsEngine: resolveEngine(useSimStore.getState().physicsEngine),
          // #1469 — 지금 시각 (`?t=` 가 이미 반영된 값) 으로 만든다. 생략하면 J2000 으로 만들어진 뒤 옮겨지는데, N-body
          // 엔진은 그 사이 수십 년을 한 번에 적분한다.
          initialJulianDate: instance.time.julianDate,
          asteroidBeltN: beltN,
          asteroidNbody,
          // #1319 PR3 — 로드 시 생성. 소프트웨어 렌더 게이트는 여기서 (결정 3 — core 는 렌더러를 모른다). 꺼진 채
          // 로드한 것은 표시 패널이 처음 켤 때 지연 생성한다. 기본 ON 은 파서 기본값이 결정 (core 옵션 기본값 false).
          asteroidBelt: resolveBeltAtLoad(beltMode.visible, beltMode.forced, !isSoftwareRenderer),
          kuiperBelt: resolveBeltAtLoad(kuiperParamVisible, beltMode.forced, !isSoftwareRenderer),
          // #1329 — 혜성 꼬리 · 코마. 소프트웨어 렌더 게이트는 여기서 (결정 4 — core 는 렌더러를 모른다).
          cometTails: resolveCometTailsAtLoad(
            cometTailsMode.visible,
            cometTailsMode.forced,
            !isSoftwareRenderer,
          ),
          // #1335 — 태양 코로나. 소프트웨어 렌더 게이트는 여기서 (결정 5 — core 는 렌더러를 모른다).
          sunCorona: resolveCoronaAtLoad(
            coronaMode.visible,
            coronaMode.forced,
            !isSoftwareRenderer,
          ),
          // #1412 — 태양 흑점. 소프트웨어 렌더 게이트는 여기서 (결정 5 · Q9 — core 는 렌더러를 모른다).
          sunspots: resolveSunspotsAtLoad(sunspotsParamVisible, !isSoftwareRenderer),
          // #1428 — 태양 플레어 · 홍염. 소프트웨어 렌더 게이트는 여기서 (결정 5 · Q7 — core 는 렌더러를 모른다).
          flares: resolveFlaresAtLoad(flaresParamVisible, !isSoftwareRenderer),
          grMode,
          integrator,
          ringRenderMode,
          // R1 #329 — body 별 시각 과장 배수 주입 (DI).
          // #762 — sqrt 압축 곡선 단조성 회복. default p=0.5 = getBodyScale, `?bodyScaleP=` 시 factory.
          // ADR `docs/decisions/20260425-r1-sun-visualization.md` §결정 3 + `20260629-762` §5 결정 2.
          bodyScale: bodyScaleFn,
          // #444 — tier transition 윈도우 사용자 입력 시도 카운트. SimulationCore.metrics 누적.
          // DevTools: `__simCore.metrics.tierTransitionInputDrops`. G8b 격상 결정 데이터.
          onTierTransitionInputAttempts: (count) => {
            instance.metrics.tierTransitionInputDrops += count;
          },
          // #675 — glow pixel marker. 기본 ON 은 parseMarkerMode 기본값 ('glow') 이 결정 —
          // core 옵션 기본값은 false 유지 (ADR 20260613-675 §축 1 레이어 분리).
          glowMarker: markerMode === 'glow',
          // #675 — 모행성:위성 marker 비율 (glowMarker=false 면 scene 이 무시).
          glowMarkerSatelliteRatio: glowMarkerRatio,
          // #738 — 별 배경 + 은하수. 기본 ON 은 parseStarsVisible 기본값 (true) 이 결정 —
          // core 옵션 기본값은 false 유지 (ADR 20260624-738 §결정 7 레이어 분리).
          starfield: starfieldVisible,
          // #1373 — 실측 별 카탈로그 (`public/data/stars/star-catalog.bin`). 별 구가 만들어질 때만 받는다 —
          // 소프트웨어 렌더는 `starfieldVisible` 이 false 라 fetch 0 (ADR 20261018-1373 결정 R5).
          starCatalogBaseUrl: '/data/stars/',
          // #756 — 절차적 행성 표면. 기본 ON 은 parseSurfaceVisible 기본값 (true) 이 결정 —
          // core 옵션 기본값은 false 유지 (ADR 20260628-756 §결정 4 레이어 분리).
          surfaceDetail: surfaceVisible,
          // #1119 — 지구 대륙 마스크 에셋 base URL. core 기본값은 undefined (마스크 비활성) 유지 —
          // 정적 서빙 경로를 아는 것은 web 레이어의 책임이다 (ADR 20260628-756 §A4.3 결정 6).
          surfaceMaskBaseUrl: '/textures/',
          // #782 — 행성 self-rotation. 기본 ON 은 parseRotateEnabled 기본값 (true) 이 결정 —
          // core 옵션 기본값은 false 유지 (ADR §A2.3 결정 7 레이어 분리, surfaceDetail 동형).
          selfRotation: rotateEnabled,
          // #1215 — 지구 구름. 기본 ON 은 parseCloudsVisible 기본값 (true) 이 결정 — core 옵션 기본값은
          // false 유지 (surfaceDetail / selfRotation 동형 레이어 분리).
          clouds: cloudsVisible,
          // #1226 — 지구 야간 도시 불빛. 기본 ON 은 parseNightLightsVisible 기본값 (true) 이 결정 — core
          // 옵션 기본값은 false 유지 (clouds 동형 레이어 분리).
          nightLights: nightLightsVisible,
        });

        // #400 ADR 20260512-au-slider-semantics — ScaleControl 양방향 sync 용 camera + tier getter 노출.
        // SimCommandProvider 에 전달 → ScaleControl 이 `useSimCameraTier` 로 구독.
        // camera 는 setupArcRotateCamera 의 instance, getActiveTier 는 solar.getTier 직접 전달.
        // #847 — getBodyState 도 함께 전달 → use-osculating-sync 가 `useSimBodyState` 로 구독.
        // prod 에서도 유효한 정식 데이터 경로 (dev 전용 `__solarScene` 전역과 무관).
        if (!cancelled) {
          setCameraTierApi({
            camera,
            getActiveTier: solar.getTier,
            // #1466 — 슬라이더 범위. 선택 천체 (미선택 개요는 태양) 가 화면을 채우는 거리부터 태양계 전체까지.
            getCameraDistanceRange: () => {
              const metersPerUnit = 1 / sceneApi.renderScaleForTier(solar.getTier());
              const toAU = (unit: number) => (unit * metersPerUnit) / AU;
              const mesh = freeFlyActive
                ? undefined
                : solar.meshes.get(useSimStore.getState().selectedBodyId ?? SUN_BODY_ID);
              return resolveDistanceRange(
                mesh ? toAU(sceneApi.resolveMeshVisualRadius(mesh)) : null,
                toAU(camera.upperRadiusLimit ?? Number.POSITIVE_INFINITY),
              );
            },
            getBodyState: solar.getBodyState,
            getBodyScreenInfo: solar.getBodyScreenInfo,
            getConstellationScreenInfo: solar.getConstellationScreenInfo,
            whatIf: {
              setExperiment: (request, clockJd) => {
                // 화면 전체가 내려갈 때는 장면이 먼저 정리된 뒤 샌드박스의 퇴장 처리가 온다.
                if (instance.disposed) return;
                solar.setWhatIfExperiment(request, clockJd);
                instance.time.setMaxTickSeconds(request ? WHAT_IF_MAX_TICK_SECONDS : Infinity);
              },
              orbitOf: solar.getWhatIfOrbit,
              elapsedDays: solar.getWhatIfElapsedDays,
              isViewResetting: () => controller.isResetting,
              throw: solar.whatIfThrow,
              canvas,
              // Babylon 의 마우스 · 터치 회전과 같은 식 (관성 포함) 이다.
              rotateView: (dx, dy) => {
                camera.inertialAlphaOffset -= dx / camera.angularSensibilityX;
                camera.inertialBetaOffset -= dy / camera.angularSensibilityY;
              },
              holdView: () => {
                camera.inertialAlphaOffset = 0;
                camera.inertialBetaOffset = 0;
                camera.inertialRadiusOffset = 0;
              },
            },
          });
        }

        // P5-C #179 — shader별 GPU ms 노출 (bench 폴링용). solar 생성 후 등록.
        if (gpuTimerParam === '1') {
          Object.defineProperty(window, '__gpuShaderTimings', {
            configurable: true,
            get: () => solar.readShaderTimings(),
          });
        }

        // P10-C-2 #278 — dev 빌드에서 scene handles 노출 (E2E scale 검증 목적).
        // #847 주석 계약 — 이 전역은 verify 스크립트(browser-verify*.mjs 등) 전용 계약이다.
        // NODE_ENV 게이트로 prod 번들에서 제거되므로 **앱 코드가 소비하면 prod 에서 조용히
        // 퇴행**한다 (use-osculating-sync 가 그랬던 회귀 — #847). 앱 코드는 SimCommandProvider
        // context (getBodyState 등) 경유로만 scene handle 에 접근할 것.
        if (process.env.NODE_ENV !== 'production') {
          Object.defineProperty(window, '__solarScene', {
            configurable: true,
            value: solar,
            writable: false,
          });
          // #1234 C2-H3 — `bootstrapScene` 의 핸들 대기가 풀리는 바로 그 시점.
          // 이 마크가 없으면 부팅이 여기까지 온 것이고, 있으면 20 s 는 다른 데서 샜다.
          markPhase('web:solar-scene-exposed');
          // 장면 생성 **이후** 첫 프레임. 셰이더 컴파일·텍스처 업로드가 여기서 처음 강제된다
          // (`__solarScene` 노출 이후라 핸들 대기에는 포함되지 않는 구간 — 그래도 남겨 두면
          // 「부팅은 빨랐는데 첫 그림이 늦다」를 같은 축에서 읽는다). 관측만 하는 addOnce 라
          // 렌더 결과에는 관여하지 않는다.
          instance.scene?.onAfterRenderObservable.addOnce(() => {
            markPhase('web:first-frame-after-scene');
          });
        }

        // P5-D #180 — ?bh=1 옵트인 시 중력렌즈 PostProcess + 블랙홀 메쉬 추가.
        // (#405 — `?bh=2` accretion disk 경로는 v3 reset 후 적용 대상 없어 폐기.
        //  BlackHoleDiskPanel + store.blackHoleDisk + createBlackHoleRendering 호출 함께 제거.)
        const bhParam = new URLSearchParams(window.location.search).get('bh');
        if (bhParam === '1' && instance.scene) {
          const lensing = sceneApi.createGravitationalLensing(instance.scene, camera, {
            position: [3, 0, 0],
            lensStrength: 3,
            visualRadius: 0.3,
          });
          const bhx = Number(new URLSearchParams(window.location.search).get('bhx')) || 3;
          const bhy = Number(new URLSearchParams(window.location.search).get('bhy')) || 0;
          const bhz = Number(new URLSearchParams(window.location.search).get('bhz')) || 0;
          lensing.setPosition(bhx, bhy, bhz);
        }

        // #1308 — 시간 위상 등록. `on('timeChanged')` 가 아니라 `bindTimePhase` 인 이유: 이 자리
        // (`start()` resolve 뒤) 에 오기 전에 부팅의 `timeChanged` 는 이미 전부 발화했다 (URL `?t=`
        // 의 jump + `start()` 말미 초기 알림). 일시정지 부팅 (`?speed=0`) 은 이후 `tick` 이 발화하지
        // 않으므로 단순 구독이면 장면이 생성 시각에 머문다. `bindTimePhase` 는 등록
        // 시점의 현재 시각으로 1회 즉시 동기한다 (simulation-core JSDoc).
        instance.bindTimePhase((julianDate) => solar.updateAt(julianDate));

        // #1205 — 프레임 위상 등록. 위 시간 위상 (`bindTimePhase`) 과 **같은 effect** 에 두는 것이
        // 계약이다: 두 위상의 등록/해제 수명이 대칭이어야 한다 (해제는 이 effect 의 return 에서
        // `setFramePassHandler(null)`).
        //
        // `updateAt` 은 일시정지 (`!running || scale === 0`) 에서 등록 시 1회 외에는 돌지 않는데 그 안에
        // 카메라 종속 갱신 (LOD 판정) 이 섞여 있었다 — 그래서 정지 중에는 줌/포커스를 바꿔도
        // LOD 가 얼어붙었다. 프레임 위상은 렌더 루프가 매 프레임 1회 구동하므로 정지에서도 돈다.
        // ADR `docs/decisions/20260907-1205-frame-phase-vs-time-phase.md`.
        instance.setFramePassHandler(() => solar.runFramePass());

        // #713 — canvas 클릭/터치 → body 선택 (raycast picking).
        // ADR `docs/decisions/20260620-713-click-body-select.md` §3 핵심 데이터 흐름.
        //
        // web 레이어 책임: POINTERDOWN/UP observable 등록 + 드래그/멀티터치/click-through 가드.
        // "engine px → bodyId 역변환" 은 core 순수 헬퍼 resolvePickedBodyId 에 위임 (단위 테스트 가능).
        // 선택은 기존 진입점 instance.command({type:'focusOn'}) 재사용 — isRPhaseFocusable 가드 +
        // bodySelected emit → core-adapter setSelectedBody → syncFocusToScene (카메라/tier/free-fly
        // 해제) 전부 자동. 따라서 simulation-core / sim-store / core-adapter 변경 0 라인 (Concrete Prediction).
        const pointerScene = instance.scene;
        if (pointerScene) {
          // pointerdown 좌표 + pointerId 기록 (드래그 판정 기준). engine px (scene.pointerX/Y) 사용 —
          // #623 adaptToDeviceRatio:true 정합 (CSS px 금지). cross-validate 보강 (4).
          let downX = 0;
          let downY = 0;
          let downPointerId: number | null = null;
          // 멀티터치 가드 — 활성 포인터 집합. size===1 일 때만 클릭 연산 (핀치줌/2-finger 회전 중
          // 한 손가락 먼저 떼며 발생하는 POINTERUP 오선택 방지). cross-validate 보강 (1).
          const activePointers = new Set<number>();

          // #719 — 겹침 cycle 상태 (web 클로저 로컬, core stateless 유지 — ADR §결정 2).
          //   lastClickX/Y      : 직전 클릭 engine px 좌표 ("같은 위치" 판정 기준).
          //   lastSelectedBodyId: 직전 선택 bodyId (cycle 다음 앵커 — ADR §결정 4 직전 id +1 wrap).
          // downX/activePointers 가 이미 사는 클로저와 동형. instance.start().then() 내부 1회 등록이라
          // 세션 동안 생존 (agy ① — #713 activePointers 클로저 패턴 답습, useRef 전환 불요).
          let lastClickX: number | null = null;
          let lastClickY: number | null = null;
          let lastSelectedBodyId: string | null = null;

          // click-through 가드 — pointer 이벤트가 canvas 직접 발생인지 (UI 오버레이 위 클릭이 배경
          // 천체로 전파돼 오선택되지 않게). Babylon onPointerObservable 의 event.target 이 canvas 인지 확인.
          // cross-validate 보강 (2) — DoD-4 (UI 오버레이 위 클릭 no-op) 직결.
          const isCanvasEvent = (evt: { target?: EventTarget | null } | undefined): boolean => {
            const canvasEl = pointerScene.getEngine().getRenderingCanvas();
            return !evt?.target || evt.target === canvasEl;
          };

          instance.scene.onPointerObservable.add((pointerInfo) => {
            const evt = pointerInfo.event as PointerEvent;
            const pointerId = typeof evt?.pointerId === 'number' ? evt.pointerId : 0;
            // 터치/마우스 구분 — 드래그 임계 분리 (터치 jitter). cross-validate 보강 (3).
            const isTouch = evt?.pointerType === 'touch';
            const dragThreshold = isTouch
              ? sceneApi.CLICK_DRAG_THRESHOLD_PX_TOUCH
              : sceneApi.CLICK_DRAG_THRESHOLD_PX;

            if (pointerInfo.type === PointerEventTypes.POINTERDOWN) {
              activePointers.add(pointerId);
              downPointerId = pointerId;
              downX = pointerScene.pointerX;
              downY = pointerScene.pointerY;
              return;
            }

            if (pointerInfo.type === PointerEventTypes.POINTERUP) {
              const wasSinglePointer = activePointers.size === 1;
              activePointers.delete(pointerId);

              // 멀티터치 / 다른 pointer up / canvas 외부 이벤트 → no-op (콘솔 오류 0).
              if (!wasSinglePointer || pointerId !== downPointerId) return;
              if (!isCanvasEvent(evt)) return;
              // #1501 — 샌드박스는 전체 보기에서만 실험한다. 천체를 고르지 않는다.
              if (useSimStore.getState().mode === 'sandbox') return;

              const upX = pointerScene.pointerX;
              const upY = pointerScene.pointerY;
              const moved = Math.hypot(upX - downX, upY - downY);
              // 드래그 (카메라 회전/패닝) → no-op.
              if (moved > dragThreshold) return;

              const activeCam = pointerScene.activeCamera;
              if (!activeCam) return;

              // #719 — 겹침 cycle (ADR §3 핵심 데이터 흐름).
              //   1. ray hit 후보 리스트(깊이순 dedup)를 multiPick 으로 얻는다.
              //   2. hit ≥ 1: 직전 클릭과 같은 위치(≤ PICK_CYCLE_SAME_POS_PX)면 직전 선택 bodyId 를
              //      앵커로 다음(뒤) body 로 wrap, 다른 위치면 최전면(cands[0]) 으로 리셋.
              //   3. hit 0: 화면거리 fallback 단일 선택(resolvePickedBodyId 2차 경로) — cycle 없음.
              //      (작은 marker 겹침 cycle 은 비-범위 — ADR §결정 5.)
              const cands = sceneApi.resolvePickedBodyIds(pointerScene, activeCam, upX, upY, {
                isFocusable: isRPhaseFocusable,
              });

              let bodyId: string | null;
              if (cands.length >= 1) {
                // 같은 위치 판정 — 직전 클릭 좌표와 engine px 거리 ≤ 임계 (ADR §결정 3).
                const samePos =
                  lastClickX !== null &&
                  lastClickY !== null &&
                  Math.hypot(upX - lastClickX, upY - lastClickY) <= sceneApi.PICK_CYCLE_SAME_POS_PX;
                // 같은 위치 + 직전 id 가 현재 후보에 있으면 다음(뒤)으로 wrap, 아니면 최전면 (ADR §결정 4).
                // 겹침 없음(len 1)이면 (idx+1)%1=0 으로 같은 body 유지 → #713 단일 클릭 동작 동일.
                if (samePos && lastSelectedBodyId !== null) {
                  const idx = cands.indexOf(lastSelectedBodyId);
                  // 인덱스 접근은 항상 유효 범위(idx∈[0,len), wrap %len) — noUncheckedIndexedAccess
                  // 대비 ?? null 좁힘 (실제 undefined 불가, len≥1 보장).
                  bodyId =
                    idx !== -1 ? (cands[(idx + 1) % cands.length] ?? null) : (cands[0] ?? null);
                } else {
                  bodyId = cands[0] ?? null;
                }
                // cycle 상태 갱신 — 다음 클릭의 같은 위치 판정 + 앵커 기준.
                lastClickX = upX;
                lastClickY = upY;
                lastSelectedBodyId = bodyId;
              } else {
                // ray hit 0 → 화면거리 fallback 단일 (marker 직격 miss 흡수). cycle 후보 아님 —
                // fallback bodyId 는 lastSelectedBodyId 앵커에서 제외해 marker 연타 순환 방지 (ADR §결정 5).
                bodyId = sceneApi.resolvePickedBodyId(pointerScene, activeCam, upX, upY, {
                  isFocusable: isRPhaseFocusable,
                });
                // fallback 선택 시 cycle 앵커 리셋 (다음 ray hit 클릭이 최전면부터 시작).
                lastClickX = upX;
                lastClickY = upY;
                lastSelectedBodyId = null;
              }

              // 빈 우주 / 비-allowlist → no-op (setSelectedBody(null) 호출 금지 — reset 아님).
              if (!bodyId) return;
              // 기존 진입점 재사용 — isRPhaseFocusable 가드(이중 방어) + store sync 자동.
              instance.command({ type: 'focusOn', bodyId });
            }
          });
        }

        // P11-B #289 — `setLodOverride` command → scene 에 전달. URL `?lod=` 초기 1회 호출 경로.
        // UrlSync 가 mount 시 `sendCommand({ type: 'setLodOverride', level })` 호출 → 여기로 라우팅.
        //
        // [타이밍 주의] UrlSync 의 mount useEffect 는 `setCore(instance)` 직후 실행되지만 scene 초기화
        // (`instance.start().then(...)`) 는 비동기라 handler 가 아직 null. 이 경우 command 가 no-op 되어
        // override 유실. 방어 장치로 handler 등록 시점에 **URL 을 직접 재파싱** 하여 즉시 override 적용
        // (UrlSync 호출이 이미 지나갔어도 최신 URL 상태 복원). 두 경로 동시 적용해도 idempotent.
        //
        // #680 — tier-c 강제 LOD 보존 (race 제3 윈도우 fix). UrlSync 는 `?lod=` 미지정 시
        // `setLodOverride('auto')` 를 **무조건** 발행한다 (url-sync.tsx 의 `?lod=` 미지정 기본
        // 발행 분기 — #845 라인 앵커화). 이 'auto' command 가
        // handler 등록 **후** 도착하면 (저속/headless 의 비결정적 mount 타이밍) tier-c 강제 'low' 를
        // 'auto' 로 덮어써 sun high + mid sphere 렌더 → fps-baseline-guard FAIL.
        //   #677 Amendment 2 는 detectGpuCapability().then 의 command 직접 발행만 보강했으나,
        //   그 후 도착하는 UrlSync 'auto' 를 막지 못했다 (run 27456421530 mobile override='auto'
        //   잔존 — 진단 trace: setLodOverride('low')@1059ms → setLodOverride('auto')@1272ms).
        // 처치: handler 가 매 진입마다 **현 URL + tier-c 강제 플래그를 재참조**해 미지정 기본
        // ('auto') 를 강제값으로 치환한다 (재판정마다 결정론 정착). 사용자 명시 `?lod=` 는
        // 그대로 통과 (디버그 경로 보존 — URL 우선 원칙). 강제 플래그가 늦게 박제돼도 (Chain A
        // 지연) 후속 어떤 setLodOverride 진입에서든 강제값 복원 → 순서 무관 idempotent.
        const applyLodWithTierForce = (level: 'high' | 'mid' | 'low' | 'auto') => {
          const lodParam = new URLSearchParams(window.location.search).get('lod');
          const hasLodUrl = lodParam !== null && lodParam !== '';
          // #845 — 인라인 캐스팅 제거 (`types/global.d.ts` Window 전역 타입 SSoT).
          const tierForced = window.__gpuTierForceLod;
          // 사용자 명시 URL 우선. 미지정('auto' 기본) + tier-c 강제면 강제값으로 치환.
          if (!hasLodUrl && tierForced && (level === 'auto' || level === tierForced)) {
            // #1527 — 고른 천체만 점에서 뺀다. 하드웨어 렌더러로 확인될 때만 실제 표면을 쓴다.
            const rendererIsSoftware = resolveTierRendererIsSoftware(getWebglRendererReadout());
            solar.setLodOverride(tierForced, rendererIsSoftware === false ? 'surface' : 'plain');
            return;
          }
          solar.setLodOverride(level);
        };
        instance.setLodOverrideHandler(applyLodWithTierForce);
        {
          // P11-C #290 — URL `?lod=` 가 없고 GPU tier-c 가 LOD low 강제를 예약했으면 그걸 적용.
          //   URL 우선 원칙: `?lod=` 가 있으면 사용자 디버그 경로를 차단하지 않는다.
          // #680 — handler 와 동일 식 (applyLodWithTierForce) 사용 → 강제 보존 로직 SSoT 단일.
          const parsed = parseLodLevel(new URLSearchParams(window.location.search).get('lod'));
          applyLodWithTierForce(parsed);
        }

        // #688 — 궤도선 가시성 핸들러 + URL `?orbits=off` 초기값. setLodOverride wiring 패턴 답습.
        //   handler: UI 토글 버튼 / URL 초기 command → scene.setOrbitLinesVisible (satellite 일반화 #627).
        instance.setOrbitLinesVisibleHandler((visible) => solar.setOrbitLinesVisible(visible));
        {
          // 초기값: `?orbits=off` → 숨김 / 미지정·`?orbits=on` → 표시 (기본 ON, 현행 보존).
          const orbitsVisible = parseOrbitsVisible(
            new URLSearchParams(window.location.search).get('orbits'),
          );
          solar.setOrbitLinesVisible(orbitsVisible);
          // 버튼 표시 SSoT 동기화 (토글 버튼이 store 를 구독). 무조건 발행 — store 기본 true 와
          // 같으면 idempotent no-op, `?orbits=off` 면 false 반영 (reviewer 권고: 주석-구현 정합).
          useSimStore.getState().setOrbitLinesVisible(orbitsVisible);
        }

        // #1265 — 표시 패널 런타임 토글 3종 (별 · 구름 · 불빛). 궤도선 블록과 같은 wiring (ADR 20260927-1265 결정 5).
        //   store 초기값은 위에서 **이미 파싱한 지역 변수**로 set 한다 — `new URLSearchParams` 신규 호출 0 (#850).
        //   URL 은 여기서 쓰지 않는다 (사용자 토글 이벤트에서만 — `use-display-toggle.ts`).
        //   소프트웨어 렌더 차단은 core 가 아니라 web 이 한다 (core 는 렌더러를 모른다) — 그래서 가용성
        //   (`starfield: !isSoftwareRenderer`) 을 store 에 싣고, `toggle()` 이 그 값으로 명령 발행을 막는다.
        instance.setStarfieldVisibleHandler((visible) => solar.setStarfieldVisible(visible));
        instance.setCloudsVisibleHandler((visible) => solar.setCloudsVisible(visible));
        instance.setNightLightsVisibleHandler((visible) => solar.setNightLightsVisible(visible));
        // #1319 PR3 — 소행성대 · 카이퍼 (같은 wiring). 가용성 `belt` = 소프트웨어 렌더가 아니거나 `?belt=N` 강제.
        instance.setAsteroidBeltVisibleHandler((visible) => solar.setAsteroidBeltVisible(visible));
        instance.setKuiperBeltVisibleHandler((visible) => solar.setKuiperBeltVisible(visible));
        // #1329 PR2 — 혜성 꼬리 (같은 wiring). 가용성 `cometTails` = 소프트웨어 렌더가 아니거나 `?comettails=force`.
        instance.setCometTailsVisibleHandler((visible) => solar.setCometTailsVisible(visible));
        // #1335 PR2 — 태양 코로나 (같은 wiring). 가용성 `corona` = 소프트웨어 렌더가 아니거나 `?corona=force`.
        instance.setSunCoronaVisibleHandler((visible) => solar.setSunCoronaVisible(visible));
        // #1412 PR2 — 태양 흑점 (같은 wiring). 가용성 = `sunspots` (소프트웨어 렌더가 아님) ∧ `surfaceDetail` (결정 5).
        instance.setSunspotsVisibleHandler((visible) => solar.setSunspotsVisible(visible));
        // #1428 PR3 — 태양 플레어 · 홍염 (같은 wiring). 가용성 `flares` = 소프트웨어 렌더가 아님 (결정 5 · Q7 — `force` 없음).
        // scene 의 `setFlaresVisible` 은 렌더러를 묻지 않으므로 소프트웨어 렌더 차단은 아래 가용성 `flares` 가 한다.
        instance.setFlaresVisibleHandler((visible) => solar.setFlaresVisible(visible));
        // #1341 PR1 — 궤적 trail (같은 wiring). 가용성 `trails` = 활성 물리 엔진이 Kepler (결정 T8 — 렌더러 게이트 없음).
        instance.setTrailsVisibleHandler((visible) => solar.setTrailsVisible(visible));
        // #1373 PR2 — 별자리 (같은 wiring). 가용성 = 별 배경과 같은 `starfield` (결정 R5 — 소프트웨어 렌더면 명령이 막힌다).
        instance.setConstellationsVisibleHandler((visible) =>
          solar.setConstellationsVisible(visible),
        );
        // #1341 PR2 — 거리 자 선 (결정 R2). 명령은 아래 store 구독 (기준점 · 선택 변경) 과 마운트 직후 1회가 보낸다.
        instance.setRulerHandler((anchorId, targetId) => solar.setRuler(anchorId, targetId));
        // 결정 T5 — 방향 = 배속 부호 (0 = 일시정지는 scene 이 직전 부호 유지). 초기값은 store, 이후는 아래 store 구독
        // (core 의 `timeScaleChanged` 를 core-adapter 가 store 로 옮긴 값). 의도보다 먼저 넘겨 첫 동기가 올바른 방향이게 한다.
        solar.setTrailDirection(useSimStore.getState().timeScale);
        solar.setTrailsVisible(trailsParamVisible);
        // #1373 PR2 결정 R5 — 소프트웨어 렌더면 의도와 무관하게 켜지 않는다 (fetch 0). 꺼진 의도는 명령 자체를 보내지 않는다 —
        // URL 없는 로드는 별자리 경로를 전혀 밟지 않는다 (DoD D5 바이트 동일).
        if (constellationsParamVisible && !isSoftwareRenderer) solar.setConstellationsVisible(true);
        {
          const store = useSimStore.getState();
          store.setStarsVisible(starsParamVisible);
          store.setCloudsVisible(cloudsVisible);
          store.setNightLightsVisible(nightLightsVisible);
          store.setLabelsVisible(labelsVisible);
          store.setEventsVisible(eventsVisible);
          store.setBeltVisible(beltMode.visible);
          store.setKuiperVisible(kuiperParamVisible);
          store.setCometTailsVisible(cometTailsMode.visible);
          store.setCoronaVisible(coronaMode.visible);
          store.setSunspotsVisible(sunspotsParamVisible);
          store.setFlaresVisible(flaresParamVisible);
          store.setTrailsVisible(trailsParamVisible);
          store.setConstellationsVisible(constellationsParamVisible);
          // 핸들러 등록 **뒤에** 가용성을 연다 — 그 전 토글은 command 가 no-op 으로 사라진다.
          store.setDisplayCapabilities({
            starfield: !isSoftwareRenderer,
            surfaceDetail: surfaceVisible,
            belt: !isSoftwareRenderer || beltMode.forced,
            cometTails: !isSoftwareRenderer || cometTailsMode.forced,
            corona: !isSoftwareRenderer || coronaMode.forced,
            sunspots: !isSoftwareRenderer,
            flares: !isSoftwareRenderer,
            trails: solar.getPhysicsEngine() === 'kepler',
          });
        }

        // R1 #334+#335 — store-scene 동기화 단일 경로 helper.
        //
        // ADR `20260425-r1-store-scene-sync-unification.md` §결정 4.
        // 마운트 직후 1회 sync 와 subscribe 분기가 동일 식 사용 → DRY (`syncFocusToScene` 1곳 수정으로
        // 두 진입점 일관 변경). 신규 진입점 추가 시 (예: 모바일 swipe gesture) 도 본 helper 재사용.
        //
        // 의도:
        //  - id !== null  → solar.setFocusOrigin(id) + controller.focusOn(mesh) (mesh 존재 시)
        //  - id === null  → solar.clearFocus() + controller.reset(35)
        //                   ("focus 해제 = 카메라 reset" 박제 — ADR §결정 3).
        // #1360 PR2 결정 C3 — 포커스 시점 요청 (store `focusViewRequest`) 소비. 대상이 이번 포커스 body 면 그 시점 방향
        // (대상 → 카메라 world) 을, 아니면 요청을 버리고 햇빛 구도 (#1459) 를 돌려준다 — 어느 쪽이든 비운다 (다음 무관한 포커스에
        // 새지 않게).
        // `facing-parent` = 모체 메시 쪽 (월식 — 달의 지구 쪽 반구, #1360 PR3 일식 — 지구의 태양 쪽 반구). 지구 → 달 방향은
        // 위성 배율과 무관하게 물리 방향 그대로라 (배율은 반경 방향 스칼라) 메시 위치의 차로 충분하다 (지구 → 태양은 배율 없음).
        // 요청 소비 (store) 는 여기서, 방향 · 위 방향 계산은 순수 함수 `resolveEntryView` 에서 한다 (단위 테스트 대상).
        const bodiesById = indexBodies(ephemerisApi.getSolarSystem().bodies);
        const focusViewScene: EntryViewScene = {
          positionOf: (id) => {
            const mesh = solar.meshes.get(id);
            if (!mesh) return null;
            mesh.computeWorldMatrix(true);
            return mesh.getAbsolutePosition();
          },
          parentIdOf: (id) => solar.getBodyParentId(id) ?? null,
          ringNormalOf: solar.getRingNormal,
          visualRadiusOf: (id) => {
            const mesh = solar.meshes.get(id);
            return mesh ? sceneApi.resolveMeshVisualRadius(mesh) : 0;
          },
          // 시각은 UTC 그대로 쓴다 — 역학시와의 차 (약 70 초) 는 궤도면을 고르는 데 의미가 없다.
          toParentOverOrbit: (id, toParentNow) => {
            const body = bodiesById.get(id);
            const parent = body?.parentId ? bodiesById.get(body.parentId) : undefined;
            return toParentOverOrbit(body, parent, instance.time.julianDate, toParentNow);
          },
        };
        // #1483 — 개요 시점. 부를 때마다 지금 지구 위치 · 화면 비율로 다시 정한다.
        const currentOverviewView = () => {
          const aspect = canvas.clientWidth / canvas.clientHeight;
          const view = resolveOverviewView(focusViewScene, aspect, camera.fov);
          if (!view || useSimStore.getState().mode !== 'sandbox') return view;
          // #1501 — 샌드박스는 실험 중인 천체까지 담는 거리로 돌아간다 (이어서 `use-sandbox-controller.ts` 가 따라간다).
          const distanceAu = currentSandboxDistanceAu(solar.getWhatIfOrbit, aspect, camera.fov);
          return { ...view, distance: auToSceneUnit(distanceAu, 'solar') };
        };
        // 첫 프레임부터 개요 시점이다 — 아래 초기 sync 의 복귀 전환이 화면을 돌리지 않는다.
        const initialView = currentOverviewView();
        if (initialView) controller.snapTo(initialView, initialView.distance);
        const consumeFocusView = (bodyId: string, cameraDistance: number) => {
          const request = useSimStore.getState().focusViewRequest;
          if (request !== null) useSimStore.getState().setFocusViewRequest(null);
          return resolveEntryView(request, bodyId, cameraDistance, focusViewScene, () =>
            controller.settledView(),
          );
        };

        const syncFocusToScene = (bodyId: string | null) => {
          if (bodyId !== null) {
            const mesh = solar.meshes.get(bodyId);
            if (mesh) {
              // P11-A #288 — Floating Origin primary shift (ADR §1-B).
              // focus 전환과 **동일 프레임** 에 origin 을 해당 body 월드 좌표로 이동.
              solar.setFocusOrigin(bodyId);

              // #408 F1 — focusOn 진입 시 final tier 사전 결정 + setTier (의존 역전 (c) 채택).
              //
              // 목적: controller.focusOn 의 cam-target tween (300ms) 보간 중간 frame 에서
              // `cameraFromFocusMeters` 가 일시적으로 0.1 AU 미만으로 떨어져 `tierFromFocus` 가
              // 잘못된 tier 를 반환하는 race 차단. tier 가 보간 시작 **전에** 정착되므로 보간 중
              // updateTierByCamera 가 동일 tier 반환 → no-op.
              //
              // cameraDistMeters 산식 — camera-controller.ts focusOn() 의 desiredRadius 와 정합:
              //   desiredRadius = max(meshRadius × FOCUS_USER_RADIUS_MULTIPLIER,
              //                       meshRadius + FOCUS_USER_RADIUS_MIN_PADDING)
              //   metersPerSceneUnit = 1 / renderScaleForTier(currentTier)
              //   cameraDistMeters = desiredRadius × metersPerSceneUnit
              //
              // 주의: meshRadius (boundingSphere.radiusWorld) 는 **현 tier** 의 scaling 이 적용된
              // 상태값이므로 metersPerSceneUnit 도 **현 tier** 기준이어야 일관 (`tierFromFocus`
              // 가 결정한 newTier 적용 전이라 같은 tier 의 식). 결정된 finalTier 가 다르면 setTier
              // 가 즉시 mesh.scaling 과 origin 을 갱신하므로 다음 controller.focusOn 호출 시
              // mesh.absolutePosition 은 새 tier 좌표계에서 정확.
              // R4 #539 Amendment 3 — satellite focus multiplier 분기 (식 후보 2).
              // moon focus 시 visual scale=30 + moonScale=800 결합으로 wsRadius 가 매우 커
              // 기존 ×5 식이 mesh 내부 (`cameraRadius/moonScaling ≈ 1.011`) 에 카메라 박힘.
              // satellite (parentId ≠ null && parentId ≠ 'sun') 는 ×20 적용해 mesh 외각 보장
              // (D3.3 cameraRadius/moonScaling > 1.5 통과). R5+ phobos/io/europa/titan 자동 수용.
              // ADR `20260520-r4-earth-moon-visualization.md` §Amendment 3 §식 후보 2.
              const parentId = solar.getBodyParentId(bodyId);
              const focusMultiplier = sceneApi.resolveFocusMultiplier(parentId);

              // 1차 측정 — 현 tier 기준 cameraDistMeters 산출 (applyFocusTier 입력용).
              mesh.computeWorldMatrix(true);
              const meshRadiusPre = mesh.getBoundingInfo().boundingSphere.radiusWorld;
              const desiredRadiusPre = Math.max(
                meshRadiusPre * focusMultiplier,
                meshRadiusPre + sceneApi.FOCUS_USER_RADIUS_MIN_PADDING,
              );
              const currentTier = solar.getTier();
              const metersPerSceneUnit = 1 / sceneApi.renderScaleForTier(currentTier);
              const cameraDistMeters = desiredRadiusPre * metersPerSceneUnit;
              solar.applyFocusTier(bodyId, cameraDistMeters);

              // R4 #539 Amendment 3 — applyFocusTier 가 setTier 트리거 시 mesh.scaling 이 즉시
              // 갱신되므로 wsRadius 재측정 필수. tier T1→T3 전환 시 wsRadius 가 0.2 → 60426 으로
              // 점프 (≈ ×300000), 1차 desiredRadius=4.04 로 controller.focusOn 호출하면 새 tier
              // mesh 내부 매우 깊숙이 카메라 박힘 → D3.2 isVisible=false 회귀.
              // 2차 측정으로 tier 전환 후 mesh radius 기준 desiredRadius 재계산.
              mesh.computeWorldMatrix(true);
              const meshRadius = mesh.getBoundingInfo().boundingSphere.radiusWorld;
              const desiredRadius = Math.max(
                meshRadius * focusMultiplier,
                meshRadius + sceneApi.FOCUS_USER_RADIUS_MIN_PADDING,
              );

              // controller.focusOn 도 동일 식 적용 (sim-canvas SSoT 단일). 명시적 radius 전달로
              // camera-controller 내부 default 식 (×5) 우회 — Amendment 3 satellite 분기 정합.
              // #1459 — 시점 (요청 또는 햇빛 구도) 도 같은 전환으로 맞춘다. 선택한 순간에 한 번만 정한다.
              controller.focusOn({
                mesh,
                radius: desiredRadius,
                ...consumeFocusView(bodyId, desiredRadius),
              });
              // #693 — focus 진입 시 패닝 비활성 (ADR §결정 3 옵션 A). focus 중 followObserver 가
              // 매 프레임 target 을 덮어쓰므로 패닝 무의미 + jitter. free-fly 진입 시 재활성.
              freeFlyActive = false;
              freeFlyEntryRadius = null;
              // #704 (이견 5) — focus 전환 시 free-fly anchor 스냅샷 reset (stale 판정 오작동 방지).
              freeFlyAnchorBodyId = null;
              sceneApi.setPanningEnabled(camera, false);
              // #699 — focus 진입 시 WASD 비활성 + 눌림 키 클리어 + free-fly 줌 상한 해제(기본 복원).
              // focus follow 가 매 프레임 target 을 덮어쓰므로 WASD 이동 무의미. focusOn 이
              // lowerRadiusLimit 을 대상 천체 기준으로 새로 정하므로 upperRadiusLimit 만 기본 복원.
              wasdControl.setEnabled(false);
              wasdControl.clearKeys();
              camera.upperRadiusLimit = DEFAULT_UPPER_RADIUS_LIMIT;
            }
          } else {
            // P12-A #298 — focus 해제 → tier 는 free-fly 경로로 판정.
            solar.clearFocus();
            // #1390 Amendment 1 — 개요 시점 요청 (`bodyId: null`) 소비 + reset (`resetCameraToOverview` — 단위 테스트 대상).
            resetCameraToOverview(controller, currentOverviewView());
            // #693 — reset(focus 해제 = sun 중심 복귀)도 free-fly 가 아니므로 패닝 비활성.
            freeFlyActive = false;
            freeFlyEntryRadius = null;
            // #704 (이견 5) — reset(focus 해제) 시 free-fly anchor 스냅샷 reset.
            freeFlyAnchorBodyId = null;
            sceneApi.setPanningEnabled(camera, false);
            // #699 — reset 시 WASD 비활성 + 눌림 키 클리어(free-fly→reset 후 키 잔류 이동 방지) +
            // 줌 한계 기본 복원(reset 은 sun 중심 개요 = 기본 좌표계).
            wasdControl.setEnabled(false);
            wasdControl.clearKeys();
            camera.lowerRadiusLimit = DEFAULT_LOWER_RADIUS_LIMIT;
            camera.upperRadiusLimit = DEFAULT_UPPER_RADIUS_LIMIT;
          }
        };

        // #509 — 자유시점 (free-fly) 진입 분기. clearFocus + reset 과 달리 tier/origin/camera 보존.
        // syncFocusToScene 과 별도 helper — selectedBodyId 변화 (null 전이) 와 freeFlyMode 변화를
        // 분리 처리하기 위함 (resetCamera vs enterFreeFly 경로 구분).
        const detachToFreeFly = (anchorBodyId: string | null = null) => {
          // #699 — 진입 단일화 (tier 무관 단일 규칙 — ADR §5-1). #631 의 body tier reset(35)
          // pull-back 을 폐기한다. 모든 tier(sun/earth/io/default)가 **현 시점·줌을 보존**한 채로
          // focus tracking 만 해제 + 자유 이동(패닝/WASD) 활성. #631 "허공" 위험은 진입 강제 줌아웃이
          // 아니라 (a) 줌아웃 상한 + (b) tier escalation gate 로 대체 처리(ADR §5-3).
          //
          // #704 (ADR §5 옵션 c) — body tier 진입 시 anchor 캡처. 진입 시점 tier 가 body 이고 직전 focus
          // body 가 있을 때만 anchor 설정 → 줌아웃 시 cameraFromSun 직행 escalate 차단(위성 근방 보존).
          // earth(inner)/default(solar)는 anchor 없음 → 기존 cameraFromSun 경로 유지(#704 B-1 무회귀).
          freeFlyAnchorBodyId = anchorBodyId && solar.getTier() === 'body' ? anchorBodyId : null;
          solar.detachFocus();
          controller.clearFollow();

          // #699 — sun anomaly 구조적 차단 (ADR §5-2). focusOn 이 lowerRadiusLimit 을 대상 천체의
          // 표면 기준으로 바꾼 것을 기본값으로 원복(작은 천체의 한계가 남으면 진입 후 줌인이 비정상적으로 깊이 들어감).
          // 진입 radius 를 스냅샷해 onBeforeRender 의 tier escalation gate 기준으로 삼는다 — 사용자가
          // 진입 radius 보다 유의미하게 줌아웃할 때만 escalate(snap-back 0).
          camera.lowerRadiusLimit = DEFAULT_LOWER_RADIUS_LIMIT;
          freeFlyEntryRadius = camera.radius;
          // #699 — 진입 radius 비례 줌아웃 상한 적용(clamp 없이 factor 배 줌아웃 허용 — ADR §5-3).
          // body tier 진입 radius(158386)를 보존하면서 escalation 트리거 여유 확보.
          camera.upperRadiusLimit = camera.radius * getZoomoutFactor();

          // #693 — free-fly 진입 → radius 비례 패닝 활성. onBeforeRender 가 줌 중 radius 변동을
          // 따라 매 프레임 재산출 (ADR §결정 2). #704 — pct = store 사용자 패닝 감도.
          freeFlyActive = true;
          sceneApi.setPanningEnabled(
            camera,
            true,
            useSimStore.getState().freeFlySensitivity.panning,
          );
          // #699 — free-fly 진입 → WASD/QE 키보드 이동 활성 (ADR §5-4).
          wasdControl.setEnabled(true);
          // #699 D-T2 — 진입 즉시 캔버스에 키보드 포커스 부여. 탐색/focus 버튼 클릭으로 진입하면
          // 포커스가 그 버튼에 남아 scene.onKeyboardObservable 이 키를 받지 못해 WASD 가 무반응이다
          // (Babylon 키보드 입력은 canvas 포커스 시에만 수신 — 실측 onKeyboardObservable=false).
          // pointerenter refocus 는 마우스가 캔버스에 "새로 진입"할 때만 발화하므로, 진입 시점에
          // 명시적으로 focus 를 부여해 캔버스 클릭 없이 바로 이동 가능케 한다. refocusCanvas 는
          // 텍스트 입력 포커스 가드를 포함한다.
          refocusCanvas();
        };

        // 엔진 스토어 변경 → 씬 setPhysicsEngine (#89 심리스 전환)
        // + 질량 배수 변경 → setBodyMassMultiplier (#107)
        // + selectedBodyId 변경 → syncFocusToScene (R1 #334+#335 — scene focus / camera 단일 책임)
        // (P12-C #298 — viewMode 구독 삭제: 단일 모드 전환)
        unsubEngine = useSimStore.subscribe((state, prev) => {
          if (state.physicsEngine !== prev.physicsEngine) {
            solar.setPhysicsEngine(resolveEngine(state.physicsEngine));
            // #1341 결정 T8 — trail 가용성 = 활성 엔진이 Kepler. core 가 메시를 끄고 켜는 것과 같은 판정 (scene 이 SSoT).
            const caps = useSimStore.getState().displayCapabilities;
            const trailsAvailable = solar.getPhysicsEngine() === 'kepler';
            if (caps && caps.trails !== trailsAvailable) {
              useSimStore.getState().setDisplayCapabilities({ ...caps, trails: trailsAvailable });
            }
          }
          // #1341 결정 T5 — 배속이 바뀌면 trail 방향 (부호) 갱신. 0 은 scene 이 무시한다 (직전 부호 유지).
          if (state.timeScale !== prev.timeScale) {
            solar.setTrailDirection(state.timeScale);
          }
          if (state.massMultipliers !== prev.massMultipliers) {
            const prevKeys = new Set(Object.keys(prev.massMultipliers));
            const nextKeys = new Set(Object.keys(state.massMultipliers));
            // 제거된 키는 1.0으로 복원
            for (const k of prevKeys) {
              if (!nextKeys.has(k)) solar.setBodyMassMultiplier(k, 1);
            }
            for (const [k, v] of Object.entries(state.massMultipliers)) {
              if (prev.massMultipliers[k] !== v) solar.setBodyMassMultiplier(k, v);
            }
          }
          // R1 #334+#335 — selectedBodyId ↔ scene focus 동기화 (단일 진실원).
          //
          // 클릭 / URL / programmatic 진입 모두 동일 흐름:
          //   sendCommand({ type: 'focusOn' | 'resetCamera' })
          //     → simulation-core 가 'bodySelected' event emit
          //     → core-adapter 가 store.setSelectedBody(id) 호출
          //     → 본 subscribe 가 변화 감지 → syncFocusToScene(id) 호출 (단일 호출).
          //
          // 이전 (Phase 1 fix `acfcb74`): subscribe 분기 + setCameraHandlers focus/reset 콜백 이중 경로.
          // 이중 호출로 `controller.focusOn` 의 `Animation.CreateAndStartAnimation × 2` 가 2회 폐기 + 재시작.
          if (state.selectedBodyId !== prev.selectedBodyId) {
            // #509 — selectedBodyId=null 전이 시 freeFlyMode 확인. true 면 detachToFreeFly (시점 유지),
            // false 면 syncFocusToScene (sun 중심 reset). enterFreeFly action 이 selectedBodyId=null +
            // freeFlyMode=true 를 같은 set 으로 commit 하므로 두 상태가 동시 관찰됨.
            if (state.selectedBodyId === null && state.freeFlyMode) {
              // #704 — 직전 focus body(prev.selectedBodyId)를 anchor 로 전달. body tier 진입 시에만
              // detachToFreeFly 내부에서 anchor 채택(외행성 위성 줌아웃 급변 차단 — ADR §5 옵션 c).
              detachToFreeFly(prev.selectedBodyId);
            } else {
              syncFocusToScene(state.selectedBodyId);
            }
          } else if (
            state.focusViewRequest !== prev.focusViewRequest &&
            state.focusViewRequest !== null &&
            state.focusViewRequest.bodyId === state.selectedBodyId
          ) {
            // #1360 PR2 결정 C3 — 이미 그 body 에 포커스 중인 사건 선택. 선택이 바뀌지 않아 위 분기가 돌지 않으므로 여기서
            // 포커스 동기를 다시 돌려 요청한 시점을 적용한다 (대상이 다르면 요청은 이어지는 포커스 진입이 소비한다).
            syncFocusToScene(state.selectedBodyId);
          } else if (state.freeFlyMode !== prev.freeFlyMode && state.freeFlyMode) {
            // #693 — solar 개요(selectedBodyId 이미 null)에서 free-fly 직접 진입 경로.
            // 이 경우 selectedBodyId 가 변하지 않아 위 분기가 발화하지 않는다(enterFreeFly 가
            // null→null + freeFlyMode false→true 만 commit). 패닝 활성화를 위해 freeFlyMode
            // 전이(false→true)도 detachToFreeFly 로 라우팅한다. ADR §1 측정 시나리오 A "free-fly 직접".
            // #704 — solar 개요 직접 진입은 anchor 없음(selectedBodyId 이미 null) → cameraFromSun 경로.
            detachToFreeFly(null);
          } else if (
            state.freeFlyMode !== prev.freeFlyMode &&
            !state.freeFlyMode &&
            state.selectedBodyId === null
          ) {
            // #693 (qa 차단 fix) — free-fly 패닝 후 reset 경로.
            // reset 버튼 → resetCamera command → setSelectedBody(null) = {selectedBodyId:null,
            // freeFlyMode:false}. free-fly 진입 상태는 이미 selectedBodyId=null 이므로 1차 분기
            // (selectedBodyId 변화)가 미발화하고, 2차 분기는 `&& state.freeFlyMode`(=false)라 미발화.
            // → syncFocusToScene(null) 미호출 → 패닝으로 옮긴 target 이 원점 복원 안 됨 (DoD "reset 원복" 위반).
            // freeFlyMode true→false 전이(selectedBodyId 불변 null)를 sun 중심 reset 으로 라우팅하여
            // controller.reset(35) 로 target 원점 복원 + 패닝 비활성. focus→reset(selectedBodyId 변화)
            // 경로는 1차 분기가 이미 처리하므로 본 분기는 free-fly→reset 에만 한정 발화.
            syncFocusToScene(null);
          }
          // #1341 PR2 결정 R1 · R2 — 거리 자 선 = 기준점 A ↔ 현재 선택 B. 선택 경로 5종은 전부 `selectedBodyId` 로 수렴하므로
          // 여기 한 곳만 보면 된다 (가로채기 0). 위 포커스 동기 뒤에 보낸다 — scene 은 마지막으로 메시에 쓴 기준계로 1회 동기한다.
          if (
            state.rulerAnchorId !== prev.rulerAnchorId ||
            state.selectedBodyId !== prev.selectedBodyId
          ) {
            instance.command({
              type: 'setRuler',
              anchorId: state.rulerAnchorId,
              targetId: state.selectedBodyId,
            });
          }
        });

        // #1466 — 이미 개요 상태 (선택 없음 · 자유 시점 아님) 에서 누른 전체 보기. store 값이 바뀌지 않아 위 구독이 돌지
        // 않으므로 여기서 복귀시킨다. store 를 쓰는 어댑터가 먼저 등록돼 있어, 위 구독이 이미 복귀를 시작했다면
        // `isResetting` 이 참이다 — 시점 요청을 두 번 소비하지 않게 건너뛴다.
        instance.on('bodySelected', ({ id }) => {
          if (id === null && !controller.isResetting) syncFocusToScene(null);
        });

        // #704 — free-fly 감도 zoom / zoomoutFactor push 구독 (ADR §결정 1 축 1-A).
        //
        // WASD/패닝은 pull(getter/매 프레임) 경로라 자체 갱신되지만, zoom(카메라 속성)·zoomoutFactor
        // (진입 시 1회 산정)은 push 가 필요하다:
        //  - zoom: wheelDeltaPercentage/pinchDeltaPercentage 는 카메라 속성이라 변경 시 즉시 set.
        //          focus 중에도 줌은 동일 속성을 쓰므로 free-fly 무관 항상 적용(거동 모델 불변 — 회귀 아님).
        //  - zoomoutFactor: 진입 시 upperRadiusLimit=entryRadius×factor 1회 산정이라, free-fly 활성 +
        //          진입 radius(freeFlyEntryRadius) 유효 시에만 즉시 재산정(escalation gate 해제 후
        //          freeFlyEntryRadius=null 이면 solar 개요 상한이 지배하므로 미적용 — DoD-1 재진입 불요).
        const applySensitivity = (
          sens: ReturnType<typeof useSimStore.getState>['freeFlySensitivity'],
        ) => {
          camera.wheelDeltaPercentage = sens.zoom;
          camera.pinchDeltaPercentage = sens.zoom;
          if (freeFlyActive && freeFlyEntryRadius !== null) {
            camera.upperRadiusLimit = freeFlyEntryRadius * sens.zoomoutFactor;
          }
        };
        // 마운트 직후 1회 적용 — Hydration useEffect 가 localStorage 값을 store 에 덮어쓰면 본 구독이
        // 발화해 카메라에 반영(초기 default 와 영속값이 다를 때 새로고침 후에도 즉시 반영).
        applySensitivity(useSimStore.getState().freeFlySensitivity);
        unsubSensitivity = useSimStore.subscribe((state, prev) => {
          if (state.freeFlySensitivity !== prev.freeFlySensitivity) {
            applySensitivity(state.freeFlySensitivity);
          }
        });

        // R1 #334+#335 — `setCameraRadiusHandler` 단일 인자 (focus/reset 콜백 폐기 — ADR §결정 2).
        instance.setCameraRadiusHandler((radius: number) => {
          camera.radius = radius;
        });

        // R1 #334+#335 — 마운트 직후 selectedBodyId 가 이미 있으면 helper 로 1회 초기 sync.
        //
        // URL `?focus=sun` 진입 케이스: url-sync.tsx 의 useEffect 가 sendCommand({ type:'focusOn' }) +
        // setSelectedBody(urlFocus) 호출하지만, sim-canvas 마운트 시점에는 두 호출 모두 이미 끝나
        // store snapshot 에 selectedBodyId 가 박혀있다. 위 subscribe 는 마운트 후의 변화만 감지하므로
        // 마운트 직후 명시적 1회 sync 로 첫 프레임부터 high LOD 진입.
        // ADR `20260425-r1-store-scene-sync-unification.md` §축 3 후보 B.
        syncFocusToScene(useSimStore.getState().selectedBodyId);
        // #1341 PR2 — 거리 자 초기 1회 (`?ruler=` 는 UrlSync 가 마운트 시 store 에 넣는다 — 위 구독은 이후 변화만 본다).
        {
          const { rulerAnchorId, selectedBodyId } = useSimStore.getState();
          instance.command({ type: 'setRuler', anchorId: rulerAnchorId, targetId: selectedBodyId });
        }

        // P12-A #298 — Tier 하이브리드 트리거 자동 판정 (Q7=7-d2).
        //
        // 매 프레임 카메라 위치 → 현재 tier 재판정 (히스테리시스 ±15% 로 왕복 flicker 방지).
        // focus 존재 시 focus body 거리 기준, 없으면 카메라-원점 거리 기준.
        //
        // 비용: 프레임당 Map lookup 1회 + 산술 연산 ~10회. fps 영향 무시 가능 수준 (ADR 재검토 조건 #10
        // 에 throttle 옵션 예비 박제).
        const onBeforeRender = () => {
          if (!instance.scene) return;
          const activeCam = instance.scene.activeCamera;
          if (!activeCam) return;
          const activeTier = solar.getTier();
          // scene unit → m 환산: 현재 tier 의 renderScale 역수.
          const metersPerSceneUnit = 1 / sceneApi.renderScaleForTier(activeTier);
          // #631 — cameraFromSunMeters 는 sun(절대 월드 원점) 기준 거리여야 한다.
          // body tier 에서 floatingOrigin 이 focus body 로 이동(originOffset ≠ 0)하므로
          // globalPosition(shifted-origin local) × metersPerSceneUnit 만으로는 focus body 로부터의
          // 거리가 되어 sun 거리를 과소 측정한다. originOffset(m) 을 가산해 참 거리를 구한다.
          // 누락 시 free-fly 줌아웃에서 tier 가 escalate 안 됨(body 고정 → 허공). 씬 updateAt
          // (solar-system-scene `updateAt` safety net — #845 라인 앵커화)의 cameraWorldMeters
          // 계산과 동일 패턴.
          // T1/T2 는 originOffset=[0,0,0] 이라 무영향, body tier 만 교정.
          const origin = solar.floatingOrigin.originOffset;
          const cx = activeCam.globalPosition.x * metersPerSceneUnit + origin[0];
          const cy = activeCam.globalPosition.y * metersPerSceneUnit + origin[1];
          // #1366 — 장면 z 는 데이터 z 의 반전 (장면 경계 `S_z`). origin 은 데이터 공간이라 되돌린 뒤 더한다.
          const cz =
            coordsApi.fromSceneZ(activeCam.globalPosition.z) * metersPerSceneUnit + origin[2];
          const cameraFromSunMeters = Math.sqrt(cx * cx + cy * cy + cz * cz);
          // focus body 와의 거리 — ArcRotateCamera 의 `radius` 가 target 과의 거리 (scene unit).
          // focus 가 없을 때 (free-fly) 도 값은 있지만 solar.updateTierByCamera 가 focus id 부재를
          // 감지해 카메라-원점 경로로 판정하므로 값 자체는 전달만 하고 효과 없음.
          const arcCam = activeCam as unknown as { radius?: number };
          const focusDistSceneUnit = typeof arcCam.radius === 'number' ? arcCam.radius : 0;
          const cameraFromFocusMeters = focusDistSceneUnit * metersPerSceneUnit;
          // #699 — free-fly 진입 tier escalation gate (sun anomaly 구조적 차단 — ADR §5-2).
          // #704 D-T2 — escalation gate ↔ zoomoutFactor 결합 모순 해소 (ADR Amendment 2026-06-18).
          //
          // 진입 직후 updateTierByCamera 가 tierFromCameraDistance 로 tier 를 즉시 재판정하면
          // runTierTransition 실거리 보존 산식이 진입 radius 를 덮어쓴다(sun 25.3→463.9 / io
          // 158386→35 강제 pull-back). "1회 억제"(snap-back 위험)가 아니라 **진입 radius 임계**로
          // gate 한다 — 사용자가 진입 radius 의 (1 + margin) 배 초과로 **줌아웃**할 때만 escalate
          // 허용. 줌인/소폭 변동은 tier 유지 → 진입 시점 보존 + snap-back 0.
          //
          // [#704 D-T2 회귀] 구 구현은 gate 해제 시점(진입 ×1.15)에 즉시 upperRadiusLimit 을
          // SOLAR_ZOOMOUT_LIMIT(1000)으로 덮어쓰고 freeFlyEntryRadius=null 로 만들어, 사용자의
          // zoomoutFactor 설정(entryRadius×factor)을 15% 줌아웃 후 무력화했다(슬라이더 무의미).
          // 게다가 radius 가 1000 까지 자유 증가 → solar escalation 임계(≈690)를 넘어 rescale
          // 급락(690→40, 17×)을 유발해 "급격한 카메라 이동" UX 회귀를 냈다(D-T2 측정).
          //
          // [수정] gate 해제(escalation 억제 해제)와 upperRadiusLimit 덮어쓰기를 **분리**한다:
          //  - gate 는 escalation 억제만 담당(진입 시점 보존). 해제 후에도 freeFlyEntryRadius 를
          //    null 로 만들지 않아 upperRadiusLimit = entryRadius × zoomoutFactor 가 그대로 유지된다
          //    (store 구독이 SSoT). 사용자 factor 가 작으면(entryRadius×factor < escalation 임계)
          //    그 한계에서 줌아웃이 멈춰 escalation 자체가 안 일어난다 → rescale 급락 0.
          //  - tier 가 **실제로 escalate** 한 순간(updateTierByCamera 반환 tier ≠ 직전 tier)에만
          //    SOLAR_ZOOMOUT_LIMIT 로 전환 + freeFlyEntryRadius=null. body tier 거대 진입(io 158386)이나
          //    큰 factor 로 임계를 넘긴 경우의 solar 개요 빈 공간 차단(#631 "허공 방지" 계승, ADR §5-3).
          const TIER_ESCALATION_ZOOMOUT_MARGIN = 0.15; // 진입 대비 15% 줌아웃 시 escalate 개시.
          // #1464 — 개요 복귀 도중에는 재판정을 쉰다 (태양 → 전체 보기가 중간 거리에서 멈추던 결함).
          let allowTierUpdate = !controller.isResetting;
          if (freeFlyActive && freeFlyEntryRadius !== null) {
            if (focusDistSceneUnit <= freeFlyEntryRadius * (1 + TIER_ESCALATION_ZOOMOUT_MARGIN)) {
              // 진입 radius 근처(줌인 포함) → tier 재판정 보류(진입 시점 보존).
              allowTierUpdate = false;
            }
            // 진입 ×1.15 초과 → escalation 억제만 해제(allowTierUpdate=true). upperRadiusLimit 은
            // 덮어쓰지 않는다 — entryRadius×zoomoutFactor 가 줌아웃 상한 SSoT (위 store 구독).
          }
          if (allowTierUpdate) {
            // #704 (ADR §5 옵션 c) — body tier anchor 가 있으면 Core 가 cameraFromSun 대신 anchor 기준
            // (cameraFromFocus) 으로 판정한다. 외행성 위성(io)은 anchor kind('moon')가 항상 body 를
            // 반환 → 줌아웃해도 body 유지(escalate 0, 위성 근방 보존). upperRadiusLimit 은 store 구독의
            // entryRadius×zoomoutFactor 가 줌아웃 상한 SSoT(허공 차단). anchor 없으면(earth/default)
            // 기존 cameraFromSun 경로 → #704 B-1 무회귀.
            const newTier = solar.updateTierByCamera(
              cameraFromSunMeters,
              cameraFromFocusMeters,
              freeFlyAnchorBodyId,
            );
            // tier 가 실제로 escalate(또는 변동)한 순간에만 solar 개요 상한으로 전환. escalation 후
            // 카메라가 solar/inner tier 로 재산정되어 진입 radius 비례 상한(deep tier 거대값)은 더 이상
            // 유효하지 않으므로 SOLAR_ZOOMOUT_LIMIT 로 좁혀 빈 공간 진입 차단 (ADR §5-3 허공 대체).
            if (freeFlyEntryRadius !== null && newTier !== activeTier) {
              freeFlyEntryRadius = null;
              // #704 — escalate 가 실제로 발생하면(default/earth 또는 명시적 개요 복귀) anchor 도 해제
              // (anchor 기준 판정은 body tier 한정 — escalate 후 solar/inner 좌표계로 전환됨).
              freeFlyAnchorBodyId = null;
              const activeCamArc = activeCam as unknown as { upperRadiusLimit?: number };
              activeCamArc.upperRadiusLimit = SOLAR_ZOOMOUT_LIMIT;
              // #704 (이견 6) — 대규모 스케일 전환(body→solar 300,000×) + origin shift 동시 발생 시
              // 수치 불안정(NaN/우주 미아) 가드. 전환 후 카메라 좌표 NaN 발견 시 dev 경고(저비용 1식).
              const camPos = activeCam.globalPosition;
              const camTarget = (
                activeCam as unknown as { target?: { x: number; y: number; z: number } }
              ).target;
              if (
                Number.isNaN(camPos.x) ||
                Number.isNaN(camPos.y) ||
                Number.isNaN(camPos.z) ||
                (camTarget &&
                  (Number.isNaN(camTarget.x) ||
                    Number.isNaN(camTarget.y) ||
                    Number.isNaN(camTarget.z)))
              ) {
                console.error(
                  '[#704] tier escalation 후 카메라 좌표 NaN — 전환 전 좌표 동기화 트랜잭션 검토 필요',
                  { newTier, camPos, camTarget },
                );
              }
            }
          }

          // #693 — free-fly 패닝 감도 줌 일관성 (ADR §결정 2, agy 고유 발견 ②).
          // panningSensibility 는 radius 비례 정적 스칼라라 줌(radius 변동) 시 진입 시점 값이
          // 잔존하면 화면 px↔world 비율이 어긋난다("튀는" UX). free-fly 활성 중에는 매 프레임
          // radius 기반 재산출 (산술 1식, 비용 무시 가능). focus 중에는 sensibility=0 유지(토글이
          // 비활성화했으므로 재산출 안 함).
          if (freeFlyActive) {
            // #704 — pct = store 사용자 패닝 감도 (슬라이더 변경 시 다음 프레임부터 즉시 반영).
            sceneApi.setPanningEnabled(
              camera,
              true,
              useSimStore.getState().freeFlySensitivity.panning,
            );
          }
        };
        const tierObserver = instance.scene.onBeforeRenderObservable.add(onBeforeRender);
        // N1 권고 — unmount / HMR 시 observer 해제. scene dispose 시 자동 정리되지만 React
        // remount 타이밍에 scene 은 살아있고 컴포넌트만 다시 마운트되는 경로를 방어.
        tierObserverCleanupRef.current = () => {
          if (tierObserver && instance.scene) {
            instance.scene.onBeforeRenderObservable.remove(tierObserver);
          }
        };

        // P11-A #288 — dev 빌드 한정 `__floatingOrigin` 전역 노출 (검증 스크립트용).
        // #847 주석 계약 정정 — `__solarScene` 자체가 dev 한정 노출(위 P10-C-2 게이트)이라
        // "prod 에서도 `__solarScene.floatingOrigin` 경유 접근 가능" 하지 **않다** (기존 주석은
        // 게이트와 모순 — 주석-구현 drift). 두 전역 모두 dev 검증 스크립트 전용이며, 앱 코드는
        // SimCommandProvider context 경유로만 scene handle 을 소비한다.
        if (process.env.NODE_ENV !== 'production') {
          Object.defineProperty(window, '__floatingOrigin', {
            configurable: true,
            get: () => solar.floatingOrigin,
          });
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        console.error('[sim-canvas] 엔진 초기화 실패', err);
      });

    return () => {
      cancelled = true;
      unsubEngine?.();
      unsubSensitivity?.();
      tierObserverCleanupRef.current?.();
      tierObserverCleanupRef.current = null;
      // #1205 — 프레임 위상 해제. 매 프레임 실행되는 클로저라 남겨두면 dispose 된 scene 을
      // 붙든다 (`setFramePassHandler` 시그니처가 `| null` 인 이유 — simulation-core JSDoc).
      // 아래 `instance.dispose()` 가 렌더 루프를 멈추므로 순서 의존은 없으나, 등록이 위 effect
      // 본문에 있으니 해제도 같은 수명 경계에 명시한다.
      instance.setFramePassHandler(null);
      // #699 — 캔버스 포커스 복원 리스너 해제 (HMR/unmount 누수 방지). WASD detach 는
      // camera.onDisposeObservable 에서 처리(instance.dispose() 가 camera dispose 트리거).
      canvas.removeEventListener('pointerenter', refocusCanvas);
      detach();
      instance.dispose();
      coreRef.current = null;
      setCore(null);
      // #400 — camera 도 dispose 됨. ScaleControl 이 다음 mount 까지 subscribe 보류.
      setCameraTierApi(null);
      // #1265 — 장면이 사라졌으니 신규 3 토글을 다시 불가로 (다음 mount 의 핸들러 등록까지).
      useSimStore.getState().setDisplayCapabilities(null);
    };
  }, []);

  return (
    <>
      {/*
        #848 — 포커서블 canvas 의 접근 가능한 이름 (WCAG 4.1.2). `tabindex=0` 이라 Tab 순회에
        들어가는데 이름이 없어 스크린 리더가 "캔버스" 로만 읽었다 (CDP AX 실측: name="").

        **role 미지정** 이 실측 기반 결정이다:
          - role 없이도 Chrome AX 트리가 name 을 정상 계산한다 (실측 role=Canvas / name 부여됨).
            axe 는 4안(무명 / label 만 / +application / +img) 전부 위반 0 이라 판정 근거가 못 된다.
          - `role="application"` 은 스크린 리더 브라우즈 모드를 꺼 모든 키를 앱에 넘긴다. 이 앱의
            실질 조작 경로는 상단 단축 바·HUD 버튼이므로 캔버스만 application 으로 격리하면 손해가
            더 크다.
          - `role="img"` 는 정적 이미지 의미라 포커서블 + 키보드 인터랙션과 모순된다.
        조작 방법 안내는 aria-label 이 아니라 "조작 가이드" 모달(#737)이 담당한다 — 여기엔 무엇을
        보는 뷰인지와 1차 조작만 담는다.
      */}
      <canvas
        ref={canvasRef}
        data-testid="sim-canvas"
        aria-label="태양계 3D 시뮬레이션 뷰 — 드래그·방향키로 회전, 휠로 줌, 천체 클릭으로 선택"
        className="absolute inset-0 w-full h-full outline-none"
        style={{ touchAction: 'none' }}
      />
      <SimCommandProvider
        core={core}
        camera={cameraTierApi?.camera ?? null}
        getActiveTier={cameraTierApi?.getActiveTier ?? null}
        getCameraDistanceRange={cameraTierApi?.getCameraDistanceRange ?? null}
        getBodyState={cameraTierApi?.getBodyState ?? null}
        getBodyScreenInfo={cameraTierApi?.getBodyScreenInfo ?? null}
        getConstellationScreenInfo={cameraTierApi?.getConstellationScreenInfo ?? null}
        whatIf={cameraTierApi?.whatIf ?? null}
      >
        {/* #1293 — 3D 이름 라벨 오버레이. 캔버스 바로 위 · HUD (children, z-hud) 아래에 둔다 (DOM 순서). */}
        {/* #1313 — 라벨 위 드래그는 캔버스 클릭 선택과 같은 임계로 탭과 갈라 캔버스 회전으로 넘긴다. */}
        <BodyLabels wheelTargetRef={canvasRef} dragThresholdPx={LABEL_DRAG_THRESHOLD_PX} />
        {children}
      </SimCommandProvider>
    </>
  );
}
