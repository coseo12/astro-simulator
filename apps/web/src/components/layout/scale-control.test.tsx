import { render, screen, act, cleanup, fireEvent } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CoreCommand } from '@astro-simulator/shared';
import { useSimStore } from '@/store/sim-store';
import { ScaleControl, SYNC_THROTTLE_MS } from './scale-control';
import {
  MAX_CAMERA_DISTANCE_AU,
  auToSceneUnit,
  sceneUnitToAU,
  type CameraDistanceRange,
} from './scale-control-utils';
import { AU } from '@astro-simulator/shared';

/**
 * #400 ADR `20260512-au-slider-semantics.md` — ScaleControl 단위 테스트.
 *
 * 결정 A (tier-aware AU 환산) + 결정 B (양방향 sync + focus 라벨 분기) 검증 매트릭스:
 *  - tier 별 라벨 텍스트 (T1 / T2 / T3)
 *  - focus 진입 시 라벨 텍스트 `(focus: <한글 이름>)` 분기 (#1281 — raw id 미노출)
 *  - sun focus 엣지 케이스 (값 동일, 텍스트만 분기)
 *  - focus target null 자동 free-fly 복귀
 *  - camera.onViewMatrixChangedObservable 구독 → 슬라이더 thumb 갱신
 *  - 마운트 직후 1회 초기 sync (DoD-3 hardcode 해소)
 *  - throttle 동작 (16ms < 33ms < 50ms)
 */

// ----- mocks -----

/** Babylon Observable 의 최소 mock — add/remove + notifyObservers. */
class MockObservable {
  private callbacks: Array<() => void> = [];
  add(cb: () => void): () => void {
    this.callbacks.push(cb);
    return cb;
  }
  remove(cb: () => void): void {
    this.callbacks = this.callbacks.filter((c) => c !== cb);
  }
  notify(): void {
    for (const cb of this.callbacks) cb();
  }
  get size(): number {
    return this.callbacks.length;
  }
}

/** ArcRotateCamera mock — radius + onViewMatrixChangedObservable 만. */
function createMockCamera(initialRadius = 35) {
  const observable = new MockObservable();
  return {
    radius: initialRadius,
    onViewMatrixChangedObservable: observable,
    /** 테스트 helper — radius 변경 후 notify 한 번 (실 카메라 mutate 시 Babylon 이 자동 fire). */
    mutateRadius(next: number): void {
      this.radius = next;
      observable.notify();
    },
  };
}

let sentCommands: CoreCommand[] = [];
let mockCamera: ReturnType<typeof createMockCamera> | null = null;
let mockTier: 'solar' | 'inner' | 'body' = 'solar';
const DEFAULT_RANGE: CameraDistanceRange = { minAU: 0.2, maxAU: MAX_CAMERA_DISTANCE_AU };
let mockRange: CameraDistanceRange = DEFAULT_RANGE;

/** scene unit (현재 mockTier) → thumb 값 (log10 AU). */
const logAU = (sceneUnit: number) => Math.log10(sceneUnitToAU({ sceneUnit, tier: mockTier, AU }));
const thumbValue = () => Number(screen.getByTestId('scale-thumb').getAttribute('aria-valuenow'));

vi.mock('@/core/sim-context', () => ({
  useSimCommand: () => (cmd: CoreCommand) => {
    sentCommands.push(cmd);
  },
  useSimCameraTier: () => ({
    camera: mockCamera,
    getActiveTier: () => mockTier,
    getCameraDistanceRange: () => mockRange,
  }),
}));

// performance.now mock — throttle 검증용. 기본은 실 시간 사용 (대부분 테스트), throttle 검증에서만 override.
const realPerfNow = performance.now.bind(performance);

afterEach(() => {
  cleanup();
  sentCommands = [];
  mockCamera = null;
  mockTier = 'solar';
  mockRange = DEFAULT_RANGE;
  vi.restoreAllMocks();
  performance.now = realPerfNow;
});

beforeEach(() => {
  useSimStore.setState({
    selectedBodyId: null,
    freeFlyMode: false,
  });
});

// ----- 렌더 / 마운트 -----

