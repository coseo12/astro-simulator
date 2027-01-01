/**
 * #774 · #1519 — 태양 표면 셰이더 단위 테스트 (ADR `20260703-774` · `20270102-1519`).
 *
 *   1. 색 — 밝을수록 밝은 색, 가장자리는 어둡고 붉다, 늘 금빛 계열 (R ≥ G ≥ B).
 *   2. 저장된 태양 색 (`colorHint.hex`) 이 셰이더 원판의 평균색 근처다.
 *   3. GLSL 정적 계약 — switch 없음 · 로그 깊이 · world normal · 광원 uniform 없음 · noise 텍스트 동일성.
 *   4. 흑점 · 플레어 기록기와 셰이더 계약.
 */

import { describe, expect, it } from 'vitest';
import {
  sunColorMirror,
  SUN_VERTEX_SHADER,
  SUN_FRAGMENT_SHADER,
  SUNSPOT_SIZE_EXAGGERATION,
  SUN_RAMP_EDGES,
  writeSunspotUniforms,
  SUN_ACTIVITY_CYCLES_PER_DAY,
  collectVisibleSpots,
} from './sun-shader.js';
import {
  SUNSPOT_MAX,
  SUN_AXIS_SCENE,
  createHeliographicSpots,
  generateHeliographicSunspots,
} from './sunspots.js';
import {
  SURFACE_TYPE_BY_BODY,
  luminance709,
  PLANET_FRAGMENT_SHADER,
} from './procedural-planet-shader.js';
import { CLOUD_FRAGMENT_SHADER } from './cloud-layer.js';
import { SUN_CORONA_FRAGMENT_SHADER } from './sun-corona.js';
import { SUN_PROMINENCE_FRAGMENT_SHADER } from './sun-prominences.js';
// #1428 플레어 (PR2) — 기존 import 블록은 건드리지 않고 따로 가져온다 (흑점 테스트 무수정).
import {
  FLARE_CORE_SIGMA,
  FLARE_EDGE_INNER,
  FLARE_PENUMBRA_SCALE,
  FLARE_RIBBON_OFFSET,
  sunFlareShapeMirror,
  writeSunFlareUniforms,
  writeSunspotUniformsFromSpots,
} from './sun-shader.js';
import { getSolarSystem } from '../ephemeris/solar-system-loader.js';
import { ACTIVITY_MAX_FLICKER_HZ, activityEffectiveHz } from './activity-visibility.js';
import { hexToColor3 } from './color-utils.js';
import { MAX_SUN_FLARES, createSunFlareList, generateSunFlares } from './sun-flares.js';
import { SUNSPOT_CYCLES_PER_DAY, heliographicToScene } from './sunspots.js';

describe('#1519 sun-shader — 금빛 색 띠', () => {
  const HEIGHTS = Array.from({ length: 41 }, (_, i) => -0.2 + i * 0.05);

  it('밝기 높이가 커질수록 어두워지지 않고, 양 끝은 뚜렷이 다르다', () => {
    for (const e1 of [0, 0.5, 1]) {
      const lum = HEIGHTS.map((h) => luminance709(sunColorMirror(h, e1)));
      lum.forEach((v, i) => i > 0 && expect(v).toBeGreaterThanOrEqual(lum[i - 1]! - 1e-12));
      expect(lum.at(-1)! / lum[0]!).toBeGreaterThan(2);
    }
  });

  it('가장자리는 가운데보다 어둡고 붉다 (B/R 감소)', () => {
    for (const h of [0.2, 0.36, 0.6, 0.9]) {
      const c = sunColorMirror(h, 0);
      const e = sunColorMirror(h, 1);
      expect(luminance709(e)).toBeLessThan(luminance709(c));
      expect(e[2] / e[0]).toBeLessThan(c[2] / c[0]);
    }
  });

  it('늘 금빛 계열이다 — R ≥ G ≥ B, 0~1 안', () => {
    for (const h of HEIGHTS)
      for (const e1 of [0, 0.3, 0.7, 1]) {
        const [r, g, b] = sunColorMirror(h, e1);
        expect(r).toBeGreaterThanOrEqual(g);
        expect(g).toBeGreaterThanOrEqual(b);
        expect(b).toBeGreaterThanOrEqual(0);
        expect(r).toBeLessThanOrEqual(1);
      }
  });

  it('색 띠 구간은 낮은 곳에서 높은 곳 순서다', () => {
    SUN_RAMP_EDGES.forEach(([a, b], i) => {
      expect(a).toBeLessThan(b);
      if (i > 0) expect(a).toBeGreaterThan(SUN_RAMP_EDGES[i - 1]![0]);
    });
  });

  it('저장된 태양 색은 표면의 중간 밝기 색과 가깝다 — 멀어져 점으로 바뀔 때 튀지 않게', () => {
    const sun = getSolarSystem().bodies.find((b) => b.id === 'sun')!;
    const c = hexToColor3(sun.colorHint!.hex!);
    const mid = sunColorMirror(0.38, 0.33);
    [c.r, c.g, c.b].forEach((v, i) => expect(Math.abs(v - mid[i]!)).toBeLessThan(0.1));
  });
});

