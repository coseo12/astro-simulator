/**
 * #1445 — 천체 본체 셰이더 공통 명암 · 밝은 끝 곡선 (GLSL 문자열 · 상수 · 단위 테스트용 TS 미러).
 *
 * 설계 정본: ADR `docs/decisions/20261223-1445-body-tone-mapping.md` §4.
 *
 * 표면 셰이더 (`procedural-planet-shader.ts`) 와 구름 셰이더 (`cloud-layer.ts`) 가 {@link BODY_TONE_GLSL} 을
 * **그대로 보간**한다 — 사본이 아니라 같은 상수다 (`ECLIPSE_SHADOW_GLSL` 과 같은 방식). 상수는 GLSL 상수로 들어가고
 * uniform 을 늘리지 않는다. 광원 세기 · 색의 소유자는 `solar-system-scene.ts` 이며 이 모듈은 광원을 import 하지 않는다.
 *
 * 태양 · 별 · 궤도선 · 고리 셰이더는 이 모듈을 쓰지 않는다 (ADR §1 완료 조건 — 그 픽셀은 변하지 않는다).
 */

/**
 * 태양 항에서 램버트 (`max(ndl, 0)`) 가 차지하는 비율. 나머지는 기존 `smoothstep` 명암 경계다.
 * 1 로 올리면 기본 포커스 시점의 낮 면이 크게 어두워진다 (ADR §4 상수 선택 근거).
 */
export const BODY_SUN_LAMBERT_MIX = 0.35;

/** 곡선 무릎 — 최대 채널이 이 값 이하인 색은 그대로 통과한다 (밤 면 불변의 근거). */
export const BODY_TONE_KNEE = 0.8;

/** GLSL float 리터럴 — 정수 값에는 소수점을 붙인다 (`1` → `1.0`. `const float x = 1;` 은 형 불일치). */
export function glslFloat(value: number): string {
  return Number.isInteger(value) ? value.toFixed(1) : String(value);
}

/**
 * 태양 항 계수와 밝은 끝 곡선.
 *
 * - `bodySunFactor(ndl, width)` — `ndl ≤ 0` (밤 면) 에서 정확히 `0`.
 * - `bodyTone(col)` — 최대 채널 `m` 만 눌러 세 채널에 같은 배율을 곱한다 (채널 비율 = 색조 보존). `m ≤ KNEE` 는
 *   먼저 반환하므로 `m = 0` 나눗셈이 없다. 출력은 항상 `1` 미만이다.
 *
 * 야간 불빛은 이 곡선을 **통과시키지 않고** 뒤에 더한다 (ADR §4 결정 4).
 */
export const BODY_TONE_GLSL = /* glsl */ `
const float BODY_SUN_LAMBERT_MIX = ${glslFloat(BODY_SUN_LAMBERT_MIX)};
const float BODY_TONE_KNEE = ${glslFloat(BODY_TONE_KNEE)};

float bodySunFactor(float ndl, float width) {
  return mix(smoothstep(0.0, width, ndl), max(ndl, 0.0), BODY_SUN_LAMBERT_MIX);
}

vec3 bodyTone(vec3 col) {
  vec3 c = max(col, vec3(0.0));
  float m = max(c.r, max(c.g, c.b));
  if (m <= BODY_TONE_KNEE) return c;
  float span = 1.0 - BODY_TONE_KNEE;
  float mapped = BODY_TONE_KNEE + span * (1.0 - exp(-(m - BODY_TONE_KNEE) / span));
  return c * (mapped / m);
}
`;

/** GLSL `bodySunFactor` 의 TS 미러 (단위 테스트용 — 한쪽 수정 시 양쪽 동기화). */
export function bodySunFactor(ndl: number, width: number): number {
  const t = Math.min(Math.max(ndl / width, 0), 1);
  const terminator = t * t * (3 - 2 * t);
  return terminator + (Math.max(ndl, 0) - terminator) * BODY_SUN_LAMBERT_MIX;
}

/** GLSL `bodyTone` 의 TS 미러 (단위 테스트용 — 한쪽 수정 시 양쪽 동기화). */
export function bodyTone(
  col: readonly [number, number, number],
): readonly [number, number, number] {
  const c: readonly [number, number, number] = [
    Math.max(col[0], 0),
    Math.max(col[1], 0),
    Math.max(col[2], 0),
  ];
  const m = Math.max(...c);
  if (m <= BODY_TONE_KNEE) return c;
  const span = 1 - BODY_TONE_KNEE;
  const mapped = BODY_TONE_KNEE + span * (1 - Math.exp(-(m - BODY_TONE_KNEE) / span));
  const scale = mapped / m;
  return [c[0] * scale, c[1] * scale, c[2] * scale];
}
