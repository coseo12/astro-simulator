'use client';

import { Minus, Plus } from 'lucide-react';
import { useCallback, useEffect, useRef } from 'react';
import { AU } from '@astro-simulator/shared';
import { useSimCameraTier, useSimCommand } from '@/core/sim-context';
import { THROW_ID } from '@/lib/sandbox/throw';
import { useSandboxStore } from '@/store/sandbox-store';
import { useSimStore } from '@/store/sim-store';
import { useTourStore } from '@/store/tour-store';
import { auToSceneUnit, sceneUnitToAU } from './scale-control-utils';
import { SIMPLE_BUTTON } from './simple-ui';

/** 한 번 누를 때 거리에 곱하는 배수. */
const STEP_FACTOR = 1.5;
/** 한 걸음을 옮기는 시간 (ms). */
const STEP_MS = 180;
/** 이만큼 누르고 있으면 계속 움직인다 (ms). */
const HOLD_DELAY_MS = 350;

/**
 * #1495 — 휴대폰 세로 화면의 관찰 모드에서는 행성 줄 바로 위에 둔다. 가운데에 두면 첫 화면의 지구 궤도 오른쪽 끝을 가린다. 교육 모드는
 * 아래쪽에 투어 카드가 놓이고, 폭 360px 미만은 천체 카드와 겹쳐 제외한다.
 */
const ABOVE_DOCK =
  'portrait:min-[360px]:max-sm:top-auto portrait:min-[360px]:max-sm:bottom-[86px] portrait:min-[360px]:max-sm:translate-y-0';

/**
 * 가운데에 두면 카드와 겹치는 작은 휴대폰 — 위쪽 줄 바로 아래로 올린다. 투어 단계는 높이 700px 이하 (투어 카드), 관찰 모드는 폭
 * 360px 미만 (천체 카드) 이다. 투어를 고르는 동안은 그 자리에 목록이 있어 가운데 그대로다.
 */
const BELOW_TOP_TOUR =
  '[@media(max-width:639px)_and_(max-height:700px)]:top-[112px] [@media(max-width:639px)_and_(max-height:700px)]:translate-y-0';
const BELOW_TOP_OBSERVE =
  'max-[360px]:top-[calc(112px+var(--time-panel-h,0px))] max-[360px]:translate-y-0';

/** #1501 — 샌드박스는 휴대폰에서 아래쪽 실험 카드와 위쪽 선 설명 사이에 둔다. */
const BELOW_LEGEND = 'max-sm:top-[228px] max-sm:translate-y-0';
/** #1509 — 「행성 던지기」 의 선 설명은 한 줄 더 길다. */
const BELOW_THROW_LEGEND = 'max-sm:top-[252px] max-sm:translate-y-0';

/**
 * #1488 — 관찰 · 교육 모드의 `+` `−`. 한 번 누르면 한 걸음, 누르고 있으면 계속 다가가거나 물러난다.
 *
 * 거리는 AU 로 셈하고 명령을 보낼 때만 그 순간의 tier 로 환산한다 — scene unit 은 tier 마다 뜻이 달라 도중에 tier 가 바뀌면 어긋난다
 * (`scale-control.tsx` #1466 과 같은 이유). 한계는 선택한 천체의 범위 (`getCameraDistanceRange`) 다.
 */
