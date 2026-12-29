import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CoreCommand } from '@astro-simulator/shared';
import { ephemeris as ephemerisApi, isRPhaseFocusable } from '@astro-simulator/core';
import { useSimStore } from '@/store/sim-store';
import { PlanetDock } from './planet-dock';
import { auToSceneUnit } from './scale-control-utils';
import { TimeArea } from './time-area';
import { ZoomButtons } from './zoom-buttons';

/** #1488 — 관찰 · 교육 모드의 단순 배치. 실제 자리와 겹침은 브라우저에서 확인한다 (PR 기록). */

const DAY = 86_400;
const YEAR = 31_557_600;

let sent: CoreCommand[] = [];
const scene = vi.hoisted(() => ({ radius: 35, minAU: 0.001, maxAU: 126 }));
vi.mock('@/core/sim-context', () => ({
  useSimCommand: () => (cmd: CoreCommand) => sent.push(cmd),
  useSimCameraTier: () => ({
    camera: scene,
    getActiveTier: () => 'solar',
    getCameraDistanceRange: () => scene,
  }),
}));

beforeEach(() => {
  sent = [];
  scene.radius = 35;
  scene.maxAU = 126;
  useSimStore.setState({
    mode: 'observe',
    julianDate: 2_461_404,
    selectedBodyId: null,
    timeScale: DAY,
  });
});

/** 엔진이 명령을 받아 store 를 바꾼 것처럼 이어 준다. */
const applyScale = () => {
  const last = sent.findLast((c) => c.type === 'setTimeScale');
  if (last?.type === 'setTimeScale') act(() => useSimStore.setState({ timeScale: last.scale }));
};
const click = (id: string) => {
  fireEvent.click(screen.getByTestId(id));
  applyScale();
};

describe('PlanetDock', () => {
  it('태양과 여덟 행성을 태양에서 가까운 순으로 보이고, 누르면 그 천체로 간다', () => {
    render(<PlanetDock />);
    const names = screen.getAllByRole('button').map((el) => el.textContent);
    expect(names).toEqual([
      '태양',
      '수성',
      '금성',
      '지구',
      '화성',
      '목성',
      '토성',
      '천왕성',
      '해왕성',
      '더 보기',
    ]);
    fireEvent.click(screen.getByText('토성'));
    expect(sent).toEqual([{ type: 'focusOn', bodyId: 'saturn' }]);
  });

  it('줄과 「더 보기」 를 합치면 갈 수 있는 천체 전부이고 겹치지 않는다', () => {
    render(<PlanetDock />);
    fireEvent.click(screen.getByTestId('body-menu-trigger'));
    const ids = Array.from(document.querySelectorAll('[data-testid^="focus-"]')).map((el) =>
      el.getAttribute('data-testid')!.slice('focus-'.length),
    );
    const all = ephemerisApi
      .getSolarSystem()
      .bodies.filter((b) => isRPhaseFocusable(b.id))
      .map((b) => b.id);
    expect([...ids].sort()).toEqual([...all].sort());
  });

  it('고른 천체를 표시한다 — 줄에 없는 천체면 「더 보기」 와 그 항목', () => {
    useSimStore.setState({ selectedBodyId: 'earth' });
    render(<PlanetDock />);
    expect(screen.getByTestId('focus-earth')).toHaveAttribute('aria-pressed', 'true');
    act(() => useSimStore.setState({ selectedBodyId: 'moon' }));
    expect(screen.getByTestId('focus-earth')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('body-menu-trigger').parentElement).toHaveAttribute(
      'data-selected',
      'true',
    );
    fireEvent.click(screen.getByTestId('body-menu-trigger'));
    expect(screen.getByTestId('focus-moon')).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByTestId('focus-moon')).toHaveFocus();
  });

  it('메뉴 키보드 — ↓ 이동 · Enter 선택 · Esc 는 자유 시점으로 새지 않는다', async () => {
    const user = userEvent.setup();
    const leaked = vi.fn();
    const onKey = (e: KeyboardEvent) => !e.defaultPrevented && e.key === 'Escape' && leaked();
    window.addEventListener('keydown', onKey);
    render(<PlanetDock />);
    screen.getByTestId('body-menu-trigger').focus();
    await user.keyboard('{Enter}');
    expect(screen.getByTestId('focus-moon')).toHaveFocus();
    await user.keyboard('{ArrowDown}{Enter}');
    expect(sent).toEqual([{ type: 'focusOn', bodyId: 'phobos' }]);
    expect(screen.getByTestId('body-menu-trigger')).toHaveFocus();
    await user.keyboard('{Enter}{Escape}');
    expect(screen.queryByTestId('body-menu')).toBeNull();
    expect(leaked).not.toHaveBeenCalled();
    window.removeEventListener('keydown', onKey);
  });
});