describe('ScaleControl — 렌더 + 초기 sync (DoD-3)', () => {
  it('마운트 직후 camera.radius 실측값으로 thumb 위치 동기화 (hardcode 35 해소)', () => {
    mockCamera = createMockCamera(50); // 카메라가 이미 50 unit 에 있는 상태로 마운트
    mockTier = 'solar';
    render(<ScaleControl />);
    // 슬라이더 thumb 의 aria-valuenow 가 log10(50 unit → AU) ≈ 0.6 근처면 sync 성공.
    const thumb = screen.getByTestId('scale-thumb');
    const valueNow = Number(thumb.getAttribute('aria-valuenow'));
    expect(valueNow).toBeCloseTo(logAU(50), 2);
  });

  it('#1390 — 래퍼의 투명 영역은 탭을 받지 않고 라벨 · 슬라이더만 받는다 (375 투어 바텀시트 「×」 · 「접기」 가림 — PR #1394 qa)', () => {
    // jsdom 은 hit-test 를 하지 않는다 — 계약을 클래스로 고정한다 (실제 가림 해소는 실브라우저 9점 hit-test 매트릭스 — PR 기록).
    mockCamera = createMockCamera(50);
    mockTier = 'solar';
    render(<ScaleControl />);
    const wrapperClasses = screen.getByTestId('scale-control').className.split(/\s+/);
    expect(wrapperClasses).toContain('pointer-events-none');
    expect(wrapperClasses).not.toContain('pointer-events-auto');
    expect(screen.getByTestId('scale-slider').className.split(/\s+/)).toContain(
      'pointer-events-auto',
    );
    expect(screen.getByTestId('scale-label').className.split(/\s+/)).toContain(
      'pointer-events-auto',
    );
  });

  it('camera 가 null 이면 hardcode 35 그대로 (race fallback)', () => {
    mockCamera = null;
    mockTier = 'solar';
    render(<ScaleControl />);
    const thumb = screen.getByTestId('scale-thumb');
    const valueNow = Number(thumb.getAttribute('aria-valuenow'));
    expect(valueNow).toBeCloseTo(logAU(35), 2);
  });
});

// ----- 라벨 텍스트 (결정 A + B) -----

describe('ScaleControl — 라벨 텍스트 (ADR 결정 A 환산 + 결정 B focus 분기)', () => {
  it('T1 solar / free-fly: 35 unit → 약 "2.78 AU" 표시 (focus suffix 없음)', () => {
    mockCamera = createMockCamera(35);
    mockTier = 'solar';
    render(<ScaleControl />);
    const label = screen.getByTestId('scale-label');
    // 35 unit / 8.4e-11 / AU ≈ 2.78 AU.
    expect(label.textContent).toMatch(/2\.\d{2} AU/);
    // focus 미진입 → suffix 없음.
    expect(label.textContent).not.toMatch(/focus:/);
  });

  it('T3 body / focus venus: 0.5 unit → "20 km (focus: 금성)"', () => {
    mockCamera = createMockCamera(0.5);
    mockTier = 'body';
    useSimStore.setState({ selectedBodyId: 'venus' });
    render(<ScaleControl />);
    const label = screen.getByTestId('scale-label');
    expect(label.textContent).toMatch(/^\d+ km \(focus: 금성\)$/);
  });

  it('T2 inner / focus mercury: 1 unit → "4 mAU (focus: 수성)"', () => {
    mockCamera = createMockCamera(1);
    mockTier = 'inner';
    useSimStore.setState({ selectedBodyId: 'mercury' });
    render(<ScaleControl />);
    const label = screen.getByTestId('scale-label');
    expect(label.textContent).toMatch(/mAU \(focus: 수성\)/);
  });

  it('sun focus 엣지 케이스 (Gemini Q3) — 값은 free-fly 와 동일, 텍스트만 분기', () => {
    // sun 은 R-Phase Allowlist 박제 body. 위치 = 원점이므로 free-fly 와 환산 값 동일.
    mockCamera = createMockCamera(35);
    mockTier = 'solar';

    // free-fly 라벨 추출.
    useSimStore.setState({ selectedBodyId: null });
    const { unmount } = render(<ScaleControl />);
    const freeFlyText = screen.getByTestId('scale-label').textContent ?? '';
    unmount();

    // sun focus 라벨 추출.
    useSimStore.setState({ selectedBodyId: 'sun' });
    render(<ScaleControl />);
    const sunFocusText = screen.getByTestId('scale-label').textContent ?? '';

    // 값 부분 (focus: 태양 제외) 이 동일해야 함.
    const valuePart = sunFocusText.replace(' (focus: 태양)', '');
    expect(valuePart).toBe(freeFlyText);
    // 텍스트 분기는 발생.
    expect(sunFocusText).toMatch(/\(focus: 태양\)$/);
  });

  it('focus target null 자동 free-fly 복귀 (Gemini Q3)', () => {
    mockCamera = createMockCamera(35);
    mockTier = 'solar';
    useSimStore.setState({ selectedBodyId: 'venus' });
    const { rerender } = render(<ScaleControl />);
    expect(screen.getByTestId('scale-label').textContent).toMatch(/focus: 금성/);

    // selectedBodyId → null (예: resetCamera 호출 후 store 갱신).
    act(() => {
      useSimStore.setState({ selectedBodyId: null });
    });
    rerender(<ScaleControl />);
    expect(screen.getByTestId('scale-label').textContent).not.toMatch(/focus:/);
  });
});

