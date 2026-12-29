import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CoreCommand } from '@astro-simulator/shared';
import * as core from '@astro-simulator/core';
import { EVENT_FILTER_DEFAULTS } from '@/lib/event-filters';
import { isFocusInExpandedPopup } from '@/lib/expanded-popup';
import {
  TIME_EVENTS_URL,
  getTimeEventsSnapshot,
  resetTimeEventsForTest,
  subscribeTimeEvents,
} from '@/lib/time-events';
import { useSimStore } from '@/store/sim-store';
import {
  EVENTS_NBODY_DISABLED_REASON,
  TimeEventTicks,
  TimeEventsButton,
  eclipseScaleNotice,
  listboxNextIndex,
} from './time-events';

/**
 * #1347 — 타임바 시간 이벤트 마커 (ADR `docs/decisions/20261016-1347-event-markers.md`).
 * M5 (선택 — 명령 순서 · 거리 자) · M6 (조작 — 필터 · 이전/다음 · listbox 키보드 · 반영 전 열기) · M7 (꺼짐 = 불러오기 0회 · 계산 0회 spy) ·
 * M9 (N-body 비활성 · 런타임 전환) 의 단위 부분.
 * #1354 (ADR `docs/decisions/20261017-1354-lunar-precession-eclipses.md`) — U1 (식 선택 — 달 포커스 · 거리 자 · 배율 고지) ·
 * U2 (종류명 · 배지 · 미포함 안내 제거) · E6 (식 필터 기본 꺼짐) 의 단위 부분.
 * #1377 — 사건은 사전 계산 파일을 1회 불러와 1회 반영한다 (런타임 계산 0회 — `computeEventsForKind` spy 로 고정).
 */

let sentCommands: CoreCommand[] = [];
// 안정 참조 — 실제 앱의 `useSimCommand` 는 `useMemo` 된 api 의 `command` 라 렌더마다 같은 함수다 (`sim-context.tsx`).
// 렌더마다 새 함수를 주면 패널의 `select` (`useCallback` 의존) 가 매번 바뀌어 `memo` 된 목록 행 전부가 다시 그려진다.
const sendCommandMock = (cmd: CoreCommand) => {
  sentCommands.push(cmd);
};
vi.mock('@/core/sim-context', () => ({
  useSimCommand: () => sendCommandMock,
}));

// M7 — 계산 함수 호출 횟수를 센다 (구현은 실제 함수 그대로).
vi.mock('@astro-simulator/core', async (importOriginal) => {
  const actual = await importOriginal<typeof core>();
  return {
    ...actual,
    computeEventsForKind: vi.fn(actual.computeEventsForKind),
    // #1354 A3 — 배율 고지가 SSoT 값을 따르는지 (리터럴 하드코딩 판별) 보려고 spy 로 감싼다. 구현은 실제 함수 그대로.
    getOrbitVisualScale: vi.fn(actual.getOrbitVisualScale),
  };
});
const computeSpy = vi.mocked(core.computeEventsForKind);
const visualScaleSpy = vi.mocked(core.getOrbitVisualScale);

const CAPS = {
  starfield: true,
  surfaceDetail: true,
  belt: true,
  cometTails: true,
  corona: true,
  sunspots: true,
  flares: true,
  trails: true,
};
const J2000 = 2_451_545.0;

function renderEvents() {
  return render(
    <div>
      <div data-testid="track" style={{ position: 'relative' }}>
        <TimeEventTicks />
      </div>
      <TimeEventsButton />
      <button type="button">after</button>
    </div>,
  );
}

/**
 * 파일 로더 spy — 불러오기 횟수를 센다 (#1377 M7: 꺼짐 = 0회). 내용은 **실제 커밋된 파일** 이다 (fs 로 읽는다). spy 는 그 값을
 * `Promise.resolve` 로 돌려준다 — microtask 만으로 끝나 fake timer 와 섞여도 결정적이다 (CI flake 실측, PR #1379). 기본 로더
 * (`fetch`) 경로는 아래 「기본 로더 (fetch)」 묶음이 `fetch` stub 으로 지난다.
 */
const committedFile: unknown = JSON.parse(
  readFileSync(resolve(__dirname, '../../../public/data/events/time-events.json'), 'utf8'),
);
const loaderSpy = vi.fn(() => Promise.resolve(committedFile));