describe('TimeArea — 관찰 · 교육 모드의 한 줄 조절', () => {
  it('재생 중 빠르기를 고르면 바로 바뀐다', () => {
    render(<TimeArea />);
    expect(screen.getByTestId('time-speed-trigger')).toHaveTextContent('1초에1일');
    click('time-speed-trigger');
    click('time-preset-1y');
    expect(sent).toEqual([{ type: 'setTimeScale', scale: YEAR }]);
    expect(screen.getByTestId('time-speed-trigger')).toHaveTextContent('1초에1년');
  });

  it('멈춘 동안 고른 빠르기와 방향은 재생할 때 쓴다', () => {
    render(<TimeArea />);
    click('time-pause');
    click('time-speed-trigger');
    click('time-preset-1y');
    click('time-expand');
    click('time-reverse');
    expect(useSimStore.getState().timeScale).toBe(0);
    expect(screen.getByTestId('time-reverse')).toHaveAttribute('aria-pressed', 'true');
    click('time-play');
    expect(useSimStore.getState().timeScale).toBe(-YEAR);
    click('time-reverse');
    expect(useSimStore.getState().timeScale).toBe(YEAR);
  });

  it('모드를 바꿔도 멈추기 전 빠르기를 기억한다', () => {
    useSimStore.setState({ timeScale: -YEAR });
    render(<TimeArea />);
    click('time-pause');
    act(() => useSimStore.setState({ mode: 'research' }));
    click('time-play');
    expect(useSimStore.getState().timeScale).toBe(-YEAR);
  });

  it('펼치면 막대 · 거꾸로 · 날짜 고르기 · 천문 현상이 나온다', () => {
    // 사건 버튼은 화면(엔진)이 준비된 뒤에 나온다.
    useSimStore.setState({
      displayCapabilities: {} as never,
      eventsVisible: true,
      physicsEngine: 'kepler',
    });
    render(<TimeArea />);
    expect(screen.queryByTestId('time-panel')).toBeNull();
    click('time-expand');
    expect(screen.getByTestId('time-scrubber')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '천문 현상' })).toBeInTheDocument();
    click('time-pick-date');
    fireEvent.change(screen.getByLabelText('이동할 날짜와 시각'), {
      target: { value: '2030-06-01T09:30' },
    });
    fireEvent.click(screen.getByRole('button', { name: '이동' }));
    expect(sent).toEqual([
      { type: 'jumpToDate', isoUtc: new Date(2030, 5, 1, 9, 30).toISOString() },
    ]);
  });

  it('관찰은 위, 교육은 아래에 둔다', () => {
    render(<TimeArea />);
    expect(screen.getByTestId('timebar')).toHaveAttribute('data-placement', 'top');
    act(() => useSimStore.setState({ mode: 'education' }));
    expect(screen.getByTestId('timebar')).toHaveAttribute('data-placement', 'bottom');
  });
});

describe('ZoomButtons', () => {
  const lastRadius = () => {
    const last = sent.findLast((c) => c.type === 'setCameraRadius');
    return last?.type === 'setCameraRadius' ? last.radius : null;
  };

  it('한 번 누르면 거리가 1.5배씩 바뀌고, 빨리 두 번 누르면 두 걸음이다', async () => {
    render(<ZoomButtons />);
    fireEvent.click(screen.getByRole('button', { name: '멀리' }));
    fireEvent.click(screen.getByRole('button', { name: '멀리' }));
    await vi.waitFor(() => expect(lastRadius()).toBeCloseTo(35 * 1.5 * 1.5, 6));
  });

  it('길게 누르다 떼면 더 가지 않는다 — 터치는 up → leave → click 순서로 온다', async () => {
    render(<ZoomButtons />);
    const button = screen.getByTestId('zoom-out');
    fireEvent.pointerDown(button);
    await vi.waitFor(() => expect(sent.length).toBeGreaterThan(0), { timeout: 2000 });
    fireEvent.pointerUp(button);
    fireEvent.pointerLeave(button);
    await new Promise((r) => setTimeout(r, 300));
    const before = sent.length;
    fireEvent.click(button);
    await new Promise((r) => setTimeout(r, 300));
    expect(sent.length).toBe(before);
    // 다음 누름은 다시 한 걸음이다.
    fireEvent.click(button);
    await vi.waitFor(() => expect(sent.length).toBeGreaterThan(before));
  });

  it('선택한 천체의 거리 한계를 넘지 않는다', async () => {
    scene.maxAU = 3;
    render(<ZoomButtons />);
    fireEvent.click(screen.getByRole('button', { name: '멀리' }));
    await vi.waitFor(() => expect(lastRadius()).toBeCloseTo(auToSceneUnit(3, 'solar'), 6));
  });
});
