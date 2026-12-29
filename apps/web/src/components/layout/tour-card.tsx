'use client';

import { ChevronLeft, ChevronRight, ChevronUp, X } from 'lucide-react';
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { ephemeris as ephemerisApi } from '@astro-simulator/core';
import { resolveEventJd, useTourController, type TourController } from '@/core/use-tour-controller';
import { tourStepBody } from '@/lib/tours/plan-tour-step';
import { useRulerDistance } from '@/hooks/use-ruler-distance';
import { indexBodies } from '@/lib/body-distance';
import { formatRulerDistance } from '@/lib/ruler';
import { TOURS, getTour, type TourDef } from '@/lib/tours';
import { useSimStore } from '@/store/sim-store';
import { useTourStore } from '@/store/tour-store';

/**
 * #1390 — 교육 모드 가이드 투어 카드 (ADR `docs/decisions/20261021-1390-education-tour.md` 결정 E5 · E7).
 *
 * - **한 컨테이너의 두 보기** (§교차검증 합의 8) — 투어 없음 = 목록 보기, 투어 중 = 단계 보기. 같은 `role="region"` 이라 보기
 *   전환 때 포커스 위치 계약이 이 컴포넌트 안에서 닫힌다: 시작 → 「다음」, 단계 이동 → 누른 버튼 그대로 (마지막 단계의 「완료」 는
 *   같은 요소), 종료 → 목록의 그 투어 항목.
 * - **위치** — 하단 중앙 · 타임바 (`h-16`) 위 8px, 최대 폭 560px. 375 (`max-sm`) 는 좌우 8px 전폭 바텀시트이고 최대 높이 40vh
 *   (넘치면 본문 스크롤) · 접기 → 1줄 칩. 접힘은 단계가 바뀌어도 유지한다.
 * - **키** — 포커스가 카드 안에 있을 때만: `→` 다음 · `←` 이전 · `Esc` 종료. 카드 밖은 기존 의미 그대로 (캔버스 화살표 = 회전,
 *   `Esc` = 자유시점 → 이탈 안내). `Esc` 는 window capture 에서 `preventDefault()` — `focus-quick-buttons` 의 자유시점 리스너
 *   (bubble) 가 `defaultPrevented` 로 물러난다 (표시 패널 · 모달과 같은 방식 — #1265 Amendment 1).
 * - 비모달 — 포커스 트랩 없음. 단계 제목 · 본문은 `aria-live="polite"` 로 낭독된다.
 *
 * 교육 모드가 아니면 아무것도 그리지 않지만 **마운트는 유지**한다 — 모드 전환 (= 투어 종료) 의 복원이 컨트롤러에서 돌아야 한다.
 */

/**
 * 카드 위치 — 타임바 (64px) 위 8px. 375 는 좌우 8px 전폭, `sm` 이상은 가운데 560px.
 *
 * 쌓임은 HUD 층 **한 칸 위** (`--z-hud` + 1) 다. 오른쪽 가운데의 거리 조절 (#1488 이후 `zoom-buttons`, DOM 상 카드 뒤) 이 낮은 화면에서
 * 카드와 겹치면 같은 층에서는 뒤 형제가 위에 그려지고 탭을 가져간다 (당시 줌 슬라이더로 PR #1394 qa 차단 — 375×667 에서 「×」 ·
 * 「접기」 9/9 가림). 겹치는 곳에서는 교육 모드의 1차 조작인 카드가 이긴다. 펼친 팝업 (`--z-dropdown`) 보다는 아래다.
 */
const CARD_POSITION =
  'absolute z-[calc(var(--z-hud)_+_1)] bottom-[calc(72px+var(--time-panel-h,0px))] inset-x-2 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 sm:w-[560px] sm:max-w-[calc(100vw-1rem)]';

/**
 * 단계 카드의 최대 높이. 시간 칸을 펼치면 카드가 그 위로 올라가므로 (`--time-panel-h`) 위쪽 버튼 줄에 닿지 않게, 640px 미만은 오른쪽
 * 가운데의 `+` `−` 에 닿지 않게 줄인다. 넘친 본문은 스크롤된다. 접혀 있으면 (`-999px`) 종전 높이 그대로다.
 */
const CARD_MAX_HEIGHT =
  'max-sm:max-h-[min(40vh,max(150px,calc(50dvh-122px-var(--time-panel-h,-999px))))] sm:max-h-[min(40vh,calc(100dvh-134px-var(--time-panel-h,-999px)))]';

