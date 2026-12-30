import { AU } from '@astro-simulator/shared';
import type { Vec3Double } from '../coords/vec3.js';

const JULIAN_YEAR_SECONDS = 31_557_600;

/** 위치 · 속도로 본 궤도 한 줄 요약. */
export interface OrbitSummary {
  distanceAu: number;
  /** 긴반지름 [AU]. 묶여 있지 않으면 음수. */
  semiMajorAxisAu: number;
  eccentricity: number;
  /** 한 바퀴 도는 시간 [년]. 묶여 있지 않으면 `Infinity`. */
  periodYears: number;
}

const cross = (a: Vec3Double, b: Vec3Double): [number, number, number] => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

function shape(position: Vec3Double, velocity: Vec3Double, mu: number) {
  const r = Math.hypot(...position);
  const v2 = velocity[0] ** 2 + velocity[1] ** 2 + velocity[2] ** 2;
  const h = cross(position, velocity);
  const vxh = cross(velocity, h);
  const e: Vec3Double = [
    vxh[0] / mu - position[0] / r,
    vxh[1] / mu - position[1] / r,
    vxh[2] / mu - position[2] / r,
  ];
  return { r, a: 1 / (2 / r - v2 / mu), h, e, eccentricity: Math.hypot(...e) };
}

export function summarizeOrbit(
  position: Vec3Double,
  velocity: Vec3Double,
  mu: number,
): OrbitSummary {
  const { r, a, eccentricity } = shape(position, velocity, mu);
  return {
    distanceAu: r / AU,
    semiMajorAxisAu: a / AU,
    eccentricity,
    periodYears: a > 0 ? (2 * Math.PI * Math.sqrt(a ** 3 / mu)) / JULIAN_YEAR_SECONDS : Infinity,
  };
}

/** 이 순간의 위치 · 속도가 그리는 타원 위의 점 `segments + 1` 개 [AU] (첫 점 = 끝 점). 묶여 있지 않으면 빈 배열. */
export function sampleOrbitEllipseAu(
  position: Vec3Double,
  velocity: Vec3Double,
  mu: number,
  segments: number,
): Vec3Double[] {
  const { a, h, e, eccentricity } = shape(position, velocity, mu);
  if (!(a > 0)) return [];
  const hLength = Math.hypot(...h);
  const normal: Vec3Double = [h[0] / hLength, h[1] / hLength, h[2] / hLength];
  // 원궤도는 근일점 방향이 정해지지 않는다 — 지금 위치 방향을 쓴다.
  const axis = eccentricity > 1e-9 ? e : position;
  const axisLength = Math.hypot(...axis);
  const p: Vec3Double = [axis[0] / axisLength, axis[1] / axisLength, axis[2] / axisLength];
  const q = cross(normal, p);
  const b = a * Math.sqrt(1 - eccentricity ** 2);
  return Array.from({ length: segments + 1 }, (_, i): Vec3Double => {
    const E = (i / segments) * 2 * Math.PI;
    const x = (a * (Math.cos(E) - eccentricity)) / AU;
    const y = (b * Math.sin(E)) / AU;
    return [p[0] * x + q[0] * y, p[1] * x + q[1] * y, p[2] * x + q[2] * y];
  });
}
