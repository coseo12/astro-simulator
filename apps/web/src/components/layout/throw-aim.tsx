'use client';

import { useEffect, useEffectEvent, useState } from 'react';
import { THROWN_BODY_COLORS } from '@astro-simulator/core';
import type { ThrowSpec } from '@astro-simulator/core/scene';
import {
  useSimBodyScreenInfo,
  useSimCameraTier,
  useSimCommand,
  useSimWhatIf,
} from '@/core/sim-context';
import { useSandboxPlayback } from '@/core/use-sandbox-playback';
import { bodyRadiusPx, isNarrowScreen, useThrow } from '@/core/use-throw';
import {
  describeAim,
  getThrowKind,
  isThrowableStart,
  nextThrownId,
  THROW_DEAD_ZONE_PX,
  throwVelocity,
} from '@/lib/sandbox/throw';
import { useSandboxStore } from '@/store/sandbox-store';

interface Point {
  x: number;
  y: number;
}
interface Drag {
  pointerId: number;
  from: Point;
  to: Point;
  spec: ThrowSpec;
  /** 끌기 시작할 때 시간이 흐르고 있었다. */
  resume: boolean;
}
interface AimView {
  from: Point;
  to: Point;
  color: string;
  radiusPx: number;
  text: { outcome: string; speed: string } | null;
}

/** 천체 그림 둘레의 여유 [CSS px] — 이 안에서 누르면 빈 곳이 아니다. */
const BODY_MARGIN_PX = 4;
/** 화살촉 길이 [CSS px] 와 벌어진 각 [rad]. */
const ARROW_HEAD_PX = 11;
const ARROW_HEAD_ANGLE = 2.6;
/** 말풍선을 화살표에서 띄우는 거리 [CSS px]. */
const BUBBLE_ABOVE_PX = 66;
const BUBBLE_BELOW_PX = 26;

/**
 * #1509 — 끌어서 던지기. 끄는 동안 시간을 멈추고 앞으로 갈 길 (장면의 점선) · 화살표 · 결과를 보여 준다.
 *
 * 캔버스의 포인터를 Babylon 보다 먼저 받아 넘기지 않는다 — 넘기면 끌기가 시점을 돌린다. 시점은 오른쪽 버튼이나 두 손가락으로 돌린다.
 * 이름표 위에서 시작한 끌기도 캔버스로 다시 보내지므로 (`body-labels.tsx`) 같은 길로 온다.
 */
