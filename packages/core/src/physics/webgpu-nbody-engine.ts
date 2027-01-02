/**
 * WebGPU N-body 엔진 — GPU-resident V-V 적분기 (#146).
 *
 * ADR `docs/decisions/20260415-webgpu-integration-scheme.md`의 B 스킴 구현.
 * `NBodyEngine`/`BarnesHutNBodyEngine`과 동일 시그니처 — caller 코드 동일.
 *
 * 한계
 * ----
 * - WGSL f32 정밀도. 행성 SI 좌표(~1e11 m)에서 ~10km 단위 손실. 시각화 충분.
 *   한 프레임의 이동이 그보다 짧으면 반올림으로 사라진다 — 실시간 (1초에 1초) 재생에서는 행성이 움직이지 않는다.
 * - `positions()`는 **마지막 readback 캐시**를 반환 (몇 프레임 지연 가능).
 *   GPU readback이 비동기라 sync API와 호환을 위함. 마지막 `advance` 의 결과가 도착하면 `onSettled` 로 알린다.
 * - 위성은 적분하지 않는다 — 모행성 둘레 2체 궤도를 따른다 (`MoonRails`, #1515).
 *
 * 의존
 * ----
 * - #143 GpuComputeContext, GpuFloat32Buffer
 * - #144 createNbodyForceShader, NBODY_FORCE_TILE
 * - #145 createNbodyVvShader, NBODY_VV_PHASE_PRE/POST, NBODY_VV_TILE
 */
import type { ComputeShader } from '@babylonjs/core/Compute/computeShader.js';
import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine.js';
import { UniformBuffer } from '@babylonjs/core/Materials/uniformBuffer.js';
import { GpuFloat32Buffer, createGpuComputeContext, type GpuComputeContext } from '../gpu/index.js';
import { createNbodyForceShader, NBODY_FORCE_TILE } from '../gpu/nbody-force-shader.js';
import {
  createNbodyVvShader,
  NBODY_VV_PHASE_POST,
  NBODY_VV_PHASE_PRE,
  NBODY_VV_TILE,
} from '../gpu/nbody-vv-shader.js';
import { GRAVITATIONAL_CONSTANT } from '@astro-simulator/shared';
import { MoonRails } from './moon-rails.js';
import type { NBodyEngineOptions, NBodyState } from './nbody-engine.js';

const DEFAULT_MAX_SUB_DT_SECONDS = 86_400; // 1일
/** 셰이더 컴파일이 끝났는지 다시 보거나, 남은 걸음을 이어 가는 간격. */
const RESUME_DELAY_MS = 16;
/** 한 번에 넣는 걸음 수의 상한 (하루 간격으로 10년). 수백 년을 한꺼번에 넣으면 GPU 가 화면까지 붙든다. */
const MAX_SUBSTEPS_PER_BATCH = 3_650;

export interface WebGpuEngineOptions extends NBodyEngineOptions {
  /** softening (m). 기본 1km. */
  softening?: number;
  /** 천체 id → 모행성 id. 태양을 도는 천체와 태양은 `null`. 생략하면 모든 천체를 함께 적분한다. */
  moonParentOf?: (id: string) => string | null;
  /**
   * 마지막 `advance` 까지 반영된 위치가 도착했을 때. 재생 중에는 다음 프레임이 알아서 읽지만, 일시정지 중의 날짜 이동은
   * 읽어 갈 프레임이 없어 호출자가 다시 놓아야 한다.
   */
  onSettled?: () => void;
}

/** V-V 적분의 한 pass (PRE 또는 POST). */
interface VvPass {
  readonly phase: number;
  readonly params: UniformBuffer;
  readonly shader: ComputeShader;
}

export class WebGpuNBodyEngine {
  private readonly ctx: GpuComputeContext;
  private readonly n: number;
  private readonly maxSubDt: number;
  private readonly softening: number;

  private readonly positionsBuf: GpuFloat32Buffer;
  private readonly velocitiesBuf: GpuFloat32Buffer;
  private readonly accelerationsBuf: GpuFloat32Buffer;
  private readonly massesBuf: GpuFloat32Buffer;
  private readonly forceParams: UniformBuffer;
  private readonly forceShader: ComputeShader;
  private readonly vvPre: VvPass;
  private readonly vvPost: VvPass;

  private readonly rails: MoonRails;
  private readonly onSettled: (() => void) | undefined;
  /** 마지막 readback — 위성을 뺀 배치. */
  private reducedPositions: Float32Array;
  /** `positions()` 의 결과. 위치나 시각이 바뀌면 `null`. */
  private composed: Float64Array | null = null;
  private elapsedSeconds = 0;
  /** 요청받고 아직 적분하지 않은 시간. Babylon 은 셰이더가 준비되기 전의 dispatch 를 조용히 버린다. */
  private waitingSeconds = 0;
  private resumeScheduled = false;
  private started = false;
  private reading = false;
  private readStale = false;
  private disposed = false;