/** 사건 파일 반영까지 기다린다 (로더가 `Promise.resolve` 라 microtask 몇 번이면 끝난다). 계속 loading 이면 throw. */
async function flushEvents() {
  for (let i = 0; i < 50 && getTimeEventsSnapshot().status === 'loading'; i += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
  if (getTimeEventsSnapshot().status === 'loading')
    throw new Error('[1377] 사건 파일이 반영되지 않았다');
}

const trigger = () => screen.getByTestId('time-events-toggle');
const panel = () => screen.queryByTestId('time-events-panel');

beforeEach(() => {
  vi.useFakeTimers();
  loaderSpy.mockClear();
  resetTimeEventsForTest(loaderSpy);
  computeSpy.mockClear();
  sentCommands = [];
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    x: 900,
    y: 760,
    left: 900,
    top: 760,
    right: 924,
    bottom: 784,
    width: 24,
    height: 24,
    toJSON: () => ({}),
  });
  Element.prototype.scrollIntoView = () => undefined;
  useSimStore.setState({
    eventsVisible: true,
    eventFilters: { ...EVENT_FILTER_DEFAULTS },
    displayCapabilities: CAPS,
    physicsEngine: 'kepler',
    julianDate: J2000,
    timeScale: 86_400,
    rulerAnchorId: null,
    selectedBodyId: null,
    focusViewRequest: null,
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('M7 — 꺼짐이면 불러오기 0회 · 켜짐이어도 런타임 계산 0회 (#1377)', () => {
  it('?events=off (eventsVisible=false) — 눈금 · 버튼 없음, 파일 불러오기 0회 · 계산 함수 호출 0회', async () => {
    useSimStore.setState({ eventsVisible: false });
    const { container } = renderEvents();
    await flushEvents();
    expect(loaderSpy).not.toHaveBeenCalled();
    expect(computeSpy).not.toHaveBeenCalled();
    expect(screen.queryByTestId('time-events-toggle')).toBeNull();
    expect(screen.queryByTestId('time-event-ticks')).toBeNull();
    expect(getTimeEventsSnapshot().status).toBe('idle');
    // 타임바 서브트리에 새 요소가 없다 (M8 의 단위 부분).
    expect(within(container).getByTestId('track').childElementCount).toBe(0);
  });

  it('장면 준비 전 (displayCapabilities=null) 에도 불러오기를 시작하지 않는다 — URL 의도가 store 에 들어가기 전', async () => {
    useSimStore.setState({ displayCapabilities: null });
    renderEvents();
    await flushEvents();
    expect(loaderSpy).not.toHaveBeenCalled();
    expect(computeSpy).not.toHaveBeenCalled();
  });

  it('켜짐 — 파일 1회 불러오기 · 반영 1회 (구독 알림 loading → ready 2회) · 계산 0회, 다시 그려도 재요청 없음 (모듈 메모)', async () => {
    const notified: string[] = [];
    const off = subscribeTimeEvents(() => notified.push(getTimeEventsSnapshot().status));
    const { unmount } = renderEvents();
    await flushEvents();
    expect(loaderSpy).toHaveBeenCalledTimes(1);
    expect(computeSpy).not.toHaveBeenCalled();
    // 부분 목록 단계가 없다 — 구 경로는 청크마다 알렸다 (46회 + 시작 1회).
    expect(notified).toEqual(['loading', 'ready']);
    off();
    unmount();
    renderEvents();
    await flushEvents();
    expect(loaderSpy).toHaveBeenCalledTimes(1);
    expect(computeSpy).not.toHaveBeenCalled();
  });

  it('불러오기 실패 — 패널은 「불러오지 못했습니다」 · 눈금 없음 · 활성 조건 재진입 (재마운트) 이 다시 시도한다', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const failing = vi.fn(() => Promise.reject(new Error('network error')));
    resetTimeEventsForTest(failing);
    const { unmount } = renderEvents();
    await flushEvents();
    expect(getTimeEventsSnapshot().status).toBe('error');
    expect(screen.queryByTestId('time-event-ticks')).toBeNull();
    expect(consoleSpy).toHaveBeenCalled();
    unmount();
    renderEvents();
    await flushEvents();
    expect(failing).toHaveBeenCalledTimes(2);
  });

  it('불러오기 실패 → 패널을 **다시 열면** 1회 재시도 · 열어 둔 동안은 재요청 없음 · 성공하면 ready (PR #1379 B1)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    // 1회째는 실패, 2회째부터는 실제 파일 — 호출마다 결과를 정한다.
    let calls = 0;
    const flaky = vi.fn(() => {
      calls += 1;
      return calls === 1
        ? Promise.reject(new Error('network error'))
        : Promise.resolve(committedFile);
    });
    resetTimeEventsForTest(flaky);
    renderEvents();
    // 불러오는 중에 연다 → 실패가 열린 패널에 도착한다.
    fireEvent.click(trigger());
    expect(screen.getByTestId('time-events-loading')).toBeInTheDocument();
    await flushEvents();
    expect(screen.getByTestId('time-events-error')).toHaveTextContent('불러오지 못했습니다');
    // 연 채로 패널을 다시 그려도 (필터 칩 토글) 재요청하지 않는다 — 무한 재시도 0.
    fireEvent.click(screen.getByTestId('time-event-filter-jupiter-opposition'));
    await flushEvents();
    expect(flaky).toHaveBeenCalledTimes(1);
    expect(getTimeEventsSnapshot().status).toBe('error');
    // 닫기 → 다시 열기 = 재시도 1회.
    fireEvent.click(trigger());
    expect(panel()).toBeNull();
    expect(flaky).toHaveBeenCalledTimes(1);
    fireEvent.click(trigger());
    expect(flaky).toHaveBeenCalledTimes(2);
    await flushEvents();
    expect(getTimeEventsSnapshot().status).toBe('ready');
    expect(screen.queryByTestId('time-events-error')).toBeNull();
    // 목성 충 필터를 켜 둔 상태 — 기본 221 + 목성 충 183.
    expect(screen.getAllByTestId('time-event-option')).toHaveLength(221 + 183);
    // 성공한 뒤 다시 여닫아도 추가 요청 없음.
    fireEvent.click(trigger());
    fireEvent.click(trigger());
    await flushEvents();
    expect(flaky).toHaveBeenCalledTimes(2);
  });
});

describe('눈금', () => {
  it('필터 기본값 — 화성 충 · 금성 내합 · 혜성 근일점만 (목성 · 토성 충 꺼짐)', async () => {
    renderEvents();
    await flushEvents();
    const kinds = new Set(screen.getAllByTestId('time-event-tick').map((t) => t.dataset.kind));
    expect(kinds).toEqual(
      new Set([
        'mars-opposition',
        'venus-inferior-conjunction',
        'halley-perihelion',
        'swift-tuttle-perihelion',
      ]),
    );
    // 94 + 125 + 1 + 1
    expect(screen.getAllByTestId('time-event-tick')).toHaveLength(221);
    expect(screen.getByTestId('time-event-ticks')).toHaveClass('pointer-events-none');
    expect(screen.getByTestId('time-event-ticks')).toHaveAttribute('aria-hidden', 'true');
  });
});

describe('사건 패널 — 조작 (M6)', () => {
  it('#1380 — 열린 패널의 칩 · 트리거는 캔버스 refocus 보호 대상이다 (ARIA 계약), 닫히면 트리거도 대상이 아니다', async () => {
    renderEvents();
    await flushEvents();
    fireEvent.click(trigger());
    const mars = screen.getByTestId('time-event-filter-mars-opposition');
    expect(isFocusInExpandedPopup(mars)).toBe(true);
    expect(isFocusInExpandedPopup(screen.getByTestId('time-events-list'))).toBe(true);
    expect(isFocusInExpandedPopup(trigger())).toBe(true);
    expect(isFocusInExpandedPopup(screen.getByText('after'))).toBe(false);
    fireEvent.click(trigger());
    expect(panel()).toBeNull();
    expect(isFocusInExpandedPopup(trigger())).toBe(false);
  });

  it('반영 전에 열면 「불러오는 중」 상태 — 빈 목록이 아니다 (§교차검증 합의 4)', async () => {
    renderEvents();
    fireEvent.click(trigger());
    expect(panel()).not.toBeNull();
    expect(screen.getByTestId('time-events-loading')).toHaveTextContent('사건 불러오는 중');
    expect(screen.queryByTestId('time-events-list')).toBeNull();
    await flushEvents();
    expect(screen.queryByTestId('time-events-loading')).toBeNull();
    expect(screen.getAllByTestId('time-event-option')).toHaveLength(221);
  });

  it('#1354 E7 — 일 · 월식 미포함 안내는 없다 · 식 필터가 꺼져 있으면 배율 고지도 없다', async () => {
    renderEvents();
    await flushEvents();
    fireEvent.click(trigger());
    expect(screen.queryByTestId('time-events-eclipse-note')).toBeNull();
    expect(screen.queryByTestId('time-events-scale-note')).toBeNull();
    expect(panel()).not.toHaveTextContent('넣지 않았습니다');
  });

  it('#1354 E6 — 식 필터 칩 2개는 기본 꺼짐 · 켜면 눈금 · 목록에 들어온다', async () => {
    renderEvents();
    await flushEvents();
    fireEvent.click(trigger());
    const solar = screen.getByTestId('time-event-filter-solar-eclipse');
    const lunar = screen.getByTestId('time-event-filter-lunar-eclipse');
    expect(solar).toHaveAttribute('aria-pressed', 'false');
    expect(lunar).toHaveAttribute('aria-pressed', 'false');
    expect(solar).toHaveTextContent('일식');
    expect(lunar).toHaveTextContent('월식');
    const count = (kind: string) =>
      getTimeEventsSnapshot().events.filter((e) => e.kind === kind).length;
    fireEvent.click(solar);
    expect(screen.getAllByTestId('time-event-option')).toHaveLength(221 + count('solar-eclipse'));
    fireEvent.click(lunar);
    const total = 221 + count('solar-eclipse') + count('lunar-eclipse');
    expect(screen.getAllByTestId('time-event-option')).toHaveLength(total);
    expect(screen.getAllByTestId('time-event-tick')).toHaveLength(total);
    expect(count('solar-eclipse')).toBeGreaterThan(450);
    expect(count('lunar-eclipse')).toBeGreaterThan(450);
  });

  it('필터 토글 — 목성 충 켜면 목록 · 눈금에 들어온다', async () => {
    renderEvents();
    await flushEvents();
    fireEvent.click(trigger());
    const jupiter = screen.getByTestId('time-event-filter-jupiter-opposition');
    expect(jupiter).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(jupiter);
    expect(jupiter).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getAllByTestId('time-event-option')).toHaveLength(221 + 183);
    expect(screen.getAllByTestId('time-event-tick')).toHaveLength(221 + 183);
  });

  /**
   * 「모든 사건에 키보드로 도달」 을 귀납으로 본다 — ↓ 597회 전수 대신.
   *
   * 전수판은 CI 에서 `45.8` s · `20` s 타임아웃 (PR #1351 qa B2, 로컬 `4.4 ~ 4.7` s) 이었다. 키 1회마다 597행 목록을 다시
   * 그리므로 비용이 키 수에 비례한다. 판별력은 아래 세 단언의 합으로 지킨다:
   *   (a) 목록 길이 = 전 종류 사건 수 (필터에서 빠진 종류가 없다)
   *   (b) Home = 첫 항목 · End = 마지막 항목, 양 끝에서 더 누르면 제자리 (clamp)
   *   (c) ↓ 한 번 = 정확히 다음 항목 · ↑ 한 번 = 정확히 이전 항목 — 앞 구간 · 가운데 · 뒤 구간 표본에서. 앞 구간 (1900~)
   *       은 네 종류가 섞여 종류 경계 (인접 항목의 종류가 다름) 를 여러 번 지난다.
   * (d) 키 → 위치 규칙 자체 (`listboxNextIndex`) 는 597 전 위치에서 ↓↑ 를 단언한다 (아래 별도 테스트 — 렌더 없이 싸다).
   * (d) 가 규칙이 위치와 무관함을, (c) 가 컴포넌트가 그 규칙을 그대로 쓰는지 (종류 경계 포함) 를 보므로 Home 에서 ↓ 를 반복하면
   * 모든 항목에 닿는다. 실브라우저 M6 은 ↓ 596회 전수 도달을 따로 확인했다.
   */
  it('목성 · 토성까지 전부 켜면 목록의 모든 사건에 키보드로 도달 (길이 · Home/End · ↓↑ 한 칸 규칙)', async () => {
    useSimStore.setState({
      eventFilters: {
        'mars-opposition': true,
        'venus-inferior-conjunction': true,
        'jupiter-opposition': true,
        'saturn-opposition': true,
        'comet-perihelion': true,
        'solar-eclipse': false,
        'lunar-eclipse': false,
      },
      julianDate: 2_415_020.5, // 1900 — 첫 사건부터
    });
    renderEvents();
    await flushEvents();
    fireEvent.click(trigger());
    const list = screen.getByTestId('time-events-list');
    const options = screen.getAllByTestId('time-event-option');
    // (a)
    expect(options).toHaveLength(94 + 125 + 183 + 193 + 2);
    const activeIndex = () =>
      options.findIndex((o) => o.id === list.getAttribute('aria-activedescendant'));
    const press = (key: string) => fireEvent.keyDown(list, { key });
    const SAMPLE_STEPS = 12;

    // (b) 양 끝 + clamp
    press('Home');
    expect(activeIndex()).toBe(0);
    press('ArrowUp');
    expect(activeIndex()).toBe(0);
    press('End');
    expect(activeIndex()).toBe(options.length - 1);
    press('ArrowDown');
    expect(activeIndex()).toBe(options.length - 1);

    // (c) 한 칸 규칙 — 앞 구간 (종류 경계 다수)
    press('Home');
    const kinds = new Set<string>();
    for (let i = 1; i <= SAMPLE_STEPS; i += 1) {
      press('ArrowDown');
      expect(activeIndex()).toBe(i);
      kinds.add(options[i]!.dataset.eventId!.split(':')[0]!);
    }
    expect(kinds.size).toBeGreaterThanOrEqual(3); // 표본이 실제로 종류 경계를 지났다
    // 가운데 — 클릭으로 활성 항목을 옮긴 뒤 ↓ · ↑
    const mid = Math.floor(options.length / 2);
    fireEvent.click(options[mid]!);
    expect(activeIndex()).toBe(mid);
    for (let i = 1; i <= SAMPLE_STEPS; i += 1) {
      press('ArrowDown');
      expect(activeIndex()).toBe(mid + i);
    }
    for (let i = SAMPLE_STEPS - 1; i >= 0; i -= 1) {
      press('ArrowUp');
      expect(activeIndex()).toBe(mid + i);
    }
    // 뒤 구간 — End 에서 ↑
    press('End');
    for (let i = 1; i <= SAMPLE_STEPS; i += 1) {
      press('ArrowUp');
      expect(activeIndex()).toBe(options.length - 1 - i);
    }
    // 로컬 실측 `0.57 ~ 0.60` s (3회) · CI `2.17` s (run 38888186531) — CI 가 로컬의 약 3.7배. 전수판 (↓ 597회, 불안정 mock)
    // 은 로컬 `11.7` s ↔ CI `45.8` s (약 3.9배) 였다. 여유를 두어 20 s 로 둔다.
  }, 20_000);

  it('(d) listboxNextIndex — 전 위치 (597) 에서 ↓ 는 다음 · ↑ 는 이전 · 양 끝 제자리 · Home/End · 그 외 키 null', () => {
    const n = 94 + 125 + 183 + 193 + 2;
    for (let i = 0; i < n; i += 1) {
      expect(listboxNextIndex('ArrowDown', i, n)).toBe(Math.min(n - 1, i + 1));
      expect(listboxNextIndex('ArrowUp', i, n)).toBe(Math.max(0, i - 1));
      expect(listboxNextIndex('Home', i, n)).toBe(0);
      expect(listboxNextIndex('End', i, n)).toBe(n - 1);
      expect(listboxNextIndex('a', i, n)).toBeNull();
    }
    // Home 에서 ↓ 를 반복하면 전 항목을 한 번씩 지나 끝에 닿는다.
    const seen = new Set<number>([0]);
    for (let i = 0, cur = 0; i < n; i += 1)
      seen.add((cur = listboxNextIndex('ArrowDown', cur, n)!));
    expect(seen.size).toBe(n);
    expect(listboxNextIndex('ArrowDown', 0, 0)).toBeNull();
  });

  it('Esc — 패널 닫고 트리거로 포커스 · 기본 동작 차단 (자유시점 Esc 와 충돌 0)', async () => {
    renderEvents();
    await flushEvents();
    fireEvent.click(trigger());
    const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    act(() => {
      window.dispatchEvent(ev);
    });
    expect(ev.defaultPrevented).toBe(true);
    expect(panel()).toBeNull();
    expect(document.activeElement).toBe(trigger());
  });

  it('패널 밖 pointerdown 으로 닫힌다', async () => {
    renderEvents();
    await flushEvents();
    fireEvent.click(trigger());
    fireEvent.pointerDown(screen.getByText('after'));
    expect(panel()).toBeNull();
  });
});

