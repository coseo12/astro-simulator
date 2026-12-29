'use client';

import { useEffect, useRef, useState } from 'react';
// #402 / #1281 — named import 만 (namespace `scene`/`physics` 경유 금지 — SSR 500, core/src/index.ts 주석).
import { ephemeris as ephemerisApi, isRPhaseFocusable } from '@astro-simulator/core';
import { useSimStore } from '@/store/sim-store';
import { useSwitchMode } from '@/core/use-switch-mode';
import { useBodyInfo } from '@/hooks/use-body-info';
import { useBodyDistances } from '@/hooks/use-body-distances';
import {
  PERIOD_UNAVAILABLE_TEXT,
  formatKmKo,
  formatPeriodKo,
  formatSizeVsEarth,
  kindLabel,
  orbitalPeriodSeconds,
  rPhaseBlockedMessage,
} from '@/lib/body-info';
import { RulerRow } from './ruler-row';

/** 시각(`julianDate`)이 아직 없어 거리를 낼 수 없을 때. */
const DISTANCE_PENDING_TEXT = '—';
/** 모체 체인이 끊겨 거리 계산이 불가할 때 (fail-visible). */
const DISTANCE_UNAVAILABLE_TEXT = '계산 불가';
/** 카드 · 칩 공통 위치 — 왼쪽 아래. 화면이 넓으면 행성 줄 옆, 좁으면 행성 줄 위 (#1488). */
const CARD_POSITION =
  'absolute bottom-[86px] left-2 z-[var(--z-hud)] md:bottom-[92px] md:left-3 xl:bottom-3 [@media(max-height:480px)]:bottom-[62px]';

/**
 * 낮은 화면 (480px 이하) 의 최대 높이 — 위쪽 줄과 펼친 시간 칸 (`--time-panel-h`) 에 닿지 않게 한다. 768px 미만은 시간 조절이 둘째 줄이라
 * 그만큼 더 뺀다. 넘치면 스크롤된다.
 */
const CARD_LOW_SCREEN =
  'overflow-y-auto [@media(max-height:480px)_and_(min-width:768px)]:max-h-[calc(100dvh-124px-var(--time-panel-h,0px))] [@media(max-height:480px)_and_(max-width:767px)]:max-h-[calc(100dvh-172px-var(--time-panel-h,0px))]';

/**
 * #1281 — 관찰 모드 선택 천체 정보 카드 (좌하 고정).
 *
 * - 관찰 모드에서 선택 천체가 있을 때만 렌더. 연구 모드는 우 패널이 같은 역할을 한다.
 * - × 는 **카드만 접는다** — `selectedBodyId` 를 건드리지 않으므로 카메라 포커스가 유지된다
 *   (접기가 선택 해제로 이어지면 카메라가 이동한다 — 이슈 #1281 §위험).
 * - 접힘 상태는 컴포넌트 로컬. 선택이 바뀌면 다시 펼친다 — 「이전 렌더 값 비교」로 리셋하므로
 *   A 접기 → B → A 도 열리고, Esc(자유시점) → `null` → 같은 천체 재선택도 열린다.
 *   (✗ `collapsedFor: id` 방식은 A→B→A 에서 A 가 접힌 채 남아 계약과 어긋난다.)
 * - Esc 는 기존 의미(자유시점 진입, `focus-quick-buttons.tsx`)를 유지한다 — 선택이 `null` 이 되어
 *   카드도 사라진다. 카드는 Esc 를 따로 잡지 않는다.
 */
