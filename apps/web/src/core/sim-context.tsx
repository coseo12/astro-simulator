'use client';

import type { SimulationCore } from '@astro-simulator/core';
import type {
  BodyScreenInfo,
  ConstellationScreenInfo,
  Tier,
  WhatIfOrbit,
  WhatIfSetup,
  WhatIfThrowHandles,
} from '@astro-simulator/core/scene';
import type { CoreCommand } from '@astro-simulator/shared';
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import type { CameraDistanceRange } from '@/components/layout/scale-control-utils';

/**
 * #400 — ScaleControl 양방향 sync 에 필요한 camera 의 최소 surface.
 *
 * 구조적 타이핑 (duck type) 으로 정의해 `@astro-simulator/core` (`@babylonjs/core@^8`) 와
 * `apps/web` (`@babylonjs/core@^9`) 사이 type duplication 충돌 회피. ArcRotateCamera 인스턴스의
 * `radius` (scene unit) + `onViewMatrixChangedObservable` (Babylon Observable) 만 사용.
 *
 * Babylon Observable 의 `add` / `remove` 도 최소 surface 만 선언 — 실 인스턴스는 더 많은 메소드를
 * 가지나 구조적 호환만 보장하면 충분.
 */
export interface CameraSyncSurface {
  /** scene unit. mutate 금지 (읽기 전용). */
  readonly radius: number;
  /** 세로 시야각 [rad]. */
  readonly fov: number;
  readonly onViewMatrixChangedObservable: {
    add(callback: () => void): unknown;
    remove(observer: unknown): void;
  };
}

/**
 * #847 — osculating 1Hz polling 용 body state 조회 최소 surface.
 *
 * core `SolarSceneApi.getBodyState` 와 구조적 호환 (duck type — CameraSyncSurface 동형 패턴).
 * parent-centric (pos [m], vel [m/s]) 상태를 반환하며, Kepler 모드 / Newton 엔진 미준비 시
 * 호출 결과가 null (호출자 폴백 책임).
 *
 * 과거 use-osculating-sync 가 dev 전용 전역 `window.__solarScene` 을 캐스팅 접근해 production
 * 빌드에서 조용히 정적 JSON 폴백으로 퇴행하던 회귀(#847)를 context 정식 경로로 해소한다.
 */
export type BodyStateFn = (
  id: string,
  parentId: string,
) => { pos: [number, number, number]; vel: [number, number, number] } | null;

/**
 * #1293 — 3D 이름 라벨용 body 화면 투영 조회 (core `SolarSystemSceneHandles.getBodyScreenInfo`).
 * 반환은 core 내부 버퍼 (호출마다 in-place 갱신) — 소비자는 읽기만 한다.
 */
export type BodyScreenInfoFn = () => readonly BodyScreenInfo[];

/**
 * #1373 PR2 결정 N2 — 별자리 라벨 기준점 화면 투영 조회 (core `getConstellationScreenInfo`). 별자리가 꺼져 있거나 아직
 * 만들어지지 않았으면 빈 배열. 반환은 core 내부 버퍼 — 소비자는 읽기만 한다.
 */
export type ConstellationScreenInfoFn = () => readonly ConstellationScreenInfo[];

/** #1501 — 샌드박스 「만약에 실험」 조작 (core `setWhatIfExperiment` 외 2종). */
export interface WhatIfApi {
  /** 실험을 건다. `null` 이면 풀고 `clockJd` 의 실제 태양계로 되돌린다. */
  setExperiment: (
    request: { setup: WhatIfSetup; highlightId: string } | null,
    clockJd: number,
  ) => void;
  /** 원래 궤도와 지금 궤도. 떠돌이별은 원래 궤도가 없다. */
  orbitOf: (bodyId: string) => WhatIfOrbit | null;
  /** 실험을 건 뒤 지난 날수. 실험이 없으면 `null`. */
  elapsedDays: () => number | null;
  /** 카메라가 전체 보기로 돌아가는 중인가. */
  isViewResetting: () => boolean;
  /** #1509 — 「행성 던지기」 의 장면 조작. */
  throw: WhatIfThrowHandles;
  /** 장면을 그리는 캔버스. */
  canvas: HTMLCanvasElement;
  /** 화면을 끈 만큼 [CSS px] 시점을 돌린다. 던지기에서는 끌기가 던지기라 카메라가 직접 받지 않는다. */
  rotateView: (dx: number, dy: number) => void;
  /** 돌던 시점을 그 자리에 세운다. */
  holdView: () => void;
}

