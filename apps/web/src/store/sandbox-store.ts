import { create } from 'zustand';
import { time as timeApi } from '@astro-simulator/core';
import { EXPERIMENTS, getExperiment, type ExperimentId } from '@/lib/sandbox/experiments';
import { THROW_ID, type ThrowKindId, type ThrownEntry } from '@/lib/sandbox/throw';

/**
 * #1501 · #1509 — 샌드박스 「만약에 실험」 · 「행성 던지기」 상태 (ADR `20261230-1501`). 화면이 고른 것만 둔다 — 장면 반영 · 입장과 퇴장의 복원은
 * `use-sandbox-controller.ts` 가 한다.
 */
export type SandboxChoice = ExperimentId | typeof THROW_ID;

export interface SandboxState {
  /** 고른 실험. 「행성 던지기」 도 목록의 한 칸이다. */
  experimentId: SandboxChoice;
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

  /** 던질 천체. */
  throwKind: ThrowKindId;
  /** 떠 있는 던진 천체 — 던진 순서. */
  thrown: readonly ThrownEntry[];
  /** 마지막으로 태양에 떨어진 천체와 그때 (`performance.now()`). 다시 던지면 지운다. */
  lastFall: { name: string; at: number } | null;
  /** 태양에 떨어져 길만 남은 자리 — 떨어진 순서. 새로 던질 때 빈 자리를 먼저 쓴다. */
  fallenIds: readonly ThrownEntry['id'][];
  /** 방향을 맞추는 중이다. */
  aiming: boolean;

  select: (id: SandboxChoice) => void;
  setValue: (value: number) => void;
  restart: () => void;
  markStarted: () => void;
  setSpeed: (speed: number) => void;
  showWhole: () => void;
  stopAutoZoom: () => void;
  enter: (startJd: number) => void;
  leave: () => void;
  setThrowKind: (kind: ThrowKindId) => void;
  setAiming: (aiming: boolean) => void;
  addThrown: (entry: ThrownEntry) => void;
  removeThrown: (id: ThrownEntry['id']) => void;
  markFallen: (id: ThrownEntry['id']) => void;
}

const first = EXPERIMENTS[0]!;
const nothingThrown = { thrown: [], lastFall: null, fallenIds: [], aiming: false };
const rewind = (s: SandboxState) => ({ started: false, run: s.run + 1, ...nothingThrown });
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
  throwKind: 'earth',
  ...nothingThrown,

  select: (id) =>
    set((s) =>
      id === s.experimentId
        ? s
        : {
            ...rewind(s),
            experimentId: id,
            value: id === THROW_ID ? s.value : getExperiment(id).slider.initial,
          },
    ),
  setValue: (value) => set((s) => (value === s.value ? s : { ...rewind(s), value })),
  restart: () => set(rewind),
  markStarted: () => set({ started: true }),
  setSpeed: (speed) => set({ speed }),
  showWhole: () => set(wholeView),
  stopAutoZoom: () => set({ autoZoom: false }),
  enter: (startJd) => set((s) => ({ ...rewind(s), ...wholeView(s), startJd })),
  leave: () => set({ startJd: null, started: false, ...nothingThrown }),
  // 끌고 있는 천체의 무게는 이미 정해졌다.
  setThrowKind: (throwKind) => set((s) => (s.aiming ? s : { throwKind })),
  setAiming: (aiming) => set({ aiming }),
  addThrown: (entry) =>
    set((s) => ({
      thrown: [...s.thrown, entry],
      fallenIds: s.fallenIds.filter((id) => id !== entry.id),
      lastFall: null,
    })),
  removeThrown: (id) => set((s) => ({ thrown: s.thrown.filter((t) => t.id !== id) })),
  markFallen: (id) =>
    set((s) => {
      const fallen = s.thrown.find((t) => t.id === id);
      if (!fallen) return s;
      return {
        thrown: s.thrown.filter((t) => t.id !== id),
        fallenIds: [...s.fallenIds, id],
        lastFall: { name: fallen.name, at: performance.now() },
      };
    }),
}));