export function BodyInfoCard() {
  const mode = useSimStore((s) => s.mode);
  const selected = useSimStore((s) => s.selectedBodyId);
  const { data, parent } = useBodyInfo(selected);
  const switchMode = useSwitchMode();
  const rulerOn = useSimStore((s) => s.rulerAnchorId !== null);

  const [collapsed, setCollapsed] = useState(false);
  const [prevSelected, setPrevSelected] = useState(selected);
  if (selected !== prevSelected) {
    setPrevSelected(selected);
    setCollapsed(false);
  }

  const visible = mode === 'observe' && selected !== null && data !== null;
  const blocked = visible && !isRPhaseFocusable(selected);
  // 접혔거나 안 보이거나 차단된 동안에는 거리를 폴링하지 않는다.
  const distances = useBodyDistances(visible && !collapsed && !blocked ? selected : null);

  // 사용자가 접기/펼치기를 누른 직후에만 반대쪽 버튼으로 포커스를 옮긴다 (누른 버튼이 언마운트되어
  // 포커스가 body 로 빠지는 것을 막는다). 선택 변경에 의한 리셋에서는 포커스를 건드리지 않는다.
  const focusAfterToggle = useRef(false);
  const collapseRef = useRef<HTMLButtonElement>(null);
  const expandRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!focusAfterToggle.current) return;
    focusAfterToggle.current = false;
    (collapsed ? expandRef : collapseRef).current?.focus();
  }, [collapsed]);

  if (!visible) return null;

  const toggle = (next: boolean) => {
    focusAfterToggle.current = true;
    setCollapsed(next);
  };

  if (collapsed) {
    return (
      <button
        ref={expandRef}
        type="button"
        data-testid="body-card-expand"
        data-hud-chip
        aria-label={`${data.nameKo} 정보 카드 펼치기`}
        onClick={() => toggle(false)}
        className={`${CARD_POSITION} hud-chip rounded-lg px-3 py-2 text-body-sm text-fg-primary hover:bg-bg-elevated`}
      >
        {data.nameKo} <span aria-hidden="true">▸</span>
      </button>
    );
  }

  const collapseButton = (
    <button
      ref={collapseRef}
      type="button"
      data-testid="body-card-collapse"
      aria-label="정보 카드 접기"
      onClick={() => toggle(true)}
      className="-mr-2 -mt-1 inline-flex size-7 shrink-0 items-center justify-center rounded-md text-fg-secondary hover:text-fg-primary"
    >
      ×
    </button>
  );

  if (blocked) {
    // #403 R-Phase Allowlist 가드 — 연구 모드 우 패널과 같은 차단 문구.
    return (
      <section
        data-testid="body-card"
        data-hud-chip
        aria-label={`${data.nameKo} 정보`}
        className={`${CARD_POSITION} hud-chip w-[17.5rem] max-w-[calc(100vw-1rem)] p-3 flex items-start gap-2`}
      >
        <p
          data-testid="body-card-r-phase-blocked"
          className="text-caption text-fg-secondary flex-1"
        >
          {rPhaseBlockedMessage(data.nameKo)}
        </p>
        {collapseButton}
      </section>
    );
  }

  const distanceText = (meters: number | null | undefined) =>
    meters === undefined
      ? DISTANCE_PENDING_TEXT
      : meters === null
        ? DISTANCE_UNAVAILABLE_TEXT
        : formatKmKo(meters / 1000);
  // 위성(모체가 계 중심이 아닌 body)만 모체 거리 행을 둔다.
  const planet = parent !== null && parent.parentId != null ? parent : null;
  const periodSeconds = data.orbit ? orbitalPeriodSeconds(data, parent) : null;

  return (
    <section
      data-testid="body-card"
      data-hud-chip
      aria-label={`${data.nameKo} 정보`}
      className={`${CARD_POSITION} hud-chip w-[270px] max-w-[calc(100vw-1rem)] ${CARD_LOW_SCREEN} rounded-lg px-4 py-3 flex flex-col gap-1.5`}
    >
      <header className="flex items-start gap-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-1.5">
          <h2 data-testid="body-card-name" className="text-body font-semibold text-fg-primary">
            {data.nameKo}
          </h2>
          <span data-testid="body-card-kind" className="text-caption text-fg-secondary">
            {kindLabel(data.kind)}
          </span>
        </div>
        {collapseButton}
      </header>

      <dl className="flex flex-col gap-1 text-body-sm">
        <CardRow
          label="크기"
          value={formatSizeVsEarth(data.radius, earthRadiusM())}
          testId="body-card-size"
        />
        {planet && (
          <CardRow
            label={`${planet.nameKo}에서`}
            value={distanceText(distances === null ? undefined : distances.fromParentM)}
            testId="body-card-parent-distance"
          />
        )}
        {data.parentId != null && (
          <CardRow
            label="태양에서"
            value={distanceText(distances === null ? undefined : distances.fromSunM)}
            testId="body-card-sun-distance"
          />
        )}
        {data.orbit && (
          <CardRow
            label={`${planet?.nameKo ?? '태양'} 한 바퀴`}
            value={periodSeconds !== null ? formatPeriodKo(periodSeconds) : PERIOD_UNAVAILABLE_TEXT}
            testId="body-card-period"
          />
        )}
      </dl>

      {/* #1341 PR2 — 거리 자. 기준점은 연구 모드나 링크에서 정하므로, 켜져 있을 때만 보이고 여기서 끌 수 있다 (#1488). */}
      {rulerOn && (
        <div className="border-t border-border-subtle pt-1.5">
          <RulerRow selectedId={selected} variant="card" />
        </div>
      )}

      <button
        type="button"
        data-testid="body-card-research-link"
        title="연구 모드에서 정확한 수치 보기"
        onClick={() => switchMode('research')}
        className="self-end rounded-xs text-caption text-primary hover:underline"
      >
        자세히
      </button>
    </section>
  );
}

/** 크기 비교의 기준. */
function earthRadiusM(): number {
  return ephemerisApi.getSolarSystem().bodies.find((b) => b.id === 'earth')!.radius;
}

function CardRow({ label, value, testId }: { label: string; value: string; testId: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <dt className="text-fg-secondary shrink-0">{label}</dt>
      <dd data-testid={testId} className="text-right tabular-nums text-fg-primary">
        {value}
      </dd>
    </div>
  );
}
