'use client';

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type FocusEvent as ReactFocusEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { Layers } from 'lucide-react';
import { DISPLAY_TOGGLES, type DisplayToggleDef } from '@/core/display-toggles';
import { useDisplayToggle } from '@/core/use-display-toggle';
import { nextFocusableAfter } from '@/lib/focus-trap';
import { useSimStore } from '@/store/sim-store';
import { SIMPLE_MENU_ITEM } from './simple-ui';

/**
 * #1265 — 상단 바 우측 「표시」 버튼 + 비모달 드롭다운 패널 (ADR `20260927-1265` 결정 6).
 *
 * ## 모달(`ui/modal.tsx`)과 다른 점 — 비모달 disclosure
 *   - backdrop 없음 · `aria-modal` 없음 · 캔버스 조작 유지. 패널 밖 `pointerdown` 은 닫기 (포커스 복원 없음).
 *   - **Tab 을 가두지 않는다** — 비모달 팝오버에 focus trap 을 두지 않는다 (WAI-ARIA APG, 교차검증 반영).
 *     Tab 은 토글 4개를 차례로 지나 패널 밖으로 나간다 (계약 D14 「Tab 으로 토글 4개 순회」는 선형 순회).
 *   - **포커스 순서는 패널이 트리거 바로 뒤에 있는 것처럼 잇는다** (WCAG 2.4.3, PR #1268 cross-validate 5-A).
 *     portal 이라 DOM 상 패널은 문서 끝이다 — 그대로 두면 마지막 토글의 Tab 이 문서 끝으로 빠진다. 그래서
 *     트리거 Tab → 첫 토글 · 첫 토글 Shift+Tab → 트리거 · 마지막 토글 Tab → 패널을 닫고 트리거 다음 요소로 잇는다.
 *     가두는 것이 아니라 나가는 목적지만 DOM 순서에 맞춘다.
 *   - 창 `resize` 와 **트리거 위치가 바뀐 스크롤**에서 닫는다 — `fixed` 좌표가 트리거와 어긋나는 것을 재계산 대신
 *     제거한다. 무관한 목록 · 단축 바 스크롤에는 유지한다 (모든 스크롤에서 닫으면 Tab 이 일으킨 단축 바 스크롤이 한
 *     프레임 늦게 도착해 방금 연 패널을 닫았다 — PR #1268 qa 실측).
 *   - 포커스가 트리거와 패널을 둘 다 벗어나면 닫는다 (키보드로 빠져나가는 양방향이 같은 결과).
 *
 * ## 모달과 같은 점
 *   - `createPortal(document.body)` + `fixed` + `z-[var(--z-dropdown)]`. (i) 모바일 우측 그룹이
 *     `overflow-x-auto` 라 절대 위치 자식이 잘리고 (`top-bar.tsx`), (ii) 헤더 쌓임 맥락(`z-hud`) 안에서는
 *     사이드 패널 아래로 깔리며, (iii) canvas 합성 레이어가 형제 DOM 을 가린다 (#704 D-T2).
 *   - 닫히면 언마운트 — 서버 렌더 시점에는 항상 `null` 이라 `document` 접근 경로가 없다.
 *
 * ## Esc — window **capture** 단계 + `preventDefault()`
 *   capture 단계는 등록 순서와 무관하게 `focus-quick-buttons` 의 Esc→자유시점 리스너 (bubble) 보다 먼저 돈다.
 *   여기서 패널을 닫으면 자유시점 리스너가 돌 때는 패널이 **이미 없다** — 선택 변경 여부와 무관하게 항상 그렇다
 *   (PR #1268 변이 c 실측). 그래서 자유시점 쪽 차단은 DOM 속성이 아니라 `defaultPrevented` 한 신호가 전담한다
 *   (ADR `20260927-1265` Amendment 1 — 패널 속성 가드는 도달 가능한 결정 상태가 없어 제거했다).
 */

