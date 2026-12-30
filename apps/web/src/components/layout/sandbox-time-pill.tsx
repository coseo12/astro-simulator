'use client';

import { ChevronDown, Pause, Play } from 'lucide-react';
import { time as timeApi } from '@astro-simulator/core';
import { useSimWhatIf } from '@/core/sim-context';
import { useSandboxPlayback, useSandboxReading } from '@/core/use-sandbox-playback';
import { formatElapsed } from '@/lib/sandbox/describe-result';
import { formatSpeedKo } from '@/lib/sim-time-format';
import { PopupMenu } from '../ui/popup-menu';
import { SIMPLE_BAR, SIMPLE_BUTTON } from './simple-ui';

const SPEEDS = [
  { key: '1d', value: timeApi.TimeScalePreset.DAY_PER_SEC },
  { key: '1M', value: timeApi.TimeScalePreset.MONTH_PER_SEC },
  { key: '1y', value: timeApi.TimeScalePreset.YEAR_PER_SEC },
];
const SPEED_MENU_WIDTH_PX = 144;
const NOTHING_ELAPSED = () => null;

/** #1501 — 샌드박스의 시간 줄: 재생 · 실험을 시작한 뒤 흐른 시간 · 빠르기. 날짜가 뜻이 없어 관찰 모드의 줄과 나눈다. */
export function SandboxTimePill() {
  const { ready, isPaused, speed, play, pause, setSpeed } = useSandboxPlayback();
  const elapsed = useSandboxReading(useSimWhatIf()?.elapsedDays ?? NOTHING_ELAPSED);
  return (
    <div
      data-testid="timebar"
      data-placement="top"
      className="pointer-events-none absolute inset-x-2 top-[60px] z-[calc(var(--z-hud)_+_1)] flex justify-center md:top-3"
    >
      <div className={`${SIMPLE_BAR} pointer-events-auto`} data-testid="time-controls">
        <button
          type="button"
          data-testid={isPaused ? 'time-play' : 'time-pause'}
          aria-label={isPaused ? '재생' : '일시정지'}
          title={isPaused ? '재생' : '일시정지'}
          disabled={!ready}
          onClick={isPaused ? play : pause}
          className={`${SIMPLE_BUTTON} disabled:opacity-50 bg-primary/25 px-0`}
        >
          {isPaused ? (
            <Play size={16} fill="currentColor" aria-hidden="true" />
          ) : (
            <Pause size={16} fill="currentColor" aria-hidden="true" />
          )}
        </button>
        <span
          data-testid="sandbox-elapsed"
          className="min-w-[7.5rem] whitespace-nowrap px-1.5 text-center text-body-sm tabular-nums text-fg-primary"
        >
          {elapsed === null ? '시작 전' : formatElapsed(elapsed)}
        </span>
        <span className="h-5 w-px shrink-0 bg-border-subtle" aria-hidden="true" />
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
          <span className="text-fg-secondary">1초에</span>
          {formatSpeedKo(speed)}
          <ChevronDown size={13} aria-hidden="true" />
        </PopupMenu>
      </div>
    </div>
  );
}