describe('선택 (M5)', () => {
  function chooseOption(id: string) {
    const option = screen.getAllByTestId('time-event-option').find((o) => o.dataset.eventId === id);
    if (!option) throw new Error(`option 없음: ${id}`);
    fireEvent.click(option);
  }

  it('화성 충 2003 — 시각 → 포커스 → 일시정지 순서 · 거리 자 기준점 = 지구 (S3 (b))', async () => {
    renderEvents();
    await flushEvents();
    fireEvent.click(trigger());
    const event = getTimeEventsSnapshot().events.find((e) =>
      e.id.startsWith('mars-opposition:2003-'),
    )!;
    chooseOption(event.id);
    expect(sentCommands).toEqual([
      { type: 'jumpToJulianDate', julianDate: event.julianDate },
      { type: 'focusOn', bodyId: 'mars' },
      { type: 'setTimeScale', scale: 0 },
    ]);
    expect(useSimStore.getState().rulerAnchorId).toBe('earth');
  });

  it('날짜는 시간 줄과 같은 달력이다 — 관찰은 사용자 시간대, 연구는 UTC (#1488)', async () => {
    const originalTz = process.env.TZ;
    process.env.TZ = 'Asia/Seoul';
    try {
      renderEvents();
      await flushEvents();
      act(() => useSimStore.getState().setEventFilter('solar-eclipse', true));
      fireEvent.click(trigger());
      const row = () =>
        screen
          .getAllByTestId('time-event-option')
          .find((o) => o.dataset.eventId === 'solar-eclipse:2024-04-08')!;
      act(() => useSimStore.setState({ mode: 'observe' }));
      expect(row()).toHaveTextContent('2024-04-09');
      act(() => useSimStore.setState({ mode: 'research' }));
      expect(row()).toHaveTextContent('2024-04-08');
    } finally {
      process.env.TZ = originalTz;
    }
  });

  it('핼리 1986 — 혜성 근일점은 거리 자를 바꾸지 않는다 (S3 (a))', async () => {
    useSimStore.setState({ rulerAnchorId: 'jupiter' });
    renderEvents();
    await flushEvents();
    fireEvent.click(trigger());
    chooseOption('halley-perihelion:1986-02-17');
    const halley = getTimeEventsSnapshot().events.find(
      (e) => e.id === 'halley-perihelion:1986-02-17',
    )!;
    expect(sentCommands).toEqual([
      { type: 'jumpToJulianDate', julianDate: halley.julianDate },
      { type: 'focusOn', bodyId: 'halley' },
      { type: 'setTimeScale', scale: 0 },
    ]);
    expect(useSimStore.getState().rulerAnchorId).toBe('jupiter');
  });

  it('listbox Enter 로 활성 사건 선택', async () => {
    renderEvents();
    await flushEvents();
    fireEvent.click(trigger());
    const list = screen.getByTestId('time-events-list');
    fireEvent.keyDown(list, { key: 'Home' });
    fireEvent.keyDown(list, { key: 'Enter' });
    const first = getTimeEventsSnapshot().events.find(
      (e) => useSimStore.getState().eventFilters[core.getEventKind(e.kind).filter],
    )!;
    expect(sentCommands[0]).toEqual({ type: 'jumpToJulianDate', julianDate: first.julianDate });
  });

  it('이전 / 다음 사건 — 현재 시각 기준, 같은 사건은 건너뛴다', async () => {
    renderEvents();
    await flushEvents();
    fireEvent.click(trigger());
    fireEvent.click(screen.getByTestId('time-event-next'));
    const jumps = () =>
      sentCommands.filter(
        (c): c is Extract<CoreCommand, { type: 'jumpToJulianDate' }> =>
          c.type === 'jumpToJulianDate',
      );
    const firstNext = jumps()[0]!.julianDate;
    expect(firstNext).toBeGreaterThan(J2000);
    // 시각이 사건 시각으로 옮겨진 뒤 (core 가 timeChanged 로 store 를 갱신하는 것을 흉내) 다시 「다음」.
    act(() => useSimStore.setState({ julianDate: firstNext }));
    fireEvent.click(screen.getByTestId('time-event-next'));
    expect(jumps()[1]!.julianDate).toBeGreaterThan(firstNext);
    act(() => useSimStore.setState({ julianDate: jumps()[1]!.julianDate }));
    fireEvent.click(screen.getByTestId('time-event-prev'));
    expect(jumps()[2]!.julianDate).toBe(firstNext);
  });
});