/** 트리거 아래 패널 간격 (px). */
const PANEL_GAP_PX = 4;
/** 패널이 뷰포트 가장자리에 붙지 않게 두는 최소 여백 (px). */
const VIEWPORT_MARGIN_PX = 8;
/** 패널 폭 (px) — 배치 clamp 가 쓰므로 클래스(`w-60`)가 아니라 이 값 하나로 그린다 (종전 `w-60` = 240px 와 같은 값). */
const PANEL_WIDTH_PX = 240;

interface PanelPosition {
  top: number;
  right: number;
}

/**
 * 트리거 우측 정렬 + 뷰포트 안쪽 clamp (양쪽).
 * #1313 — 모바일 「⋯」 패널 안에서는 트리거가 화면 왼쪽(x≈54–86)에 놓여, 우측 정렬만 하면 패널 왼쪽 끝이 −154 로 화면
 * 밖에 열렸다 (verify:1265 「⋯」 게이트 375 실측). 왼쪽 여백도 지키도록 `right` 상한을 둔다. 우측 상단 트리거 (1280 등)
 * 는 상한에 닿지 않아 배치가 같다.
 */
function resolvePanelPosition(trigger: HTMLElement): PanelPosition {
  const rect = trigger.getBoundingClientRect();
  const maxRight = window.innerWidth - PANEL_WIDTH_PX - VIEWPORT_MARGIN_PX;
  return {
    top: rect.bottom + PANEL_GAP_PX,
    right: Math.max(VIEWPORT_MARGIN_PX, Math.min(window.innerWidth - rect.right, maxRight)),
  };
}

