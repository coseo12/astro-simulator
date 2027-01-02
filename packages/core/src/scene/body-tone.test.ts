/**
 * #1445 — 천체 공통 명암 · 밝은 끝 곡선 (`body-tone.ts`).
 *
 * GLSL 은 직접 단위 테스트할 수 없으므로 TS 미러로 곡선의 성질 (항등 구간 · 단조 · 색조 보존 · `m = 0`) 을 재고,
 * GLSL 텍스트는 상수 · 핵심 식의 형태만 확인한다. 마지막 묶음은 ADR `20261223-1445` §4-1 포화 상한의 전제
 * (표면 색 최댓값 ≤ 1.15) 를 전 body 에 대해 확인한다 — 새 표면을 추가해 이 전제가 깨지면 여기서 드러난다.
 */
import { describe, expect, it } from 'vitest';
import { getSolarSystem } from '../ephemeris/solar-system-loader.js';
import { JUPITER_BRANCH_GLSL } from './mapped-surfaces.js';
import { MERCURY_BRANCH_GLSL } from './mercury-surface.js';
import { PLUTO_TINTS } from './pluto-surface.js';
import {
  BODY_SUN_LAMBERT_MIX,
  BODY_TONE_GLSL,
  BODY_TONE_KNEE,
  bodySunFactor,
  bodyTone,
  glslFloat,
} from './body-tone.js';
import { CLOUD_FRAGMENT_SHADER } from './cloud-layer.js';
import { hexToColor3 } from './color-utils.js';
import {
  BIOME_TROPICAL_RGB,
  BIOME_TUNDRA_RGB,
  ICE_COLOR_RGB,
  LAND_COLOR_RGB,
  PLANET_FRAGMENT_SHADER,
  SOFT_TERMINATOR_WIDTH,
  SURFACE_BAND_PARAMS_BY_BODY,
  SurfaceType,
  resolveSurfaceCraterParams,
  resolveSurfacePatternParams,
  resolveSurfaceType,
  surfaceColorMirror,
} from './procedural-planet-shader.js';
import { AMBIENT_INTENSITY, SUN_DIFFUSE_RGB, SUN_INTENSITY } from './solar-system-scene.js';

type Rgb = readonly [number, number, number];
const maxChannel = (c: Rgb): number => Math.max(...c);

describe('#1445 확정 상수 (ADR 20261223-1445 §4 — drift 시 시각 회귀)', () => {
  it('램버트 혼합 0.35 · 무릎 0.8 · 태양광 1.0 흰빛 · 환경광 0.3', () => {
    expect(BODY_SUN_LAMBERT_MIX).toBe(0.35);
    expect(BODY_TONE_KNEE).toBe(0.8);
    expect(SUN_INTENSITY).toBe(1.0);
    expect(SUN_DIFFUSE_RGB).toEqual({ r: 1, g: 1, b: 1 });
    expect(AMBIENT_INTENSITY).toBe(0.3);
  });
});

describe('#1445 bodyTone — 색조 보존 곡선 (TS 미러)', () => {
  it('최대 채널 ≤ 무릎 이면 항등 (검은색 · 무릎 경계 포함)', () => {
    for (const c of [
      [0, 0, 0],
      [0.1, 0.02, 0.3],
      [0.5, 0.5, 0.5],
      [BODY_TONE_KNEE, 0.2, 0],
    ] as Rgb[]) {
      expect(bodyTone(c)).toEqual(c);
    }
  });

  it('음수 입력은 0 으로 받는다', () => {
    expect(bodyTone([-0.2, 0.3, -1])).toEqual([0, 0.3, 0]);
  });

  it('최대 채널에 대해 단조 증가 · 무릎에서 연속 · 항상 1 미만', () => {
    let prev = -1;
    for (let i = 0; i <= 300; i++) {
      const m = i / 100;
      const out = maxChannel(bodyTone([m, m * 0.5, 0]));
      expect(out, `m=${m}`).toBeGreaterThan(prev);
      expect(out, `m=${m}`).toBeLessThan(1);
      prev = out;
    }
    const above = maxChannel(bodyTone([BODY_TONE_KNEE + 1e-6, 0, 0]));
    expect(above - BODY_TONE_KNEE).toBeLessThan(2e-6);
  });

  it('채널 비율 (색조) 을 보존한다', () => {
    for (const c of [
      [1.3, 0.65, 0.13],
      [0.9, 1.1, 1.2],
      [2.67, 2.55, 2.18],
    ] as Rgb[]) {
      const out = bodyTone(c);
      expect(maxChannel(out)).toBeLessThan(maxChannel(c)); // 실제로 눌린 입력이다
      const k = maxChannel(out) / maxChannel(c);
      out.forEach((v, i) => expect(v).toBeCloseTo(c[i]! * k, 12));
    }
  });
});