export function ThrowAim() {
  const whatIf = useSimWhatIf();
  const getScreenInfo = useSimBodyScreenInfo();
  const { camera } = useSimCameraTier();
  const sendCommand = useSimCommand();
  const { play, pause, isPaused } = useSandboxPlayback();
  const { launch } = useThrow();
  const [view, setView] = useState<AimView | null>(null);

  const onBody = (p: Point) =>
    (getScreenInfo?.() ?? []).some(
      (b) => b.inFront && Math.hypot(b.x - p.x, b.y - p.y) < b.radius + BODY_MARGIN_PX,
    );

  const begin = useEffectEvent((pointerId: number, from: Point): Drag | null => {
    const { thrown, fallenIds, throwKind, startJd } = useSandboxStore.getState();
    const id = nextThrownId(thrown, fallenIds);
    if (!whatIf || !id || startJd === null || whatIf.isViewResetting() || onBody(from)) return null;
    whatIf.holdView();
    const position = whatIf.throw.pointAt(from.x, from.y);
    if (!position || !isThrowableStart(position)) return null;
    const resume = !isPaused;
    pause();
    useSandboxStore.getState().setAiming(true);
    const { massKg, radius } = getThrowKind(throwKind);
    return {
      pointerId,
      from,
      to: from,
      spec: { id, massKg, radius, position, velocity: [0, 0, 0] },
      resume,
    };
  });

  const show = useEffectEvent((drag: Drag) => {
    if (!whatIf) return;
    const { from, to, spec } = drag;
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    const towards = whatIf.throw.pointAt(to.x, to.y);
    // 손끝이 황도면을 벗어나면 (지평선 위) 마지막 방향을 지킨다.
    if (towards) spec.velocity = throwVelocity(spec.position, towards, length, isNarrowScreen());
    const moved = length >= THROW_DEAD_ZONE_PX;
    const prediction = whatIf.throw.aim(moved ? spec : null);
    setView({
      from,
      to,
      color: THROWN_BODY_COLORS[spec.id],
      radiusPx: bodyRadiusPx(getThrowKind(useSandboxStore.getState().throwKind).radiusPx),
      text: prediction && describeAim(prediction, Math.hypot(...spec.velocity)),
    });
  });

  const finish = useEffectEvent((drag: Drag, released: boolean) => {
    setView(null);
    whatIf?.throw.aim(null);
    useSandboxStore.getState().setAiming(false);
    const length = Math.hypot(drag.to.x - drag.from.x, drag.to.y - drag.from.y);
    if (released && length >= THROW_DEAD_ZONE_PX) launch(drag.spec);
    else if (drag.resume) play();
  });

  const zoomBy = useEffectEvent((factor: number) => {
    if (camera) sendCommand({ type: 'setCameraRadius', radius: camera.radius * factor });
  });

  const canvas = whatIf?.canvas;
  useEffect(() => {
    if (!whatIf || !canvas) return;
    const pointers = new Map<number, Point>();
    let drag: Drag | null = null;
    let rotating = false;
    let frame = 0;

    const at = (e: PointerEvent): Point => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const middle = () => {
      const all = [...pointers.values()];
      return {
        x: all.reduce((sum, p) => sum + p.x, 0) / all.length,
        y: all.reduce((sum, p) => sum + p.y, 0) / all.length,
        spread: all.length > 1 ? Math.hypot(all[0]!.x - all[1]!.x, all[0]!.y - all[1]!.y) : 0,
      };
    };
    const end = (released: boolean) => {
      cancelAnimationFrame(frame);
      frame = 0;
      const ended = drag;
      drag = null;
      if (!ended) return;
      // 마지막 이동이 아직 그려지지 않았을 수 있다.
      if (released) show(ended);
      finish(ended, released);
    };

    const onDown = (e: PointerEvent) => {
      e.stopImmediatePropagation();
      if (pointers.size === 0 && !e.isPrimary) return;
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // 이미 끝난 포인터 — 캡처 없이도 캔버스 안에서는 동작한다.
      }
      const p = at(e);
      pointers.set(e.pointerId, p);
      if (pointers.size > 1 || e.button !== 0 || e.ctrlKey) {
        end(false);
        rotating = true;
        return;
      }
      rotating = false;
      drag = begin(e.pointerId, p);
      if (drag) show(drag);
    };
    const onMove = (e: PointerEvent) => {
      e.stopImmediatePropagation();
      if (!pointers.has(e.pointerId)) return;
      const before = middle();
      pointers.set(e.pointerId, at(e));
      if (rotating) {
        // 두 손가락 중 하나를 떼면 남은 손가락은 아무 일도 하지 않는다.
        if (e.pointerType === 'touch' && pointers.size < 2) return;
        const now = middle();
        whatIf.rotateView(now.x - before.x, now.y - before.y);
        if (before.spread > 0 && now.spread > 0) zoomBy(before.spread / now.spread);
        return;
      }
      if (drag?.pointerId !== e.pointerId) return;
      drag.to = at(e);
      // 앞으로 갈 길은 화면을 그릴 때 한 번만 계산한다.
      if (frame === 0) {
        frame = requestAnimationFrame(() => {
          frame = 0;
          if (drag) show(drag);
        });
      }
    };
    const onUp = (e: PointerEvent) => {
      e.stopImmediatePropagation();
      if (!pointers.delete(e.pointerId)) return;
      if (drag?.pointerId === e.pointerId) {
        if (e.type === 'pointerup') drag.to = at(e);
        end(e.type === 'pointerup');
      }
      if (pointers.size === 0) rotating = false;
    };
    const onMenu = (e: Event) => e.preventDefault();
    // 맞추는 동안 화면이 움직이면 화살표가 천체에서 떨어진다.
    const onWheel = (e: WheelEvent) => {
      if (!drag) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };

    const capture = { capture: true };
    canvas.addEventListener('pointerdown', onDown, capture);
    canvas.addEventListener('pointermove', onMove, capture);
    canvas.addEventListener('pointerup', onUp, capture);
    canvas.addEventListener('pointercancel', onUp, capture);
    canvas.addEventListener('contextmenu', onMenu);
    canvas.addEventListener('wheel', onWheel, { capture: true, passive: false });
    return () => {
      canvas.removeEventListener('pointerdown', onDown, capture);
      canvas.removeEventListener('pointermove', onMove, capture);
      canvas.removeEventListener('pointerup', onUp, capture);
      canvas.removeEventListener('pointercancel', onUp, capture);
      canvas.removeEventListener('contextmenu', onMenu);
      canvas.removeEventListener('wheel', onWheel, capture);
      cancelAnimationFrame(frame);
      if (drag) {
        whatIf.throw.aim(null);
        useSandboxStore.getState().setAiming(false);
      }
    };
  }, [whatIf, canvas]);

  return view ? <AimOverlay {...view} /> : null;
}

function AimOverlay({ from, to, color, radiusPx, text }: AimView) {
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  const wing = (side: number) =>
    `L${to.x + ARROW_HEAD_PX * Math.cos(angle + side)} ${to.y + ARROW_HEAD_PX * Math.sin(angle + side)}`;
  const top = to.y < from.y ? to.y - BUBBLE_ABOVE_PX : to.y + BUBBLE_BELOW_PX;
  return (
    <div
      data-testid="throw-aim"
      className="pointer-events-none absolute inset-0 z-[var(--z-hud)] overflow-hidden"
    >
      <svg aria-hidden="true" className="absolute inset-0 h-full w-full">
        {text ? (
          <path
            d={`M${from.x} ${from.y}L${to.x} ${to.y}${wing(ARROW_HEAD_ANGLE)}M${to.x} ${to.y}${wing(-ARROW_HEAD_ANGLE)}`}
            fill="none"
            stroke="#fff"
            strokeWidth={2.5}
          />
        ) : null}
        <circle cx={from.x} cy={from.y} r={radiusPx} fill={color} />
      </svg>
      {text ? (
        <p
          data-testid="throw-outcome"
          className="absolute left-[clamp(116px,var(--x),calc(100%-116px))] top-[clamp(64px,var(--y),calc(100%-300px))] w-max max-w-[216px] -translate-x-1/2 rounded-lg border border-primary/50 bg-bg-surface/95 px-2.5 py-1 text-body-sm font-semibold text-fg-primary max-sm:left-1/2 max-sm:top-[164px]"
          style={{ '--x': `${(from.x + to.x) / 2}px`, '--y': `${top}px` } as React.CSSProperties}
        >
          {text.outcome}
          <span className="block text-caption font-normal tabular-nums text-fg-secondary">
            {text.speed}
          </span>
        </p>
      ) : null}
    </div>
  );
}
