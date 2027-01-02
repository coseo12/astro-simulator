/**
 * #1522 — 구름의 완만한 흐름 (소용돌이 · 굽이 · 큰 덩어리) 을 미리 계산해 두는 지도.
 *
 * 구름 무늬는 shell 의 local 좌표에 고정돼 있고 shell 이 통째로 돈다. 그래서 완만한 성분은 한 번만 계산하면 되고, 화소마다
 * 계산하던 노이즈 18 번 중 9 번이 텍스처 읽기 두 번으로 바뀐다. 가는 결은 가까이서 흐려지지 않게 셰이더가 계속 계산한다.
 *
 * 열은 local 경도 −180° → 180°, 행은 북극 → 남극 (지구 대륙 마스크와 같은 배치).
 */
import { Constants, RawTexture, type Scene } from '@babylonjs/core';
import { ToHalfFloat } from '@babylonjs/core/Misc/textureTools.js';
import { quickFbmAt, quickNoiseAt } from './quick-noise.js';

/**
 * 소용돌이 구름 (온대 · 열대 저기압) — [동경, 북위, 반경 (도), 도는 방향].
 *
 * 방향 `1` 은 북반구의 저기압 (우주에서 보아 반시계), `-1` 은 남반구 (시계) 다. 위치는 저기압이 자주 지나는 바다에서
 * 골랐을 뿐 특정한 날의 날씨가 아니다.
 */
export const CLOUD_STORMS: readonly (readonly [number, number, number, 1 | -1])[] = [
  [-35, 52, 13, 1],
  [-150, 47, 15, 1],
  [165, 42, 12, 1],
  [20, -52, 14, -1],
  [110, -55, 15, -1],
  [-110, -50, 14, -1],
  [-60, -48, 11, -1],
  [135, 18, 6, 1],
  [-72, 24, 5, 1],
  [65, -18, 6, -1],
];
/** 소용돌이 한가운데가 감긴 각 (rad). */
const STORM_TURN = 2.1;
/** 반경의 이 배수 밖은 영향이 없다 (`exp(−2.6²)` ≈ 0.001). */
const STORM_REACH = 2.6;
/** 위도 쪽 결을 촘촘하게 눌러 구름이 동서로 길어진다. */
export const CLOUD_LATITUDE_STRETCH = 1.7;

/** 가장 작은 소용돌이 (반경 5°) 도 몇 칸에 걸치는 크기. */
export const CLOUD_FIELD_SIZE = { width: 256, height: 128 } as const;

const RAD = Math.PI / 180;
const storms = CLOUD_STORMS.map(([lon, lat, radius, spin]) => ({
  x: Math.cos(lon * RAD) * Math.cos(lat * RAD),
  y: Math.sin(lat * RAD),
  z: Math.sin(lon * RAD) * Math.cos(lat * RAD),
  radius: radius * RAD,
  reach: Math.cos(STORM_REACH * radius * RAD),
  turn: spin * STORM_TURN,
}));