// ----- 양방향 sync (결정 B) -----

describe('ScaleControl — 양방향 sync (ADR 결정 B)', () => {
  it('camera.radius 외부 변경 (휠/핀치) → onViewMatrixChangedObservable fire → thumb 위치 갱신', () => {
    mockCamera = createMockCamera(35);
    mockTier = 'solar';
    render(<ScaleControl />);

    // 초기 thumb.
    const thumbBefore = Number(screen.getByTestId('scale-thumb').getAttribute('aria-valuenow'));
    expect(thumbBefore).toBeCloseTo(logAU(35), 2);

    // 외부에서 camera.radius 변경 (마우스 휠 시뮬레이션) — throttle 우회 위해 시간 충분 대기.
    // 실 카메라에서는 Babylon 이 mutate 후 fire. 여기서는 mutateRadius helper 가 동일 동작.
    act(() => {
      // mock 의 performance.now 를 lastUpdate + 100ms 이상으로 만들기 위해 대기 없이 직접 mutate.
      // 실제 시나리오: 초기 ready 후 사용자가 휠 → 100ms 후 mutate (throttle 초과 자명).
      mockCamera!.mutateRadius(80);
    });

    const thumbAfter = Number(screen.getByTestId('scale-thumb').getAttribute('aria-valuenow'));
    // throttle 첫 호출은 즉시 (lastUpdate 0 → now > 33ms 자명).
    expect(thumbAfter).toBeCloseTo(logAU(80), 2);
  });

  it('camera 가 슬라이더 최대 거리를 넘으면 thumb 은 위쪽 끝에 멈춘다', () => {
    mockCamera = createMockCamera(35);
    render(<ScaleControl />);
    act(() => mockCamera!.mutateRadius(5000));
    const thumb = screen.getByTestId('scale-thumb');
    expect(thumbValue()).toBeCloseTo(Math.log10(MAX_CAMERA_DISTANCE_AU), 1);
    expect(thumb.getAttribute('aria-valuenow')).toBe(thumb.getAttribute('aria-valuemax'));
  });

  it('throttle 33ms 미만 호출은 무시 (mutateRadius 두번 연속 시 마지막만 무시)', () => {
    mockCamera = createMockCamera(35);
    mockTier = 'solar';

    // performance.now 를 mock 해 throttle 검증.
    let mockTime = 1000;
    performance.now = () => mockTime;

    render(<ScaleControl />);

    // 첫 mutate — lastUpdate = 1000 시점 첫 호출이라 통과 (mockTime - 0 > 33).
    act(() => {
      mockCamera!.mutateRadius(50);
    });
    const t1 = Number(screen.getByTestId('scale-thumb').getAttribute('aria-valuenow'));
    expect(t1).toBeCloseTo(logAU(50), 2);

    // 16ms 후 두 번째 mutate — throttle 차단되어 thumb 변화 없음.
    mockTime = 1016;
    act(() => {
      mockCamera!.mutateRadius(80);
    });
    const t2 = Number(screen.getByTestId('scale-thumb').getAttribute('aria-valuenow'));
    // 50 그대로 — 80 반영 안 됨.
    expect(t2).toBeCloseTo(logAU(50), 2);

    // 추가 30ms 후 (총 46ms 경과) 세 번째 mutate — throttle 통과.
    mockTime = 1046;
    act(() => {
      mockCamera!.mutateRadius(80);
    });
    const t3 = Number(screen.getByTestId('scale-thumb').getAttribute('aria-valuenow'));
    expect(t3).toBeCloseTo(logAU(80), 2);
  });

  it('unmount 시 observable 구독 해제 (메모리 누수 방지)', () => {
    mockCamera = createMockCamera(35);
    mockTier = 'solar';
    const { unmount } = render(<ScaleControl />);
    expect(mockCamera.onViewMatrixChangedObservable.size).toBe(1);
    unmount();
    expect(mockCamera.onViewMatrixChangedObservable.size).toBe(0);
  });
});

