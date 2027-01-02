/**
 * #1522 — 수성 표면 (`uSurfaceType == 11`) 의 지형 표와 GLSL 분기 본문. ADR `20270102-1522-earth-mercury-surface.md`.
 *
 * 밝은 줄기가 뻗은 충돌구와 칼로리스 분지의 위치는 경위도 표로 놓고 (메신저 전구 지도를 눈으로 읽은 근사값), 나머지 충돌구는
 * 크기가 다른 여러 겹의 무늬다. 충돌구는 햇빛 방향에 따라 그늘이 진다 — 점을 찍은 것처럼 보이지 않게 하는 핵심이다.
 *
 * 좌표 — 동경 · 북위 (도). 자전식을 쓰는 행성이라 local `+Y` 가 남극이고, 화성 · 목성처럼 셰이더에서 북극을 위로 돌린다.
 */
import { Vector3 } from '@babylonjs/core';
import { glslFloat as f, spotLines, type Spot } from './mapped-surfaces.js';

/** 칼로리스 분지 — 지름 약 1,550 km 의 매끈한 평원. */
export const MERCURY_CALORIS: readonly Spot[] = [
  [162, 31, 22 * Math.cos((31 * Math.PI) / 180), 18, 1],
];

/** 밝은 줄기가 뻗은 충돌구 — [동경, 북위, 줄기가 옅어지는 각 (도), 세기]. */
export const MERCURY_RAYS: readonly (readonly [number, number, number, number])[] = [
  [-31, -11, 6, 1], // 카이퍼
  [17, 58, 13, 1], // 호쿠사이
  [12.5, -34, 11, 0.95], // 드뷔시
  [-127, 37, 5, 0.9], // 드가
  [-135, -28, 5, 0.7],
  [-12, 27, 4, 0.7],
  [-63, -12, 3.5, 0.7],
  [101, -17, 6, 0.7],
  [123, 13, 5, 0.7],
  [-171, 27, 5, 0.6],
  [60, 25, 4, 0.6],
  [-95, -52, 7, 0.8],
  [150, -40, 6, 0.7],
  [-155, -2, 4, 0.7],
  [75, -48, 5, 0.7],
];

const v = (d: Vector3): string => `vec3(${f(d.x)}, ${f(d.y)}, ${f(d.z)})`;
const rays = MERCURY_RAYS.map(([lon, lat, sigma, weight], i) => {
  const a = (lon * Math.PI) / 180;
  const b = (lat * Math.PI) / 180;
  const c = new Vector3(Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b));
  const t = Vector3.Cross(c, Vector3.UpReadOnly).normalize();
  const n = Vector3.Cross(t, c);
  // 줄기가 보이지 않을 만큼 먼 화소는 내적 하나로 거른다.
  return `    near = dot(g, ${v(c)});
    if (near > ${f(Math.cos((4.5 * sigma * Math.PI) / 180))}) {
      ray += ${f(weight)} * craterRay(near, vec2(dot(g, ${v(t)}), dot(g, ${v(n)})), ${f(sigma)}, ${f(i * 9.1)});
      relief += youngCrater(g, slope, ${v(c)}, ${f(0.012 + sigma * 0.0022)});
    }`;
}).join('\n');

/** 분기 밖에 한 번 두는 함수. */
export const MERCURY_SURFACE_FUNCTIONS_GLSL = /* glsl */ `
// 정점 셰이더의 world 와 같은 값. WebGL2 는 쓰는 단계마다 선언이 있어야 한다 (WebGPU 는 없어도 통과한다).
uniform mat4 world;
// 충돌구 한 겹. x: 햇빛을 받는 기울기, y: 바닥 · 테의 밝기. toSun 은 표면에 눕힌 태양 방향, px 는 화소 하나의 폭이다.
vec2 craterLayer(vec3 p, vec3 toSun, float k, float px) {
  vec3 q = p * k;
  vec3 id = floor(q);
  vec3 r = hash33(id + k);
  vec3 center = (id + 0.38 + 0.24 * r.zxy) / k;
  float len = length(center);
  float size = mix(0.09, 0.26, r.y * r.y);
  // 구면이 칸을 비스듬히 지나가 충돌구가 잘리는 칸과, 화소보다 작아진 겹을 뺀다.
  float on = (1.0 - smoothstep(0.85, 1.0, abs(len - 1.0) * k / (0.40 - 1.15 * size)))
    * (1.0 - smoothstep(0.12, 0.50, px * k));
  vec3 away = (p - center / len) * k / size;
  float d = length(away);
  if (on <= 0.0 || d > 2.4) return vec2(0.0);
  // 칸을 넘는 자리가 곧은 선으로 잘리지 않게 칸 경계에서 옅어진다.
  vec3 cell = fract(q);
  vec3 wall = min(cell, 1.0 - cell);
  on *= smoothstep(0.0, 0.08, min(wall.x, min(wall.y, wall.z)));
  float tilt = d < 1.0 ? smoothstep(0.25, 0.95, d) : -1.15 * exp(-(d - 1.0) * 4.0);
  tilt *= smoothstep(0.0, 0.12, abs(d - 1.0) + 0.04);
  float lip = (d - 1.02) * 5.0;
  float tone = -0.20 * (1.0 - smoothstep(0.6, 0.95, d)) + 0.14 * exp(-lip * lip)
    + 0.16 * smoothstep(0.55, 1.0, r.z) * exp(-max(d - 1.0, 0.0) * 1.8);
  // 오래된 것일수록 무뎌진다.
  on *= mix(0.35, 1.0, smoothstep(0.1, 0.8, r.z));
  return on * vec2(-tilt * dot(away / max(d, 1e-3), toSun), tone);
}
// 밝은 줄기 한가운데의 젊은 충돌구.
vec2 youngCrater(vec3 g, vec3 toSun, vec3 center, float radius) {
  vec3 away = (g - center) / radius;
  float d = length(away);
  if (d > 3.0) return vec2(0.0);
  float tilt = d < 1.0 ? smoothstep(0.25, 0.95, d) : -1.2 * exp(-(d - 1.0) * 4.0);
  return vec2(-tilt * dot(away / max(d, 1e-3), toSun),
    0.35 * exp(-max(d - 1.0, 0.0) * 1.6) - 0.28 * (1.0 - smoothstep(0.55, 0.95, d)));
}`;

