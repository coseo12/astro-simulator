import { Color4, Scene } from '@babylonjs/core';
import { EngineInstrumentation } from '@babylonjs/core/Instrumentation/engineInstrumentation.js';
import { J2000_JD } from '@astro-simulator/shared';
import type { CoreCommand, CoreEvents } from '@astro-simulator/shared';
import mitt, { type Emitter, type Handler } from 'mitt';
import { TimeController } from '../time/time-controller.js';
import { isoToJulianDate } from '../time/julian-date.js';
import { createEngine, type CreatedEngine, type EngineKind } from './engine-factory.js';
import type { BootPhaseHook } from './boot-phase.js';
// #402 — R-Phase Body Allowlist 가드 (defense-in-depth scene 측면).
// ADR `20260504-r-phase-allowlist-guard.md` §결정 3.
import { isRPhaseFocusable } from '../scene/r-phase-allowlist.js';
// #845 — 씬 배경 톤 SSoT (solar-system-scene 과 동일 튜플 — volt #69 숨은 상수 단일화).
import { SCENE_CLEAR_COLOR_RGBA } from '../scene/color-utils.js';

/**
 * 시뮬레이션 코어 — Babylon 엔진/씬 + 시간 컨트롤러 + 이벤트 버스.
 *
 * - UI 프레임워크 의존성 없음
 * - 캔버스 엘리먼트 하나만 받아 모든 동작을 담당
 * - dispose()로 완전한 정리 가능 (React StrictMode 이중 마운트 대응)
 * - 외부와의 통신은 이벤트(emit) + 명령(command) 2축으로만 노출
 */
export class SimulationCore {
  #canvas: HTMLCanvasElement;
  #created: CreatedEngine | null = null;
  #scene: Scene | null = null;
  #resizeObserver: ResizeObserver | null = null;
  #disposed = false;
  #emitter: Emitter<CoreEvents> = mitt<CoreEvents>();
  #time: TimeController;
  #lastFrameTime: number | null = null;
  // R1 #334+#335 — store-scene 동기화 단일 경로 통합 (ADR `20260425-r1-store-scene-sync-unification.md`).
  // focus / resetCamera 콜백은 폐기 — UI 가 store `selectedBodyId` 변화를 subscribe 하여 단일 책임.
  // `setCameraRadius` 콜백만 유지 (programmatic 카메라 줌 — `setCameraRadius` command 경유).
  #setRadiusHandler: ((radius: number) => void) | null = null;
  // P11-B #289 — LOD override 핸들러. URL `?lod=` 초기 1회 sendCommand 에서 scene 에 전달.
  #setLodOverrideHandler: ((level: 'high' | 'mid' | 'low' | 'auto') => void) | null = null;
  // #688 — 궤도선 가시성 핸들러. UI 토글 버튼 + URL `?orbits=off` 초기값에서 scene 에 전달.
  #setOrbitLinesVisibleHandler: ((visible: boolean) => void) | null = null;
  // #1265 — 별 배경 · 지구 구름 · 야간 불빛 런타임 토글 핸들러 (궤도선 #688 동형 — ADR
  // `20260927-1265-runtime-display-toggles.md` §결정 1). 미등록이면 해당 command 는 no-op.
  #setStarfieldVisibleHandler: ((visible: boolean) => void) | null = null;
  #setCloudsVisibleHandler: ((visible: boolean) => void) | null = null;
  #setNightLightsVisibleHandler: ((visible: boolean) => void) | null = null;
  // #1319 PR3 — 소행성대 · 카이퍼 띠 런타임 토글 핸들러 (위 3종 동형 — ADR `20261008-1319` 결정 6).
  #setAsteroidBeltVisibleHandler: ((visible: boolean) => void) | null = null;
  #setKuiperBeltVisibleHandler: ((visible: boolean) => void) | null = null;
  // #1329 PR2 — 혜성 꼬리 · 코마 런타임 토글 핸들러 (위 띠 2종 동형 — ADR `20261010-1329` 결정 5).
  #setCometTailsVisibleHandler: ((visible: boolean) => void) | null = null;
  // #1335 PR2 — 태양 코로나 런타임 토글 핸들러 (위 혜성 꼬리 동형 — ADR `20261014-1335` 결정 6).
  #setSunCoronaVisibleHandler: ((visible: boolean) => void) | null = null;
  // #1341 PR1 — 궤적 trail 런타임 토글 핸들러 (위 코로나 동형 — ADR `20261015-1341` 결정 T7).
  #setTrailsVisibleHandler: ((visible: boolean) => void) | null = null;
  // #1373 PR2 — 별자리 선 · 이름 런타임 토글 핸들러 (위 trail 동형 — ADR `20261018-1373` 결정 T1).
  #setConstellationsVisibleHandler: ((visible: boolean) => void) | null = null;
  // #1412 PR2 — 태양 흑점 런타임 토글 핸들러 (위 코로나 동형 — ADR `20261025-1412` 결정 5).
  #setSunspotsVisibleHandler: ((visible: boolean) => void) | null = null;
  // #1428 PR3 — 태양 플레어 · 홍염 런타임 토글 핸들러 (위 흑점 동형 — ADR `20261107-1428` 결정 5).
  #setFlaresVisibleHandler: ((visible: boolean) => void) | null = null;
  #setRulerHandler: ((anchorId: string | null, targetId: string | null) => void) | null = null;
  // #1205 — 프레임 위상 핸들러. 매 프레임 1회, `timeChanged` 와 무관하게 호출된다.
  // ADR `docs/decisions/20260907-1205-frame-phase-vs-time-phase.md`.
  #framePassHandler: (() => void) | null = null;
  // P5-B #177 — fps emit 주기 제어. 매 프레임 emit하면 store 갱신 과다 → 0.5초 간격.
  #lastFpsEmitTime = 0;
  // P4-D #166 — GPU frame time (ms 단위) 직접 측정. 미지원 환경에서는 null.
  #instrumentation: EngineInstrumentation | null = null;