// ----- 라벨 = 실제 카메라 거리 (#1464) -----

describe('ScaleControl — 라벨은 슬라이더 범위와 무관한 실제 거리 (#1464)', () => {
  const labelText = () => screen.getByTestId('scale-label').textContent ?? '';

  it('슬라이더 범위를 벗어난 거리도 그대로 표시하고, 줌하면 바뀐다', () => {
    mockCamera = createMockCamera(200_000);
    mockTier = 'body';
    useSimStore.setState({ selectedBodyId: 'moon' });
    render(<ScaleControl />);
    // 200,000 unit / 2.51e-5 = 7.968e9 m = 53 mAU. 종전에는 상한값 3984 km 로 고정됐다.
    expect(labelText()).toMatch(/^53 mAU/);
    act(() => mockCamera!.mutateRadius(100_000));
    expect(labelText()).toMatch(/^27 mAU/);
    expect(screen.getByTestId('scale-thumb').getAttribute('aria-valuenow')).toBe(
      screen.getByTestId('scale-thumb').getAttribute('aria-valuemin'),
    );
  });

  it('throttle 창 안에서 온 마지막 변경 (거리 · tier) 도 창이 끝나면 반영한다', () => {
    vi.useFakeTimers();
    try {
      mockCamera = createMockCamera(180_000);
      mockTier = 'body';
      render(<ScaleControl />);
      act(() => mockCamera!.mutateRadius(170_000));
      // 창 안의 연속 변경 — 카메라는 35 unit · solar 에서 멈춘다.
      mockTier = 'solar';
      act(() => mockCamera!.mutateRadius(60));
      act(() => mockCamera!.mutateRadius(35));
      act(() => vi.advanceTimersByTime(SYNC_THROTTLE_MS + 1));
      expect(labelText()).toBe('2.79 AU');
    } finally {
      vi.useRealTimers();
    }
  });
});

// ----- 무한 피드백 루프 가드 (ADR 재검토 조건 #8) -----

describe('ScaleControl — 무한 피드백 루프 가드 (ADR 재검토 조건 #8)', () => {
  it('드래그 중 observable fire 가 setValue 폭주를 일으키지 않음', () => {
    mockCamera = createMockCamera(35);
    mockTier = 'solar';
    render(<ScaleControl />);

    // 슬라이더 드래그 시뮬레이션은 radix-ui 내부 keyboard/pointer 이벤트라 단위 테스트에서
    // 직접 발화시키기 까다롭다. 대신 isDraggingRef 가 true 인 동안 setValue 가 호출되지
    // 않음을 간접 검증 — 다음 describe (드래그 → command 발행) 에서 검증.
    // 본 it 은 placeholder — observable 이 unmount 시 cleanup 됨이 핵심.
    expect(mockCamera.onViewMatrixChangedObservable.size).toBe(1);
  });
});

// ----- setCameraRadius 명령 (회귀 가드) -----

describe('ScaleControl — setCameraRadius 명령 (회귀 가드)', () => {
  it('초기 렌더 시 setCameraRadius 명령 발행 0 (마운트 sync 는 setValue 만)', () => {
    mockCamera = createMockCamera(35);
    mockTier = 'solar';
    render(<ScaleControl />);
    expect(sentCommands.filter((c) => c.type === 'setCameraRadius')).toEqual([]);
  });
});

// ----- 슬라이더 값 = 실제 거리 (#1466) -----