/** 한 점의 흐름 — 무늬를 읽을 좌표가 `p` (위도 쪽은 `CLOUD_LATITUDE_STRETCH` 배) 에서 얼마나 비켜났는가 · 큰 덩어리 · 소용돌이 세기. */
export function cloudFlowAt(
  px: number,
  py: number,
  pz: number,
): { shift: readonly [number, number, number]; big: number; storm: number } {
  let x = px;
  let y = py;
  let z = pz;
  let storm = 0;
  for (const s of storms) {
    const near = x * s.x + y * s.y + z * s.z;
    if (near < s.reach) continue;
    const a = Math.acos(Math.min(near, 1)) / s.radius;
    const k = Math.exp(-a * a);
    storm = Math.max(storm, k * 0.7);
    const co = Math.cos(s.turn * k);
    const si = Math.sin(s.turn * k);
    const along = near * (1 - co);
    const nx = x * co + (s.y * z - s.z * y) * si + s.x * along;
    const ny = y * co + (s.z * x - s.x * z) * si + s.y * along;
    const nz = z * co + (s.x * y - s.y * x) * si + s.z * along;
    x = nx;
    y = ny;
    z = nz;
  }
  const bend = (offset: number): number =>
    (quickNoiseAt(x * 3.1 + offset, y * 3.1 + offset, z * 3.1 + offset) - 0.5) * 0.3;
  const sx = x + bend(1.7);
  const sy = (y + bend(9.2)) * CLOUD_LATITUDE_STRETCH;
  const sz = z + bend(17.9);
  const curl = (offset: number): number =>
    (quickNoiseAt(sx * 9 + offset, sy * 9 + offset, sz * 9 + offset) - 0.5) * 0.1;
  return {
    shift: [
      sx + curl(4.1) - px,
      sy + curl(13.3) - py * CLOUD_LATITUDE_STRETCH,
      sz + curl(23.8) - pz,
    ],
    big: quickFbmAt(sx * 2.3 + 2, sy * 2.3 + 2, sz * 2.3 + 2),
    storm,
  };
}

/** 지도 두 장 — `flow` 는 반정밀도 RGBA (비켜난 xyz · 큰 덩어리), `storm` 은 8 비트 R. */
export function buildCloudField(): { flow: Uint16Array; storm: Uint8Array } {
  const { width, height } = CLOUD_FIELD_SIZE;
  const flow = new Uint16Array(width * height * 4);
  const storm = new Uint8Array(width * height);
  for (let row = 0; row < height; row++) {
    const lat = (0.5 - (row + 0.5) / height) * Math.PI;
    for (let col = 0; col < width; col++) {
      const lon = ((col + 0.5) / width - 0.5) * 2 * Math.PI;
      const at = cloudFlowAt(
        Math.cos(lon) * Math.cos(lat),
        Math.sin(lat),
        Math.sin(lon) * Math.cos(lat),
      );
      const i = row * width + col;
      flow[i * 4] = ToHalfFloat(at.shift[0]);
      flow[i * 4 + 1] = ToHalfFloat(at.shift[1]);
      flow[i * 4 + 2] = ToHalfFloat(at.shift[2]);
      flow[i * 4 + 3] = ToHalfFloat(at.big);
      storm[i] = Math.round(at.storm * 255);
    }
  }
  return { flow, storm };
}

// 입력이 상수뿐이라 한 번 만든 값을 계속 쓴다 — 구름을 껐다 켤 때마다 약 40 ms 씩 다시 계산하지 않는다.
let builtField: ReturnType<typeof buildCloudField> | undefined;

/** 구름 머티리얼이 읽는 텍스처 두 장. 부른 쪽이 머티리얼과 함께 정리한다. */
export function createCloudFieldTextures(scene: Scene): { flow: RawTexture; storm: RawTexture } {
  const { width, height } = CLOUD_FIELD_SIZE;
  const field = (builtField ??= buildCloudField());
  const create = (
    name: string,
    data: ArrayBufferView,
    format: number,
    type: number,
  ): RawTexture => {
    const texture = new RawTexture(
      data,
      width,
      height,
      format,
      scene,
      /* generateMipMaps */ false,
      /* invertY */ false,
      Constants.TEXTURE_BILINEAR_SAMPLINGMODE,
      type,
    );
    texture.name = name;
    texture.wrapU = Constants.TEXTURE_WRAP_ADDRESSMODE;
    texture.wrapV = Constants.TEXTURE_CLAMP_ADDRESSMODE;
    return texture;
  };
  return {
    flow: create(
      'cloud-flow',
      field.flow,
      Constants.TEXTUREFORMAT_RGBA,
      Constants.TEXTURETYPE_HALF_FLOAT,
    ),
    storm: create(
      'cloud-storm',
      field.storm,
      Constants.TEXTUREFORMAT_R,
      Constants.TEXTURETYPE_UNSIGNED_BYTE,
    ),
  };
}
