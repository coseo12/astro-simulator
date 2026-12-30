import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CoreCommand } from '@astro-simulator/shared';
import { useSandboxStore } from '@/store/sandbox-store';
import { useSimStore } from '@/store/sim-store';
import { SandboxPanel } from './sandbox-panel';
import { SandboxTimePill } from './sandbox-time-pill';

/** #1501 — 「만약에 실험」 화면. 장면은 흉내 내고, 실제 자리 · 겹침은 브라우저에서 확인한다 (PR 기록). */

const START = 2_461_404;
const YEAR = 31_557_600;
const orbit = (distanceAu: number, semiMajorAxisAu: number) => ({
  distanceAu,
  semiMajorAxisAu,
  eccentricity: 0.017,
  periodYears: 1,
});

const scene = vi.hoisted(() => ({
  sent: [] as unknown[],
  whatIf: { setExperiment: vi.fn(), orbitOf: vi.fn(), elapsedDays: vi.fn() },
  camera: null,
}));
vi.mock('@/core/sim-context', () => ({
  useSimCommand: () => sendCommand,
  useSimWhatIf: () => scene.whatIf,
  useSimCameraTier: () => ({ camera: null, getActiveTier: null, getCameraDistanceRange: null }),
}));
/** 엔진이 명령을 받아 store 를 바꾸는 것까지 흉내 낸다. */
const sendCommand = (cmd: CoreCommand) => {
  scene.sent.push(cmd);
  if (cmd.type === 'setTimeScale') useSimStore.setState({ timeScale: cmd.scale });
  if (cmd.type === 'jumpToJulianDate') useSimStore.setState({ julianDate: cmd.julianDate });
};

const renderSandbox = () =>
  render(
    <>
      <SandboxTimePill />
      <SandboxPanel />
    </>,
  );
const click = (id: string) => fireEvent.click(screen.getByTestId(id));
const lastExperiment = () => scene.whatIf.setExperiment.mock.lastCall;

beforeEach(() => {
  vi.useFakeTimers();
  scene.sent = [];
  scene.whatIf.setExperiment.mockReset();
  scene.whatIf.orbitOf.mockReturnValue({ before: orbit(0.98, 1), now: orbit(4.82, -3) });
  scene.whatIf.elapsedDays.mockReturnValue(490);
  useSimStore.setState({ mode: 'sandbox', julianDate: START, timeScale: YEAR });
  useSandboxStore.setState(useSandboxStore.getInitialState());
});
afterEach(() => vi.useRealTimers());

describe('SandboxPanel', () => {
  it('들어오면 멈추고 첫 실험을 지금 시각에 건다. 나가면 실험을 풀고 시각 · 배속을 되돌린다', () => {
    const { unmount } = renderSandbox();
    expect(useSimStore.getState().timeScale).toBe(0);
    expect(lastExperiment()).toEqual([
      { setup: { kind: 'mass', bodyId: 'sun', factor: 0.5 }, highlightId: 'earth' },
      START,
    ]);
    click('sandbox-play');
    act(() => useSimStore.setState({ julianDate: START + 700 }));
    unmount();
    expect(lastExperiment()).toEqual([null, START]);
    expect(useSimStore.getState()).toMatchObject({ julianDate: START, timeScale: YEAR });
  });

  it('장면이 뜨기 전에는 시작 버튼이 눌리지 않는다', () => {
    useSimStore.setState({ julianDate: null });
    renderSandbox();
    expect(screen.getByTestId('sandbox-play')).toBeDisabled();
    expect(screen.getByTestId('sandbox-play')).toHaveTextContent('시작');
    expect(screen.getByTestId('time-play')).toBeDisabled();
    act(() => useSimStore.setState({ julianDate: START }));
    expect(screen.getByTestId('sandbox-play')).toBeEnabled();
  });

  it('시작하면 흐른 시간과 결과 문장이 나오고, 처음부터를 누르면 시작 상태로 돌아간다', () => {
    renderSandbox();
    expect(screen.getByTestId('sandbox-elapsed')).toHaveTextContent('시작 전');
    expect(screen.queryByTestId('sandbox-result')).toBeNull();
    click('sandbox-play');
    act(() => void vi.advanceTimersByTime(300));
    expect(screen.getByTestId('sandbox-elapsed')).toHaveTextContent('1년 4개월 뒤');
    expect(screen.getByRole('status')).toHaveTextContent('지구가 태양계를 떠나고 있습니다');
    expect(screen.getByTestId('sandbox-play')).toHaveTextContent('멈추기');

    act(() => useSimStore.setState({ julianDate: START + 490 }));
    click('sandbox-restart');
    expect(useSimStore.getState()).toMatchObject({ julianDate: START, timeScale: 0 });
    expect(screen.getByTestId('sandbox-play')).toHaveTextContent('시작');
    expect(screen.getByTestId('sandbox-elapsed')).toHaveTextContent('시작 전');
    expect(screen.queryByTestId('sandbox-result')).toBeNull();
  });

  it('슬라이더를 움직이거나 실험을 고르면 시작 시각에서 다시 건다', () => {
    renderSandbox();
    click('sandbox-play');
    fireEvent.change(screen.getByTestId('sandbox-slider'), { target: { value: '0.8' } });
    expect(lastExperiment()?.[0]).toMatchObject({ setup: { factor: 0.8 } });
    expect(screen.getByTestId('sandbox-value')).toHaveTextContent('0.8배');
    expect(useSimStore.getState()).toMatchObject({ julianDate: START, timeScale: 0 });

    click('sandbox-experiment-passing-star');
    expect(lastExperiment()?.[0]).toEqual({
      setup: { kind: 'passing-star', missDistanceAu: 3 },
      highlightId: 'earth',
    });
    expect(screen.getByRole('radio', { checked: true })).toHaveTextContent('다른 별이 스쳐 가면');
  });

  it('도는 중에 빠르기를 바꾸면 바로 반영되고, 멈춰 있으면 멈춘 채로 둔다', () => {
    renderSandbox();
    const pick = (key: string) => {
      click('time-speed-trigger');
      click(`time-preset-${key}`);
    };
    pick('1y');
    expect(useSimStore.getState().timeScale).toBe(0);
    click('time-play');
    expect(useSimStore.getState().timeScale).toBe(YEAR);
    pick('1d');
    expect(useSimStore.getState().timeScale).toBe(86_400);
  });
});