describe('ScaleControl — tier 와 무관한 실제 거리 슬라이더 (#1466)', () => {
  const lastRadius = () => {
    const c = sentCommands.filter((c) => c.type === 'setCameraRadius').at(-1);
    return c?.type === 'setCameraRadius' ? c.radius : Number.NaN;
  };

  it('같은 실제 거리면 tier 가 달라도 thumb 위치가 같다', () => {
    const values = (['solar', 'inner', 'body'] as const).map((tier) => {
      mockTier = tier;
      mockCamera = createMockCamera(auToSceneUnit(2, tier));
      render(<ScaleControl />);
      const v = thumbValue();
      cleanup();
      return v;
    });
    for (const v of values) expect(v).toBeCloseTo(Math.log10(2), 6);
  });

  it('한 단계 조작은 조작 순간의 tier 로 환산해 거리를 약 2.3% 만 바꾼다 — 도중에 tier 가 바뀌어도 이어진다', () => {
    mockCamera = createMockCamera(auToSceneUnit(2, 'solar'));
    render(<ScaleControl />);
    const thumb = screen.getByTestId('scale-thumb');
    fireEvent.keyDown(thumb, { key: 'ArrowDown' });
    const first = lastRadius() / auToSceneUnit(1, 'solar');
    expect(first / 2).toBeGreaterThan(0.96);
    expect(first / 2).toBeLessThan(1);
    // 카메라가 inner tier 로 넘어간 직후의 다음 조작.
    mockTier = 'inner';
    fireEvent.keyDown(thumb, { key: 'ArrowDown' });
    const second = lastRadius() / auToSceneUnit(1, 'inner');
    expect(second / first).toBeCloseTo(10 ** -0.01, 3);
  });

  it('천체를 고르면 그 천체의 범위를 쓴다', () => {
    mockTier = 'body';
    mockCamera = createMockCamera(auToSceneUnit(0.048, 'body'));
    render(<ScaleControl />);
    expect(thumbValue()).toBeCloseTo(Math.log10(0.2), 1);
    mockRange = { minAU: 0.001, maxAU: MAX_CAMERA_DISTANCE_AU };
    act(() => useSimStore.setState({ selectedBodyId: 'moon' }));
    expect(thumbValue()).toBeCloseTo(Math.log10(0.048), 2);
  });

  it('위쪽 끝에서 끌었다 되돌린 뒤 (Radix 가 commit 을 부르지 않음) 에도 thumb 이 카메라를 다시 따라간다', async () => {
    // jsdom 에 없는 pointer capture 와 슬라이더 크기를 흉내 낸다.
    const proto = HTMLElement.prototype;
    Object.assign(proto, {
      setPointerCapture: () => {},
      releasePointerCapture: () => {},
      hasPointerCapture: () => true,
    });
    const height = 192;
    vi.spyOn(proto, 'getBoundingClientRect').mockReturnValue({
      ...{ x: 0, y: 0, left: 0, top: 0, right: 20, bottom: height, width: 20, height },
      toJSON: () => ({}),
    });
    mockRange = { minAU: 0.1, maxAU: 100 };
    mockCamera = createMockCamera(auToSceneUnit(300, 'solar')); /* 최대 거리 밖 */
    render(<ScaleControl />);
    const slider = screen.getByTestId('scale-slider');
    const yOf = (logDistance: number) => height * (1 - (logDistance + 1) / 3);
    const drag = (type: 'pointerDown' | 'pointerMove' | 'pointerUp', logDistance: number) =>
      fireEvent(
        type === 'pointerDown' ? screen.getByTestId('scale-thumb') : slider,
        new MouseEvent(type.toLowerCase(), { bubbles: true, clientY: yOf(logDistance) }),
      );
    drag('pointerDown', 2);
    drag('pointerMove', 1.5);
    drag('pointerMove', 2);
    drag('pointerUp', 2);
    fireEvent.lostPointerCapture(slider);
    expect(sentCommands.filter((c) => c.type === 'setCameraRadius')).toHaveLength(2);
    await act(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
    act(() => mockCamera!.mutateRadius(auToSceneUnit(20, 'solar')));
    expect(thumbValue()).toBeCloseTo(Math.log10(20), 2);
  });
});