  readonly ids: readonly string[];

  constructor(state: NBodyState, engine: AbstractEngine, options: WebGpuEngineOptions = {}) {
    this.ctx = createGpuComputeContext(engine);
    this.rails = new MoonRails(state, options.moonParentOf ?? (() => null));
    this.onSettled = options.onSettled;
    const { reduced } = this.rails;
    this.n = reduced.ids.length;
    this.maxSubDt = options.maxSubstepSeconds ?? DEFAULT_MAX_SUB_DT_SECONDS;
    this.softening = options.softening ?? 1e3;
    this.ids = state.ids;

    // f32 다운캐스트 (입력은 f64 Float64Array일 수 있음)
    const pos32 = toFloat32(reduced.positions);
    const vel32 = toFloat32(reduced.velocities);
    const mass32 = toFloat32(reduced.masses);

    this.positionsBuf = new GpuFloat32Buffer(this.ctx, 3 * this.n, 'nbody-positions');
    this.velocitiesBuf = new GpuFloat32Buffer(this.ctx, 3 * this.n, 'nbody-velocities');
    this.accelerationsBuf = new GpuFloat32Buffer(this.ctx, 3 * this.n, 'nbody-accelerations');
    this.massesBuf = new GpuFloat32Buffer(this.ctx, this.n, 'nbody-masses');
    this.positionsBuf.write(pos32);
    this.velocitiesBuf.write(vel32);
    this.massesBuf.write(mass32);

    // Uniform buffers (4 floats each)
    this.forceParams = new UniformBuffer(this.ctx.engine, undefined, true, 'nbody-force-params');
    this.forceParams.addUniform('n', 1);
    this.forceParams.addUniform('softening_sq', 1);
    this.forceParams.addUniform('g', 1);
    this.forceParams.addUniform('_pad', 1);
    this.forceParams.create();

    this.forceShader = createNbodyForceShader(this.ctx);

    // 셰이더 binding — 호출 1회 (storage buffer는 fixed)
    this.forceShader.setUniformBuffer('params', this.forceParams);
    this.forceShader.setStorageBuffer('positions', this.positionsBuf.raw());
    this.forceShader.setStorageBuffer('masses', this.massesBuf.raw());
    this.forceShader.setStorageBuffer('accelerations', this.accelerationsBuf.raw());

    this.vvPre = this.createVvPass(NBODY_VV_PHASE_PRE);
    this.vvPost = this.createVvPass(NBODY_VV_PHASE_POST);

    this.reducedPositions = pos32;
    // 컴파일을 지금 시작시킨다.
    this.shadersReady();
  }

  /**
   * dtSeconds 만큼 적분. maxSubstep으로 sub-step 분할.
   * 음수 dt는 V-V 대칭성으로 역행 가능.
   */
  advance(dtSeconds: number): void {
    if (dtSeconds === 0) return;
    this.elapsedSeconds += dtSeconds;
    this.composed = null;
    this.waitingSeconds += dtSeconds;
    this.integrateWaiting();
  }

  /** 마지막 readback 에 위성을 얹은 위치. readback 이 도착하기 전이면 몇 프레임 전의 행성 자리다. */
  positions(): Float64Array {
    this.composed ??= this.rails.compose(this.reducedPositions, this.elapsedSeconds);
    return this.composed;
  }

  private integrateWaiting(): void {
    if (this.disposed || this.waitingSeconds === 0) return;
    if (!this.shadersReady()) {
      this.scheduleResume();
      return;
    }
    const batchLimit = MAX_SUBSTEPS_PER_BATCH * this.maxSubDt;
    const dtSeconds = Math.max(-batchLimit, Math.min(batchLimit, this.waitingSeconds));
    this.waitingSeconds -= dtSeconds;
    if (!this.started) {
      this.started = true;
      // 첫 PRE 가 읽을 초기 가속도.
      this.dispatchForce();
    }
    const subCount = Math.max(1, Math.ceil(Math.abs(dtSeconds) / this.maxSubDt));
    const subDt = dtSeconds / subCount;
    for (let s = 0; s < subCount; s++) {
      this.dispatchVv(this.vvPre, subDt);
      this.dispatchForce();
      this.dispatchVv(this.vvPost, subDt);
    }
    void this.readBack();
    if (this.waitingSeconds !== 0) this.scheduleResume();
  }

