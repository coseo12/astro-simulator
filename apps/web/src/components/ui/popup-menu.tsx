'use client';

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type FocusEvent as ReactFocusEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { nextFocusableAfter } from '@/lib/focus-trap';

const GAP_PX = 6;
const VIEWPORT_MARGIN_PX = 8;
/** 항목이 많아도 화면을 다 덮지 않게 하는 높이 — 넘치면 메뉴 안에서 스크롤한다. */
const MAX_HEIGHT_PX = 440;

export interface PopupMenuItem {
  id: string;
  label: string;
  testId: string;
  checked?: boolean;
}

export interface PopupMenuGroup {
  /** 묶음 제목. 묶음이 하나면 생략한다. */
  title?: string;
  items: PopupMenuItem[];
}

interface Position {
  left: number;
  maxHeight: number;
  top?: number;
  bottom?: number;
}

/** 트리거 좌측 정렬 + 화면 안쪽 clamp. 위아래 중 넓은 쪽으로 연다. */
function resolvePosition(trigger: HTMLElement, width: number): Position {
  const rect = trigger.getBoundingClientRect();
  const maxLeft = window.innerWidth - width - VIEWPORT_MARGIN_PX;
  const left = Math.max(VIEWPORT_MARGIN_PX, Math.min(rect.left, maxLeft));
  const above = rect.top;
  const below = window.innerHeight - rect.bottom;
  const maxHeight = Math.min(
    MAX_HEIGHT_PX,
    Math.max(0, Math.max(above, below) - GAP_PX - VIEWPORT_MARGIN_PX),
  );
  return above > below
    ? { left, maxHeight, bottom: window.innerHeight - rect.top + GAP_PX }
    : { left, maxHeight, top: rect.bottom + GAP_PX };
}

/**
 * #1488 — 하나를 고르는 펼침 메뉴 (WAI-ARIA APG Menu Button). 관찰 · 교육 모드의 배속 메뉴와 「더 보기」 가 쓴다.
 *
 * 동작 규칙은 천체 메뉴 (`body-menu.tsx`) 와 같다 — portal + fixed, 열린 동안만 Esc (window capture + `preventDefault` 라 자유 시점으로
 * 새지 않는다) · 바깥 pointerdown · resize · 포커스 이탈로 닫힘, ↓↑ Home End 로 이동, Tab 은 닫고 트리거 다음 요소로 간다.
 * 열린 동안만 `aria-controls` 를 달아 캔버스가 포커스를 가져가지 않는다 (`lib/expanded-popup.ts`).
 */
