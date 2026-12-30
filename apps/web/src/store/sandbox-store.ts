import { create } from 'zustand';
import { time as timeApi } from '@astro-simulator/core';
import { EXPERIMENTS, getExperiment, type ExperimentId } from '@/lib/sandbox/experiments';

/**
 * #1501 — 샌드박스 「만약에 실험」 상태 (ADR `20261230-1501`). 화면이 고른 것만 둔다 — 장면 반영 · 입장과 퇴장의 복원은
 * `use-sandbox-controller.ts` 가 한다.
 */
export interface SandboxState {
  experimentId: ExperimentId;
  value: number;
  /** 시작을 눌러 시간이 흐른 적이 있다 (멈춰 있어도 참). */
  started: boolean;
  /** 실험을 처음 상태로 다시 걸 때마다 1 씩 는다. */
  run: number;
  /** 실험을 거는 시각 (장면 시계 JD). 샌드박스 밖이면 `null`. */
  startJd: number | null;
  /** 재생 빠르기 (1초당 초). */
  speed: number;
  /** 화면이 천체를 따라 물러난다. 사용자가 직접 확대 · 축소하면 꺼지고 「전체 보기」 로 다시 켠다. */
  autoZoom: boolean;
  /** 전체 보기로 돌아갈 때마다 1 씩 는다. */
  viewEpoch: number;

  select: (id: ExperimentId) => void;
  setValue: (value: number) => void;
  restart: () => void;
  markStarted: () => void;
  setSpeed: (speed: number) => void;
  showWhole: () => void;
  stopAutoZoom: () => void;
  enter: (startJd: number) => void;
  leave: () => void;
}

const first = EXPERIMENTS[0]!;
const rewind = (s: SandboxState) => ({ started: false, run: s.run + 1 });
const wholeView = (s: SandboxState) => ({ autoZoom: true, viewEpoch: s.viewEpoch + 1 });

export const useSandboxStore = create<SandboxState>((set) => ({
  experimentId: first.id,
  value: first.slider.initial,
  started: false,
  run: 0,
  startJd: null,
  speed: timeApi.TimeScalePreset.MONTH_PER_SEC,
  autoZoom: true,
  viewEpoch: 0,

  select: (id) =>
    set((s) =>
      id === s.experimentId
        ? s
        : { ...rewind(s), experimentId: id, value: getExperiment(id).slider.initial },
    ),
  setValue: (value) => set((s) => (value === s.value ? s : { ...rewind(s), value })),
  restart: () => set(rewind),
  markStarted: () => set({ started: true }),
  setSpeed: (speed) => set({ speed }),
  showWhole: () => set(wholeView),
  stopAutoZoom: () => set({ autoZoom: false }),
  enter: (startJd) => set((s) => ({ ...rewind(s), ...wholeView(s), startJd })),
  leave: () => set({ startJd: null, started: false }),
}));
