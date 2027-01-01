'use client';

import { useCallback, useId, useRef } from 'react';
import { THROWN_BODY_COLORS, THROWN_BODY_IDS } from '@astro-simulator/core';
import { useSimWhatIf } from '@/core/sim-context';
import { useSandboxController } from '@/core/use-sandbox-controller';
import { useSandboxPlayback, useSandboxReading } from '@/core/use-sandbox-playback';
import { useThrow } from '@/core/use-throw';
import { describeOrbit, describeResult, withParticle } from '@/lib/sandbox/describe-result';
import { EXPERIMENTS, getExperiment, type Experiment } from '@/lib/sandbox/experiments';
import { describeThrown, MAX_THROWN, THROW_ID, THROW_KINDS } from '@/lib/sandbox/throw';
import { useSandboxStore, type SandboxChoice } from '@/store/sandbox-store';
import { ThrowAim } from './throw-aim';

const PANEL = 'rounded-lg border border-border-subtle bg-bg-surface/90 backdrop-blur';
const FOCUS_RING = 'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/60';
const LAYER = 'z-[calc(var(--z-hud)_+_1)]';

/** 장면의 선 색 (`what-if-view.ts`) 과 같다. */
const CHANGED_PATH_COLOR = '#ffb45e';

/**
 * #1501 · #1509 — 샌드박스 화면: 실험 · 행성 던지기 고르기, 카드, 선 설명. 샌드박스 모드에서만 마운트한다 — 마운트가 곧 입장이고
 * 언마운트가 곧 퇴장이다 (`use-sandbox-controller.ts`).
 */
export function SandboxPanel() {
  useSandboxController();
  const experimentId = useSandboxStore((s) => s.experimentId);
  return (
    <>
      <ExperimentList />
      <Legend />
      {experimentId === THROW_ID ? (
        <>
          <ThrowAim />
          <ThrowCard />
        </>
      ) : (
        <ExperimentCard experiment={getExperiment(experimentId)} />
      )}
    </>
  );
}

/** 왼쪽 위 목록. 640px 미만은 시간 줄 아래 가로로 미는 한 줄이다. */
function ExperimentList() {
  return (
    <div
      role="radiogroup"
      aria-label="실험 고르기"
      data-testid="sandbox-list"
      className={`absolute ${LAYER} inset-x-2 top-[112px] flex gap-1.5 overflow-x-auto [scrollbar-width:none] sm:inset-x-auto sm:left-2 sm:top-[62px] sm:w-[236px] sm:max-h-[calc(100dvh-74px)] sm:flex-col sm:gap-0.5 sm:overflow-y-auto sm:rounded-lg sm:border sm:border-border-subtle sm:bg-bg-surface/90 sm:p-1.5 sm:backdrop-blur md:left-3 md:top-[70px]`}
    >
      <ListHeading>던지기</ListHeading>
      <Choice {...THROW_CHOICE} />
      <ListHeading>만약에 …</ListHeading>
      {EXPERIMENTS.map((e) => (
        <Choice key={e.id} id={e.id} title={e.title} summary={e.summary} />
      ))}
    </div>
  );
}

const THROW_CHOICE = {
  id: THROW_ID,
  title: '행성 던지기',
  summary: '새 천체를 태양계에 던진다',
} as const;

function ListHeading({ children }: { children: string }) {
  return (
    <p aria-hidden="true" className="px-2 pb-1 pt-0.5 text-caption text-fg-secondary max-sm:hidden">
      {children}
    </p>
  );
}

function Choice({ id, title, summary }: { id: SandboxChoice; title: string; summary: string }) {
  const on = useSandboxStore((s) => s.experimentId === id);
  const select = useSandboxStore((s) => s.select);
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      data-testid={`sandbox-experiment-${id}`}
      onClick={(event) => {
        select(id);
        event.currentTarget.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
      }}
      className={`shrink-0 rounded-md border px-3 py-2 text-left transition-colors sm:px-2 ${FOCUS_RING} ${
        on
          ? 'border-primary/40 bg-primary/20 max-sm:bg-[color-mix(in_srgb,var(--primary)_25%,var(--bg-surface))]'
          : 'border-border-subtle bg-bg-surface/90 hover:bg-bg-elevated sm:border-transparent sm:bg-transparent'
      }`}
    >
      <span className="block whitespace-nowrap text-body-sm text-fg-primary">{title}</span>
      <span className="block text-caption text-fg-secondary max-sm:hidden">{summary}</span>
    </button>
  );
}

