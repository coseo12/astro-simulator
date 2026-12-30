'use client';

import { useCallback, useId } from 'react';
import { useSimWhatIf } from '@/core/sim-context';
import { useSandboxController } from '@/core/use-sandbox-controller';
import { useSandboxPlayback, useSandboxReading } from '@/core/use-sandbox-playback';
import { describeResult } from '@/lib/sandbox/describe-result';
import { EXPERIMENTS, getExperiment, type Experiment } from '@/lib/sandbox/experiments';
import { useSandboxStore } from '@/store/sandbox-store';

const PANEL = 'rounded-lg border border-border-subtle bg-bg-surface/90 backdrop-blur';
const FOCUS_RING = 'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/60';
const LAYER = 'z-[calc(var(--z-hud)_+_1)]';

/** 장면의 선 색 (`what-if-view.ts`) 과 같다. */
const CHANGED_PATH_COLOR = '#ffb45e';

/**
 * #1501 — 샌드박스 「만약에 실험」 화면: 실험 고르기 · 카드 · 선 설명. 샌드박스 모드에서만 마운트한다 — 마운트가 곧 입장이고
 * 언마운트가 곧 퇴장이다 (`use-sandbox-controller.ts`).
 */
export function SandboxPanel() {
  useSandboxController();
  return (
    <>
      <ExperimentList />
      <Legend />
      <ExperimentCard />
    </>
  );
}

/** 왼쪽 위 목록. 640px 미만은 시간 줄 아래 가로로 미는 한 줄이다. */
function ExperimentList() {
  const selected = useSandboxStore((s) => s.experimentId);
  const select = useSandboxStore((s) => s.select);
  return (
    <div
      role="radiogroup"
      aria-label="실험 고르기"
      data-testid="sandbox-list"
      className={`absolute ${LAYER} inset-x-2 top-[112px] flex gap-1.5 overflow-x-auto [scrollbar-width:none] sm:inset-x-auto sm:left-2 sm:top-[62px] sm:w-[236px] sm:max-h-[calc(100dvh-74px)] sm:flex-col sm:gap-0.5 sm:overflow-y-auto sm:rounded-lg sm:border sm:border-border-subtle sm:bg-bg-surface/90 sm:p-1.5 sm:backdrop-blur md:left-3 md:top-[70px]`}
    >
      <p
        aria-hidden="true"
        className="px-2 pb-1 pt-0.5 text-caption text-fg-secondary max-sm:hidden"
      >
        만약에 …
      </p>
      {EXPERIMENTS.map((e) => {
        const on = e.id === selected;
        return (
          <button
            key={e.id}
            type="button"
            role="radio"
            aria-checked={on}
            data-testid={`sandbox-experiment-${e.id}`}
            onClick={(event) => {
              select(e.id);
              event.currentTarget.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
            }}
            className={`shrink-0 rounded-md border px-3 py-2 text-left transition-colors sm:px-2 ${FOCUS_RING} ${
              on
                ? 'border-primary/40 bg-primary/20 max-sm:bg-[color-mix(in_srgb,var(--primary)_25%,var(--bg-surface))]'
                : 'border-border-subtle bg-bg-surface/90 hover:bg-bg-elevated sm:border-transparent sm:bg-transparent'
            }`}
          >
            <span className="block whitespace-nowrap text-body-sm text-fg-primary">{e.title}</span>
            <span className="block text-caption text-fg-secondary max-sm:hidden">{e.summary}</span>
          </button>
        );
      })}
    </div>
  );
}

function Legend() {
  return (
    <div
      data-testid="sandbox-legend"
      className={`pointer-events-none absolute right-2 top-[164px] z-[var(--z-hud)] flex flex-col gap-1 px-2.5 py-2 text-caption text-fg-secondary sm:bottom-3 sm:top-auto md:right-3 ${PANEL}`}
    >
      <span className="flex items-center gap-2">
        <span aria-hidden="true" className="w-5 border-t-2 border-dashed border-fg-secondary" />
        원래 궤도
      </span>
      <span className="flex items-center gap-2">
        <span
          aria-hidden="true"
          className="w-5 border-t-2"
          style={{ borderColor: CHANGED_PATH_COLOR }}
        />
        바뀐 길
      </span>
    </div>
  );
}