/** #1488 — 목록은 태양과 지구를 가리지 않게 위쪽에 둔다: 왼쪽 위 세로 목록, 640px 미만은 가로로 미는 한 줄. */
const LIST_POSITION =
  'absolute z-[calc(var(--z-hud)_+_1)] inset-x-2 top-[62px] sm:inset-x-auto sm:left-2 sm:top-[62px] sm:w-[290px] sm:max-h-[calc(100dvh-136px-var(--time-panel-h,0px))] md:left-3 md:top-[70px]';

/** 카드 1차 조작 버튼 — 터치 타깃 32px 이상 (결정 E7). */
const ACTION_BUTTON =
  'inline-flex items-center justify-center gap-1 min-h-8 min-w-8 px-2.5 rounded-sm border text-body-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/60';

const DRIFT_NOTICE = '장면을 직접 바꿨습니다. 투어는 이 단계에 머뭅니다.';

/**
 * 투어 단계 거리 자의 AU 소수 자리 (#1390 PR3). 교육 모드는 관찰 카드 · 연구 패널 (거리 자 행이 있는 곳) 이 숨어 있어 카드가 거리를
 * 직접 보인다. 근원일점 (1.017 · 0.983 AU) 이 2자리 (`1.02` · `0.98`) 로는 문안 수치와 어긋나 3자리다.
 */
const TOUR_RULER_AU_DIGITS = 3;

export function TourCard() {
  const mode = useSimStore((s) => s.mode);
  const controller = useTourController();
  if (mode !== 'education') return null;
  return <TourCardView controller={controller} />;
}