function Legend() {
  const throwing = useSandboxStore((s) => s.experimentId === THROW_ID);
  const aiming = useSandboxStore((s) => s.aiming);
  return (
    <div
      data-testid="sandbox-legend"
      className={`pointer-events-none absolute right-2 top-[164px] z-[var(--z-hud)] flex flex-col gap-1 px-2.5 py-2 text-caption text-fg-secondary sm:bottom-3 sm:top-auto md:right-3 ${PANEL} ${aiming ? 'max-sm:hidden' : ''}`}
    >
      {throwing ? (
        <>
          <LegendLine style="dashed">지구의 원래 궤도</LegendLine>
          <LegendLine style="solid" color={THROWN_BODY_COLORS[THROWN_BODY_IDS[0]]}>
            지나온 길
          </LegendLine>
          <LegendLine style="dotted" color="#fff">
            앞으로 갈 길
          </LegendLine>
        </>
      ) : (
        <>
          <LegendLine style="dashed">원래 궤도</LegendLine>
          <LegendLine style="solid" color={CHANGED_PATH_COLOR}>
            바뀐 길
          </LegendLine>
        </>
      )}
    </div>
  );
}

function LegendLine(props: {
  style: 'dashed' | 'solid' | 'dotted';
  color?: string;
  children: string;
}) {
  return (
    <span className="flex items-center gap-2">
      <span
        aria-hidden="true"
        className="w-5 border-t-2 border-fg-secondary"
        style={{ borderStyle: props.style, borderColor: props.color }}
      />
      {props.children}
    </span>
  );
}

const CARD = `absolute ${LAYER} inset-x-2 bottom-2 flex flex-col gap-2 px-3.5 py-3 shadow-lg sm:inset-x-auto sm:bottom-3 sm:left-1/2 sm:w-[460px] sm:max-w-[calc(100vw-1rem)] sm:-translate-x-1/2 ${PANEL}`;
const CARD_BUTTON = `inline-flex min-h-9 items-center justify-center rounded-md border px-3.5 text-body-sm text-fg-primary transition-colors disabled:opacity-50 ${FOCUS_RING}`;

