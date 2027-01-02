/**
 * #1522 — `valueNoise` · `fbm` 과 **같은 값**을 더 적은 계산으로 내는 GLSL.
 *
 * 왜 따로 두는가 — `valueNoise` 는 격자 꼭짓점 8 개를 하나씩 `hash33` 으로 풀고 세 성분 중 하나만 쓴다. 지구 · 구름 · 수성은
 * 화소마다 수십 번 부르므로 꼭짓점 4 개씩 `vec4` 로 묶는다. 원본을 바꾸지 않는 것은 다른 천체의 화면을 그대로 두기 위해서다.
 * 두 식이 같은 값인지는 `quick-noise.test.ts` 가 본다.
 */
export const QUICK_NOISE_GLSL = /* glsl */ `
// 꼭짓점 4 개의 hash33(…).x — x · y 는 꼭짓점마다 다르고 z 는 같다.
vec4 quickHash(vec4 x, vec4 y, float z) {
  vec4 a = fract(x * 0.1031);
  vec4 b = fract(y * 0.1030);
  float c = fract(z * 0.0973);
  vec4 d = a * (b + 33.33) + b * (a + 33.33) + c * (c + 33.33);
  return fract((a + b + 2.0 * d) * (c + d));
}

float quickNoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  vec4 x = i.x + vec4(0.0, 1.0, 0.0, 1.0);
  vec4 y = i.y + vec4(0.0, 0.0, 1.0, 1.0);
  vec4 layer = mix(quickHash(x, y, i.z), quickHash(x, y, i.z + 1.0), u.z);
  vec2 row = mix(layer.xy, layer.zw, u.y);
  return mix(row.x, row.y, u.x);
}

float quickFbm(vec3 p) {
  return 0.55 * quickNoise(p) + 0.30 * quickNoise(p * 2.3) + 0.15 * quickNoise(p * 4.7);
}`;

const fract = (v: number): number => v - Math.floor(v);
/** `quickNoise` 의 JS 판 — 미리 계산해 두는 지도 (`cloud-field.ts`) 와 테스트가 쓴다. */
export function quickNoiseAt(x: number, y: number, z: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const smooth = (t: number): number => t * t * (3 - 2 * t);
  const ux = smooth(x - ix);
  const uy = smooth(y - iy);
  const uz = smooth(z - iz);
  const corner = (dx: number, dy: number, dz: number): number => {
    const a = fract((ix + dx) * 0.1031);
    const b = fract((iy + dy) * 0.103);
    const c = fract((iz + dz) * 0.0973);
    const d = a * (b + 33.33) + b * (a + 33.33) + c * (c + 33.33);
    return fract((a + b + 2 * d) * (c + d));
  };
  const row = (dy: number, dz: number): number => {
    const left = corner(0, dy, dz);
    return left + (corner(1, dy, dz) - left) * ux;
  };
  const layer = (dz: number): number => {
    const near = row(0, dz);
    return near + (row(1, dz) - near) * uy;
  };
  const low = layer(0);
  return low + (layer(1) - low) * uz;
}

/** `quickFbm` 의 JS 판. */
export function quickFbmAt(x: number, y: number, z: number): number {
  return (
    0.55 * quickNoiseAt(x, y, z) +
    0.3 * quickNoiseAt(x * 2.3, y * 2.3, z * 2.3) +
    0.15 * quickNoiseAt(x * 4.7, y * 4.7, z * 4.7)
  );
}