function TourCardView({ controller }: { controller: TourController }) {
  const activeTourId = useTourStore((s) => s.activeTourId);
  const stepIndex = useTourStore((s) => s.stepIndex);
  const pendingTourId = useTourStore((s) => s.pendingStart?.tourId ?? null);
  const drift = useTourStore((s) => s.drift);
  const unavailable = useTourStore((s) => s.unavailable);
  const error = useTourStore((s) => s.error);
  const tour = activeTourId === null ? null : getTour(activeTourId);

  const regionRef = useRef<HTMLElement | null>(null);
  const nextRef = useRef<HTMLButtonElement | null>(null);
  const chipRef = useRef<HTMLButtonElement | null>(null);
  const collapseRef = useRef<HTMLButtonElement | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);
  const titleId = useId();
  const [collapsed, setCollapsed] = useState(false);
  /** 접기/펼치기를 누른 직후에만 반대쪽 버튼으로 포커스를 옮긴다 (누른 버튼이 언마운트돼 body 로 빠지지 않게). */
  const focusAfterToggle = useRef(false);
  /** 카드에서 끝낸 투어 — 목록이 다시 보이면 그 항목으로 포커스. */
  const endedTourIdRef = useRef<string | null>(null);
  const prevActiveRef = useRef<string | null>(activeTourId);

  // 시작 (목록 → 단계) 이면 「다음」 으로, 끝 (단계 → 목록) 이면 그 투어 항목으로.
  useEffect(() => {
    const prev = prevActiveRef.current;
    prevActiveRef.current = activeTourId;
    if (prev === null && activeTourId !== null) {
      (nextRef.current ?? chipRef.current)?.focus();
    } else if (activeTourId === null && endedTourIdRef.current !== null) {
      const id = endedTourIdRef.current;
      endedTourIdRef.current = null;
      listRef.current?.querySelector<HTMLButtonElement>(`[data-tour-id="${id}"]`)?.focus();
    }
  }, [activeTourId]);

  /**
   * 카드 안 `←` `→` 로 단계를 옮긴 직후에만 포커스를 확인한다. 이탈 안내의 「돌아가기」 에 포커스가 있으면 단계 이동이 안내를 지워
   * 포커스가 `body` 로 빠졌다 (PR #1394 qa 재검증 B2 — 12/12). 그때는 클릭 경로 (`tour-return` 의 `nextRef.focus()`) 와 같이 「다음」 으로.
   */
  const keyNavRef = useRef(false);
  useEffect(() => {
    if (!keyNavRef.current) return;
    keyNavRef.current = false;
    const active = document.activeElement;
    if (!active || active === document.body || !regionRef.current?.contains(active)) {
      nextRef.current?.focus();
    }
  }, [stepIndex]);

  useEffect(() => {
    if (!focusAfterToggle.current) return;
    focusAfterToggle.current = false;
    (collapsed ? chipRef : collapseRef).current?.focus();
  }, [collapsed]);

  const endFromCard = () => {
    endedTourIdRef.current = activeTourId;
    controller.end();
  };

  // Esc — 포커스가 카드 안일 때만 투어 종료 (window capture + preventDefault — 모듈 머리 주석).
  useEffect(() => {
    if (activeTourId === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const active = document.activeElement;
      if (!active || !regionRef.current?.contains(active)) return;
      e.preventDefault();
      endedTourIdRef.current = useTourStore.getState().activeTourId;
      controller.end();
    };
    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true });
  }, [activeTourId, controller]);

  if (tour === null) {
    return (
      <TourRegion regionRef={regionRef} titleId={titleId} list>
        <TourListView
          titleId={titleId}
          listRef={listRef}
          pendingTourId={pendingTourId}
          error={error}
          onStart={controller.start}
        />
      </TourRegion>
    );
  }

  const step = tour.steps[stepIndex];
  if (!step) return null;
  const total = tour.steps.length;
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === total - 1;
  const progressLabel = `${stepIndex + 1} / ${total}`;

  if (collapsed) {
    return (
      <TourRegion regionRef={regionRef} titleId={titleId} compact>
        <span id={titleId} className="sr-only">
          {tour.title}
        </span>
        <button
          ref={chipRef}
          type="button"
          data-testid="tour-expand"
          aria-label={`${tour.title} 투어 카드 펼치기 (${stepIndex + 1}/${total}단계)`}
          onClick={() => {
            focusAfterToggle.current = true;
            setCollapsed(false);
          }}
          className={`${ACTION_BUTTON} w-full justify-between bg-bg-surface/95 backdrop-blur border-border-subtle text-fg-primary shadow-lg`}
        >
          <span className="num">
            {stepIndex + 1}/{total} · {tour.shortTitle}
          </span>
          <ChevronUp size={14} aria-hidden="true" />
        </button>
      </TourRegion>
    );
  }

  const handleKeyDown = (e: ReactKeyboardEvent<HTMLElement>) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    if (e.key === 'ArrowRight' && !isLast) {
      keyNavRef.current = true;
      controller.next();
    }
    if (e.key === 'ArrowLeft' && !isFirst) {
      keyNavRef.current = true;
      controller.prev();
    }
  };

  const unavailableReasons = [...new Set(unavailable.map((u) => u.reason))];

  return (
    <TourRegion regionRef={regionRef} titleId={titleId} onKeyDown={handleKeyDown}>
      <div className="flex shrink-0 items-center gap-2 px-3 pt-2.5 pb-2">
        <h2 id={titleId} className="min-w-0 flex-1 truncate text-body-sm text-fg-secondary">
          {tour.title}
        </h2>
        <span data-testid="tour-progress" className="num shrink-0 text-caption text-fg-secondary">
          <span className="sr-only">단계 </span>
          {progressLabel}
        </span>
        <button
          ref={collapseRef}
          type="button"
          data-testid="tour-collapse"
          aria-label="투어 카드 접기"
          onClick={() => {
            focusAfterToggle.current = true;
            setCollapsed(true);
          }}
          className={`${ACTION_BUTTON} sm:hidden border-transparent text-fg-secondary hover:bg-bg-elevated`}
        >
          <ChevronUp size={14} aria-hidden="true" className="rotate-180" />
        </button>
        <button
          type="button"
          data-testid="tour-close"
          aria-label="투어 종료"
          title="투어 종료 (Esc)"
          onClick={endFromCard}
          className={`${ACTION_BUTTON} border-transparent text-fg-secondary hover:bg-bg-elevated`}
        >
          <X size={14} aria-hidden="true" />
        </button>
      </div>
      <div aria-hidden="true" className="mx-3 h-0.5 shrink-0 rounded-full bg-border-subtle">
        <div
          className="h-full rounded-full bg-primary transition-[width]"
          style={{
            width: `${((stepIndex + 1) / total) * 100}%`,
            transitionDuration: 'var(--duration-fast)',
          }}
        />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pt-2.5 pb-2">
        <div aria-live="polite" aria-atomic="true">
          <h3 data-testid="tour-step-title" className="text-body font-semibold text-fg-primary">
            {step.title}
          </h3>
          <p data-testid="tour-step-body" className="mt-1 text-body-sm text-fg-secondary">
            {tourStepBody(step, resolveEventJd)}
          </p>
        </div>
        {step.ruler ? (
          <TourRulerReadout anchorId={step.ruler} focusBodyId={step.camera.focus} />
        ) : null}
        {unavailableReasons.length > 0 ? (
          <p data-testid="tour-unavailable" className="mt-2 text-caption text-fg-secondary">
            {unavailableReasons.join(' · ')}
          </p>
        ) : null}
        {error !== null ? (
          <p data-testid="tour-error" role="alert" className="mt-2 text-caption text-star-m">
            {error}
          </p>
        ) : null}
        {/* 이탈 안내는 본문 스크롤 영역 **안**의 맨 아래에 붙인다 (`sticky bottom-0`). 낮은 화면 (360×640) 에서 본문이 길어도 안내 ·
            「돌아가기」 는 늘 스크롤 영역 아래 끝에 다 보이고 (종전 qa 비차단 기록 — 잘림), 스크롤 영역은 포커스 가능한 자손을
            가져 axe `scrollable-region-focusable` 를 지킨다. 영역 밖 (`shrink-0`) 으로 뺐던 판본은 그 규칙을 어겼다 (PR #1394 qa
            재검증 B1). DOM 위치 · Tab 순서는 c1cb5948 과 같다. */}
        <div role="status" className="sticky bottom-0 -mb-2 bg-bg-surface pb-2 empty:hidden">
          {drift.length > 0 ? (
            <div
              data-testid="tour-drift"
              data-drift-axes={drift.join(' ')}
              className="mt-2 flex flex-wrap items-center gap-2 rounded-sm border border-primary/40 bg-primary/10 px-2 py-1.5"
            >
              <span className="text-caption text-fg-primary">{DRIFT_NOTICE}</span>
              <button
                type="button"
                data-testid="tour-return"
                onClick={() => {
                  controller.returnToScene();
                  // 이 버튼은 장면이 돌아오면 사라진다 — 포커스를 「다음」 으로 넘겨 body 로 빠지지 않게.
                  nextRef.current?.focus();
                }}
                className={`${ACTION_BUTTON} border-primary/40 bg-primary/20 text-fg-primary hover:bg-primary/30`}
              >
                이 장면으로 돌아가기
              </button>
            </div>
          ) : null}
        </div>
      </div>
      <div className="flex shrink-0 items-center justify-between gap-2 border-t border-border-subtle px-3 py-2">
        <button
          type="button"
          data-testid="tour-prev"
          // 첫 단계에서도 포커스를 받는다 (`aria-disabled`) — 네이티브 disabled 면 「이전」 으로 첫 단계에 온 순간 포커스가 body 로 빠진다.
          aria-disabled={isFirst}
          onClick={() => {
            if (!isFirst) controller.prev();
          }}
          className={`${ACTION_BUTTON} border-border-subtle ${
            isFirst
              ? 'text-fg-disabled cursor-not-allowed'
              : 'text-fg-secondary hover:bg-bg-elevated'
          }`}
        >
          <ChevronLeft size={14} aria-hidden="true" />
          이전
        </button>
        <span className="hidden text-mini text-fg-secondary sm:inline" aria-hidden="true">
          ← → 단계 이동 · Esc 종료
        </span>
        <button
          ref={nextRef}
          type="button"
          data-testid="tour-next"
          onClick={() => (isLast ? endFromCard() : controller.next())}
          className={`${ACTION_BUTTON} border-primary/40 bg-primary/20 text-fg-primary hover:bg-primary/30`}
        >
          {isLast ? '완료' : '다음'}
          {isLast ? null : <ChevronRight size={14} aria-hidden="true" />}
        </button>
      </div>
    </TourRegion>
  );
}