function ExperimentCard({ experiment }: { experiment: Experiment }) {
  const value = useSandboxStore((s) => s.value);
  const setValue = useSandboxStore((s) => s.setValue);
  const restart = useSandboxStore((s) => s.restart);
  const { ready, started, isPaused, play, pause } = useSandboxPlayback();
  const titleId = useId();
  const { slider } = experiment;

  return (
    <section aria-labelledby={titleId} data-testid="sandbox-card" className={CARD}>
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
  return <ResultText {...result} />;
}

function ResultText(result: {
  sentence?: string;
  distance?: string | undefined;
  period?: string | null | undefined;
  /** 던지기에서 함께 알리는 지구의 상태. */
  earth?: string;
}) {
  return (
    <div data-testid="sandbox-result" className="border-t border-border-subtle pt-2">
      {/* 문장은 드물게 바뀌므로 읽어 주고, 숫자는 계속 바뀌어 읽지 않는다. */}
      <p role="status" className="min-h-[1.5em] text-body-sm text-fg-primary">
        {result.sentence}
      </p>
      <p className="flex min-h-[1.5em] flex-wrap gap-x-4 text-caption tabular-nums text-fg-secondary">
        {result.distance ? <span>{result.distance}</span> : null}
        {result.period ? <span>{result.period}</span> : null}
        {result.earth ? <span>{result.earth}</span> : null}
      </p>
    </div>
  );
}

/** 던질 천체 단추의 그림 색. 던진 뒤의 색은 자리마다 다르다. */
const KIND_COLORS = { earth: '#8fb6d8', jupiter: '#d2a679', star: '#ffd9a4' };

/** 휴대폰에서 단추 셋이 한 줄에 들어가야 카드가 태양을 덮지 않는다. */
const THROW_BUTTON = `${CARD_BUTTON} whitespace-nowrap max-sm:px-2.5`;

function ThrowCard() {
  const kindId = useSandboxStore((s) => s.throwKind);
  const setKind = useSandboxStore((s) => s.setThrowKind);
  const thrown = useSandboxStore((s) => s.thrown);
  const restart = useSandboxStore((s) => s.restart);
  const { ready, started } = useSandboxPlayback();
  const { launchReady, removeLast } = useThrow();
  const readyRef = useRef<HTMLButtonElement>(null);
  const removeRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const full = thrown.length >= MAX_THROWN;
  const some = thrown.length > 0;

  return (
    <section aria-labelledby={titleId} data-testid="sandbox-card" className={CARD}>
      <h2 id={titleId} className="text-body font-semibold text-fg-primary">
        행성 던지기
      </h2>
      <p
        role="status"
        data-testid="throw-guide"
        className={`text-body-sm text-fg-secondary ${some && !full ? 'max-sm:hidden' : ''}`}
      >
        {full
          ? `한 번에 ${MAX_THROWN}개까지입니다. 하나를 빼면 더 던질 수 있어요.`
          : some
            ? '더 던져서 서로 어떻게 끄는지 보세요.'
            : '빈 곳을 누른 채 날려 보낼 쪽으로 끌었다가 놓으세요.'}
      </p>
      <div role="radiogroup" aria-label="던질 천체" className="flex gap-1.5">
        {THROW_KINDS.map((k) => {
          const on = k.id === kindId;
          return (
            <button
              key={k.id}
              type="button"
              role="radio"
              aria-checked={on}
              data-testid={`throw-kind-${k.id}`}
              onClick={() => setKind(k.id)}
              className={`flex h-11 min-w-0 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md border text-body-sm text-fg-primary transition-colors ${FOCUS_RING} ${
                on ? 'border-primary/70 bg-primary/20' : 'border-border-subtle hover:bg-bg-elevated'
              }`}
            >
              <span
                aria-hidden="true"
                className="shrink-0 rounded-full"
                style={{
                  width: k.radiusPx * 1.7,
                  height: k.radiusPx * 1.7,
                  background: KIND_COLORS[k.id],
                }}
              />
              <span className="sm:hidden">{k.short}</span>
              <span className="max-sm:hidden">{k.name}</span>
            </button>
          );
        })}
      </div>
      {/* 누르면 사라지거나 잠기는 단추는 초점을 남아 있는 단추로 옮긴다. */}
      <div className="flex flex-wrap gap-2">
        <button
          ref={readyRef}
          type="button"
          data-testid="throw-ready"
          disabled={!ready || full}
          onClick={() => {
            if (thrown.length === MAX_THROWN - 1) removeRef.current?.focus();
            launchReady();
          }}
          className={`${THROW_BUTTON} ${some ? 'border-border-subtle hover:bg-bg-elevated' : 'border-primary/40 bg-primary/25 hover:bg-primary/35'}`}
        >
          {some ? '하나 더 던져 주기' : '대신 던져 주기'}
        </button>
        {some ? (
          <button
            ref={removeRef}
            type="button"
            data-testid="throw-remove"
            onClick={() => {
              if (thrown.length === 1) readyRef.current?.focus();
              removeLast();
            }}
            className={`${THROW_BUTTON} border-border-subtle hover:bg-bg-elevated`}
          >
            마지막 것 빼기
          </button>
        ) : null}
        {started ? (
          <button
            type="button"
            data-testid="sandbox-restart"
            onClick={() => {
              // 가득 차 있으면 아직 잠겨 있어 초점을 받지 못한다 — 다시 그린 뒤에 옮긴다.
              restart();
              requestAnimationFrame(() => readyRef.current?.focus());
            }}
            className={`${THROW_BUTTON} border-border-subtle hover:bg-bg-elevated`}
          >
            처음부터
          </button>
        ) : null}
      </div>
      {started ? <ThrowResult /> : null}
    </section>
  );
}

/** 떨어졌다는 말을 보여 주는 시간 [ms]. 그 뒤에는 남은 천체로 돌아간다. */
const FALL_NOTICE_MS = 6_000;

/** 마지막에 던진 천체와 지구가 어떻게 되고 있는가. */
function ThrowResult() {
  const whatIf = useSimWhatIf();
  const read = useCallback(() => {
    const { thrown, lastFall } = useSandboxStore.getState();
    const nameOf = (id: string | null | undefined) =>
      id === 'jupiter' ? '목성' : (thrown.find((t) => t.id === id)?.name ?? null);
    const last = thrown.at(-1);
    const orbit = last && whatIf?.orbitOf(last.id);
    const fell = lastFall && (!last || performance.now() - lastFall.at < FALL_NOTICE_MS);
    const now = fell
      ? { sentence: `${withParticle(lastFall.name, '이', '가')} 태양에 떨어졌습니다` }
      : orbit
        ? describeThrown(last.name, orbit.now, nameOf(orbit.capturedBy), orbit.hitsSun)
        : null;
    const earth = whatIf?.orbitOf('earth');
    if (!earth?.before) return null;
    const captorName = nameOf(earth.capturedBy);
    const captor = earth.capturedBy && whatIf?.orbitOf(earth.capturedBy);
    const earthNow = describeResult(
      '지구',
      earth.before,
      earth.now,
      captorName && captor
        ? { name: captorName, leaving: describeOrbit(captor.now).leaving }
        : null,
    ).sentence;
    return { ...now, earth: earthNow };
  }, [whatIf]);
  const result = useSandboxReading(read);
  return <ResultText {...result} />;
}
