import type { SimMode } from '@astro-simulator/shared';
import { useSimStore } from '@/store/sim-store';

/**
 * #1488 — 관찰 · 교육 모드가 쓰는 단순 배치. 연구 모드 (와 샌드박스) 는 엔진 · 감도 · JD 까지 모두 보이는 종전 배치를 쓴다.
 */
export function isSimpleLayout(mode: SimMode): boolean {
  return mode === 'observe' || mode === 'education';
}

export function useSimpleLayout(): boolean {
  return useSimStore((s) => isSimpleLayout(s.mode));
}

const FOCUS_RING = 'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/60';

/** 버튼 묶음 상자. */
export const SIMPLE_BAR =
  'flex items-center gap-0.5 rounded-lg border border-border-subtle bg-bg-surface/80 p-[3px] backdrop-blur';

/** 상자 안 버튼 — 높이 36px. */
export const SIMPLE_BUTTON = `inline-flex h-9 min-w-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-2.5 text-body-sm text-fg-primary transition-colors hover:bg-bg-elevated ${FOCUS_RING}`;

/** 「⋯」 메뉴 한 줄 — 아이콘 + 이름. */
export const SIMPLE_MENU_ITEM = `flex h-10 w-full items-center gap-2.5 whitespace-nowrap rounded-md px-3 text-left text-body-sm text-fg-primary transition-colors hover:bg-bg-elevated disabled:opacity-40 ${FOCUS_RING}`;
