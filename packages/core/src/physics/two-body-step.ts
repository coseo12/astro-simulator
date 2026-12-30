import type { Vec3Double } from '../coords/vec3.js';

const TWO_PI = Math.PI * 2;
const MAX_ITERATIONS = 60;
const TOLERANCE_RAD = 1e-13;

/**
 * 묶인 (타원) 2체 상대 운동을 `dt` 만큼 한 번에 옮긴다 (f · g 급수의 닫힌 형태). 묶여 있지 않으면 `null`.
 *
 * 적분 간격으로 나누지 않으므로 공전주기보다 긴 `dt` 에서도 궤도 모양이 그대로다.
 *
 * @param mu G(M + m) [m³/s²]
 */
export function stepBoundTwoBody(
  position: Vec3Double,
  velocity: Vec3Double,
  mu: number,
  dtSeconds: number,
): { position: Vec3Double; velocity: Vec3Double } | null {
  const r0 = Math.hypot(position[0], position[1], position[2]);
  const v2 = velocity[0] ** 2 + velocity[1] ** 2 + velocity[2] ** 2;
  const a = 1 / (2 / r0 - v2 / mu);
  if (!(a > 0) || !Number.isFinite(a)) return null;

  const n = Math.sqrt(mu / a ** 3);
  const eCosE0 = 1 - r0 / a;
  const eSinE0 =
    (position[0] * velocity[0] + position[1] * velocity[1] + position[2] * velocity[2]) /
    Math.sqrt(mu * a);
  // 한 바퀴 단위는 제자리이므로 나머지만 옮긴다.
  let dM = (n * dtSeconds) % TWO_PI;
  if (dM > Math.PI) dM -= TWO_PI;
  if (dM < -Math.PI) dM += TWO_PI;

  // dM = dE − (e cos E₀) sin dE + (e sin E₀)(1 − cos dE). 우변은 dE 의 증가 함수라 구간을 좁혀 가며 푼다.
  let lo = -TWO_PI;
  let hi = TWO_PI;
  let dE = dM;
  for (let i = 0; i < MAX_ITERATIONS; i += 1) {
    const s = Math.sin(dE);
    const c = Math.cos(dE);
    const f = dE - eCosE0 * s + eSinE0 * (1 - c) - dM;
    if (Math.abs(f) < TOLERANCE_RAD) break;
    if (f > 0) hi = dE;
    else lo = dE;
    const next = dE - f / (1 - eCosE0 * c + eSinE0 * s);
    dE = next > lo && next < hi ? next : (lo + hi) / 2;
  }

  const s = Math.sin(dE);
  const c = Math.cos(dE);
  const r = a * (1 - eCosE0 * c + eSinE0 * s);
  const f = 1 - (a / r0) * (1 - c);
  const g = (dM - (dE - s)) / n;
  const fDot = (-Math.sqrt(mu * a) / (r * r0)) * s;
  const gDot = 1 - (a / r) * (1 - c);
  return {
    position: [
      f * position[0] + g * velocity[0],
      f * position[1] + g * velocity[1],
      f * position[2] + g * velocity[2],
    ],
    velocity: [
      fDot * position[0] + gDot * velocity[0],
      fDot * position[1] + gDot * velocity[1],
      fDot * position[2] + gDot * velocity[2],
    ],
  };
}