export function ZoomButtons() {
  const observe = useSimStore((s) => s.mode === 'observe');
  const sandbox = useSimStore((s) => s.mode === 'sandbox');
  // #1509 — 던질 쪽을 맞추는 동안에는 화살표와 겹친다.
  const aiming = useSandboxStore((s) => s.aiming);
  const throwing = useSandboxStore((s) => s.experimentId === THROW_ID);
  const inTour = useTourStore((s) => s.activeTourId !== null);
  const sendCommand = useSimCommand();
  const { camera, getActiveTier, getCameraDistanceRange } = useSimCameraTier();
  const selected = useSimStore((s) => s.selectedBodyId);
  const freeFly = useSimStore((s) => s.freeFlyMode);

  const frameRef = useRef(0);
  const targetRef = useRef<number | null>(null);
  const holdRef = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const heldRef = useRef(false);
  const pressedRef = useRef(false);

  const stop = useCallback(() => {
    cancelAnimationFrame(frameRef.current);
    clearInterval(holdRef.current);
    targetRef.current = null;
  }, []);

  // 다른 천체로 떠나는 이동을 남은 걸음이 끊지 않게 한다. 던질 쪽을 맞추기 시작할 때도 멈춘다.
  useEffect(() => stop, [selected, freeFly, aiming, stop]);

  const step = (factor: number) => {
    const range = getCameraDistanceRange?.();
    if (!camera || !range) return;
    const tier = () => getActiveTier?.() ?? 'solar';
    const from = sceneUnitToAU({ sceneUnit: camera.radius, tier: tier(), AU });
    const to = Math.min(range.maxAU, Math.max(range.minAU, (targetRef.current ?? from) * factor));
    targetRef.current = to;
    cancelAnimationFrame(frameRef.current);
    const moveTo = (au: number) =>
      sendCommand({ type: 'setCameraRadius', radius: auToSceneUnit(au, tier()) });
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      moveTo(to);
      targetRef.current = null;
      return;
    }
    let start: number | null = null;
    const tick = (now: number) => {
      start ??= now;
      const t = Math.min(1, (now - start) / STEP_MS);
      moveTo(from * Math.pow(to / from, t));
      if (t < 1) frameRef.current = requestAnimationFrame(tick);
      else targetRef.current = null;
    };
    frameRef.current = requestAnimationFrame(tick);
  };

  const button = (label: string, testId: string, factor: number, icon: React.ReactNode) => {
    const release = () => {
      clearInterval(holdRef.current);
      pressedRef.current = false;
    };
    // 누른 채 벗어나면 클릭이 오지 않으므로 표시를 지운다. 터치는 떼는 순간에도 leave 가 오고 그 뒤에 클릭이 온다 — 이때 지우면
    // 그 클릭이 한 걸음을 더 간다.
    const abandon = () => {
      if (pressedRef.current) heldRef.current = false;
      release();
    };
    return (
      <button
        type="button"
        data-testid={testId}
        aria-label={label}
        title={label}
        onClick={() => {
          // 누르고 있다가 뗀 클릭은 이미 움직인 뒤다.
          if (heldRef.current) heldRef.current = false;
          else step(factor);
        }}
        onPointerDown={() => {
          heldRef.current = false;
          pressedRef.current = true;
          clearInterval(holdRef.current);
          const pressedAt = performance.now();
          holdRef.current = setInterval(() => {
            if (performance.now() - pressedAt < HOLD_DELAY_MS) return;
            heldRef.current = true;
            step(factor);
          }, STEP_MS);
        }}
        // 길게 누른 뒤 브라우저가 클릭을 내지 않았으면 표시가 남아 있다 — 키보드로 누르기 전에 지운다.
        onKeyDown={() => {
          heldRef.current = false;
        }}
        onPointerUp={release}
        onPointerLeave={abandon}
        onPointerCancel={abandon}
        onContextMenu={(e) => e.preventDefault()}
        className={`${SIMPLE_BUTTON} touch-none px-0`}
      >
        {icon}
      </button>
    );
  };

  return (
    <div
      role="group"
      aria-label="확대와 축소"
      data-testid="zoom-buttons"
      className={`absolute right-2 top-1/2 z-[var(--z-hud)] flex -translate-y-1/2 flex-col rounded-lg border border-border-subtle bg-bg-surface/80 p-[3px] backdrop-blur md:right-3 ${observe ? `${ABOVE_DOCK} ${BELOW_TOP_OBSERVE}` : sandbox ? (throwing ? BELOW_THROW_LEGEND : BELOW_LEGEND) : inTour ? BELOW_TOP_TOUR : ''} ${aiming ? 'invisible' : ''}`}
    >
      {button('가까이', 'zoom-in', 1 / STEP_FACTOR, <Plus size={18} aria-hidden="true" />)}
      {button('멀리', 'zoom-out', STEP_FACTOR, <Minus size={18} aria-hidden="true" />)}
    </div>
  );
}