describe('#774 sun-shader — GLSL 정적 계약 (ADR §DoD 7)', () => {
  it('switch 키워드 부재 — if-else only (WGSL 변환 깨짐 차단, #756 이견 수용 1)', () => {
    expect(SUN_FRAGMENT_SHADER).not.toMatch(/\bswitch\b/);
    expect(SUN_VERTEX_SHADER).not.toMatch(/\bswitch\b/);
  });

  it('log-depth — fragment 가 gl_FragDepth 를 로그 공간으로 기록 (§결정 7, ring #641 정합)', () => {
    expect(SUN_FRAGMENT_SHADER).toContain('gl_FragDepth');
    expect(SUN_FRAGMENT_SHADER).toContain('logDepthConstant');
  });

  it('log-depth — vertex 가 vFragmentDepth = 1.0 + clip.w 전달 (Babylon logDepth 공식)', () => {
    expect(SUN_VERTEX_SHADER).toContain('vFragmentDepth');
    expect(SUN_VERTEX_SHADER).toMatch(/vFragmentDepth\s*=\s*1\.0\s*\+/);
  });

  it('world normal 배선 (#782 옵션 e 규약 답습 — §결정 3)', () => {
    expect(SUN_VERTEX_SHADER).toContain('uniform mat4 world');
    expect(SUN_VERTEX_SHADER).toContain('vNormal = normalize((world * vec4(normal, 0.0)).xyz)');
    // uniform scale 전제 — normalMatrix 도입은 비균일 scale 전환 신호 (planet 계약 동형).
    expect(SUN_VERTEX_SHADER).not.toContain('uniform mat3 normalMatrix');
  });

  it('vLocalPos 는 local 유지 (표면에 붙은 무늬 — §결정 3, world 변환 금지)', () => {
    expect(SUN_VERTEX_SHADER).toContain('vLocalPos = normalize(position)');
  });

  it('viewDir 배선 — vWorldPos varying + cameraPosition auto-bind uniform (§결정 8)', () => {
    expect(SUN_VERTEX_SHADER).toContain('vWorldPos = (world * vec4(position, 1.0)).xyz');
    expect(SUN_FRAGMENT_SHADER).toContain('uniform vec3 cameraPosition');
    expect(SUN_FRAGMENT_SHADER).toContain('normalize(cameraPosition - vWorldPos)');
    expect(SUN_FRAGMENT_SHADER).toMatch(/1\.0 - clamp\(dot\(N,\s*viewDir\),\s*0\.0,\s*1\.0\)/);
  });

  it('emissive 전용 — 광원 uniform 부재 (§결정 4, planet 광원 모델의 역방향)', () => {
    // planet 셰이더의 광원 uniform 9종이 하나도 선언되지 않아야 한다 (외부광 무간섭 = 자동 무광).
    for (const lightUniform of [
      'uSunDirection',
      'sunIntensity',
      'sunDiffuse',
      'ambientIntensity',
      'ambientGround',
      'ambientSky',
      'ambientUp',
      'softTerminatorWidth',
    ]) {
      expect(SUN_FRAGMENT_SHADER).not.toContain(lightUniform);
    }
  });
});

