'use client';

import { useId, useState } from 'react';
import { ChevronDown, ChevronUp, Pause, Play, Rewind } from 'lucide-react';
import { time as timeApi } from '@astro-simulator/core';
import type { TimePlayback } from '@/core/use-time-playback';
import { useSimStore } from '@/store/sim-store';
import { formatSimClock, formatSimDateKo, formatSpeedKo } from '@/lib/sim-time-format';
import { PopupMenu } from '../ui/popup-menu';
import { DateTimePicker } from './date-time-picker';
import { SIMPLE_BAR, SIMPLE_BUTTON } from './simple-ui';
import { TimeEventsButton } from './time-events';
import { TimeScrubber } from './time-scrubber';

/** 배속 메뉴. `key` 는 연구 모드 배속 버튼 (`time-controls.tsx`) 과 같은 testid 를 만든다. */
const SPEEDS = [
  { key: '1s', value: timeApi.TimeScalePreset.REAL_TIME },
  { key: '1h', value: timeApi.TimeScalePreset.HOUR_PER_SEC },
  { key: '1d', value: timeApi.TimeScalePreset.DAY_PER_SEC },
  { key: '1M', value: timeApi.TimeScalePreset.MONTH_PER_SEC },
  { key: '1y', value: timeApi.TimeScalePreset.YEAR_PER_SEC },
  { key: '10y', value: timeApi.TimeScalePreset.DECADE_PER_SEC },
  { key: '100y', value: timeApi.TimeScalePreset.CENTURY_PER_SEC },
];
const SPEED_MENU_WIDTH_PX = 144;

const DIVIDER = 'h-5 w-px shrink-0 bg-border-subtle';
const PANEL_BUTTON =
  'inline-flex min-h-8 items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 text-caption transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/60';
const PANEL_BUTTON_ON = 'border-primary/40 bg-primary/20 text-fg-primary';
const PANEL_BUTTON_OFF = 'border-border-subtle text-fg-secondary hover:bg-bg-elevated';

/** 낮은 화면에서 날짜를 고르는 동안 숨긴다 — 입력이 이 줄 안으로 들어와 칸이 높아지지 않는다 (투어 카드가 놓일 자리를 남긴다). */
const HIDE_WHILE_PICKING = '[@media(max-height:480px)]:hidden';

/** 시간 줄과 펼친 칸의 간격 (px) — 아래 `gap-1.5`. */
const PANEL_GAP_PX = 6;

/** 펼친 칸이 차지하는 높이를 `--time-panel-h` 로 알린다 — 안내 문구와 투어 목록이 그만큼 비켜 선다. 접으면 지운다. */
function publishPanelHeight(el: HTMLDivElement) {
  const root = document.documentElement;
  const observer = new ResizeObserver(() =>
    root.style.setProperty('--time-panel-h', `${el.offsetHeight + PANEL_GAP_PX}px`),
  );
  observer.observe(el);
  return () => {
    observer.disconnect();
    root.style.removeProperty('--time-panel-h');
  };
}

/**
 * #1488 — 관찰 · 교육 모드의 한 줄 시간 조절: 재생 · 날짜 · 1초에 얼마 · 지금 · 펼치기.
 * 펼치면 1900~2100 막대 · 거꾸로 · 날짜 고르기 · 천문 현상이 나온다.
 *
 * 관찰 모드는 아래쪽에 행성 줄이 있어 위에, 교육 모드는 투어 목록이 위에 있어 아래에 둔다. 펼친 칸은 화면 안쪽으로 열린다.
 */