describe('#1354 식 — 표기 (U2) · 선택 (U1)', () => {
  const ECLIPSE_FILTERS_ON = {
    ...EVENT_FILTER_DEFAULTS,
    'solar-eclipse': true,
    'lunar-eclipse': true,
  };

  function option(id: string): HTMLElement {
    const el = screen.getAllByTestId('time-event-option').find((o) => o.dataset.eventId === id);
    if (!el) throw new Error(`option 없음: ${id}`);
    return el;
  }

  it('U2 — 목록에 종류명 (「개기일식」 · 「금환일식」 · 「부분일식」 · 「개기월식」 · 「부분월식」 · 「반영월식」) · ±0.3일 배지', async () => {
    useSimStore.setState({ eventFilters: ECLIPSE_FILTERS_ON });
    renderEvents();
    await flushEvents();
    fireEvent.click(trigger());
    // NASA 목록의 종류 (2017-08-21 개기 · 2023-10-14 금환 · 2022-10-25 부분 · 2025-03-14 개기월식 · 2023-10-28 부분월식 ·
    // 2024-03-25 반영월식) — 모델 판정도 같다.
    const cases: Array<[string, string]> = [
      ['solar-eclipse:2017-08-21', '개기일식'],
      ['solar-eclipse:2023-10-14', '금환일식'],
      ['solar-eclipse:2022-10-25', '부분일식'],
      ['lunar-eclipse:2025-03-14', '개기월식'],
      ['lunar-eclipse:2023-10-28', '부분월식'],
      ['lunar-eclipse:2024-03-25', '반영월식'],
    ];
    for (const [id, label] of cases) {
      const el = option(id);
      expect(el).toHaveTextContent(label);
      expect(el).toHaveTextContent('±0.3일');
      expect(el).toHaveAccessibleName(expect.stringContaining(label));
    }
    expect(screen.getByTestId('time-events-scale-note')).toHaveTextContent(eclipseScaleNotice());
  });

  it.each([
    // #1360 PR3 결정 C3 — 일식은 지구 포커스 (그림자가 지구에 떨어진다), 월식은 달 포커스.
    ['solar-eclipse:2017-08-21', 'earth'],
    ['solar-eclipse:2024-04-08', 'earth'],
    ['lunar-eclipse:2025-03-14', 'moon'],
  ])(
    'U1 — %s 선택: 시각 → %s 포커스 → 일시정지 · 거리 자 기준점 = 지구 · 배율 고지에 getOrbitVisualScale 값',
    async (id, focusBodyId) => {
      useSimStore.setState({ eventFilters: ECLIPSE_FILTERS_ON, rulerAnchorId: null });
      renderEvents();
      await flushEvents();
      fireEvent.click(trigger());
      const event = getTimeEventsSnapshot().events.find((e) => e.id === id)!;
      fireEvent.click(option(id));
      expect(sentCommands).toEqual([
        { type: 'jumpToJulianDate', julianDate: event.julianDate },
        { type: 'focusOn', bodyId: focusBodyId },
        { type: 'setTimeScale', scale: 0 },
      ]);
      expect(useSimStore.getState().rulerAnchorId).toBe('earth');
      expect(option(id)).toHaveAttribute('aria-selected', 'true');
      const note = screen.getByTestId('time-events-scale-note');
      expect(note).toHaveTextContent(`×${core.getOrbitVisualScale('earth', 'moon')}`);
    },
  );

  it.each([
    ['lunar-eclipse:2025-03-14', { bodyId: 'moon', view: 'facing-parent' }],
    // #1360 PR3 — 일식은 지구의 모체 (태양) 쪽 반구.
    ['solar-eclipse:2024-04-08', { bodyId: 'earth', view: 'facing-parent' }],
  ] as const)(
    '#1360 PR2 · PR3 C3 — %s 선택: 시점 요청은 포커스 명령 **전에** store 에 있다 (월식 = 달 · 일식 = 지구의 facing-parent)',
    async (id, expected) => {
      useSimStore.setState({ eventFilters: ECLIPSE_FILTERS_ON });
      renderEvents();
      await flushEvents();
      fireEvent.click(trigger());
      // 포커스 명령이 나가는 순간의 요청 — sim-canvas 의 포커스 동기가 이 시점에 소비한다.
      let atFocus: unknown = 'not-sent';
      const pushed = sentCommands.length;
      const origPush = sentCommands.push.bind(sentCommands);
      sentCommands.push = (...cmds: CoreCommand[]) => {
        for (const c of cmds) {
          if (c.type === 'focusOn') atFocus = useSimStore.getState().focusViewRequest;
        }
        return origPush(...cmds);
      };
      fireEvent.click(option(id));
      expect(sentCommands.length).toBeGreaterThan(pushed);
      expect(atFocus).toEqual(expected);
    },
  );

  it('U1 — 배율 고지는 getOrbitVisualScale(earth, moon) 의 값을 따른다 (다른 값을 돌려주면 문자열도 바뀐다)', async () => {
    // 실제 값 (30) 과 다른 값 — 고지가 리터럴이면 이 테스트가 FAIL 한다.
    const SPY_SCALE = 77;
    const actual = await vi.importActual<typeof core>('@astro-simulator/core');
    expect(actual.getOrbitVisualScale('earth', 'moon')).not.toBe(SPY_SCALE);
    visualScaleSpy.mockClear();
    visualScaleSpy.mockImplementation((parentId, childId) =>
      parentId === 'earth' && childId === 'moon'
        ? SPY_SCALE
        : actual.getOrbitVisualScale(parentId, childId),
    );
    try {
      useSimStore.setState({ eventFilters: ECLIPSE_FILTERS_ON, rulerAnchorId: null });
      renderEvents();
      await flushEvents();
      fireEvent.click(trigger());
      fireEvent.click(option('solar-eclipse:2024-04-08'));
      const note = screen.getByTestId('time-events-scale-note');
      expect(note).toHaveTextContent(`×${SPY_SCALE}`);
      expect(note).not.toHaveTextContent(`×${actual.getOrbitVisualScale('earth', 'moon')}`);
      expect(visualScaleSpy).toHaveBeenCalledWith('earth', 'moon');
    } finally {
      visualScaleSpy.mockImplementation(actual.getOrbitVisualScale);
    }
  });
});

