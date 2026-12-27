'use client';

import * as Slider from '@radix-ui/react-slider';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AU } from '@astro-simulator/shared';
import type { Tier } from '@astro-simulator/core/scene';
import { useSimCameraTier, useSimCommand } from '@/core/sim-context';
import { useSimStore } from '@/store/sim-store';
import { useBodyInfo } from '@/hooks/use-body-info';
import {
  auToSceneUnit,
  formatScaleLabel,
  MAX_CAMERA_DISTANCE_AU,
  resolveDistanceRange,
  sceneUnitToAU,
  type CameraDistanceRange,
} from './scale-control-utils';

/**
 * 카메라 거리(로그 스케일) 슬라이더 (#400 ADR `20260512-au-slider-semantics.md`).
 *
 * ## 결정 A — tier-aware AU 환산
 *  - 슬라이더가 표시하는 값은 `camera.radius` (scene unit) 가 아니라 **현재 tier 의
 *    `renderScaleForTier(tier)` 역수로 환산한 m → AU** 값. tier 별 환산:
 *      T1 solar (renderScale 8.4e-11): 1 unit ≈ 0.0795 AU (≈ 1.19e10 m)
 *      T2 inner (1.54e-9): 1 unit ≈ 0.0043 AU
 *      T3 body (2.51e-5): 1 unit ≈ 39.8 km
 *  - 단위 자동 분기 (ADR 결정 A expected behavior #5, Gemini Q3 고유 발견):
 *      < 1e-3 AU      → km
 *      1e-3 ~ 1 AU    → mAU
 *      1 ~ 1000 AU    → AU
 *      ≥ 1000 AU      → kAU
 *
 * ## 결정 B — 양방향 sync + focus 모드 의미 재정의
 *  - **단일 경로**: `camera.onViewMatrixChangedObservable` + throttle ≥ 33ms (Gemini Q1 이견 수용).
 *    onBeforeRender 폭주 / Zustand store mirror 무한 루프 금지.
 *  - **슬라이더 값 = 실제 거리 (#1466, Amendment 3)**: thumb 은 카메라 거리의 `log10(AU)` 다. scene unit 은 tier 마다
 *    뜻이 달라 (최대 약 30만 배) 끄는 도중 tier 가 바뀌면 같은 위치가 다른 거리가 됐다. 명령을 보낼 때만 그 순간의 tier 로
 *    환산한다 (`setCameraRadius` 는 종전대로 scene unit).
 *  - **라벨만 분기**: free-fly = `{value} {unit}` / focus = `{value} {unit} (focus: <한글 이름>)`.
 *    (#1281 — 종전 raw id `<bodyId>` 를 데이터 SSoT `nameKo` 로 교체. 미등록 id 는 선택 단계의
 *    R-Phase 가드가 막아 도달하지 않으며, 도달하면 id 로 표기한다 — 빈 라벨로 흡수하지 않는다.)
 *  - **엣지 케이스** (Gemini Q3):
 *    - sun focus: sun 위치 = 원점이므로 free-fly 와 값 동일, 텍스트만 분기 (값 변화 0)
 *    - focus target null 자동 free-fly 복귀 — `isRPhaseFocusable` 가드와 정합
 *  - **무한 피드백 루프 가드**: 슬라이더 드래그 중 (`isDraggingRef`) 일 때 observable callback
 *    이 fire 해도 thumb (`setValue`) 갱신을 skip. 드래그 종료 다음 프레임에 카메라 값으로 다시 맞춘다.
 *  - **라벨은 thumb 과 별개 (#1464, Amendment 2)**: 라벨은 늘 카메라에서 읽은 실제 거리다. thumb 은
 *    슬라이더 범위로 잘리므로 thumb 값에서 라벨을 셈하면 범위 밖에서 한계값이 고정 표시된다.
 *  - **범위는 선택한 천체에 맞춘다 (#1466)**: `getCameraDistanceRange`. 끄는 도중에는 바꾸지 않는다 — 바꾸면 같은 위치의
 *    거리가 달라진다.
 *
 * ## 결정 C — R4 viewport-aware scaling 진입 시 재평가
 *  - 본 구현은 결정 A 환산식 `1 / renderScaleForTier(tier)` 에 의존. R4 진입 시 ADR Amendment
 *    또는 폐기 결정 박제 후 본 컴포넌트도 재작성. #454 (R-Phase 진입 체크리스트 amendment).
 */