const CARD_BUTTON = `inline-flex min-h-9 items-center justify-center rounded-md border px-3.5 text-body-sm text-fg-primary transition-colors disabled:opacity-50 ${FOCUS_RING}`;

function ExperimentCard() {
  const experiment = getExperiment(useSandboxStore((s) => s.experimentId));
  const value = useSandboxStore((s) => s.value);
  const setValue = useSandboxStore((s) => s.setValue);
  const restart = useSandboxStore((s) => s.restart);
  const { ready, started, isPaused, play, pause } = useSandboxPlayback();
  const titleId = useId();
  const { slider } = experiment;

  return (
    <section
      aria-labelledby={titleId}
      data-testid="sandbox-card"
      className={`absolute ${LAYER} inset-x-2 bottom-2 flex flex-col gap-2 px-3.5 py-3 shadow-lg sm:inset-x-auto sm:bottom-3 sm:left-1/2 sm:w-[460px] sm:max-w-[calc(100vw-1rem)] sm:-translate-x-1/2 ${PANEL}`}
    >
      <h2 id={titleId} className="text-body font-semibold text-fg-primary">
        {experiment.title}
      </h2>
      <p className="text-body-sm text-fg-secondary">{experiment.description}</p>
      <label className="flex items-center gap-3 text-body-sm text-fg-secondary">
        <span className="shrink-0">{slider.label}</span>
        <input
          type="range"
          data-testid="sandbox-slider"
          min={slider.min}
          max={slider.max}
          step={slider.step}
          value={value}
          aria-valuetext={experiment.formatValue(value)}
          onChange={(e) => setValue(Number(e.target.value))}
          className="h-9 min-w-0 flex-1 accent-primary"
        />
        <span
          data-testid="sandbox-value"
          className="w-14 shrink-0 text-right tabular-nums text-fg-primary"
        >
          {experiment.formatValue(value)}
        </span>
      </label>
      <div className="flex gap-2">
        <button
          type="button"
          data-testid="sandbox-play"
          disabled={!ready}
          onClick={isPaused ? play : pause}
          className={`${CARD_BUTTON} border-primary/40 bg-primary/25 hover:bg-primary/35`}
        >
          {isPaused ? (started ? '이어서' : '시작') : '멈추기'}
        </button>
        {started ? (
          <button
            type="button"
            data-testid="sandbox-restart"
            onClick={(e) => {
              // 누르면 이 버튼이 사라진다 — 초점을 옆의 「시작」 으로 옮긴다.
              (e.currentTarget.previousElementSibling as HTMLElement | null)?.focus();
              restart();
            }}
            className={`${CARD_BUTTON} border-border-subtle hover:bg-bg-elevated`}
          >
            처음부터
          </button>
        ) : null}
      </div>
      {started ? <Result experiment={experiment} /> : null}
    </section>
  );
}

function Result({ experiment }: { experiment: Experiment }) {
  const whatIf = useSimWhatIf();
  const read = useCallback(() => {
    const { subject, companion } = experiment;
    const orbit = whatIf?.orbitOf(subject.id);
    if (!orbit?.before) return null;
    const captor = companion && companion.id === orbit.capturedBy ? companion : null;
    return describeResult(subject.name, orbit.before, orbit.now, captor);
  }, [whatIf, experiment]);
  const result = useSandboxReading(read);
  return (
    <div data-testid="sandbox-result" className="border-t border-border-subtle pt-2">
      {/* 문장은 드물게 바뀌므로 읽어 주고, 숫자는 계속 바뀌어 읽지 않는다. */}
      <p role="status" className="min-h-[1.5em] text-body-sm text-fg-primary">
        {result?.sentence}
      </p>
      <p className="flex min-h-[1.5em] flex-wrap gap-x-4 text-caption tabular-nums text-fg-secondary">
        <span>{result?.distance}</span>
        {result?.period ? <span>{result.period}</span> : null}
      </p>
    </div>
  );
}