describe('N-body 엔진 (M9 단위 부분)', () => {
  it('Newton — 눈금 0개 · 버튼 aria-disabled + 사유 · 클릭해도 열리지 않음 · 계산 0회', async () => {
    useSimStore.setState({ physicsEngine: 'newton' });
    renderEvents();
    await flushEvents();
    expect(screen.queryByTestId('time-event-ticks')).toBeNull();
    expect(trigger()).toHaveAttribute('aria-disabled', 'true');
    expect(trigger()).toHaveAttribute('title', EVENTS_NBODY_DISABLED_REASON);
    expect(trigger()).toHaveAccessibleDescription(EVENTS_NBODY_DISABLED_REASON);
    fireEvent.click(trigger());
    expect(panel()).toBeNull();
    expect(computeSpy).not.toHaveBeenCalled();
  });

  it('패널을 연 채 Newton 으로 전환 → 패널 닫힘 · 눈금 숨김 → Kepler 복귀 시 눈금 복원', async () => {
    renderEvents();
    await flushEvents();
    fireEvent.click(trigger());
    expect(panel()).not.toBeNull();
    act(() => useSimStore.setState({ physicsEngine: 'newton' }));
    expect(panel()).toBeNull();
    expect(screen.queryByTestId('time-event-ticks')).toBeNull();
    expect(trigger()).toHaveAttribute('aria-disabled', 'true');
    act(() => useSimStore.setState({ physicsEngine: 'kepler' }));
    expect(screen.getAllByTestId('time-event-tick')).toHaveLength(221);
    expect(trigger()).toHaveAttribute('aria-disabled', 'false');
    // 전환으로 닫힌 패널은 Kepler 로 돌아와도 닫혀 있다 — 열림 의도가 남아 있으면 복귀 순간 저절로 다시 열린다.
    expect(panel()).toBeNull();
    expect(trigger()).toHaveAttribute('aria-expanded', 'false');
  });
});