/**
 * 단계가 지정한 거리 자 (기준점 A = `anchorId` · B = 단계 포커스 `focusBodyId`) 의 물리 거리 — 관찰 카드 거리 자 행 (`RulerRow`) 과
 * 같은 출처 (`useRulerDistance`). store 의 기준점이 A 이고 **현재 선택이 B 일 때만** 보인다. 줄에는 B 의 이름이 없으므로 (「태양까지
 * 거리」), 사용자가 다른 천체를 선택하면 (이탈) 그 천체의 거리를 단계 천체의 거리처럼 보이게 된다 — 그때는 숨기고 이탈 안내가 그
 * 자리를 설명한다 (PR #1397 리뷰 차단 1). 기준점을 바꿔도 같다.
 */
function TourRulerReadout({ anchorId, focusBodyId }: { anchorId: string; focusBodyId: string }) {
  const storeAnchorId = useSimStore((s) => s.rulerAnchorId);
  const selectedId = useSimStore((s) => s.selectedBodyId);
  const bodiesById = useMemo(() => indexBodies(ephemerisApi.getSolarSystem().bodies), []);
  const onStepScene = storeAnchorId === anchorId && selectedId === focusBodyId;
  const distanceM = useRulerDistance(
    onStepScene ? anchorId : null,
    onStepScene ? selectedId : null,
  );
  const anchor = bodiesById.get(anchorId);
  if (distanceM === null || anchor === undefined) return null;
  return (
    <p
      data-testid="tour-ruler"
      data-distance-m={distanceM}
      className="mt-2 flex items-baseline justify-between gap-2 text-caption"
    >
      <span className="text-fg-secondary">{anchor.nameKo}까지 거리</span>
      <span data-testid="tour-ruler-distance" className="num text-fg-primary">
        {formatRulerDistance(distanceM, TOUR_RULER_AU_DIGITS)}
      </span>
    </p>
  );
}

