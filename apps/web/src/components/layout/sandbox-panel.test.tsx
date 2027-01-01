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
  whatIf: {
    setExperiment: vi.fn(),
    orbitOf: vi.fn(),
    elapsedDays: vi.fn(),
    isViewResetting: () => false,
    holdView: () => {},
    rotateView: vi.fn(),
    canvas: document.createElement('canvas'),
    throw: {
      // 화면 100px 이 1 AU 인 평면으로 흉내 낸다.
      pointAt: (x: number, y: number) => [x * 1.496e9, y * 1.496e9, 0],
      aim: vi.fn(),
      launch: vi.fn(),
      remove: vi.fn(),
      hasFallen: vi.fn(),
    },
  },
  camera: null,
}));
vi.mock('@/core/sim-context', () => ({
  useSimCommand: () => sendCommand,
  useSimWhatIf: () => scene.whatIf,
  useSimBodyScreenInfo: () => () => [{ x: 300, y: 300, radius: 20, inFront: true }],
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
  for (const mock of [scene.whatIf.rotateView, ...Object.values(scene.whatIf.throw).slice(1)]) {
    (mock as ReturnType<typeof vi.fn>).mockReset();
  }
  scene.whatIf.throw.aim.mockImplementation((spec: unknown) =>
    spec ? { orbit: orbit(1, 1), falls: false, path: [] } : null,
  );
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

/** #1509 — 「행성 던지기」. */
describe('행성 던지기', () => {
  const pointer = (type: string, x: number, y: number, init: PointerEventInit = {}) =>
    act(() => {
      scene.whatIf.canvas.dispatchEvent(
        new PointerEvent(type, {
          pointerId: 1,
          isPrimary: true,
          clientX: x,
          clientY: y,
          ...init,
        }),
      );
    });
  const drag = (from: [number, number], to: [number, number], init: PointerEventInit = {}) => {
    pointer('pointerdown', ...from, init);
    pointer('pointermove', ...to, init);
    pointer('pointerup', ...to, init);
  };
  const launched = () => scene.whatIf.throw.launch.mock.calls;
  const start = () => {
    renderSandbox();
    click('sandbox-experiment-throw');
  };

  it('고르면 아무것도 바꾸지 않은 태양계를 걸고, 끌었다 놓으면 끈 쪽으로 던지며 시간이 흐른다', () => {
    start();
    expect(lastExperiment()?.[0]).toEqual({ setup: { kind: 'throw' }, highlightId: 'earth' });
    pointer('pointerdown', 100, 0);
    pointer('pointermove', 100, 128);
    act(() => void vi.advanceTimersByTime(20));
    expect(screen.getByTestId('throw-outcome')).toHaveTextContent('초속 30 km');
    pointer('pointerup', 100, 128);
    expect(screen.queryByTestId('throw-aim')).toBeNull();
    const spec = launched()[0]![0];
    expect(spec.id).toBe('thrown-1');
    expect(spec.velocity[0]).toBeCloseTo(0);
    expect(spec.velocity[1] / 1_000).toBeCloseTo(29.8, 1);
    expect(useSimStore.getState().timeScale).toBeGreaterThan(0);
  });

  it('짧게 끌거나 천체 위에서 누르거나 오른쪽 버튼 · 두 손가락이면 던지지 않는다', () => {
    start();
    drag([100, 0], [104, 4]);
    drag([305, 305], [400, 305]);
    expect(scene.whatIf.rotateView).not.toHaveBeenCalled();
    drag([100, 0], [160, 0], { button: 2 });
    expect(scene.whatIf.rotateView).toHaveBeenCalledWith(60, 0);

    const touch = { pointerType: 'touch' };
    pointer('pointerdown', 100, 0, touch);
    pointer('pointermove', 100, 60, touch);
    pointer('pointerdown', 200, 0, { ...touch, pointerId: 2, isPrimary: false });
    pointer('pointermove', 240, 0, { ...touch, pointerId: 2, isPrimary: false });
    pointer('pointerup', 240, 0, { ...touch, pointerId: 2, isPrimary: false });
    pointer('pointermove', 100, 160, touch);
    pointer('pointerup', 100, 160, touch);
    expect(scene.whatIf.rotateView).toHaveBeenCalledTimes(2);
    expect(launched()).toHaveLength(0);
    expect(useSandboxStore.getState().aiming).toBe(false);
  });

  it('다섯 개가 차면 이유를 알리고 더 던지지 않는다. 빼면 다시 던질 수 있다', () => {
    start();
    for (let i = 0; i < 5; i += 1) click('throw-ready');
    expect(launched().map(([spec]) => spec.id)).toEqual([1, 2, 3, 4, 5].map((n) => `thrown-${n}`));
    expect(screen.getByTestId('throw-guide')).toHaveTextContent('한 번에 5개까지입니다');
    expect(screen.getByTestId('throw-ready')).toBeDisabled();
    drag([100, 0], [100, 128]);
    expect(launched()).toHaveLength(5);

    click('throw-remove');
    expect(scene.whatIf.throw.remove).toHaveBeenLastCalledWith('thrown-5');
    drag([100, 0], [100, 128]);
    expect(launched()).toHaveLength(6);

    click('sandbox-restart');
    expect(useSandboxStore.getState().thrown).toEqual([]);
    expect(useSimStore.getState()).toMatchObject({ julianDate: START, timeScale: 0 });
  });

  it('마지막에 던진 천체와 지구가 어떻게 되는지 알리고, 떨어지면 떨어졌다고 알린다', () => {
    start();
    click('throw-ready');
    act(() => void vi.advanceTimersByTime(300));
    expect(screen.getByTestId('sandbox-result')).toHaveTextContent('새 행성 1이 태양계를 떠나고');
    act(() => useSandboxStore.getState().markFallen('thrown-1'));
    act(() => void vi.advanceTimersByTime(300));
    expect(screen.getByTestId('sandbox-result')).toHaveTextContent(
      '새 행성 1이 태양에 떨어졌습니다',
    );
    expect(screen.getByTestId('throw-ready')).toHaveTextContent('대신 던져 주기');
  });
});
