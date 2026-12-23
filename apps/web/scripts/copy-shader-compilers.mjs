import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PUBLIC_DIR = fileURLToPath(new URL('../public/', import.meta.url));
const FILES = ['glslang/glslang.js', 'glslang/glslang.wasm', 'twgsl/twgsl.js', 'twgsl/twgsl.wasm'];

/**
 * #1444 — 설치된 `@babylonjs/core` 의 WebGPU 셰이더 변환기를 `public/babylon/<버전>/` 으로 복사한다.
 * 이미 있으면 건너뛴다 (`next build` 는 설정 파일을 여러 프로세스에서 읽는다).
 *
 * @returns {string} 변환기 제공 경로 (`/babylon/<버전>`)
 */
export function copyShaderCompilers() {
  const packageJsonPath = createRequire(import.meta.url).resolve('@babylonjs/core/package.json');
  const { version } = JSON.parse(readFileSync(packageJsonPath, 'utf8'));
  const baseUrl = `/babylon/${version}`;
  const targetDir = join(PUBLIC_DIR, baseUrl);

  // 이전 버전 정리. 여러 프로세스가 동시에 돌 수 있으므로 현재 버전 폴더는 건드리지 않는다.
  mkdirSync(targetDir, { recursive: true });
  for (const name of readdirSync(dirname(targetDir))) {
    if (name !== version) rmSync(join(dirname(targetDir), name), { recursive: true, force: true });
  }

  for (const file of FILES) {
    const target = join(targetDir, file);
    if (existsSync(target)) continue;
    mkdirSync(dirname(target), { recursive: true });
    // 복사 도중 중단되면 잘린 파일이 「이미 있음」으로 남으므로 임시 이름에서 옮긴다.
    const partial = `${target}.${process.pid}`;
    copyFileSync(join(dirname(packageJsonPath), 'assets', file), partial);
    renameSync(partial, target);
  }
  return baseUrl;
}