function TourRegion({
  regionRef,
  titleId,
  compact = false,
  list = false,
  onKeyDown,
  children,
}: {
  regionRef: RefObject<HTMLElement | null>;
  titleId: string;
  compact?: boolean;
  /** 투어 목록 — 단계 카드와 자리가 다르다. */
  list?: boolean;
  onKeyDown?: (e: ReactKeyboardEvent<HTMLElement>) => void;
  children: ReactNode;
}) {
  return (
    <section
      ref={regionRef}
      role="region"
      aria-labelledby={titleId}
      data-testid="tour-card"
      data-compact={compact ? 'true' : undefined}
      onKeyDown={onKeyDown}
      className={`${list ? LIST_POSITION : `${CARD_POSITION} ${CARD_MAX_HEIGHT}`} ${
        compact
          ? ''
          : 'flex flex-col rounded-lg border border-border-subtle bg-bg-surface/95 shadow-lg backdrop-blur'
      }`}
    >
      {children}
    </section>
  );
}

function TourListView({
  titleId,
  listRef,
  pendingTourId,
  error,
  onStart,
}: {
  titleId: string;
  listRef: RefObject<HTMLUListElement | null>;
  pendingTourId: string | null;
  error: string | null;
  onStart: (tourId: string) => void;
}) {
  return (
    <div className="flex min-h-0 flex-col gap-2 overflow-y-auto p-3">
      <div>
        <h2 id={titleId} className="text-body font-semibold text-fg-primary">
          가이드 투어
        </h2>
      </div>
      {error !== null ? (
        <p data-testid="tour-error" role="alert" className="text-caption text-star-m">
          {error}
        </p>
      ) : null}
      <ul
        ref={listRef}
        role="list"
        data-testid="tour-list"
        className="flex gap-2 max-sm:-mx-3 max-sm:overflow-x-auto max-sm:px-3 max-sm:[scrollbar-width:none] sm:flex-col"
      >
        {TOURS.map((t) => (
          <TourListItem key={t.id} tour={t} pending={pendingTourId === t.id} onStart={onStart} />
        ))}
      </ul>
    </div>
  );
}

function TourListItem({
  tour,
  pending,
  onStart,
}: {
  tour: TourDef;
  pending: boolean;
  onStart: (tourId: string) => void;
}) {
  return (
    <li className="max-sm:w-[210px] max-sm:shrink-0">
      <button
        type="button"
        data-testid={`tour-item-${tour.id}`}
        data-tour-id={tour.id}
        aria-busy={pending}
        onClick={() => onStart(tour.id)}
        className="flex h-full min-h-8 w-full flex-col items-start gap-0.5 rounded-md border border-border-subtle px-3 py-2 text-left transition-colors hover:bg-bg-elevated focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
        style={{ transitionDuration: 'var(--duration-fast)' }}
      >
        <span className="flex w-full items-center justify-between gap-2 text-body-sm text-fg-primary">
          {tour.title}
          <span className="num shrink-0 text-caption text-fg-secondary">
            {pending ? '준비 중…' : `${tour.steps.length}단계`}
          </span>
        </span>
        <span className="text-caption text-fg-secondary">{tour.summary}</span>
      </button>
    </li>
  );
}