describe('#1445 bodySunFactor — smoothstep 65% + 램버트 35% (TS 미러)', () => {
  const W = SOFT_TERMINATOR_WIDTH;

  it('밤 면 (ndl ≤ 0) 은 정확히 0 · 정면은 1', () => {
    for (const ndl of [-1, -0.3, -1e-9, 0]) expect(bodySunFactor(ndl, W)).toBe(0);
    expect(bodySunFactor(1, W)).toBeCloseTo(1, 12);
  });

  it('단조 증가 — 명암 경계 안쪽 (ndl > W) 에서도 구형감 경사가 남는다', () => {
    let prev = 0;
    for (let i = 1; i <= 100; i++) {
      const v = bodySunFactor(i / 100, W);
      expect(v).toBeGreaterThan(prev);
      prev = v;
    }
    expect(bodySunFactor(0.5, W)).toBeCloseTo(0.65 + 0.35 * 0.5, 12);
  });
});

describe('#1445 GLSL — 표면 · 구름이 같은 문자열을 보간한다', () => {
  it('상수가 GLSL float 리터럴로 들어가고 두 셰이더가 같은 텍스트를 1회씩 포함한다', () => {
    expect(glslFloat(1)).toBe('1.0');
    expect(glslFloat(0.35)).toBe('0.35');
    expect(BODY_TONE_GLSL).toContain('const float BODY_SUN_LAMBERT_MIX = 0.35;');
    expect(BODY_TONE_GLSL).toContain('const float BODY_TONE_KNEE = 0.8;');
    expect(BODY_TONE_GLSL).toContain(
      'return mix(smoothstep(0.0, width, ndl), max(ndl, 0.0), BODY_SUN_LAMBERT_MIX);',
    );
    expect(BODY_TONE_GLSL).toContain('if (m <= BODY_TONE_KNEE) return c;');
    // 곡선 본문 — TS 미러 테스트는 GLSL 쪽만 바뀐 drift 를 못 잡는다.
    expect(BODY_TONE_GLSL).toContain('float m = max(c.r, max(c.g, c.b));');
    expect(BODY_TONE_GLSL).toContain('float span = 1.0 - BODY_TONE_KNEE;');
    expect(BODY_TONE_GLSL).toContain(
      'float mapped = BODY_TONE_KNEE + span * (1.0 - exp(-(m - BODY_TONE_KNEE) / span));',
    );
    expect(BODY_TONE_GLSL).toContain('return c * (mapped / m);');
    for (const src of [PLANET_FRAGMENT_SHADER, CLOUD_FRAGMENT_SHADER]) {
      expect(src.split(BODY_TONE_GLSL)).toHaveLength(2);
      expect(src).toContain('float sunFactor = bodySunFactor(ndl, softTerminatorWidth);');
    }
  });

  it('구름은 rgb 에만 곡선을 걸고 alpha 는 밀도 × 불투명도 그대로다', () => {
    expect(CLOUD_FRAGMENT_SHADER).toContain('vec3 col = bodyTone(cloudColor * shade * thick);');
    expect(CLOUD_FRAGMENT_SHADER).toContain('gl_FragColor = vec4(col, density * cloudOpacity);');
  });
});