export function PopupMenu({
  label,
  testId,
  triggerTestId,
  triggerLabel,
  triggerClassName,
  width,
  groups,
  onSelect,
  children,
}: {
  /** 메뉴의 접근 가능한 이름. */
  label: string;
  testId: string;
  triggerTestId: string;
  /** 트리거에 보이는 글자만으로 뜻이 모자랄 때의 이름. */
  triggerLabel?: string;
  triggerClassName: string;
  width: number;
  groups: PopupMenuGroup[];
  onSelect: (id: string) => void;
  children: ReactNode;
}) {
  const [position, setPosition] = useState<Position | null>(null);
  const open = position !== null;
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const focusLastRef = useRef(false);
  const menuId = useId();

  const close = useCallback((restoreFocus: boolean) => {
    setPosition(null);
    if (restoreFocus) triggerRef.current?.focus();
  }, []);

  const openMenu = (focusLast: boolean) => {
    if (!triggerRef.current) return;
    focusLastRef.current = focusLast;
    setPosition(resolvePosition(triggerRef.current, width));
  };

  const items = () =>
    Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]') ?? []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      close(true);
    };
    const onPointerDown = (e: PointerEvent) => {
      if (!(e.target instanceof Node)) return;
      if (menuRef.current?.contains(e.target) || triggerRef.current?.contains(e.target)) return;
      close(false);
    };
    const onResize = () => close(false);
    window.addEventListener('keydown', onKeyDown, { capture: true });
    window.addEventListener('pointerdown', onPointerDown, { capture: true });
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('keydown', onKeyDown, { capture: true });
      window.removeEventListener('pointerdown', onPointerDown, { capture: true });
      window.removeEventListener('resize', onResize);
    };
  }, [open, close]);

  // 열린 순간 1회 — 고른 항목 (없으면 첫 항목), ↑ 로 열었으면 마지막 항목.
  useEffect(() => {
    if (!open) return;
    const all = items();
    const checked = all.find((el) => el.getAttribute('aria-checked') === 'true');
    (focusLastRef.current ? all[all.length - 1] : (checked ?? all[0]))?.focus();
  }, [open]);

  const handleTriggerKeyDown = (e: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    if (!open) openMenu(e.key === 'ArrowUp');
  };

  const handleMenuKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const all = items();
    const i = all.indexOf(e.target as HTMLButtonElement);
    let next: HTMLButtonElement | undefined;
    switch (e.key) {
      case 'ArrowDown':
        next = all[(i + 1) % all.length];
        break;
      case 'ArrowUp':
        next = all[(i - 1 + all.length) % all.length];
        break;
      case 'Home':
        next = all[0];
        break;
      case 'End':
        next = all[all.length - 1];
        break;
      case 'Tab': {
        e.preventDefault();
        const trigger = triggerRef.current;
        const after = e.shiftKey || !trigger ? null : nextFocusableAfter(trigger, menuRef.current);
        close(false);
        (after ?? trigger)?.focus();
        return;
      }
      default:
        return;
    }
    e.preventDefault();
    next?.focus();
  };

  const handleBlur = (e: ReactFocusEvent<HTMLElement>) => {
    const to = e.relatedTarget;
    if (!open || !(to instanceof Node)) return;
    if (menuRef.current?.contains(to) || triggerRef.current?.contains(to)) return;
    close(false);
  };

  // 메뉴에서 Tab 이 닿는 항목은 하나다 (고른 항목, 없으면 첫 항목). 나머지는 화살표로 옮긴다.
  const allItems = groups.flatMap((g) => g.items);
  const tabStop = allItems.find((item) => item.checked) ?? allItems[0];

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        data-testid={triggerTestId}
        aria-label={triggerLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => (open ? close(false) : openMenu(false))}
        onKeyDown={handleTriggerKeyDown}
        onBlur={handleBlur}
        className={triggerClassName}
      >
        {children}
      </button>
      {position
        ? createPortal(
            <div
              ref={menuRef}
              id={menuId}
              role="menu"
              aria-label={label}
              data-testid={testId}
              onKeyDown={handleMenuKeyDown}
              onBlur={handleBlur}
              className="fixed z-[var(--z-dropdown)] flex flex-col gap-1 overflow-y-auto rounded-lg border border-border-subtle bg-bg-surface p-1 shadow-lg"
              style={{ ...position, width }}
            >
              {groups.map((group, gi) => (
                <div key={group.title ?? gi} role="group" aria-label={group.title ?? label}>
                  {group.title ? (
                    <div
                      aria-hidden="true"
                      className="px-2.5 pb-0.5 pt-1.5 text-mini text-fg-secondary"
                    >
                      {group.title}
                    </div>
                  ) : null}
                  {group.items.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      role="menuitemradio"
                      tabIndex={item === tabStop ? 0 : -1}
                      aria-checked={item.checked === true}
                      data-testid={item.testId}
                      onClick={() => {
                        onSelect(item.id);
                        close(true);
                      }}
                      className={`flex min-h-9 w-full items-center rounded-md px-2.5 text-left text-body-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 ${
                        item.checked
                          ? 'bg-primary/20 text-fg-primary'
                          : 'text-fg-secondary hover:bg-bg-elevated focus:bg-bg-elevated'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              ))}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