/**
 * SimulationCore에 대한 명령 전송 인터페이스.
 * 컴포넌트는 이 context를 통해서만 core에 접근 — core 인스턴스 직접 노출은 피한다.
 *
 * #400 ADR 20260512-au-slider-semantics — ScaleControl 양방향 sync 를 위해 readonly camera + tier
 * getter 도 함께 노출한다. camera 인스턴스는 mutate 하지 않고 `onViewMatrixChangedObservable` 구독
 * 및 `radius` 읽기 전용으로만 사용. tier 는 `solar.getTier()` snapshot 함수를 그대로 전달 (매 호출
 * 시점의 active tier 반환).
 */
interface SimCommandApi {
  command: (cmd: CoreCommand) => void;
  /** ScaleControl 양방향 sync 용. mount 이후 항상 non-null (sim-canvas 가 instance 후 children 렌더). */
  camera: CameraSyncSurface | null;
  /** ScaleControl 의 scene unit → m 환산용. solar.getTier 가 snapshot 으로 active tier 반환. */
  getActiveTier: (() => Tier) | null;
  /** #1466 — ScaleControl 슬라이더의 거리 범위. 호출 시점의 선택 · 자유 시점 상태로 정한다. */
  getCameraDistanceRange: (() => CameraDistanceRange) | null;
  /**
   * #847 — osculating 훅용 scene handle. scene 생성 완료 전(transient) null — camera 와 동형.
   * null 이면 소비자(use-osculating-sync)는 정적 JSON 폴백 유지 후 배선 도착 시 재시작.
   */
  getBodyState: BodyStateFn | null;
  /** #1293 — 라벨 오버레이용 scene handle. scene 생성 완료 전 null (getBodyState 동형). */
  getBodyScreenInfo: BodyScreenInfoFn | null;
  /** #1373 PR2 — 별자리 라벨용 scene handle. scene 생성 완료 전 null. */
  getConstellationScreenInfo: ConstellationScreenInfoFn | null;
  /** #1501 — 샌드박스 실험. scene 생성 완료 전 null. */
  whatIf: WhatIfApi | null;
}

const SimCommandContext = createContext<SimCommandApi | null>(null);

export function SimCommandProvider({
  core,
  camera,
  getActiveTier,
  getCameraDistanceRange,
  getBodyState,
  getBodyScreenInfo,
  getConstellationScreenInfo,
  whatIf,
  children,
}: {
  core: SimulationCore | null;
  /** sim-canvas 가 setupArcRotateCamera 결과를 전달. core 가 ready 후 children 렌더 보장 (#419). */
  camera?: CameraSyncSurface | null;
  /** sim-canvas 가 `solar.getTier` 를 그대로 전달. ScaleControl 이 호출 시점 active tier 조회. */
  getActiveTier?: (() => Tier) | null;
  /** #1466 — sim-canvas 가 선택 천체 · 카메라 한계로 정한 슬라이더 거리 범위. */
  getCameraDistanceRange?: (() => CameraDistanceRange) | null;
  /** #847 — sim-canvas 가 `solar.getBodyState` 를 그대로 전달. osculating 훅이 polling 시점 조회. */
  getBodyState?: BodyStateFn | null;
  /** #1293 — sim-canvas 가 `solar.getBodyScreenInfo` 를 그대로 전달. 라벨 오버레이가 rAF 마다 조회. */
  getBodyScreenInfo?: BodyScreenInfoFn | null;
  /** #1373 PR2 — sim-canvas 가 `solar.getConstellationScreenInfo` 를 그대로 전달. 라벨 오버레이가 rAF 마다 조회. */
  getConstellationScreenInfo?: ConstellationScreenInfoFn | null;
  /** #1501 — sim-canvas 가 장면의 실험 조작을 묶어 전달한다. */
  whatIf?: WhatIfApi | null;
  children: ReactNode;
}) {
  // #419 — core null 시 children 렌더 보류 (mount 순서 정합화).
  // ADR: docs/decisions/20260510-419-sim-canvas-mount-race.md §결정 1 (A1-E early return).
  // sim-canvas.tsx 의 비동기 core 생성 (useEffect → setCore) 이 완료된 후에만 children 의 useEffect 가
  // 발화 → sendCommand 가 항상 non-null core 호출 보장 → useSimCommand race condition 구조적 차단.
  // 부모 ADR 20260504-415-url-sync-guard.md §재검토 조건 1 충족.
  //
  // #435 — Context value referential equality 안정화. 매 렌더 새 api object 생성 시 모든
  // useContext 소비자 재렌더 + useEffect deps 충돌 위험. useMemo 는 Rule of Hooks 준수 위해
  // early return *이전* 에 호출 — core === null 분기를 useMemo 안에 통합 후 api === null 일 때 보류.
  const api: SimCommandApi | null = useMemo(() => {
    if (core === null) return null;
    return {
      command: (cmd) => core.command(cmd),
      camera: camera ?? null,
      getActiveTier: getActiveTier ?? null,
      getCameraDistanceRange: getCameraDistanceRange ?? null,
      getBodyState: getBodyState ?? null,
      getBodyScreenInfo: getBodyScreenInfo ?? null,
      getConstellationScreenInfo: getConstellationScreenInfo ?? null,
      whatIf: whatIf ?? null,
    };
  }, [
    core,
    camera,
    getActiveTier,
    getCameraDistanceRange,
    getBodyState,
    getBodyScreenInfo,
    getConstellationScreenInfo,
    whatIf,
  ]);

  if (api === null) return null;

  return <SimCommandContext.Provider value={api}>{children}</SimCommandContext.Provider>;
}