  /**
   * #444 — 운영 계측 메트릭. tier transition 윈도우에서 사용자 입력 시도 카운트 등.
   *
   * G8b (input 큐잉) 격상 결정 데이터 — 일정 운영 후 분포 관찰 → 평균 drop/분/사용자가
   * 임계 이상이면 G8b 도입 정당화. 본 카운터는 누적 (페이지 reload 시 0 으로 리셋).
   *
   * 접근: `window.__simCore.metrics.tierTransitionInputDrops`.
   */
  readonly metrics = {
    tierTransitionInputDrops: 0,
  };

  // #1234 C2-H3 — 부팅 단계 계측 훅 (dev 전용 소비자가 주입). 미주입이면 호출 0.
  #onBootPhase: BootPhaseHook | null = null;
  // #1444 — 셰이더 변환기 제공 경로 (`createEngine` 에 그대로 전달).
  #shaderCompilerBaseUrl: string | undefined;

  /**
   * @param canvas 렌더 타깃
   * @param options.onBootPhase #1234 C2-H3 — 부팅 구간 통지 훅 (계측 전용, 미지정 시 비활성).
   *   판정·렌더에 영향을 주지 않는다 (통지만 한다 — `boot-phase.ts` §계약).
   * @param options.shaderCompilerBaseUrl #1444 — WebGPU 셰이더 변환기 제공 경로. 미지정이면 Babylon
   *   기본값 (외부 CDN) 이고 로드 실패 시 WebGL2 전환이 없다 (`createEngine` 참조).
   * @param options.initialJulianDate #1469 — 시작 시각 (JD, 장면 시계). 미지정이면 J2000. 「지금」 을 고르는 것은 web 의
   *   몫이다 — core 가 벽시계를 읽으면 같은 입력의 결과가 실행한 날짜에 따라 달라진다.
   */
  constructor(
    canvas: HTMLCanvasElement,
    options: {
      onBootPhase?: BootPhaseHook;
      shaderCompilerBaseUrl?: string | undefined;
      initialJulianDate?: number;
    } = {},
  ) {
    this.#canvas = canvas;
    this.#time = new TimeController(options.initialJulianDate ?? J2000_JD, 86_400);
    this.#onBootPhase = options.onBootPhase ?? null;
    this.#shaderCompilerBaseUrl = options.shaderCompilerBaseUrl;
  }

  get engine(): CreatedEngine['engine'] | null {
    return this.#created?.engine ?? null;
  }

  get scene(): Scene | null {
    return this.#scene;
  }