  private scheduleResume(): void {
    if (this.resumeScheduled) return;
    this.resumeScheduled = true;
    setTimeout(() => {
      this.resumeScheduled = false;
      this.integrateWaiting();
    }, RESUME_DELAY_MS);
  }

  private shadersReady(): boolean {
    return [this.forceShader, this.vvPre.shader, this.vvPost.shader]
      .map((shader) => shader.isReady())
      .every(Boolean);
  }

  totalEnergy(): number {
    return Number.NaN;
  }

  /**
   * P5-C #179 — force/integrator 셰이더별 GPU ms. enableGPUTimingMeasurements 필요.
   * 미활성 시 null. ns → ms 변환.
   */
  readShaderTimings(): { forceMs: number | null; integratorMs: number | null } {
    const readMs = (shader: ComputeShader): number | null => {
      const counter = shader.gpuTimeInFrame?.counter;
      if (!counter) return null;
      const ns = counter.lastSecAverage || counter.average || counter.current;
      return Number.isFinite(ns) && ns > 0 ? ns / 1_000_000 : null;
    };
    const preMs = readMs(this.vvPre.shader);
    const postMs = readMs(this.vvPost.shader);
    return {
      forceMs: readMs(this.forceShader),
      integratorMs: preMs === null || postMs === null ? null : preMs + postMs,
    };
  }

  dispose(): void {
    // Babylon ComputeShader는 GC 대상. UniformBuffer만 명시적 해제.
    this.disposed = true;
    this.forceParams.dispose();
    this.vvPre.params.dispose();
    this.vvPost.params.dispose();
  }

  private dispatchForce(): void {
    this.forceParams.updateUInt('n', this.n);
    this.forceParams.updateFloat('softening_sq', this.softening * this.softening);
    this.forceParams.updateFloat('g', GRAVITATIONAL_CONSTANT);
    this.forceParams.updateFloat('_pad', 0);
    this.forceParams.update();
    const groups = Math.ceil(this.n / NBODY_FORCE_TILE);
    this.forceShader.dispatch(groups, 1, 1);
  }

  /**
   * PRE · POST 는 uniform buffer 를 나눠 갖는다 (#1515). GPU 명령은 프레임 끝에 한 번 제출되므로, 한 buffer 의
   * `phase` 를 고쳐 쓰면 그 프레임의 두 pass 가 모두 마지막 값 (POST) 을 읽어 위치가 갱신되지 않는다.
   *
   * `dynamic` 을 끄는 이유도 같다 — 한 프레임에 `dt` 가 다른 `advance` 가 두 번 오면, Babylon 은 dynamic 이 아닌
   * buffer 에만 값마다 새 buffer 를 준다.
   */
  private createVvPass(phase: number): VvPass {
    const params = new UniformBuffer(
      this.ctx.engine,
      undefined,
      false,
      `nbody-vv-params-${phase === NBODY_VV_PHASE_PRE ? 'pre' : 'post'}`,
    );
    params.addUniform('n', 1);
    params.addUniform('phase', 1);
    params.addUniform('dt', 1);
    params.addUniform('_pad', 1);
    params.create();

    const shader = createNbodyVvShader(this.ctx);
    shader.setUniformBuffer('params', params);
    shader.setStorageBuffer('positions', this.positionsBuf.raw());
    shader.setStorageBuffer('velocities', this.velocitiesBuf.raw());
    shader.setStorageBuffer('accelerations', this.accelerationsBuf.raw());
    return { phase, params, shader };
  }

  private dispatchVv({ phase, params, shader }: VvPass, dt: number): void {
    params.updateUInt('n', this.n);
    params.updateUInt('phase', phase);
    params.updateFloat('dt', dt);
    params.updateFloat('_pad', 0);
    params.update();
    const groups = Math.ceil(this.n / NBODY_VV_TILE);
    shader.dispatch(groups, 1, 1);
  }

  /** 비동기 readback. 동시에 하나만 돌고, 읽는 사이에 더 나아갔으면 끝난 뒤 한 번 더 읽는다. */
  private async readBack(): Promise<void> {
    if (this.reading) {
      this.readStale = true;
      return;
    }
    this.reading = true;
    try {
      do {
        this.readStale = false;
        const latest = await this.positionsBuf.read(false);
        if (this.disposed) return;
        this.reducedPositions = latest;
        this.composed = null;
      } while (this.readStale);
    } finally {
      this.reading = false;
    }
    this.onSettled?.();
  }
}

function toFloat32(arr: Float64Array | Float32Array): Float32Array {
  if (arr instanceof Float32Array) return arr;
  const out = new Float32Array(arr.length);
  for (let i = 0; i < arr.length; i++) out[i] = arr[i] ?? 0;
  return out;
}