describe('#1445 §4-1 포화 상한의 전제 — 표면 색 최댓값 ≤ 1.15', () => {
  /** 이 값 이하의 표면 색은 정면 최대 계수 `0.3 + 1.0` 을 곱해 곡선을 거쳐도 8bit 254 에 닿지 않는다 (ADR §4-1). */
  const SURFACE_COLOR_MAX = 1.15;
  const SAMPLES = 60_000;
  /** 황금각 나선 — 구면 균등 표본 (결정적). */
  const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
  const spherePoint = (i: number): Rgb => {
    const y = 1 - (2 * (i + 0.5)) / SAMPLES;
    const r = Math.sqrt(1 - y * y);
    return [r * Math.cos(i * GOLDEN_ANGLE), y, r * Math.sin(i * GOLDEN_ANGLE)];
  };

  it('상한 값의 도출 — 최대 계수에서 곡선 출력이 254 미만, 조금 넘으면 254 에 닿는다', () => {
    const peak = AMBIENT_INTENSITY + SUN_INTENSITY;
    const to8bit = (v: number): number => Math.round(maxChannel(bodyTone([v * peak, 0, 0])) * 255);
    expect(to8bit(SURFACE_COLOR_MAX)).toBeLessThan(254);
    expect(to8bit(SURFACE_COLOR_MAX + 0.02)).toBe(254);
  });

  it('solar-system.json 의 전 천체 (항성 제외)', () => {
    /** 미러가 `[0, 1]` 로 자르므로, 곱셈만 하는 타입은 base 를 절반으로 넣고 결과를 두 배 한다. */
    const HALF = 0.5;
    const sampled = (base: Rgb, type: SurfaceType, id: string): number => {
      const half: Rgb = [base[0] * HALF, base[1] * HALF, base[2] * HALF];
      const bands = SURFACE_BAND_PARAMS_BY_BODY[id];
      const crater = resolveSurfaceCraterParams(id, type);
      let max = 0;
      for (let i = 0; i < SAMPLES; i++) {
        max = Math.max(
          max,
          maxChannel(surfaceColorMirror(half, type, spherePoint(i), bands, crater)),
        );
      }
      return max / HALF;
    };
    const rgb = (c: { r: number; g: number; b: number }): Rgb => [c.r, c.g, c.b];

    const maxima: Record<string, number> = {};
    for (const body of getSolarSystem().bodies) {
      const type = resolveSurfaceType(body);
      if (type === null) continue;
      const base = rgb(hexToColor3(body.colorHint?.hex ?? '#888888'));
      switch (type) {
        case SurfaceType.IceGiant:
        case SurfaceType.Cratered:
          maxima[body.id] = sampled(base, type, body.id);
          break;
        case SurfaceType.Rocky:
          // #1522 — 가장 밝은 육지는 모래다. 밝은 모래 0.74 는 중간 결 (`medium`) 이 낮은 곳에만 있고, 결이 높으면
          // 어두운 모래 0.62 쪽으로 간다 — 셰이더의 그 관계를 그대로 훑는다 (`broad` 는 가장 밝아지는 −0.5).
          maxima[body.id] = Math.max(
            ...Array.from({ length: 101 }, (_, i) => {
              const medium = i / 100 - 0.5;
              const t = Math.min(Math.max((medium - 0.3 + 0.02) / 0.26, 0), 1);
              const sand = 0.74 - 0.12 * t * t * (3 - 2 * t);
              return sand * (1 + medium * 0.45 + 0.5 * 0.55 + 0.275 * 0.4);
            }),
            maxChannel(rgb(ICE_COLOR_RGB)) * 1.09,
            ...[base, rgb(LAND_COLOR_RGB), rgb(BIOME_TROPICAL_RGB), rgb(BIOME_TUNDRA_RGB)].map(
              maxChannel,
            ),
          );
          break;
        // 고유 지형 (`mapped-surfaces.ts`) — 가장 밝은 색 × 결 진폭의 위쪽 끝 (노이즈 `±0.5`).
        case SurfaceType.Mars:
          // 밝은 먼지 0.70 × (1 + 0.30 + 0.11) · 극관 0.93 × 1.06.
          maxima[body.id] = Math.max(0.7 * 1.41, 0.93 * 1.06);
          break;
        case SurfaceType.Jupiter:
          // 셰이더가 마지막에 1 로 자른다.
          expect(JUPITER_BRANCH_GLSL.trimEnd().endsWith('col = min(col, vec3(1.0));')).toBe(true);
          maxima[body.id] = 1;
          break;
        case SurfaceType.Mercury:
          expect(MERCURY_BRANCH_GLSL.trimEnd().endsWith('col = min(col, vec3(1.0));')).toBe(true);
          maxima[body.id] = 1;
          break;
        case SurfaceType.Moon:
          // 고지 0.625 × (1 + 0.34 + 0.11) × 크레이터 테두리 2겹 (1 + 2 × 0.35 × 0.24) · 광조 0.86 은 섞기만 한다.
          maxima[body.id] = 0.625 * 1.45 * 1.168;
          break;
        case SurfaceType.Volcanic:
        case SurfaceType.Icy: {
          const p = resolveSurfacePatternParams(body.id, type)!;
          maxima[body.id] = Math.max(...[base, rgb(p.accentA), rgb(p.accentB)].map(maxChannel));
          break;
        }
        case SurfaceType.Pluto: {
          // 결 노이즈는 색마다 진폭이 다르다 — 모든 색에 가장 큰 밝은 쪽 진폭 (0.35) 을 걸어 위로 어림한다.
          // 어두운 지대는 진폭이 크지만 (1.85 배) 색 배율이 0.36 이라 여기 들지 않는다.
          const tinted = (t: Rgb): number =>
            maxChannel([base[0] * t[0], base[1] * t[1], base[2] * t[2]]);
          const { midLatitude, north, pale, sputnik } = PLUTO_TINTS;
          maxima[body.id] = Math.max(
            ...[midLatitude, north, pale].map((t) => tinted(t) * 1.35),
            tinted(sputnik) * 1.04,
          );
          break;
        }
        case SurfaceType.Charon:
          // 결 진폭 최대 `1 + (0.5 + 0.5) × 0.6`. 붉은 얼룩은 모든 채널이 base 보다 어둡다.
          maxima[body.id] = maxChannel(base) * 1.6;
          break;
        case SurfaceType.Plain:
          maxima[body.id] = maxChannel(base);
          break;
      }
    }
    // 공허 통과 차단 — 밝은 크레이터를 가진 가니메데는 실제로 1 을 넘는다 (표본이 상한 근처를 재고 있다).
    expect(Object.keys(maxima)).toHaveLength(getSolarSystem().bodies.length - 1);
    expect(maxima.ganymede).toBeGreaterThan(1);
    const over = Object.entries(maxima).filter(([, m]) => !(m <= SURFACE_COLOR_MAX));
    expect(over).toEqual([]);
  });
});