describe('기본 로더 (fetch) — #1377 qa 차단 (dynamic import 는 실패 promise 를 캐시해 재시도 불가)', () => {
  type FetchResult = { ok: boolean; status: number; json: () => Promise<unknown> };
  const ok = (body: unknown): FetchResult => ({
    ok: true,
    status: 200,
    json: () => Promise.resolve(body),
  });

  function useFetch(...results: Array<FetchResult | Error>) {
    const fetchSpy = vi.fn((_url: string) => {
      const next = results.shift() ?? ok(committedFile);
      return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
    });
    vi.stubGlobal('fetch', fetchSpy);
    resetTimeEventsForTest(); // 기본 로더 (fetch)
    return fetchSpy;
  }

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('성공 — `TIME_EVENTS_URL` 1회 요청 · ready · 눈금 221 · 다시 그려도 재요청 0', async () => {
    const fetchSpy = useFetch(ok(committedFile));
    const { unmount } = renderEvents();
    await flushEvents();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy).toHaveBeenCalledWith(TIME_EVENTS_URL);
    expect(TIME_EVENTS_URL).toBe('/data/events/time-events.json');
    expect(getTimeEventsSnapshot().status).toBe('ready');
    expect(screen.getAllByTestId('time-event-tick')).toHaveLength(221);
    unmount();
    renderEvents();
    await flushEvents();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['네트워크 실패 (reject)', () => new Error('network error')],
    [
      '비-2xx (404)',
      (): FetchResult => ({ ok: false, status: 404, json: () => Promise.resolve({}) }),
    ],
    [
      'JSON 파싱 실패',
      (): FetchResult => ({
        ok: true,
        status: 200,
        json: () => Promise.reject(new SyntaxError('Unexpected token')),
      }),
    ],
    ['형식 불일치 (decode throw)', () => ok({ format: 'TEV0' })],
  ])('실패 — %s → error · 「불러오지 못했습니다」', async (_name, make) => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    useFetch(make());
    renderEvents();
    await flushEvents();
    expect(getTimeEventsSnapshot().status).toBe('error');
    fireEvent.click(trigger()); // 여는 순간 재시도 — 2회째는 성공 파일
    await flushEvents();
    expect(getTimeEventsSnapshot().status).toBe('ready');
  });

  it('B1 (fetch) — 실패 도착 후 연 채로는 재요청 0 · 닫고 다시 열면 재요청 1회 → 목록 표시', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const fetchSpy = useFetch(new Error('network error'), ok(committedFile));
    renderEvents();
    fireEvent.click(trigger()); // 불러오는 중에 연다
    await flushEvents();
    expect(screen.getByTestId('time-events-error')).toHaveTextContent('불러오지 못했습니다');
    fireEvent.click(screen.getByTestId('time-event-filter-jupiter-opposition')); // 연 채로 다시 그리기
    await flushEvents();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    fireEvent.click(trigger()); // 닫기
    fireEvent.click(trigger()); // 다시 열기
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    await flushEvents();
    expect(screen.getAllByTestId('time-event-option')).toHaveLength(221 + 183);
  });
});