export function TimePill({ playback, atTop }: { playback: TimePlayback; atTop: boolean }) {
  const { isPaused, nextScale, play, pause, setSpeed, toggleReverse, jumpToNow } = playback;
  const [expanded, setExpanded] = useState(false);
  const [picking, setPicking] = useState(false);
  const panelId = useId();
  const reverse = nextScale < 0;
  const speed = Math.abs(nextScale);
  const whilePicking = picking ? HIDE_WHILE_PICKING : '';
  const PanelIcon = expanded === atTop ? ChevronUp : ChevronDown;

  const panel = expanded ? (
    <div
      ref={publishPanelHeight}
      id={panelId}
      data-testid="time-panel"
      className="pointer-events-auto flex w-[470px] max-w-full flex-col gap-2 rounded-lg border border-border-subtle bg-bg-surface/95 px-3.5 py-2.5 shadow-lg backdrop-blur"
    >
      <TimeScrubber simple />
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          data-testid="time-reverse"
          aria-pressed={reverse}
          onClick={toggleReverse}
          className={`${PANEL_BUTTON} ${reverse ? PANEL_BUTTON_ON : PANEL_BUTTON_OFF} ${whilePicking}`}
        >
          <Rewind size={14} aria-hidden="true" className="max-sm:hidden" />
          거꾸로
        </button>
        <button
          type="button"
          data-testid="time-pick-date"
          aria-expanded={picking}
          data-stays-open=""
          onClick={() => setPicking((v) => !v)}
          className={`${PANEL_BUTTON} ${picking ? PANEL_BUTTON_ON : PANEL_BUTTON_OFF}`}
        >
          날짜 고르기
        </button>
        <span className={`contents ${whilePicking}`}>
          <TimeEventsButton labeled />
        </span>
        <button
          type="button"
          data-testid="time-now-panel"
          onClick={jumpToNow}
          className={`${PANEL_BUTTON} ${PANEL_BUTTON_OFF} md:hidden ${whilePicking}`}
        >
          지금
        </button>
        <span className={`ml-auto ${whilePicking}`}>
          <TimeClock />
        </span>
        {picking ? (
          <div className="basis-full [@media(max-height:480px)]:-my-2 [@media(max-height:480px)]:basis-auto">
            <DateTimePicker local />
          </div>
        ) : null}
      </div>
    </div>
  ) : null;

  return (
    <div
      data-testid="timebar"
      data-placement={atTop ? 'top' : 'bottom'}
      className={`pointer-events-none absolute z-[calc(var(--z-hud)_+_1)] flex flex-col items-center gap-1.5 ${
        atTop
          ? // 768~1023px 에서는 화면 가운데가 왼쪽 버튼 묶음과 겹쳐, 왼쪽 묶음 (254px) 과 「⋯」 (60px) 사이의 가운데에 둔다.
            'inset-x-2 top-[60px] md:left-[254px] md:right-[60px] md:top-3 lg:inset-x-3'
          : 'inset-x-2 bottom-2.5 md:bottom-3.5'
      }`}
    >
      {atTop ? null : panel}
      <div className={`${SIMPLE_BAR} pointer-events-auto max-w-full`} data-testid="time-controls">
        <button
          type="button"
          data-testid={isPaused ? 'time-play' : 'time-pause'}
          aria-label={isPaused ? '재생' : '일시정지'}
          title={isPaused ? '재생' : '일시정지'}
          onClick={isPaused ? play : pause}
          className={`${SIMPLE_BUTTON} bg-primary/25 px-0`}
        >
          {isPaused ? (
            <Play size={16} fill="currentColor" aria-hidden="true" />
          ) : (
            <Pause size={16} fill="currentColor" aria-hidden="true" />
          )}
        </button>
        <TimeDate />
        <span className={DIVIDER} aria-hidden="true" />
        <PopupMenu
          label="빠르기 고르기"
          testId="time-speed-menu"
          triggerTestId="time-speed-trigger"
          triggerClassName={`${SIMPLE_BUTTON} tabular-nums`}
          width={SPEED_MENU_WIDTH_PX}
          groups={[
            {
              items: SPEEDS.map((s) => ({
                id: s.key,
                label: `1초에 ${formatSpeedKo(s.value)}`,
                testId: `time-preset-${s.key}`,
                checked: s.value === speed,
              })),
            },
          ]}
          onSelect={(key) => setSpeed(SPEEDS.find((s) => s.key === key)!.value)}
        >
          <span className="text-fg-secondary">{reverse ? '거꾸로' : '1초에'}</span>
          {formatSpeedKo(speed)}
          <ChevronDown size={13} aria-hidden="true" />
        </PopupMenu>
        <span className={`${DIVIDER} max-md:hidden`} aria-hidden="true" />
        <button
          type="button"
          data-testid="time-now"
          title="현재 시각으로 이동 (빠르기 유지)"
          onClick={jumpToNow}
          className={`${SIMPLE_BUTTON} max-md:hidden`}
        >
          지금
        </button>
        <button
          type="button"
          data-testid="time-expand"
          aria-label={expanded ? '시간 조절 접기' : '시간 조절 더 보기'}
          title={expanded ? '시간 조절 접기' : '시간 조절 더 보기'}
          aria-expanded={expanded}
          data-stays-open=""
          aria-controls={expanded ? panelId : undefined}
          onClick={() => setExpanded((v) => !v)}
          className={`${SIMPLE_BUTTON} px-0 text-fg-secondary`}
        >
          <PanelIcon size={16} aria-hidden="true" />
        </button>
      </div>
      {atTop ? panel : null}
    </div>
  );
}

/** 날짜 글자만 따로 구독한다 — 매 프레임 바뀌는 시각이 버튼 묶음 전체를 다시 그리지 않게, 날짜가 바뀔 때만 그린다. */
function TimeDate() {
  const text = useSimStore((s) => formatSimDateKo(s.julianDate));
  return (
    <span
      data-testid="time-date"
      className="min-w-[8.75rem] whitespace-nowrap px-1.5 max-[359px]:min-w-0 max-[359px]:px-0.5 text-center text-body-sm tabular-nums text-fg-primary"
    >
      {text}
    </span>
  );
}

function TimeClock() {
  const text = useSimStore((s) => formatSimClock(s.julianDate));
  return (
    <span
      data-testid="time-clock"
      className="whitespace-nowrap text-caption tabular-nums text-fg-secondary"
    >
      {text}
    </span>
  );
}
