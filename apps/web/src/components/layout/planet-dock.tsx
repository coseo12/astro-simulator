'use client';

import { useEffect, useMemo, useRef } from 'react';
import { Plus } from 'lucide-react';
// named import 만 — `@astro-simulator/core` namespace 경유는 SSR 500 (body-menu.tsx 상단 주석 동형).
import { ephemeris as ephemerisApi, isRPhaseFocusable } from '@astro-simulator/core';
import { useSimCommand } from '@/core/sim-context';
import { KIND_LABEL } from '@/lib/body-info';
import { useSimStore } from '@/store/sim-store';
import { PopupMenu } from '../ui/popup-menu';

/** 줄에 늘 보이는 천체 — 태양과 여덟 행성, 태양에서 가까운 순. */
const DOCK_IDS = [
  'sun',
  'mercury',
  'venus',
  'earth',
  'mars',
  'jupiter',
  'saturn',
  'uranus',
  'neptune',
];

/** 「더 보기」 묶음 순서. */
const MORE_KINDS = ['moon', 'dwarf-planet', 'asteroid', 'comet'];
const MORE_MENU_WIDTH_PX = 176;

/** 가로로 눕힌 휴대폰처럼 낮은 화면에서는 동그라미와 이름을 한 줄에 놓아 높이를 줄인다. */
const DOCK_ITEM =
  'flex w-[58px] [@media(max-height:480px)]:h-8 [@media(max-height:480px)]:w-auto [@media(max-height:480px)]:flex-row [@media(max-height:480px)]:px-2 [@media(max-height:480px)]:py-0 shrink-0 flex-col items-center gap-1 rounded-md pb-1 pt-1.5 text-caption transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/60';
const DOCK_ITEM_ON = 'bg-primary/25 text-fg-primary';
const DOCK_ITEM_OFF = 'text-fg-secondary hover:bg-bg-elevated';

/**
 * #1488 — 관찰 모드 아래쪽의 행성 고르기 줄. 누르면 그 천체로 간다.
 *
 * testid 는 천체 메뉴 (`body-menu.tsx`) 와 같은 이름을 쓴다 (`focus-<id>` · `body-menu-trigger`) — 두 부품은 모드가 달라 함께 뜨지 않고,
 * 「그 천체로 가는 버튼」 이라는 뜻이 같다.
 */
export function PlanetDock() {
  const selected = useSimStore((s) => s.selectedBodyId);
  const sendCommand = useSimCommand();
  const scrollerRef = useRef<HTMLDivElement | null>(null);

  const { docked, more } = useMemo(() => {
    const bodies = ephemerisApi.getSolarSystem().bodies.filter((b) => isRPhaseFocusable(b.id));
    return {
      docked: DOCK_IDS.flatMap((id) => bodies.find((b) => b.id === id) ?? []),
      more: MORE_KINDS.map((kind) => ({
        title: KIND_LABEL[kind] ?? kind,
        bodies: bodies.filter((b) => b.kind === kind && !DOCK_IDS.includes(b.id)),
      })).filter((g) => g.bodies.length > 0),
    };
  }, []);

  const selectedElsewhere = more.some((g) => g.bodies.some((b) => b.id === selected));

  // 좁은 화면에서는 줄이 가로로 넘친다 — 고른 천체를 가운데로 데려온다.
  useEffect(() => {
    const scroller = scrollerRef.current;
    const item = scroller?.querySelector<HTMLElement>('[data-selected="true"]');
    if (!scroller || !item) return;
    scroller.scrollTo?.({
      left: item.offsetLeft - (scroller.clientWidth - item.offsetWidth) / 2,
      behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
  }, [selected]);

  const focusOn = (bodyId: string) => sendCommand({ type: 'focusOn', bodyId });

  return (
    <nav
      aria-label="행성 고르기"
      data-testid="planet-dock"
      data-r1-region="shortcut-bar"
      className="absolute inset-x-2 bottom-2 z-[var(--z-hud)] mx-auto w-fit max-w-[calc(100%-1rem)] rounded-lg border border-border-subtle bg-bg-surface/80 backdrop-blur md:bottom-3"
    >
      <div
        ref={scrollerRef}
        className="relative flex gap-0.5 overflow-x-auto p-1.5 [scrollbar-width:none]"
      >
        {docked.map((b) => {
          const active = selected === b.id;
          return (
            <button
              key={b.id}
              type="button"
              data-testid={`focus-${b.id}`}
              data-selected={active}
              aria-pressed={active}
              onClick={() => focusOn(b.id)}
              className={`${DOCK_ITEM} ${active ? DOCK_ITEM_ON : DOCK_ITEM_OFF}`}
            >
              <span
                aria-hidden="true"
                className="size-[22px] rounded-full [@media(max-height:480px)]:size-3.5 shadow-[inset_-5px_-4px_7px_rgba(0,0,0,0.55)]"
                style={{ background: b.colorHint?.hex }}
              />
              {b.nameKo}
            </button>
          );
        })}
        <span data-selected={selectedElsewhere} className="flex shrink-0">
          <PopupMenu
            label="다른 천체 고르기"
            testId="body-menu"
            triggerTestId="body-menu-trigger"
            triggerClassName={`${DOCK_ITEM} ${selectedElsewhere ? DOCK_ITEM_ON : DOCK_ITEM_OFF}`}
            width={MORE_MENU_WIDTH_PX}
            groups={more.map((g) => ({
              title: g.title,
              items: g.bodies.map((b) => ({
                id: b.id,
                label: b.nameKo,
                testId: `focus-${b.id}`,
                checked: selected === b.id,
              })),
            }))}
            onSelect={focusOn}
          >
            <span
              aria-hidden="true"
              className="flex size-[22px] [@media(max-height:480px)]:size-3.5 items-center justify-center rounded-full border border-border-default"
            >
              <Plus size={12} />
            </span>
            더 보기
          </PopupMenu>
        </span>
      </div>
    </nav>
  );
}
