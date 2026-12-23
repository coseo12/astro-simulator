import { Tools } from '@babylonjs/core';
import { GPU_ADAPTER_TIMEOUT, withAdapterTimeout } from '../gpu/adapter-timeout.js';

/**
 * #1444 — WebGPU 셰이더 변환기 (glslang: GLSL → SPIR-V, twgsl: SPIR-V → WGSL) 를 **엔진 생성 전에**
 * 받아 초기화한다.
 *
 * Babylon 에 URL 만 넘기지 않고 직접 받는 이유 두 가지 (`@babylonjs/core@9.19.0` 기준):
 *
 * 1. Babylon 은 첫 GLSL 셰이더를 준비할 때 변환기를 받고 (`prepareGlslangAndTintAsync`), 실패를
 *    전파하지 않아 그 Promise 는 영원히 미결이다. 화면에는 태양 · 행성 표면이 뜨지 않는다.
 * 2. 그 시점에는 `initAsync()` 가 캔버스에 webgpu 컨텍스트를 만든 뒤라 WebGL2 로 바꿀 수 없다.
 */
export interface ShaderCompilers {
  glslang: unknown;
  twgsl: unknown;
}

/**
 * 변환기 준비 상한 (ms). 넘으면 WebGL2 로 전환한다.
 *
 * - **아래로** — 1.6 Mbps · RTT 150 ms (Lighthouse 의 느린 4G) 로 제한한 첫 방문에서 7.3 초가 걸렸다
 *   [실측 2026-12-23, 로컬 prod 빌드 · Chrome · gzip]. 상한은 그 약 2 배다. 압축 크기 (약 0.9 MB) 로
 *   나눈 4.6 초보다 긴 이유는 같은 시간에 글꼴 (약 2 MB) 을 함께 받기 때문이다. 10 초였다면
 *   1.2 Mbps 회선도 WebGL2 로 전환됐다 [실측].
 * - **위로** — 변환기가 응답하지 않으면 이 시간 동안 장면이 뜨지 않는다. 가드의 부팅 대기 한계
 *   20 초에서 엔진 이후 부팅 관측 최댓값 2.6 초 (`adapter-timeout.ts`) 를 뺀 17.4 초보다 짧게 둔다.
 *   이 계산은 어댑터 조회 시간을 0 으로 둔 값이다. 로드는 어댑터 판별이 끝난 뒤 시작하므로 최악은
 *   두 상한의 합 (12 + 15 초) 이고 20 초를 넘는다.
 *
 * 상한에 닿아도 받던 요청은 취소하지 않는다. 느린 회선에서는 뒤에서 마저 받아 HTTP 캐시에 남고,
 * 다음 방문은 WebGPU 로 뜬다.
 */
export const SHADER_COMPILER_TIMEOUT_MS = 15_000;

type CompilerFactory = (wasmUrl: string) => Promise<unknown>;

/**
 * @param baseUrl `@babylonjs/core/assets` 의 `glslang/` · `twgsl/` 을 제공하는 경로 (끝 `/` 없음).
 * @throws 요청 실패 · 스크립트 오류 · 상한 도달. 호출자가 WebGL2 로 전환한다.
 */
export async function loadShaderCompilers(baseUrl: string): Promise<ShaderCompilers> {
  const result = await withAdapterTimeout(fetchAndInit(baseUrl), SHADER_COMPILER_TIMEOUT_MS);
  if (result === GPU_ADAPTER_TIMEOUT) {
    throw new Error(`셰이더 변환기 응답 없음 — ${SHADER_COMPILER_TIMEOUT_MS}ms 상한 초과 (#1444).`);
  }
  return result;
}

async function fetchAndInit(baseUrl: string): Promise<ShaderCompilers> {
  // 넷을 동시에 직접 받는다. wasm URL 을 변환기 스크립트에 넘기면 실패가 스크립트 안의 처리되지
  // 않은 rejection 이 되고 우리 쪽 Promise 는 미결로 남는다.
  const [glslangJs, glslangWasm, twgslJs, twgslWasm] = await Promise.all([
    fetchBlob(`${baseUrl}/glslang/glslang.js`, 'text/javascript'),
    fetchBlob(`${baseUrl}/glslang/glslang.wasm`, 'application/wasm'),
    fetchBlob(`${baseUrl}/twgsl/twgsl.js`, 'text/javascript'),
    fetchBlob(`${baseUrl}/twgsl/twgsl.wasm`, 'application/wasm'),
  ]);

  // 두 스크립트는 같은 전역 `Module` 을 덮어쓰고, 초기화 호출이 그 전역을 읽는다. 그래서
  // 「스크립트 실행 → 초기화 호출」을 하나씩 차례로 한다 (초기화 완료는 함께 기다린다).
  const glslang = await startCompiler('glslang', glslangJs, glslangWasm);
  const twgsl = await startCompiler('twgsl', twgslJs, twgslWasm);
  const [glslangInstance, twgslInstance] = await Promise.all([glslang.ready, twgsl.ready]);
  return { glslang: glslangInstance, twgsl: twgslInstance };
}

async function fetchBlob(url: string, type: string): Promise<Blob> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`셰이더 변환기 요청 실패 — ${response.status} ${url}`);
  return new Blob([await response.arrayBuffer()], { type });
}

/** 스크립트를 실행하고 초기화를 **시작**한다. `ready` 를 객체로 감싸 완료는 기다리지 않는다. */
async function startCompiler(
  name: 'glslang' | 'twgsl',
  script: Blob,
  wasm: Blob,
): Promise<{ ready: Promise<unknown> }> {
  const scriptUrl = URL.createObjectURL(script);
  try {
    await Tools.LoadScriptAsync(scriptUrl);
  } finally {
    URL.revokeObjectURL(scriptUrl);
  }
  const factory = (globalThis as unknown as Record<typeof name, CompilerFactory>)[name];
  const wasmUrl = URL.createObjectURL(wasm);
  return { ready: factory(wasmUrl).finally(() => URL.revokeObjectURL(wasmUrl)) };
}