describe('#774 sun-shader — noise 텍스트 planet 동일성', () => {
  // noise 는 여러 셰이더가 같은 텍스트를 쓴다. 한 벌만 고치면 천체마다 무늬가 조용히 달라진다.
  const NOISE_CONTRACT_LINES = [
    // hash33 (3줄 전체 — sin-free fract-mix)
    'p = fract(p * vec3(0.1031, 0.1030, 0.0973));', // hash33 시드
    'p += dot(p, p.yxz + 33.33);', // hash33 mix
    'return fract((p.xxy + p.yxx) * p.zyx);', // hash33 최종 반환
    'return hash33(p).x;', // hash13 — hash33 첫 채널 축약
    // valueNoise (trilinear smoothstep 본체)
    'vec3 i = floor(p);', // valueNoise 격자 셀 인덱스
    'vec3 f = fract(p);', // valueNoise 셀 내 좌표
    'vec3 u = f * f * (3.0 - 2.0 * f);', // valueNoise smoothstep 보간
    'mix(hash13(i + vec3(0.0, 0.0, 0.0)), hash13(i + vec3(1.0, 0.0, 0.0)), u.x),', // trilinear 하단·앞 x-보간
    'mix(hash13(i + vec3(0.0, 1.0, 0.0)), hash13(i + vec3(1.0, 1.0, 0.0)), u.x),', // trilinear 하단·뒤 x-보간
    'mix(hash13(i + vec3(0.0, 0.0, 1.0)), hash13(i + vec3(1.0, 0.0, 1.0)), u.x),', // trilinear 상단·앞 x-보간
    'mix(hash13(i + vec3(0.0, 1.0, 1.0)), hash13(i + vec3(1.0, 1.0, 1.0)), u.x),', // trilinear 상단·뒤 x-보간
  ];

  for (const line of NOISE_CONTRACT_LINES) {
    it(`핵심 식 동일 존재 — ${line.slice(0, 40)}…`, () => {
      expect(SUN_FRAGMENT_SHADER).toContain(line);
      expect(PLANET_FRAGMENT_SHADER).toContain(line);
      // #1215 — 구름 셰이더가 4번째 사본 (ADR 20260628-756 §A10.4 — 같은 계약으로 묶는다).
      expect(CLOUD_FRAGMENT_SHADER).toContain(line);
      // 코로나 · 홍염은 태양 표면과 같은 조각 (`sun-noise.ts`) 을 쓴다.
      expect(SUN_CORONA_FRAGMENT_SHADER).toContain(line);
      expect(SUN_PROMINENCE_FRAGMENT_SHADER).toContain(line);
    });
  }
});