/** `log10` 1 을 나누는 단계 수. 양끝은 이 값으로 나눠 셈한다 — `57 * 0.01` 은 `0.5700000000000001` 이다. */
const STEPS_PER_DECADE = 100;
/** 슬라이더 한 단계 — `log10` 0.01 (거리 약 2.3%). */
const LOG_STEP = 1 / STEPS_PER_DECADE;
/** 카메라 준비 전 1~2 프레임만 쓰는 초기값 — 첫 화면 (35 unit · solar). */
const INITIAL_DISTANCE_AU = sceneUnitToAU({ sceneUnit: 35, tier: 'solar', AU });
const INITIAL_RANGE = resolveDistanceRange(null, MAX_CAMERA_DISTANCE_AU);
/**
 * 양방향 sync throttle 임계 (ms). ADR 결정 B Gemini Q3 이견 수용 — 16ms (60fps) 는 React 트리
 * 과부하 위험, 33~50ms 가 fps drop 방어 + 사용자 인지 부드러움 trade-off 최적. 본 값은
 * DoD-1/2 expected behavior 의 "≤ 50ms 갱신" 마진 안에 안전하게 들어옴 (33 + React render 17 ≈ 50ms).
 */
export const SYNC_THROTTLE_MS = 33;

export function ScaleControl() {
  const sendCommand = useSimCommand();
  const { camera, getActiveTier, getCameraDistanceRange } = useSimCameraTier();
  // R1 #334+#335 — selectedBodyId 는 store SSoT. ScaleControl 은 라벨 텍스트 분기에만 사용.
  // 슬라이더가 조절하는 물리량은 selectedBodyId 와 무관 (camera.radius 만 조절).
  const selectedBodyId = useSimStore((s) => s.selectedBodyId);
  const freeFlyMode = useSimStore((s) => s.freeFlyMode);
  // #1281 — 라벨에 raw id 대신 한글 이름 (연구 패널 · 관찰 카드와 같은 조회 경로).
  const { data: focusBody } = useBodyInfo(selectedBodyId);

  // 슬라이더 로컬 state — log10(카메라 거리 AU). 마운트 직후 camera 가 ready 되면 effect 가
  // 즉시 실측값으로 갱신 (DoD-3 초기값 hardcode 해소).
  const [value, setValue] = useState<number>(Math.log10(INITIAL_DISTANCE_AU));
  const [range, setRange] = useState<CameraDistanceRange>(INITIAL_RANGE);

  // 슬라이더 드래그 중 플래그 — observable callback 의 무한 피드백 루프 가드.
  // onValueChange 가 호출되는 동안 observable fire → setValue → thumb 변경 ↻ 차단.
  const isDraggingRef = useRef(false);

  // 라벨이 보여 주는 실제 카메라 거리 (scene unit) 와 그 값을 읽은 시점의 tier — 둘은 같은 순간의 짝이어야
  // 환산이 맞으므로 함께 저장한다. `null` = 카메라 마운트 전 (thumb 초기값으로 대신한다).
  const [reading, setReading] = useState<{ radius: number; tier: Tier } | null>(null);
  const gettersRef = useRef({ getActiveTier, getCameraDistanceRange });
  useEffect(() => {
    gettersRef.current = { getActiveTier, getCameraDistanceRange };
  }, [getActiveTier, getCameraDistanceRange]);
  const syncRef = useRef<() => void>(() => {});

  // 양방향 sync: camera.onViewMatrixChangedObservable + throttle.
  useEffect(() => {
    if (!camera) return;

    const sync = () => {
      const radius = camera.radius;
      const tier = gettersRef.current.getActiveTier?.() ?? 'solar';
      setReading((prev) =>
        prev && prev.radius === radius && prev.tier === tier ? prev : { radius, tier },
      );
      // 드래그 중에는 observable fire 가 자신의 setCameraRadius 결과일 가능성이 높아 thumb · 범위는 두고 라벨만 갱신한다.
      if (isDraggingRef.current) return;
      const next = gettersRef.current.getCameraDistanceRange?.();
      if (next) {
        setRange((prev) => (prev.minAU === next.minAU && prev.maxAU === next.maxAU ? prev : next));
      }
      setValue(Math.log10(sceneUnitToAU({ sceneUnit: radius, tier, AU })));
    };
    syncRef.current = sync;

    // throttle: lastUpdate 는 직전 sync 시각. 음수로 초기화하면 첫 외부 fire 가 자명히 통과.
    let lastUpdate = Number.NEGATIVE_INFINITY;
    // throttle 창 안에서 온 마지막 변경 — 버리면 카메라가 멈춘 뒤 라벨이 중간값에 남는다 (#1464).
    let trailing: ReturnType<typeof setTimeout> | null = null;
    const syncThrottled = () => {
      const wait = SYNC_THROTTLE_MS - (performance.now() - lastUpdate);
      if (wait > 0) {
        trailing ??= setTimeout(() => {
          trailing = null;
          lastUpdate = performance.now();
          sync();
        }, wait);
        return;
      }
      if (trailing !== null) {
        clearTimeout(trailing);
        trailing = null;
      }
      lastUpdate = performance.now();
      sync();
    };
    // DoD-3 — 마운트 직후 1회 동기화. throttle 을 거치지 않아 lastUpdate 도 갱신하지 않으므로, 첫 외부
    // fire 가 throttle 차단 없이 통과한다 (테스트 회귀 가드).
    sync();
    const obs = camera.onViewMatrixChangedObservable.add(syncThrottled);
    return () => {
      if (trailing !== null) clearTimeout(trailing);
      camera.onViewMatrixChangedObservable.remove(obs);
    };
  }, [camera]);

  // 자유 시점 진입은 카메라를 움직이지 않아 위 구독이 돌지 않는다 — 범위를 여기서 다시 읽는다.
  useEffect(() => syncRef.current(), [selectedBodyId, freeFlyMode]);

  const handleChange = useCallback(
    (v: number[]) => {
      const logV = v[0];
      if (logV === undefined) return;
      isDraggingRef.current = true;
      setValue(logV);
      const tier = gettersRef.current.getActiveTier?.() ?? 'solar';
      sendCommand({ type: 'setCameraRadius', radius: auToSceneUnit(Math.pow(10, logV), tier) });
    },
    [sendCommand],
  );
  const handleDragEnd = useCallback(() => {
    // 다음 외부 변경부터 sync 재개. requestAnimationFrame 으로 한 프레임 delay — 드래그 종료
    // 시점의 마지막 setCameraRadius 가 trigger 한 onViewMatrixChangedObservable 한 번을 더
    // skip 한 뒤 재개 (race 차단). 카메라가 거리 제한에 걸려 요청대로 못 갔을 수 있어 thumb 을 실제 값에 맞춘다.
    requestAnimationFrame(() => {
      isDraggingRef.current = false;
      syncRef.current();
    });
  }, []);

  const radiusAU = reading
    ? sceneUnitToAU({ sceneUnit: reading.radius, tier: reading.tier, AU })
    : INITIAL_DISTANCE_AU;
  const labelText = formatScaleLabel(radiusAU);
  // 양끝을 step 눈금에 맞춘다 — Radix 는 `min` 기준으로 값을 맞춘 뒤 소수 둘째 자리로 반올림한다.
  const logMin = Math.ceil(Math.log10(range.minAU) * STEPS_PER_DECADE) / STEPS_PER_DECADE;
  const logMax = Math.floor(Math.log10(range.maxAU) * STEPS_PER_DECADE) / STEPS_PER_DECADE;
  const focusSuffix = selectedBodyId ? ` (focus: ${focusBody?.nameKo ?? selectedBodyId})` : '';

  return (
    <div
      data-testid="scale-control"
      // #1390 PR1 — 래퍼는 탭을 받지 않는다 (`pointer-events-none`). 폭은 라벨 (「221 mAU (focus: 지구)」) 이 만들어 145×223 의
      // 투명 상자가 되는데, 그 빈 곳이 아래 요소 (375 투어 바텀시트의 「×」 · 「접기」, 캔버스) 의 탭을 가로챘다 (PR #1394 qa).
      // 조작 대상인 라벨 · 슬라이더만 `pointer-events-auto` 다.
      className="absolute top-1/2 -translate-y-1/2 right-3 flex flex-col items-center gap-2 z-[var(--z-hud)] pointer-events-none"
    >
      <span
        data-testid="scale-label"
        data-hud-chip
        className="hud-chip num text-caption text-fg-secondary px-1.5 py-0.5 rounded-xs pointer-events-auto"
      >
        {labelText}
        {focusSuffix}
      </span>
      <Slider.Root
        orientation="vertical"
        // clamp — camera 가 슬라이더 범위 밖으로 줌인/아웃하면 thumb 은 경계에 멈춘다.
        value={[Math.max(logMin, Math.min(logMax, value))]}
        min={logMin}
        max={logMax}
        step={LOG_STEP}
        onValueChange={handleChange}
        onValueCommit={handleDragEnd}
        // Radix 는 시작 값과 놓은 값이 같으면 commit 을 부르지 않는다 — 그대로 두면 드래그 상태가 남아 thumb 이 멈춘다 (#1466).
        onLostPointerCapture={handleDragEnd}
        data-testid="scale-slider"
        className="relative flex items-center justify-center select-none touch-none w-5 h-48 pointer-events-auto"
      >
        <Slider.Track className="relative grow w-1 rounded-full bg-bg-elevated">
          <Slider.Range className="absolute w-full bg-primary/50 rounded-full" />
        </Slider.Track>
        <Slider.Thumb
          data-testid="scale-thumb"
          className="block w-3 h-3 rounded-full bg-primary shadow-md focus:outline-none focus:ring-2 focus:ring-primary/50"
          aria-label="카메라 거리"
        />
      </Slider.Root>
    </div>
  );
}