  get rendererKind(): EngineKind | null {
    return this.#created?.kind ?? null;
  }

  get disposed(): boolean {
    return this.#disposed;
  }

  get time(): TimeController {
    return this.#time;
  }

  /**
   * P4-D #166 — GPU frame time 측정 활성화.
   *
   * WebGPU: `timestamp-query` feature 지원 필요. 미지원 어댑터는 Babylon이 조용히 비활성화하므로
   *         `readGpuFrameTimeMs()`가 계속 null을 반환한다.
   * WebGL2: `EXT_disjoint_timer_query_webgl2` 캡 필요. Babylon이 자동 감지.
   *
   * 오버헤드: 드라이버에 따라 1~3% — 프로덕션 기본 off, bench/개발 모드에서만 enable.
   */
  enableGpuTimer(): boolean {
    if (this.#disposed) return false;
    if (this.#instrumentation) return true;
    if (!this.#created) return false;
    const hasTimerCap = (this.#created.engine.getCaps() as { timerQuery?: unknown }).timerQuery;
    if (!hasTimerCap) return false;
    const instrumentation = new EngineInstrumentation(this.#created.engine);
    instrumentation.captureGPUFrameTime = true;
    // P5-C #179 — ComputeShader별 gpuTimeInFrame 활성화. 이 플래그가 없으면
    // ComputeShader 인스턴스에 WebGPUPerfCounter가 생성되지 않는다.
    const eng = this.#created.engine as { enableGPUTimingMeasurements?: boolean };
    if ('enableGPUTimingMeasurements' in eng) {
      eng.enableGPUTimingMeasurements = true;
    }
    this.#instrumentation = instrumentation;
    return true;
  }

  /**
   * P4-D #166 — 디버그용 원시 카운터 상태. 테스트/bench에서 측정 실패 원인 진단.
   */
  debugGpuTimer(): {
    instrumentation: boolean;
    timerQueryCap: unknown;
    captureGPU: boolean;
    current: number | null;
    average: number | null;
    lastSecAverage: number | null;
    count: number | null;
  } {
    const inst = this.#instrumentation;
    const caps = (this.#created?.engine.getCaps() ?? {}) as { timerQuery?: unknown };
    if (!inst) {
      return {
        instrumentation: false,
        timerQueryCap: caps.timerQuery ?? null,
        captureGPU: false,
        current: null,
        average: null,
        lastSecAverage: null,
        count: null,
      };
    }
    const c = inst.gpuFrameTimeCounter;
    return {
      instrumentation: true,
      timerQueryCap: caps.timerQuery ?? null,
      captureGPU: inst.captureGPUFrameTime,
      current: c.current,
      average: c.average,
      lastSecAverage: c.lastSecAverage,
      count: c.count,
    };
  }

  /**
   * 최근 GPU frame time (ms). enableGpuTimer 미호출 또는 미지원 시 null.
   * Babylon은 ns 단위로 반환 — ms 변환 후 노출.
   *
   * lastSecAverage는 1초 평균이라 초기 진입 직후(<1s)에는 0일 수 있어 `average` 또는
   * `current`로 폴백한다. 이들 중 첫 번째 양수 값을 사용.
   */
  readGpuFrameTimeMs(): number | null {
    if (!this.#instrumentation) return null;
    const counter = this.#instrumentation.gpuFrameTimeCounter;
    const candidates = [counter.lastSecAverage, counter.average, counter.current];
    for (const ns of candidates) {
      if (Number.isFinite(ns) && ns > 0) return ns / 1_000_000;
    }
    return null;
  }

  /**
   * R1 #334+#335 — 카메라 반지름 핸들러 연결 (`setCameraRadius` command 경유).
   *
   * ADR `20260425-r1-store-scene-sync-unification.md` §결정 1~3 — focus/resetCamera 콜백은 폐기되고
   * UI 가 store `selectedBodyId` 변화를 subscribe 하여 scene focus / 카메라 reset 을 단일 책임으로 처리.
   * 본 핸들러는 `setCameraRadius` programmatic 줌 (예: 향후 줌 슬라이더) 경로 보존용.
   *
   * 이전 시그니처 `setCameraHandlers(focusOn, resetCamera, setRadius)` 는 본 PR (#344) 에서 제거.
   */
  setCameraRadiusHandler(setRadius: (radius: number) => void): void {
    this.#setRadiusHandler = setRadius;
  }

  /**
   * P11-B #289 — LOD override 핸들러 연결. sim-canvas 가 scene 생성 직후 1회 호출.
   *
   * 핸들러는 scene 의 `setLodOverride(level)` 를 호출해 override 를 반영한다. URL `?lod=high|mid|low`
   * 면 전 body 강제, `auto` (또는 미호출) 면 거리 자동 판정.
   */
  setLodOverrideHandler(handler: (level: 'high' | 'mid' | 'low' | 'auto') => void): void {
    this.#setLodOverrideHandler = handler;
  }

  /**
   * #688 — 궤도선 가시성 핸들러 연결. sim-canvas 가 scene 생성 직후 1회 호출.
   *
   * 핸들러는 scene 의 `setOrbitLinesVisible(visible)` 를 호출해 행성+위성 궤도선 (satellite
   * 일반화 #627) 을 일괄 토글한다. `setLodOverrideHandler` 패턴 답습 — UI 버튼 토글과
   * URL `?orbits=off` 초기값 모두 `setOrbitLinesVisible` command 를 경유해 여기로 라우팅된다.
   */
  setOrbitLinesVisibleHandler(handler: (visible: boolean) => void): void {
    this.#setOrbitLinesVisibleHandler = handler;
  }

  /**
   * #1265 — 별 배경 런타임 토글 핸들러 연결. `setOrbitLinesVisibleHandler` 와 같은 시그니처·수명
   * (command 라우터가 1회성으로 부르는 핸들러라 `| null` 해제 슬롯이 불요 — `setFramePassHandler`
   * 주석의 수명 논거가 해당 없다).
   *
   * 핸들러는 scene 의 `setStarfieldVisible(visible)` 를 부른다. **소프트웨어 렌더 차단은 여기서 하지
   * 않는다** — core 는 렌더러 종류를 모르고, 로드 경로가 `resolveStarfieldVisible` 로 web 에서 거르는
   * 것과 같은 레이어 분리다 (ADR `20260927-1265` §결정 1 · 5).
   */
  setStarfieldVisibleHandler(handler: (visible: boolean) => void): void {
    this.#setStarfieldVisibleHandler = handler;
  }

  /**
   * #1265 — 지구 구름 런타임 토글 핸들러 연결. 핸들러는 scene 의 `setCloudsVisible(visible)` 를 부른다
   * (OFF = dispose + 정렬 함수 복원, ON = 로드와 같은 생성 함수 — ADR `20260927-1265` §결정 2).
   */
  setCloudsVisibleHandler(handler: (visible: boolean) => void): void {
    this.#setCloudsVisibleHandler = handler;
  }

  /**
   * #1265 — 야간 도시 불빛 런타임 토글 핸들러 연결. 핸들러는 scene 의 `setNightLightsVisible(visible)`
   * 를 부른다 (uniform `nightLightStrength` 갱신 + lazy mid 가 읽는 상태 — ADR `20260927-1265` §결정 4).
   */
  setNightLightsVisibleHandler(handler: (visible: boolean) => void): void {
    this.#setNightLightsVisibleHandler = handler;
  }

  /**
   * #1319 PR3 — 소행성대 런타임 토글 핸들러 연결. 핸들러는 scene 의 `setAsteroidBeltVisible(visible)` 를 부른다
   * (처음 켤 때 지연 생성 · 이후 `setEnabled` — ADR `20261008-1319` 결정 6). 소프트웨어 렌더 차단은 여기서 하지
   * 않는다 (결정 3 — `setStarfieldVisibleHandler` 와 같은 레이어 분리).
   */
  setAsteroidBeltVisibleHandler(handler: (visible: boolean) => void): void {
    this.#setAsteroidBeltVisibleHandler = handler;
  }

  /** #1319 PR3 — 카이퍼 벨트 런타임 토글 핸들러 연결. 계약은 `setAsteroidBeltVisibleHandler` 와 같다. */
  setKuiperBeltVisibleHandler(handler: (visible: boolean) => void): void {
    this.#setKuiperBeltVisibleHandler = handler;
  }

  /**
   * #1329 PR2 — 혜성 꼬리 · 코마 런타임 토글 핸들러 연결. 핸들러는 scene 의 `setCometTailsVisible(visible)` 를 부른다
   * (처음 켤 때 지연 생성 · 이후 `setEnabled` — ADR `20261010-1329` 결정 5). 소프트웨어 렌더 차단은 web 몫 (결정 4).
   */
  setCometTailsVisibleHandler(handler: (visible: boolean) => void): void {
    this.#setCometTailsVisibleHandler = handler;
  }

  /**
   * #1335 PR2 — 태양 코로나 런타임 토글 핸들러 연결. 핸들러는 scene 의 `setSunCoronaVisible(visible)` 를 부른다
   * (처음 켤 때 지연 생성 · 이후 `setEnabled` — ADR `20261014-1335` 결정 6). 소프트웨어 렌더 차단은 web 몫 (결정 5).
   */
  setSunCoronaVisibleHandler(handler: (visible: boolean) => void): void {
    this.#setSunCoronaVisibleHandler = handler;
  }

  /**
   * #1341 PR1 — 궤적 trail 런타임 토글 핸들러 연결. 핸들러는 scene 의 `setTrailsVisible(visible)` 를 부른다
   * (처음 켤 때 지연 생성 · 이후 `setEnabled` · N-body 엔진이면 의도만 기억 — ADR `20261015-1341` 결정 T7 · T8).
   */
  setTrailsVisibleHandler(handler: (visible: boolean) => void): void {
    this.#setTrailsVisibleHandler = handler;
  }

  /**
   * #1373 PR2 — 별자리 선 · 이름 런타임 토글 핸들러 연결. 핸들러는 scene 의 `setConstellationsVisible(visible)` 를 부른다
   * (처음 켤 때 두 파일 요청 · 도착 뒤 지연 생성 · 이후 `setEnabled` — ADR `20261018-1373` 결정 T4). 소프트웨어 렌더 차단은 web 몫 (결정 R5).
   */
  setConstellationsVisibleHandler(handler: (visible: boolean) => void): void {
    this.#setConstellationsVisibleHandler = handler;
  }

  /**
   * #1412 PR2 — 태양 흑점 런타임 토글 핸들러 연결. 핸들러는 scene 의 `setSunspotsVisible(visible)` 를 부른다
   * (끄기 = `spotCount = 0`, 켜기 = 현재 장면 시각 목록 즉시 기록 — ADR `20261025-1412` 결정 5). 소프트웨어 렌더 ·
   * `?surface=off` 차단은 web 몫.
   */
  setSunspotsVisibleHandler(handler: (visible: boolean) => void): void {
    this.#setSunspotsVisibleHandler = handler;
  }

  /**
   * #1428 PR3 — 태양 플레어 · 홍염 런타임 토글 핸들러 연결. 핸들러는 scene 의 `setFlaresVisible(visible)` 를 부른다
   * (홍염 = 처음 켤 때 지연 생성 · 이후 `setEnabled`, 플레어 = 끄기 `flareCount = 0` · 켜기 현재 장면 시각 목록 즉시 기록 —
   * ADR `20261107-1428` 결정 5). 소프트웨어 렌더 차단은 web 몫 — scene 은 렌더러 종류를 묻지 않는다.
   */
  setFlaresVisibleHandler(handler: (visible: boolean) => void): void {
    this.#setFlaresVisibleHandler = handler;
  }

  /**
   * #1341 PR2 — 거리 자 선 핸들러 연결. 핸들러는 scene 의 `setRuler(anchorId, targetId)` 를 부른다
   * (처음 켤 때 지연 생성 · 이후 `setEnabled` · 켠 직후 마지막 기준계로 1회 동기 — ADR `20261015-1341` 결정 R2).
   */
  setRulerHandler(handler: (anchorId: string | null, targetId: string | null) => void): void {
    this.#setRulerHandler = handler;
  }

  /**
   * #1205 — **프레임 위상** 핸들러 연결. 렌더 루프가 매 프레임 1회 호출한다.
   *
   * `updateAt` 은 `timeChanged` 이벤트 바인딩이라 `TimeController.tick` 이 `false` 를 반환하는
   * 일시정지 (`!running || scale === 0`) 에서는 등록 시 1회 (`bindTimePhase`, #1308) 외에는 **돌지 않는다**. 그 안에 카메라 종속
   * 갱신 (LOD 판정) 이 섞여 있어서, 시간이 멈추면 카메라만 움직여도 갱신되지 않았다.
   * 프레임 위상은 그 카메라 종속 갱신의 새 소유자다 — 자세한 계약과 멤버십 3조건은
   * ADR `docs/decisions/20260907-1205-frame-phase-vs-time-phase.md` §결정 2.
   *
   * ⚠️ **`| null` 은 위 두 선례 (`setLodOverrideHandler` / `setOrbitLinesVisibleHandler`) 와
   * 다른 의도된 이탈이다. 이유는 호출 빈도가 아니라 수명이다.** 두 선례는 command 라우터가
   * 1회성으로 부르는 핸들러라 dispose 뒤에 stale 등록이 남아도 무해하다 (다시 불릴 일이
   * 없다). 프레임 위상 핸들러는 **매 프레임 실행되는 클로저**라 해제하지 않으면 dispose 된
   * scene 을 계속 붙든다. 그래서 호출자는 언마운트 시 `setFramePassHandler(null)` 로 명시
   * 해제해야 하고, 시그니처가 그것을 강제한다. 「일관성」을 이유로 non-nullable 로 되돌리지 말 것.
   */
  setFramePassHandler(handler: (() => void) | null): void {
    this.#framePassHandler = handler;
  }

  /**
   * #1308 — **시간 위상** 핸들러 연결. `timeChanged` 를 구독하고, **등록 시점의 현재 시각으로
   * 1회 즉시 호출**한다 (구독 = 현재 상태 동기 + 이후 변화 추종).
   *
   * `timeChanged` 는 「변화」만 알리는 엣지 이벤트라 늦게 붙은 구독자는 그 전의 발화를 받지 못한다.
   * 부팅에서 시간 위상 구독자 (scene 의 `updateAt`) 는 `start()` 가 resolve 된 **뒤**에야 생기는데,
   * 그 전에 `timeChanged` 는 이미 전부 발화된다 — URL `?t=` 의 `jumpToJulianDate` (scene 생성 전) 와
   * `start()` 말미의 초기 알림 (`.then` 콜백보다 먼저, 동기). 재생 중이면 `tick` 이
   * 다시 발화해 가려지지만, 일시정지 (`!running || scale === 0`) 에서는 `tick` 이 `false` 라 그
   * 「다음」이 오지 않는다 — 장면이 생성 시각에 머물던 #1308 의 기전이다.
   *
   * 즉시 호출은 렌더 루프 밖에서 돈다 — 프레임 위상 순서 계약 (ADR `20260907-1205` §결정 3) 은
   * 렌더 루프 안의 배치만 규정하며 본 메서드는 그것을 건드리지 않는다.
   *
   * 해제 API 는 두지 않는다 — core `dispose` 의 `#emitter.all.clear()` 로 해제된다.
   */
  bindTimePhase(handler: (julianDate: number) => void): void {
    if (this.#disposed) return;
    this.#emitter.on('timeChanged', ({ julianDate }) => handler(julianDate));
    handler(this.#time.julianDate);
  }

  /** 이벤트 구독. */
  on<K extends keyof CoreEvents>(type: K, handler: Handler<CoreEvents[K]>): void {
    this.#emitter.on(type, handler);
  }

  /** 이벤트 구독 해제. */
  off<K extends keyof CoreEvents>(type: K, handler: Handler<CoreEvents[K]>): void {
    this.#emitter.off(type, handler);
  }

  /** UI → Core 명령 발행. */
  command(cmd: CoreCommand): void {
    if (this.#disposed) return;
    switch (cmd.type) {
      case 'play':
        this.#time.play();
        break;
      case 'pause':
        this.#time.pause();
        break;
      case 'setTimeScale':
        this.#time.setScale(cmd.scale);
        this.#emitter.emit('timeScaleChanged', { scale: cmd.scale });
        break;
      case 'jumpToDate': {
        const jd = isoToJulianDate(cmd.isoUtc);
        this.#time.setJulianDate(jd);
        this.#emitter.emit('timeChanged', { julianDate: jd });
        break;
      }
      case 'jumpToJulianDate':
        this.#time.setJulianDate(cmd.julianDate);
        this.#emitter.emit('timeChanged', { julianDate: cmd.julianDate });
        break;
      case 'focusOn':
        // R1 #334+#335 — focusOn 콜백 폐기. event emit 만으로 store sync (core-adapter → setSelectedBody)
        // → sim-canvas subscribe 분기가 scene focus / camera 단일 책임으로 처리.
        // ADR `20260425-r1-store-scene-sync-unification.md` §결정 1.
        //
        // #402 R-Phase Allowlist 가드 (defense-in-depth scene 측면) —
        // ADR `20260504-r-phase-allowlist-guard.md` §결정 3.
        // UI 가드 우회 (URL `?focus=earth` 직접 진입 / 외부 commander 등) 차단.
        // bodyId === null 은 resetCamera 경로이므로 isRPhaseFocusable 이 true 반환.
        if (!isRPhaseFocusable(cmd.bodyId)) {
          console.warn(
            `[SimulationCore] focusOn rejected — body "${cmd.bodyId}" not in R_PHASE_BODY_ALLOWLIST. ` +
              `현재 활성 body 만 focus 가능 (ADR 20260504-r-phase-allowlist-guard.md).`,
          );
          break;
        }
        this.#emitter.emit('bodySelected', { id: cmd.bodyId });
        break;
      case 'resetCamera':
        // R1 #334+#335 — resetCamera 콜백 폐기. event emit 으로 selectedBodyId=null sync 트리거.
        this.#emitter.emit('bodySelected', { id: null });
        break;
      case 'enterFreeFly':
        // #509 — 자유시점 진입. bodySelected:null (resetCamera) 과 구분 — focus tracking 만
        // 해제 + 카메라 시점 (alpha/beta/radius/target/tier) 보존.
        //
        // #699 D-T2 회귀 fix — freeFlyEntered 만 emit. 후행 bodySelected:null 제거.
        // 근거: 어댑터의 store.enterFreeFly() action 이 {selectedBodyId:null, freeFlyMode:true}
        // 를 단일 set 으로 commit 하므로 selectedBodyId sync 는 bodySelected:null 없이 충족된다.
        // focus tracking 해제는 sim-canvas subscribe 의 detachToFreeFly(solar.detachFocus) 담당.
        // 후행 bodySelected:null 은 어댑터 setSelectedBody(null) 가 freeFlyMode 를 false 로 강제
        // (sim-store §509) → 방금 set 한 freeFlyMode:true 를 덮어쓰는 잉여이자 회귀원이었다
        // (탐색 버튼 command 경로에서 free-fly 가 reset 으로 되돌아감). 제거로 1-emit 단일화.
        this.#emitter.emit('freeFlyEntered', {});
        break;
      case 'setCameraRadius':
        this.#setRadiusHandler?.(cmd.radius);
        break;
      case 'setMode':
        this.#emitter.emit('modeChanged', { mode: cmd.mode });
        break;
      case 'setLodOverride':
        // P11-B #289 — scene 에 위임. 미등록 시 no-op (scene 초기화 전 순서 무관).
        this.#setLodOverrideHandler?.(cmd.level);
        break;
      case 'setOrbitLinesVisible':
        // #688 — scene 에 위임. 미등록 시 no-op (scene 초기화 전 순서 무관 — setLodOverride 동일).
        this.#setOrbitLinesVisibleHandler?.(cmd.visible);
        break;
      case 'setStarfieldVisible':
        // #1265 — scene 에 위임. 미등록 시 no-op (setOrbitLinesVisible 동일).
        this.#setStarfieldVisibleHandler?.(cmd.visible);
        break;
      case 'setCloudsVisible':
        this.#setCloudsVisibleHandler?.(cmd.visible);
        break;
      case 'setNightLightsVisible':
        this.#setNightLightsVisibleHandler?.(cmd.visible);
        break;
      case 'setAsteroidBeltVisible':
        this.#setAsteroidBeltVisibleHandler?.(cmd.visible);
        break;
      case 'setKuiperBeltVisible':
        this.#setKuiperBeltVisibleHandler?.(cmd.visible);
        break;
      case 'setCometTailsVisible':
        this.#setCometTailsVisibleHandler?.(cmd.visible);
        break;
      case 'setSunCoronaVisible':
        this.#setSunCoronaVisibleHandler?.(cmd.visible);
        break;
      case 'setTrailsVisible':
        this.#setTrailsVisibleHandler?.(cmd.visible);
        break;
      case 'setConstellationsVisible':
        this.#setConstellationsVisibleHandler?.(cmd.visible);
        break;
      case 'setSunspotsVisible':
        this.#setSunspotsVisibleHandler?.(cmd.visible);
        break;
      case 'setFlaresVisible':
        this.#setFlaresVisibleHandler?.(cmd.visible);
        break;
      case 'setRuler':
        this.#setRulerHandler?.(cmd.anchorId, cmd.targetId);
        break;
      default: {
        const _exhaustive: never = cmd;
        console.warn('[SimulationCore] 미지원 명령:', _exhaustive);
      }
    }
  }

  /** 엔진 초기화 + 기본 씬 생성 + 렌더 루프 시작. */
  async start(): Promise<void> {
    if (this.#disposed) {
      throw new Error('SimulationCore가 이미 dispose되었습니다.');
    }
    if (this.#created) return;

    try {
      // #1234 C2-H3 — 어댑터/컨텍스트 구간은 createEngine 이 자기 안에서 세분해 통지한다.
      this.#created = await createEngine(
        this.#canvas,
        this.#onBootPhase ?? undefined,
        this.#shaderCompilerBaseUrl,
      );
    } catch (error) {
      this.#emitter.emit('error', {
        message: '엔진 초기화에 실패했습니다.',
        cause: error,
      });
      throw error;
    }

    const { engine, kind } = this.#created;
    const scene = new Scene(engine);
    scene.clearColor = new Color4(...SCENE_CLEAR_COLOR_RGBA);
    this.#scene = scene;
    this.#onBootPhase?.('core:scene-ctor');

    engine.runRenderLoop(() => {
      if (this.#disposed) return;
      // 프레임 델타 계산 (초)
      const now = performance.now();
      const dt = this.#lastFrameTime === null ? 0 : (now - this.#lastFrameTime) / 1000;
      this.#lastFrameTime = now;

      // 시간 진행 + 변경 시 이벤트
      if (this.#time.tick(dt)) {
        this.#emitter.emit('timeChanged', { julianDate: this.#time.julianDate });
      }

      // #1205 — 프레임 위상. 시간 위상 (`timeChanged` → `updateAt`) **직후**, `scene.render()`
      // **직전**. 이 자리가 계약이다 (ADR `20260907-1205-frame-phase-vs-time-phase.md` §결정 3):
      //  - `scene.render()` **뒤**로 옮기면 LOD 가 전면 1 프레임 지연된다.
      //  - `scene.onBeforeRenderObservable` (render 안쪽) 로 옮기면 Babylon `animate()`
      //    (`scene.pure.js` 의 `render()` 본문에서 `onBeforeRenderObservable` 보다 먼저) 이후가
      //    되어 **재생 경로의 입력이 한 스텝 이동**한다. 이 자리를 지키는 것이 「재생 경로 델타 0」
      //    이라는 본 변경의 유일한 자산이다.
      this.#framePassHandler?.();

      scene.render();

      // P5-B #177 — 0.5초마다 fps emit (Babylon engine.getFps() 사용).
      if (now - this.#lastFpsEmitTime > 500) {
        this.#lastFpsEmitTime = now;
        this.#emitter.emit('performance', { fps: engine.getFps() });
      }
    });

    this.#resizeObserver = new ResizeObserver(() => {
      if (this.#disposed) return;
      engine.resize();
    });
    this.#resizeObserver.observe(this.#canvas);

    this.#emitter.emit('engineReady', { renderer: kind });
    // 초기 시각도 알림
    this.#emitter.emit('timeChanged', { julianDate: this.#time.julianDate });
    this.#onBootPhase?.('core:render-loop');
  }

  /** 완전 정리 — 캔버스 외부 자원 모두 해제. */
  dispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;

    this.#instrumentation?.dispose();
    this.#instrumentation = null;

    this.#resizeObserver?.disconnect();
    this.#resizeObserver = null;

    this.#scene?.dispose();
    this.#scene = null;

    this.#created?.engine.dispose();
    this.#created = null;

    this.#emitter.all.clear();
  }
}