export function DisplayPanel({ menuItem = false }: { menuItem?: boolean } = {}) {
  const open = useSimStore((s) => s.displayPanelOpen);
  const setOpen = useSimStore((s) => s.setDisplayPanelOpen);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [position, setPosition] = useState<PanelPosition | null>(null);
  const panelId = useId();
  const titleId = useId();

  const close = useCallback(
    (restoreFocus: boolean) => {
      setOpen(false);
      if (restoreFocus) triggerRef.current?.focus();
    },
    [setOpen],
  );

  const handleTriggerClick = () => {
    if (open) {
      close(false);
      return;
    }
    if (triggerRef.current) setPosition(resolvePanelPosition(triggerRef.current));
    setOpen(true);
  };

  // 열린 동안만 전역 리스너 — Esc (capture) · 패널 밖 pointerdown · resize · scroll.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      close(true);
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target;
      if (!(target instanceof Node)) return;
      if (panelRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      close(false);
    };
    // resize · scroll — `fixed` 좌표가 트리거와 어긋나는 것을 재계산 대신 닫아서 없앤다.
    const onResize = () => close(false);
    // scroll 은 **트리거 위치가 바뀐 경우에만** 닫는다 — 열 때의 배치와 지금 트리거로 계산한 배치를 정확 비교한다
    // (배치 식이 같으므로 이것이 「fixed 좌표가 트리거와 어긋났다」 의 술어 그 자체다). capture 로 받는다 — 요소 scroll 은
    // bubble 하지 않는다. 모든 스크롤에서 닫던 판본은 Tab 이 일으킨 좌측 단축 바 스크롤이 한 프레임 늦게 도착해 방금
    // 연 패널을 닫았다 (PR #1268 qa 실측 — ADR Amendment 1 에 번복 기록).
    const onScroll = () => {
      const trigger = triggerRef.current;
      if (!trigger || !position) return;
      const now = resolvePanelPosition(trigger);
      if (now.top !== position.top || now.right !== position.right) close(false);
    };
    window.addEventListener('keydown', onKeyDown, { capture: true });
    window.addEventListener('pointerdown', onPointerDown, { capture: true });
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onScroll, { capture: true, passive: true });
    return () => {
      window.removeEventListener('keydown', onKeyDown, { capture: true });
      window.removeEventListener('pointerdown', onPointerDown, { capture: true });
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onScroll, { capture: true });
    };
  }, [open, close, position]);

  // 열리면 첫 토글로 포커스 (키보드 사용자가 Enter 직후 바로 Tab 순회를 시작하게).
  useEffect(() => {
    if (!open) return;
    panelRef.current?.querySelector<HTMLButtonElement>('[data-display-toggle]')?.focus();
  }, [open]);

  const toggleButtons = () =>
    Array.from(panelRef.current?.querySelectorAll<HTMLElement>('[data-display-toggle]') ?? []);

  // 트리거 Tab — 열려 있으면 (DOM 상 문서 끝에 있는) 첫 토글로 잇는다.
  const handleTriggerKeyDown = (e: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (!open || e.key !== 'Tab' || e.shiftKey) return;
    const first = toggleButtons()[0];
    if (!first) return;
    e.preventDefault();
    first.focus();
  };

  // 패널 경계의 Tab — 첫 토글 Shift+Tab → 트리거 (패널 유지) / 마지막 토글 Tab → 닫고 트리거 다음 요소.
  const handlePanelKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Tab') return;
    const buttons = toggleButtons();
    const trigger = triggerRef.current;
    if (!trigger || buttons.length === 0) return;
    if (e.shiftKey && e.target === buttons[0]) {
      e.preventDefault();
      trigger.focus();
      return;
    }
    if (!e.shiftKey && e.target === buttons[buttons.length - 1]) {
      e.preventDefault();
      const next = nextFocusableAfter(trigger, panelRef.current);
      close(false);
      // 이어 갈 요소가 없으면 트리거로 — 언마운트되는 토글에 포커스가 남아 body 로 떨어지지 않게.
      (next ?? trigger).focus();
    }
  };

  // 포커스가 트리거와 패널을 **둘 다** 벗어나면 닫는다 (cross-validate Q3-1 — 마지막 토글 Tab 경로와 대칭).
  // 예: 첫 토글 Shift+Tab → 트리거 (패널 유지) → 다시 Shift+Tab. `relatedTarget` 이 없으면 (창 전환 · 비포커스
  // 영역 클릭) 판단하지 않는다 — 클릭은 패널 밖 `pointerdown` 이 이미 닫는다.
  const handleBlur = (e: ReactFocusEvent<HTMLElement>) => {
    if (!open) return;
    const to = e.relatedTarget;
    if (!(to instanceof Node)) return;
    if (panelRef.current?.contains(to) || triggerRef.current?.contains(to)) return;
    close(false);
  };

  // 열린 채 언마운트되면 store 가 열림으로 남아 상단 바 자동 숨김이 영구 억제된다 — 수명 경계에서 닫는다.
  useEffect(() => () => setOpen(false), [setOpen]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        data-testid="display-panel-toggle"
        aria-expanded={open}
        // 패널은 열릴 때만 존재한다 — 닫힌 동안 없는 id 를 가리키지 않는다.
        aria-controls={open ? panelId : undefined}
        title="별 배경 · 구름 · 야간 불빛 · 궤도선 · 이름 라벨 · 소행성대 · 카이퍼 벨트 · 혜성 꼬리 · 태양 코로나 · 태양 흑점 · 플레어 · 홍염 · 궤적 켜고 끄기"
        onClick={handleTriggerClick}
        onKeyDown={handleTriggerKeyDown}
        onBlur={handleBlur}
        className={
          menuItem
            ? SIMPLE_MENU_ITEM
            : 'num text-caption shrink-0 whitespace-nowrap max-sm:inline-flex max-sm:items-center bg-bg-surface/80 backdrop-blur border border-border-subtle rounded-sm px-2 py-1 text-fg-secondary hover:bg-bg-elevated transition-colors'
        }
        style={{ transitionDuration: 'var(--duration-fast)' }}
      >
        {/* #1281 — 모바일(`max-sm`)은 아이콘만, 라벨은 `sr-only` 로 접근 가능한 이름 보존 (계약 D9(d)). */}
        <Layers
          size={menuItem ? 16 : 14}
          aria-hidden="true"
          className={menuItem ? undefined : 'sm:hidden'}
        />
        <span className={menuItem ? undefined : 'max-sm:sr-only'}>
          {menuItem ? '표시 설정' : '표시'}
        </span>
      </button>
      {open && position
        ? createPortal(
            <div
              ref={panelRef}
              id={panelId}
              role="group"
              aria-labelledby={titleId}
              data-testid="display-panel"
              onKeyDown={handlePanelKeyDown}
              onBlur={handleBlur}
              className="fixed z-[var(--z-dropdown)] bg-bg-surface border border-border-subtle rounded-sm p-3 shadow-lg overflow-y-auto"
              // #1329 PR2 — 8번째 행 (혜성 꼬리) 이 들어오며 소프트웨어 렌더 (비활성 사유 4줄) · 375×667 에서 패널이 뷰포트
              // 아래로 넘쳤다 (verify:1265 「⋯」 경유 게이트 — 패널 bottom 687.75 > 667). 뷰포트 안 높이로 자르고 패널 안에서
              // 스크롤한다. 패널 안 스크롤은 트리거 위치를 바꾸지 않아 위 `onScroll` 의 닫기 조건에 걸리지 않는다.
              style={{
                top: position.top,
                right: position.right,
                width: PANEL_WIDTH_PX,
                maxHeight: `calc(100dvh - ${position.top + VIEWPORT_MARGIN_PX}px)`,
              }}
            >
              <p id={titleId} className="text-caption text-fg-secondary mb-2">
                표시
              </p>
              <ul className="flex flex-col gap-1">
                {DISPLAY_TOGGLES.map((def) => (
                  <li key={def.id}>
                    <DisplayToggleButton def={def} />
                  </li>
                ))}
              </ul>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

function DisplayToggleButton({ def }: { def: DisplayToggleDef }) {
  const intent = useSimStore((s) => s[def.intentKey]);
  const caps = useSimStore((s) => s.displayCapabilities);
  const toggle = useDisplayToggle();
  const reasonId = useId();
  const reason = def.disabledReason(caps);
  const pressed = def.pressed(intent, caps);
  const disabled = reason !== null;

  return (
    <button
      type="button"
      data-testid={`display-toggle-${def.id}`}
      data-display-toggle=""
      aria-pressed={pressed}
      aria-disabled={disabled}
      aria-describedby={disabled ? reasonId : undefined}
      title={reason ?? undefined}
      // 가용성 차단은 `toggle()` 안에서만 한다 (`use-display-toggle.ts`) — 여기서 한 번 더 거르지 않는다.
      onClick={() => toggle(def.id)}
      className={`w-full flex items-start justify-between gap-2 text-left rounded-sm border px-2 py-1 transition-colors ${
        disabled
          ? 'border-border-subtle bg-bg-surface cursor-not-allowed'
          : pressed
            ? 'border-primary/40 bg-primary/20 hover:bg-primary/30'
            : 'border-border-subtle bg-bg-surface hover:bg-bg-elevated'
      }`}
      style={{ transitionDuration: 'var(--duration-fast)' }}
    >
      {/* 접근 가능한 이름 = 라벨만. 사유는 `aria-describedby` 로 **한 번** 읽힌다 — 사유 span 을 aria-hidden 으로
          이름 계산에서 빼지 않으면 이름과 설명에서 두 번 읽힌다 (PR #1268 cross-validate 5-B). describedby 는
          aria-hidden 노드도 텍스트로 쓴다. 켜짐/꺼짐 표기는 `aria-pressed` 와 같은 정보라 이름에서 뺀다. */}
      <span className="flex flex-col">
        <span className={`text-caption ${disabled ? 'text-fg-secondary' : 'text-fg-primary'}`}>
          {def.label}
        </span>
        {disabled ? (
          <span id={reasonId} aria-hidden="true" className="text-mini text-fg-secondary">
            {reason}
          </span>
        ) : null}
      </span>
      <span aria-hidden="true" className="num text-mini text-fg-secondary shrink-0">
        {pressed ? '켜짐' : '꺼짐'}
      </span>
    </button>
  );
}
