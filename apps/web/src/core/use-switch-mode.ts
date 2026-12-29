'use client';

import { useCallback } from 'react';
import type { SimMode } from '@astro-simulator/shared';
import { useSimStore } from '@/store/sim-store';
import { useSimCommand } from '@/core/sim-context';

/**
 * #1488 — 관찰 · 교육과 연구 모드는 배치가 달라, 모드를 바꾸면 방금 누른 버튼 (모드 버튼 · 카드의 「자세히」) 이 사라진다.
 * 포커스가 갈 곳을 잃었으면 지금 보이는 모드 버튼으로 옮긴다. 배치가 그려진 뒤에 판단하려고 한 프레임 기다린다.
 */
function keepFocusOnModeControl() {
  requestAnimationFrame(() => {
    const isShown = (el: Element) => el.getClientRects().length > 0;
    const active = document.activeElement;
    if (active && active !== document.body && isShown(active)) return;
    const controls = document.querySelectorAll<HTMLElement>(
      '[data-testid="mode-switcher"] [data-active="true"], [data-testid="mode-menu-trigger"]',
    );
    Array.from(controls).find(isShown)?.focus();
  });
}

/**
 * #1281 — 모드 전환 (store + core 명령 동시 발행). ModeSwitcher 와 관찰 모드 카드의
 * 「자세히 → 연구 모드」가 같은 경로를 쓴다 — 한쪽만 store 를 바꾸면 core 와 어긋난다.
 */
export function useSwitchMode(): (next: SimMode) => void {
  const setMode = useSimStore((s) => s.setMode);
  const sendCommand = useSimCommand();
  return useCallback(
    (next: SimMode) => {
      setMode(next);
      sendCommand({ type: 'setMode', mode: next });
      keepFocusOnModeControl();
    },
    [setMode, sendCommand],
  );
}