// #434 — Provider 외부 또는 mount 보류 우회 진입 시 dev 가시화. silent no-op 패턴은 미래
// 새 진입자 (portal / 별도 root / programmatic API 등) 가 race 를 만들어도 흡수되어 발견 불가
// → dev 환경에서 console.warn 으로 가시화. production 은 silent no-op 유지 (UX 안정성).
//
// throw 안 함 — error boundary 설계 영향 회피. warn 으로 충분 (dev 단계 가시화 목적).
const noopCommand = (): void => undefined;
const warnAndNoop = (): void => {
  if (typeof process !== 'undefined' && process.env?.NODE_ENV === 'development') {
    console.warn(
      '[useSimCommand] SimCommandProvider 외부 또는 core 미준비 상태에서 호출됨 — silent no-op 반환. ' +
        'mount 순서 확인 필요 (ADR 20260510-419-sim-canvas-mount-race).',
    );
  }
  return undefined;
};

/** core에 명령을 보내는 훅. core가 아직 초기화되지 않았으면 dev warn + no-op. */
export function useSimCommand(): (cmd: CoreCommand) => void {
  const ctx = useContext(SimCommandContext);
  // #435 — ctx.command 가 안정 reference (useMemo) 이거나 fallback 도 module-level 상수
  // (noopCommand / warnAndNoop) → 매 호출 새 closure 미생성 → 호출자 useEffect deps 안정.
  // #434 — dev 가시화: ctx === null (Provider 외부 호출) 일 때 warnAndNoop, ctx?.command 미존재시 noopCommand.
  return ctx?.command ?? (ctx === null ? warnAndNoop : noopCommand);
}

/**
 * #400 ADR — ScaleControl 양방향 sync 용. camera + tier getter 를 함께 반환.
 * camera 가 아직 mount 전이면 `{ camera: null, getActiveTier: null }`. ScaleControl 은 null 시
 * subscribe 를 skip 하고 다음 render 까지 대기.
 */
export function useSimCameraTier(): {
  camera: CameraSyncSurface | null;
  getActiveTier: (() => Tier) | null;
  getCameraDistanceRange: (() => CameraDistanceRange) | null;
} {
  const ctx = useContext(SimCommandContext);
  return {
    camera: ctx?.camera ?? null,
    getActiveTier: ctx?.getActiveTier ?? null,
    getCameraDistanceRange: ctx?.getCameraDistanceRange ?? null,
  };
}

/**
 * #847 — osculating 훅용 scene handle 조회.
 *
 * scene 생성 완료 전 또는 Provider 외부에서는 null — 소비자는 정적 JSON 폴백을 유지하고
 * 배선 도착(context 갱신) 시 polling 을 재시작한다. 반환 reference 는 useMemo(api) 로 안정 —
 * 소비자 useEffect deps 에 안전.
 */
export function useSimBodyState(): BodyStateFn | null {
  const ctx = useContext(SimCommandContext);
  return ctx?.getBodyState ?? null;
}

/** #1293 — 라벨 오버레이용 화면 투영 조회. scene 준비 전 · Provider 외부에서는 null. */
export function useSimBodyScreenInfo(): BodyScreenInfoFn | null {
  const ctx = useContext(SimCommandContext);
  return ctx?.getBodyScreenInfo ?? null;
}

/** #1373 PR2 — 별자리 라벨용 기준점 투영 조회. scene 준비 전 · Provider 외부에서는 null. */
export function useSimConstellationScreenInfo(): ConstellationScreenInfoFn | null {
  const ctx = useContext(SimCommandContext);
  return ctx?.getConstellationScreenInfo ?? null;
}

/** #1501 — 샌드박스 실험 조작. scene 준비 전 · Provider 외부에서는 null. */
export function useSimWhatIf(): WhatIfApi | null {
  return useContext(SimCommandContext)?.whatIf ?? null;
}