describe('#774 sun-shader — SURFACE_TYPE_BY_BODY sun 미등록 유지 (ADR §결정 1)', () => {
  it('planet 테이블에 sun 부재 — 테이블은 "외부광 반사 표면" 전용 (procedural-planet 변경 0)', () => {
    expect(SURFACE_TYPE_BY_BODY.sun).toBeUndefined();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// #1412 — 흑점 (ADR `docs/decisions/20261025-1412-sunspots.md` §DoD D10)
// ─────────────────────────────────────────────────────────────────────────────

describe('#1412 sun-shader 흑점 — GLSL 정적 계약 (D10)', () => {
  it('uniform vec4 spots[48] + spotCount + spotVisibility + sunAxis 선언', () => {
    expect(SUNSPOT_MAX).toBe(48);
    expect(SUN_FRAGMENT_SHADER).toContain('uniform vec4 spots[48];');
    expect(SUN_FRAGMENT_SHADER).toContain('uniform float spotCount;');
    expect(SUN_FRAGMENT_SHADER).toContain('uniform float spotVisibility;');
    expect(SUN_FRAGMENT_SHADER).toContain('uniform vec3 sunAxis;');
    // jd 는 셰이더로 가지 않는다 (#782 규약 · ADR 774 재검토 조건 3).
    expect(SUN_FRAGMENT_SHADER).not.toMatch(/uniform\s+float\s+\w*(jd|julian|time)\w*\s*;/i);
  });

  it('루프 상수 상한 48 + spotCount 조기 탈출 (if-else 만, switch 없음)', () => {
    expect(SUN_FRAGMENT_SHADER).toContain('for (int i = 0; i < 48; i += 4) {');
    expect(SUN_FRAGMENT_SHADER).toContain('if (float(i) >= spotCount) break;');
    expect(SUN_FRAGMENT_SHADER).not.toMatch(/\bswitch\b/);
  });

  it('감쇠 가시도가 반영 · 본영 · 활동 영역 모두에 곱해진다 (가시도 0 = 흑점 없음)', () => {
    for (const name of ['penMask', 'umbMask'])
      expect(SUN_FRAGMENT_SHADER).toContain(`${name} *= spotVisibility;`);
    // #1519 — 활동 영역은 넓어서 따로, 더 느린 재생에서 먼저 꺼진다.
    expect(SUN_FRAGMENT_SHADER).toContain('actv *= activityVisibility;');
  });

  it('흑점 윤곽은 자전축에 고정한 접선 좌표로 흔든다 — 흑점이 돌아도 윤곽이 들끓지 않는다', () => {
    expect(SUN_FRAGMENT_SHADER).toContain('vec3 t = normalize(cross(sunAxis, c));');
    expect(SUN_FRAGMENT_SHADER).toContain('vec3 b = cross(c, t);');
    expect(SUN_FRAGMENT_SHADER).toContain('float seed = dot(c, sunAxis)');
    expect(SUN_FRAGMENT_SHADER).toMatch(
      /float d = length\(dv\) \* \(1\.0 \+ 0\.5 \* \(valueNoise\(vec3\(q\.xy/,
    );
  });
});

describe('#1412 sun-shader 흑점 — 기록기 writeSunspotUniforms (결정 1 · 2)', () => {
  it('vec4 배열 — xyz 단위벡터 · w = 표시 배율 × 물리 각반경 · 개수 뒤 0', () => {
    const jd = 2456748.5;
    const spots = createHeliographicSpots();
    const n = generateHeliographicSunspots(jd, spots);
    const buf = new Array<number>(4 * SUNSPOT_MAX).fill(7);
    expect(writeSunspotUniforms(jd, buf)).toBe(n);
    for (let i = 0; i < n; i++) {
      const v = buf.slice(4 * i, 4 * i + 3);
      expect(Math.hypot(v[0]!, v[1]!, v[2]!)).toBeCloseTo(1, 12);
      // 장면 자전축과의 내적 = sin 위도.
      const sinLat =
        v[0]! * SUN_AXIS_SCENE[0] + v[1]! * SUN_AXIS_SCENE[1] + v[2]! * SUN_AXIS_SCENE[2];
      expect(sinLat).toBeCloseTo(Math.sin((spots.latDeg[i]! * Math.PI) / 180), 12);
      expect(buf[4 * i + 3]).toBeCloseTo(SUNSPOT_SIZE_EXAGGERATION * spots.radiusRad[i]!, 15);
    }
    for (let k = 4 * n; k < 4 * SUNSPOT_MAX; k++) expect(buf[k]).toBe(0);
  });

  it('범위 밖 jd → 0 개 · 배열 전부 0', () => {
    const buf = new Array<number>(4 * SUNSPOT_MAX).fill(3);
    expect(writeSunspotUniforms(Number.NaN, buf)).toBe(0);
    expect(buf.every((v) => v === 0)).toBe(true);
  });
});

describe('#1519 sun-shader — 활동 영역 감쇠 · 보이는 흑점 고르기', () => {
  it('활동 영역은 1초에 5일까지 보이고 1초에 1달이면 꺼진다 (흑점은 둘 다 보인다)', () => {
    const hz = (daysPerSec: number, c: number) => activityEffectiveHz(daysPerSec, 1, c);
    expect(hz(5, SUN_ACTIVITY_CYCLES_PER_DAY)).toBeLessThan(ACTIVITY_MAX_FLICKER_HZ);
    expect(hz(30, SUN_ACTIVITY_CYCLES_PER_DAY)).toBeGreaterThan(ACTIVITY_MAX_FLICKER_HZ);
    expect(hz(30, SUNSPOT_CYCLES_PER_DAY)).toBeLessThan(ACTIVITY_MAX_FLICKER_HZ);
  });

  // 단위 구 위에 고르게 뿌린 점 (황금각 나선).
  const sphere = (n: number) =>
    Array.from({ length: n }, (_, k) => {
      const y = 1 - (2 * (k + 0.5)) / n;
      const r = Math.sqrt(1 - y * y);
      const a = k * Math.PI * (3 - Math.sqrt(5));
      return { x: r * Math.cos(a), y, z: r * Math.sin(a) };
    });
  const dot = (
    a: { x: number; y: number; z: number },
    b: { x: number; y: number; z: number },
  ): number => a.x * b.x + a.y * b.y + a.z * b.z;

  it('보이는 표면에 닿는 흑점은 하나도 버리지 않고, 뒷면 흑점은 버린다', () => {
    const spots = new Array<number>(4 * SUNSPOT_MAX).fill(0);
    const count = writeSunspotUniforms(2468500.5, spots);
    expect(count).toBeGreaterThan(20);
    const points = sphere(4000);
    const out = new Array<number>(4 * SUNSPOT_MAX).fill(0);
    let dropped = 0;
    for (const view of sphere(60))
      for (const radiusOverDistance of [1 / 1.05, 1 / 1.3, 1 / 3, 1 / 50]) {
        const n = collectVisibleSpots(spots, count, view, radiusOverDistance, out);
        dropped += count - n;
        const kept = new Set<string>();
        for (let i = 0; i < n; i++) kept.add(out.slice(4 * i, 4 * i + 4).join());
        const visible = points.filter((q) => dot(q, view) >= radiusOverDistance);
        for (let i = 0; i < count; i++) {
          const s = spots.slice(4 * i, 4 * i + 4);
          if (kept.has(s.join())) continue;
          // 셰이더가 이 흑점을 건너뛰는 거리와 같은 식 (활동 영역 꼬리 0.02 에서 자름).
          const reach = (3.2 * s[3]! + 0.05) * Math.sqrt(-Math.log(0.02));
          const c = { x: s[0]!, y: s[1]!, z: s[2]! };
          expect(visible.some((q) => 2 - 2 * dot(q, c) <= reach * reach)).toBe(false);
        }
      }
    expect(dropped / (60 * 4 * count)).toBeGreaterThan(0.25);
  });

  it('개수 뒤의 칸은 모두 비운다 — 셰이더가 네 개씩 읽는다', () => {
    expect(SUNSPOT_MAX % 4).toBe(0);
    const spots = new Array<number>(4 * SUNSPOT_MAX).fill(0);
    const count = writeSunspotUniforms(2468500.5, spots);
    const out = new Array<number>(4 * SUNSPOT_MAX).fill(1);
    const n = collectVisibleSpots(spots, count, { x: 1, y: 0, z: 0 }, 1 / 3, out);
    expect(out.slice(4 * n).every((v) => v === 0)).toBe(true);
  });

  it('카메라가 태양 안이면 거르지 않는다', () => {
    const spots = new Array<number>(4 * SUNSPOT_MAX).fill(0);
    const count = writeSunspotUniforms(2468500.5, spots);
    const out = new Array<number>(4 * SUNSPOT_MAX).fill(0);
    expect(collectVisibleSpots(spots, count, { x: 1, y: 0, z: 0 }, 1.2, out)).toBe(count);
  });
});

describe('#1428 sun-shader 플레어 — GLSL 정적 계약 (ADR 20261107-1428 결정 4 · 합의 7 · D9)', () => {
  it('uniform vec4 flares[MAX_SUN_FLARES] · flareParams[MAX_SUN_FLARES] · flareCount · flareVisibility 선언', () => {
    expect(MAX_SUN_FLARES).toBe(4);
    expect(SUN_FRAGMENT_SHADER).toContain(`uniform vec4 flares[${MAX_SUN_FLARES}];`);
    expect(SUN_FRAGMENT_SHADER).toContain(`uniform vec4 flareParams[${MAX_SUN_FLARES}];`);
    expect(SUN_FRAGMENT_SHADER).toContain('uniform float flareCount;');
    expect(SUN_FRAGMENT_SHADER).toContain('uniform float flareVisibility;');
    // 시간 · jd uniform 은 여전히 없다 (#782 규약 · 결정 3).
    expect(SUN_FRAGMENT_SHADER).not.toMatch(/uniform\s+float\s+\w*(jd|julian|time)\w*\s*;/i);
  });

  it('상수 상한 루프 + flareCount 조기 탈출 (흑점 루프와 같은 형태) · switch 없음', () => {
    expect(SUN_FRAGMENT_SHADER).toContain(`for (int i = 0; i < ${MAX_SUN_FLARES}; i++) {`);
    expect(SUN_FRAGMENT_SHADER).toContain('if (float(i) >= flareCount) break;');
    expect(SUN_FRAGMENT_SHADER).not.toMatch(/\bswitch\b/);
  });

  it('리본 기저는 흑점과 같은 자전축 기저 (sunAxis 재사용)', () => {
    expect(SUN_FRAGMENT_SHADER).toContain('vec3 ft = normalize(cross(sunAxis, fc));');
    expect(SUN_FRAGMENT_SHADER).toContain('vec3 fb = cross(fc, ft);');
  });

  it('합성은 흑점 · 가장자리 색 뒤 백색 혼합 · clamp 앞 — mix(col, vec3(1.0), fl × 가시도)', () => {
    const base = SUN_FRAGMENT_SHADER.indexOf('umbMask);');
    const flareMix = SUN_FRAGMENT_SHADER.indexOf(
      'col = mix(col, vec3(1.0), fl * flareVisibility);',
    );
    const clampAt = SUN_FRAGMENT_SHADER.indexOf('col = clamp(col, 0.0, 1.0);');
    expect(base).toBeGreaterThan(-1);
    expect(flareMix).toBeGreaterThan(base);
    expect(clampAt).toBeGreaterThan(flareMix);
    // fl 의 시작값 0 — flareCount = 0 이면 루프가 fl 을 건드리지 않아 mix(col, 1, 0) = col (D5).
    expect(SUN_FRAGMENT_SHADER).toContain('float fl = 0.0;');
  });
});

describe('#1428 sun-shader 플레어 — 모양 미러', () => {
  it('중심 = 1 (핵) · 반경 밖 = 0 · 리본 중심선이 핵 바깥에서 밝다 · 동서 대칭', () => {
    expect(sunFlareShapeMirror(0, 0)).toBe(1);
    expect(sunFlareShapeMirror(1, 0)).toBe(0);
    expect(sunFlareShapeMirror(0, -1.2)).toBe(0);
    const ribbon = sunFlareShapeMirror(FLARE_RIBBON_OFFSET, 0);
    const between = sunFlareShapeMirror(FLARE_RIBBON_OFFSET + 3 * FLARE_CORE_SIGMA, 0);
    expect(ribbon).toBeGreaterThan(0.9);
    expect(between).toBeLessThan(ribbon);
    for (const [x, y] of [
      [0.2, 0.1],
      [0.5, -0.3],
      [0.3, 0.6],
    ] as const) {
      expect(sunFlareShapeMirror(-x, y)).toBe(sunFlareShapeMirror(x, y));
    }
    // 경계 페더 — 0.75 R 안쪽은 페더 없음, 1 R 에서 0 으로.
    expect(FLARE_EDGE_INNER).toBe(0.75);
    expect(sunFlareShapeMirror(0, 0.999)).toBeLessThan(1e-3);
  });
});

describe('#1428 sun-shader 흑점 · 플레어 기록기 — 흑점 목록 공유 (합의 4)', () => {
  /**
   * PR2 이전 (develop `cc1643fe`) 의 `writeSunspotUniforms` 본문을 그대로 옮긴 오라클. 새 `writeSunspotUniforms` 는
   * `writeSunspotUniformsFromSpots` 를 감싼 래퍼라 둘끼리 비교하면 정의상 같다 (자기 참조) — 옛 본문과 대조한다.
   */
  function legacySunspotUniformsOracle(jd: number, out: number[]): number {
    const spots = createHeliographicSpots();
    const n = generateHeliographicSunspots(jd, spots);
    for (let i = 0; i < n; i++) {
      heliographicToScene(spots.latDeg[i]!, spots.lonDeg[i]!, out, 4 * i);
      out[4 * i + 3] = SUNSPOT_SIZE_EXAGGERATION * spots.radiusRad[i]!;
    }
    for (let k = 4 * n; k < 4 * SUNSPOT_MAX; k++) out[k] = 0;
    return n;
  }

  it('흑점 기록 — 래퍼 · 공유 목록 경로 둘 다 PR2 이전 본문 (오라클) 과 비트 동일', () => {
    const spots = createHeliographicSpots();
    let nonEmpty = 0;
    for (let jd = 2_415_020.5; jd < 2_488_070.5; jd += 731.3) {
      const want = new Array<number>(4 * SUNSPOT_MAX).fill(9);
      const viaWrapper = new Array<number>(4 * SUNSPOT_MAX).fill(9);
      const viaShared = new Array<number>(4 * SUNSPOT_MAX).fill(9);
      const n = legacySunspotUniformsOracle(jd, want);
      if (n > 0) nonEmpty++;
      expect(writeSunspotUniforms(jd, viaWrapper)).toBe(n);
      const spotCount = generateHeliographicSunspots(jd, spots);
      expect(writeSunspotUniformsFromSpots(spots, spotCount, viaShared)).toBe(n);
      for (let k = 0; k < want.length; k++) {
        expect(Object.is(viaWrapper[k], want[k])).toBe(true);
        expect(Object.is(viaShared[k], want[k])).toBe(true);
      }
    }
    expect(nonEmpty, '전제: 흑점이 있는 표본').toBeGreaterThan(0);
  });

  it('writeSunFlareUniforms — xyz 장면 단위벡터 · w = 군 반영 반경 (배율 × 최대 성분 각반경) · params.x = 세기 · 개수 뒤 0', () => {
    const jd = 2_456_749.14;
    const spots = createHeliographicSpots();
    const spotCount = generateHeliographicSunspots(jd, spots);
    const list = createSunFlareList();
    const n = generateSunFlares(jd, spots, spotCount, list);
    expect(n).toBe(2);
    const flares = new Array<number>(4 * MAX_SUN_FLARES).fill(7);
    const params = new Array<number>(4 * MAX_SUN_FLARES).fill(7);
    expect(writeSunFlareUniforms(jd, spots, spotCount, flares, params)).toBe(n);
    expect(FLARE_PENUMBRA_SCALE).toBe(1);
    for (let i = 0; i < n; i++) {
      const v = flares.slice(4 * i, 4 * i + 3);
      expect(Math.hypot(v[0]!, v[1]!, v[2]!)).toBeCloseTo(1, 12);
      const sinLat =
        v[0]! * SUN_AXIS_SCENE[0] + v[1]! * SUN_AXIS_SCENE[1] + v[2]! * SUN_AXIS_SCENE[2];
      expect(sinLat).toBeCloseTo(Math.sin((list.latDeg[i]! * Math.PI) / 180), 12);
      // 흑점 셰이더의 반영 반경 w (= 표시 배율 × 물리 각반경) 와 같은 식 — 사용자 D1 「반영까지 덮게」 (ADR Amendment 1).
      expect(list.radiusRad[i]).toBeGreaterThan(0);
      expect(flares[4 * i + 3]).toBe(
        FLARE_PENUMBRA_SCALE * SUNSPOT_SIZE_EXAGGERATION * list.radiusRad[i]!,
      );
      expect(params[4 * i]).toBe(list.strength[i]);
      expect(params.slice(4 * i + 1, 4 * i + 4)).toEqual([0, 0, 0]);
    }
    for (let k = 4 * n; k < 4 * MAX_SUN_FLARES; k++) {
      expect(flares[k]).toBe(0);
      expect(params[k]).toBe(0);
    }
  });

  it('범위 밖 jd → 0 개 · 배열 전부 0', () => {
    const spots = createHeliographicSpots();
    const spotCount = generateHeliographicSunspots(2_456_749.14, spots);
    const flares = new Array<number>(4 * MAX_SUN_FLARES).fill(3);
    const params = new Array<number>(4 * MAX_SUN_FLARES).fill(3);
    expect(writeSunFlareUniforms(Number.NaN, spots, spotCount, flares, params)).toBe(0);
    expect(flares.every((v) => v === 0)).toBe(true);
    expect(params.every((v) => v === 0)).toBe(true);
  });
});