/** `uSurfaceType == 11` 분기 본문. */
export const MERCURY_BRANCH_GLSL = /* glsl */ `
    vec3 g = vec3(p.x, -p.y, -p.z);
    float broad = quickFbm(g * 2.6) - 0.5;
    float medium = quickFbm(g * 8.0 + 5.0) - 0.5;
    float fine = quickFbm(g * 24.0 + 11.0) - 0.5;
    float lat = asin(clamp(g.y, -1.0, 1.0)) * 57.29578;
    vec2 lonLat = vec2(atan(g.z, g.x) * 57.29578, lat);
    vec2 edge = vec2(medium * 15.0 + broad * 10.0, medium * 12.0 + broad * 10.0) + fine * 6.0;
    // 매끈한 평원 — 둘레보다 조금 밝고 누르스름하며 충돌구가 적다.
    float plain = 0.0;
${spotLines('plain', MERCURY_CALORIS, 'lonLat + edge * 0.5', 0.14)}
    plain = max(plain, 0.7 * smoothstep(58.0, 68.0, lat + medium * 20.0 + broad * 20.0));
    plain = max(plain, 0.6 * smoothstep(0.06, 0.20, broad));
    float dark = smoothstep(0.02, 0.24, -broad + medium * 0.3);
    col = mix(vec3(0.440, 0.420, 0.398), vec3(0.505, 0.470, 0.425), plain);
    col = mix(col, vec3(0.315, 0.310, 0.312), dark * 0.7);
    col *= 1.0 + medium * 0.34 + fine * 0.38;
    // 태양 방향을 천체의 좌표로 옮겨 표면에 눕힌다 — 자전해도 그늘이 해의 반대편에 진다.
    vec3 sunLocal = normalize(uSunDirection * mat3(world));
    vec3 toSun = sunLocal - p * dot(sunLocal, p);
    vec3 slope = vec3(toSun.x, -toSun.y, -toSun.z);
    vec2 relief = vec2(0.0);
    float ray = 0.0;
    float near;
${rays}
    // 겹마다 좌표를 돌려 격자가 줄로 보이지 않게 한다.
    float px = length(fwidth(p));
    mat3 m1 = mat3(0.36, 0.48, -0.8, -0.8, 0.6, 0.0, 0.48, 0.64, 0.6);
    mat3 m2 = m1 * m1;
    mat3 m3 = m2 * m1;
    mat3 m4 = m3 * m1;
    mat3 m5 = m4 * m1;
    relief += craterLayer(m1 * p, m1 * toSun, 2.5, px) + craterLayer(m2 * p, m2 * toSun, 5.1, px)
      + craterLayer(m2 * p.yzx, m2 * toSun.yzx, 7.7, px)
      + 0.85 * (craterLayer(m3 * p, m3 * toSun, 10.5, px) + craterLayer(m3 * p.yzx, m3 * toSun.yzx, 15.0, px))
      + 0.75 * (craterLayer(m4 * p, m4 * toSun, 22.0, px) + craterLayer(m4 * p.yzx, m4 * toSun.yzx, 31.0, px))
      + 0.65 * craterLayer(m5 * p, m5 * toSun, 46.0, px);
    relief *= 1.0 - 0.45 * plain;
    col *= 1.0 + relief.y * 0.9;
    col = mix(col, vec3(0.74, 0.73, 0.71), clamp(ray * 1.25, 0.0, 1.0) * 0.85);
    // 해가 낮게 뜬 곳일수록 요철이 도드라진다.
    col *= 1.0 + clamp(relief.x * 0.55 / (max(ndl, 0.0) + 0.35), -0.75, 0.85);
    // 밝은 줄기 위의 테두리가 겹치면 1 을 넘을 수 있다.
    col = min(col, vec3(1.0));`;
