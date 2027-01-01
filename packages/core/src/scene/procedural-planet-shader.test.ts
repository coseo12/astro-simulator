/**
 * #756 — 절차적 행성 표면 셰이더 단위 테스트.
 *
 * 검증 축 (ADR `docs/decisions/20260628-756-procedural-planet-surface.md` §Concrete Prediction
 * 단위 테스트 + §교차검증 수용):
 *   1. surfaceType enum ↔ uniform int 매핑 SSoT drift 가드 (ring-shader MAX_ARCS parity #728 패턴).
 *   2. SURFACE_TYPE_BY_BODY 테이블 — 등록 집합 정확 단언 (#756 · #1274 · #1419) / 미등록 자동 단색 (무회귀).
 *   3. GLSL 분기 = if-else만 (switch-case 금지 — WGSL 변환 깨짐, cross-validate 이견 수용 1).
 *   4. GLSL↔JS 미러 결정성 (동일 입력 동일 출력).
 *   5. 보라/마젠타 부재 (디자인 루브릭 Originality — starfield starColorMirror 패턴).
 *   6. 변조 강도 상수 SSoT drift 가드.
 *   7. log-depth gl_FragDepth 기록 (§핵심 위험 1 — ring-shader #641 정합).
 */

import { describe, expect, it } from 'vitest';
import { getSolarSystem } from '../ephemeris/solar-system-loader.js';
import { BODY_TONE_GLSL } from './body-tone.js';
import {
  BAND_SURFACE_TYPES,
  PATTERN_SURFACE_TYPES,
  SurfaceType,
  SURFACE_TYPE_BY_BODY,
  SURFACE_BAND_PARAMS_BY_BODY,
  resolveSurfaceBandParams,
  resolveSurfaceType,
  ROCKY_CONTRAST,
  DESERT_DETAIL,
  DESERT_RUST_TINT,
  GAS_BAND_AMPLITUDE,
  GAS_BAND_COUNT,
  GAS_TURBULENCE,
  CRATER_DEPTH,
  CRATER_DENSITY,
  SOFT_TERMINATOR_WIDTH,
  LAND_COLOR_RGB,
  LAND_THRESHOLD_LO,
  LAND_THRESHOLD_HI,
  BIOME_TROPICAL_RGB,
  BIOME_TUNDRA_RGB,
  ICE_COLOR_RGB,
  BIOME_TEMPERATE_LO,
  BIOME_TEMPERATE_HI,
  BIOME_TUNDRA_LO,
  BIOME_TUNDRA_HI,
  ICE_LAT_LO,
  ICE_LAT_HI,
  BIOME_LAT_JITTER,
  SURFACE_MASK_BY_BODY,
  MASK_WARP_AMP,
  SURFACE_MASK_MIN_DISK_PX,
  DEEP_OCEAN_FACTOR,
  OCEAN_DEPTH_EDGE_HI,
  OCEAN_DEPTH_RANGE,
  OCEAN_DEPTH_MIN_GAP,
  RIM_COLOR_RGB,
  RIM_STRENGTH,
  RIM_FALLOFF,
  RIM_NDL_LO,
  RIM_NDL_HI,
  fbmMirror,
  oceanDepthMirror,
  surfaceColorMirror,
  lightingShadeMirror,
  luminance709,
  PLANET_VERTEX_SHADER,
  PLANET_FRAGMENT_SHADER,
} from './procedural-planet-shader.js';

/** 구면 골든앵글 샘플 (결정적) — 위도/경도 고른 커버리지 (#783 밴드 테스트 공용). */
function spherePoints(n: number): Array<[number, number, number]> {
  const pts: Array<[number, number, number]> = [];
  const ga = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n;
    const r = Math.sqrt(Math.max(1 - y * y, 0));
    const th = ga * i;
    pts.push([r * Math.cos(th), y, r * Math.sin(th)]);
  }
  return pts;
}

/** #783 검증용 — GLSL 과 동일 smoothstep (테스트 로컬 미러). */
function smoothstepMirror(e0: number, e1: number, x: number): number {
  const t = Math.min(Math.max((x - e0) / Math.max(e1 - e0, 1e-6), 0), 1);
  return t * t * (3 - 2 * t);
}

describe('#756 procedural-planet — surfaceType enum ↔ uniform int 매핑 SSoT (ADR §교차검증 이견 수용 2)', () => {
  // #719 교훈 + cross-validate 이견 수용 2 — JS enum 정수가 곧 GLSL `uniform int surfaceType` 값.
  // drift 시 셰이더 분기가 엉뚱한 표면을 그린다 (조용한 회귀). enum 값 고정 + GLSL 분기 정수 정합.

  it('enum 정수 값 고정 (rocky=0 / desert=1 / gas-bands=2 / cratered=3 / ice-giant=4 / volcanic=5 / icy=6 / plain=7)', () => {
    expect(SurfaceType.Rocky).toBe(0);
    expect(SurfaceType.Desert).toBe(1);
    expect(SurfaceType.GasBands).toBe(2);
    expect(SurfaceType.Cratered).toBe(3);
    // Amendment 12 (#1274) §A12.5 — 별도 enum 값 + 별도 GLSL 분기.
    expect(SurfaceType.IceGiant).toBe(4);
    // #1419 §5-2 — 신규 2 타입 (타입 수 7).
    expect(SurfaceType.Volcanic).toBe(5);
    expect(SurfaceType.Icy).toBe(6);
    // #1445 결정 6 — 단색형 (GLSL 분기 없음).
    expect(SurfaceType.Plain).toBe(7);
    // #1512 — 명왕성 · 카론 (`pluto-surface.ts`).
    expect(SurfaceType.Pluto).toBe(8);
    expect(SurfaceType.Charon).toBe(9);
  });

  it('GLSL fragment 분기 정수가 enum 값과 정합 (uSurfaceType == 0~6 모두 존재)', () => {
    // enum 값마다 대응하는 GLSL if 분기가 있어야 한다 (한쪽만 추가/삭제 시 drift).
    expect(PLANET_FRAGMENT_SHADER).toMatch(/uSurfaceType\s*==\s*0/);
    expect(PLANET_FRAGMENT_SHADER).toMatch(/uSurfaceType\s*==\s*1/);
    expect(PLANET_FRAGMENT_SHADER).toMatch(/uSurfaceType\s*==\s*2/);
    expect(PLANET_FRAGMENT_SHADER).toMatch(/uSurfaceType\s*==\s*3/);
    expect(PLANET_FRAGMENT_SHADER).toMatch(/uSurfaceType\s*==\s*4/);
    expect(PLANET_FRAGMENT_SHADER).toMatch(/uSurfaceType\s*==\s*5/);
    expect(PLANET_FRAGMENT_SHADER).toMatch(/uSurfaceType\s*==\s*6/);
  });

  it('Plain 을 뺀 enum 멤버 집합 = GLSL 분기 정수 집합 (추가 시 양쪽 동기화 강제)', () => {
    // enum 멤버 (숫자 키만). Plain (#1445) 은 분기 없이 `col = baseColor` 를 그대로 쓰므로 뺀다 — GLSL 에
    // `uSurfaceType == 7` 이 생기면 아래 집합 비교가 FAIL 한다.
    const enumValues = Object.values(SurfaceType).filter(
      (v): v is number => typeof v === 'number' && v !== SurfaceType.Plain,
    );
    // GLSL `uSurfaceType ==` 분기가 참조하는 **정수 집합**.
    //
    // ⚠️ #1119 이전에는 등장 **횟수**를 셌으나, Amendment 4 가 rocky 전용 fbm 을 마스크 샘플
    // 위로 끌어올리면서 `uSurfaceType == 0` 이 정당하게 2회 등장한다 (dispatch 분기 + fbm 가드).
    // 횟수 술어는 그 정당한 반복을 회귀로 오판하므로 **집합 술어**로 교체했다 — 가드의 원래 의도
    // (enum 을 늘렸는데 GLSL 분기를 안 늘림 / 그 반대) 는 집합 비교로 그대로 잡힌다.
    const glslValues = new Set(
      (PLANET_FRAGMENT_SHADER.match(/uSurfaceType\s*==\s*\d/g) ?? []).map((m) =>
        Number(m.replace(/\D/g, '')),
      ),
    );
    // #1274 — 종전 `enumValues.length).toBe(4)` (계수 단언) 를 제거했다. 판정은 아래 **집합 동일**이
    // 하고 (§A12.9 — 계약 변경), 남는 것은 양쪽이 비어 「빈 집합 == 빈 집합」 으로 통과하는 경로의 차단뿐이다.
    expect(enumValues.length).toBeGreaterThan(0);
    expect([...glslValues].sort((a, b) => a - b)).toEqual(enumValues.slice().sort((a, b) => a - b));
  });
});

describe('#756 procedural-planet — SURFACE_TYPE_BY_BODY 테이블 (ADR §결정 2)', () => {
  // #1274 D3 (§A12.9) — 종전 「대표 4개만 등록」 (개별 toBe) + 「정확히 4개」 (toHaveLength(4)) 를
  // **정확한 집합 단언** 하나로 교체했다 (계약 변경 — uranus · neptune 등록). 계수만 세면 키 교체를
  // 못 잡고, 개별 toBe 만으로는 추가 등록을 못 잡는다 — toEqual 은 둘 다 잡는다.
  it('등록 집합 정확 단언 (#756 4 body + #1274 IceGiant 2 body + #1419 6 body)', () => {
    expect(SURFACE_TYPE_BY_BODY).toEqual({
      earth: SurfaceType.Rocky,
      mars: SurfaceType.Desert,
      jupiter: SurfaceType.GasBands,
      moon: SurfaceType.Cratered,
      uranus: SurfaceType.IceGiant,
      neptune: SurfaceType.IceGiant,
      // #1419 ADR `20261030-1419` §5-1.
      mercury: SurfaceType.Cratered,
      callisto: SurfaceType.Cratered,
      ganymede: SurfaceType.Cratered,
      io: SurfaceType.Volcanic,
      europa: SurfaceType.Icy,
      saturn: SurfaceType.IceGiant,
      // #1512 — 경위도로 놓은 고유 지형.
      pluto: SurfaceType.Pluto,
      charon: SurfaceType.Charon,
    });
  });

  it('등록 키 ⊂ solar-system.json body id (#1274 §A12.9 — 키 오타는 그 body 를 조용히 미등록으로 만든다)', () => {
    const ids = new Set(getSolarSystem().bodies.map((b) => b.id));
    expect(ids.size).toBeGreaterThan(0);
    const unknown = Object.keys(SURFACE_TYPE_BY_BODY).filter((k) => !ids.has(k));
    expect(unknown).toEqual([]);
  });

  it('비-범위 body 는 미등록 → undefined (무늬 없는 단색)', () => {
    // 비-범위 body 는 테이블 부재로 자동 단색 (명시적 opt-in — #1445 이후 `Plain` 타입). #1419 이후 saturn · io 는 등록됐다 —
    // venus · titan (가시광 무늬 없음) · pluto (고유 지형) · triton (단색 대조군) 은 제외 (ADR §4 Q1).
    expect(SURFACE_TYPE_BY_BODY.venus).toBeUndefined();
    expect(SURFACE_TYPE_BY_BODY.titan).toBeUndefined();
    expect(SURFACE_TYPE_BY_BODY.triton).toBeUndefined();
    expect(SURFACE_TYPE_BY_BODY.sun).toBeUndefined();
  });

  it('resolveSurfaceType — 등록 body 는 테이블 값 · 미등록 body 는 Plain · 항성만 null (#1445 결정 6)', () => {
    const { bodies } = getSolarSystem();
    const plain = bodies.filter((b) => resolveSurfaceType(b) === SurfaceType.Plain);
    expect(plain.length).toBeGreaterThan(0);
    for (const b of bodies) {
      const expected = b.kind === 'star' ? null : (SURFACE_TYPE_BY_BODY[b.id] ?? SurfaceType.Plain);
      expect(resolveSurfaceType(b), b.id).toBe(expected);
    }
    expect(bodies.filter((b) => resolveSurfaceType(b) === null).map((b) => b.id)).toEqual(['sun']);
  });
});

describe('#756 procedural-planet — GLSL 분기 = if-else만 (cross-validate 이견 수용 1)', () => {
  // agy 지적 — Babylon GLSL→WGSL 변환기가 switch-case 에서 컴파일 에러/최적화 깨짐. ring/starfield
  // 모두 if 만 사용 (기존 선례 정합). switch 키워드가 셰이더에 등장하면 즉시 fail.

  it('fragment shader 에 switch 키워드 부재', () => {
    expect(PLANET_FRAGMENT_SHADER).not.toMatch(/\bswitch\b/);
  });

  it('vertex shader 에 switch 키워드 부재', () => {
    expect(PLANET_VERTEX_SHADER).not.toMatch(/\bswitch\b/);
  });

  it('fragment shader 가 if / else if 로 분기 (보수적 분기 박제)', () => {
    expect(PLANET_FRAGMENT_SHADER).toMatch(/if\s*\(\s*uSurfaceType/);
    expect(PLANET_FRAGMENT_SHADER).toContain('else if');
  });
});

describe('#756 procedural-planet — log-depth gl_FragDepth (§핵심 위험 1, ring-shader #641 정합)', () => {
  // 커스텀 ShaderMaterial 이 본체 StandardMaterial(useLogarithmicDepth)과 같은 depth 공간을
  // 기록해야 가림(occlusion)이 정상. 누락 시 표면이 항상 다른 body 위로 그려진다.

  it('fragment shader 가 gl_FragDepth 를 로그 공간으로 기록', () => {
    expect(PLANET_FRAGMENT_SHADER).toContain('gl_FragDepth');
    expect(PLANET_FRAGMENT_SHADER).toContain('logDepthConstant');
  });

  it('vertex shader 가 vFragmentDepth = 1.0 + clip.w 전달 (Babylon logDepth 공식)', () => {
    expect(PLANET_VERTEX_SHADER).toContain('vFragmentDepth');
    expect(PLANET_VERTEX_SHADER).toMatch(/vFragmentDepth\s*=\s*1\.0\s*\+/);
  });
});

describe('#756 procedural-planet — GLSL↔JS 미러 결정성 (#719 SSoT 가드)', () => {
  it('fbmMirror: 동일 입력 동일 출력 (결정성)', () => {
    const a = fbmMirror(1.23, 4.56, 7.89);
    const b = fbmMirror(1.23, 4.56, 7.89);
    expect(a).toBe(b);
  });

  it('fbmMirror: 출력 [0,1] 범위 (value noise 가중합)', () => {
    for (let i = 0; i < 50; i++) {
      const v = fbmMirror(i * 0.37, i * 1.13, i * 0.71);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });

  it('surfaceColorMirror: 동일 입력 동일 출력 (결정성)', () => {
    const base: [number, number, number] = [0.2, 0.5, 0.8];
    const p: [number, number, number] = [0.3, 0.6, 0.74];
    expect(surfaceColorMirror(base, SurfaceType.Rocky, p)).toEqual(
      surfaceColorMirror(base, SurfaceType.Rocky, p),
    );
  });
});

describe('#756 procedural-planet — 보라/마젠타 부재 (디자인 루브릭 Originality, ADR §고유 발견 3)', () => {
  // starfield starColorMirror 패턴 — 변조 후 출력 RGB 가 기괴 색역 (R+B 동시 우세 & G 결핍) 미진입.
  // 실측 자연색 baseColor 위 단조 변조이므로 구조적 보장 — 4 타입 × 다수 표면점으로 전수 확인.

  // 실측 자연색 base (지구 청록 / 화성 적갈 / 목성 담갈 / 달 회색 근사).
  // #1274 — 밴드 타입은 미러에 파라미터를 넘겨야 한다. body 의 런타임 바인딩과 같은 값을 쓰도록
  // `resolveSurfaceBandParams(bodyId, type)` 로 해석한다 (비-밴드 타입은 0 — 미러가 읽지 않는다).
  const BASES: Array<[string, SurfaceType, [number, number, number]]> = [
    ['earth/rocky', SurfaceType.Rocky, [0.23, 0.45, 0.6]],
    ['mars/desert', SurfaceType.Desert, [0.7, 0.4, 0.28]],
    ['jupiter/gas-bands', SurfaceType.GasBands, [0.78, 0.68, 0.55]],
    ['moon/cratered', SurfaceType.Cratered, [0.55, 0.55, 0.52]],
    // #1274 — IceGiant (colorHint #B5E3EC / #3F6DA8 근사).
    ['uranus/ice-giant', SurfaceType.IceGiant, [0.71, 0.89, 0.925]],
    ['neptune/ice-giant', SurfaceType.IceGiant, [0.247, 0.427, 0.659]],
  ];

  for (const [label, type, base] of BASES) {
    // 수집 단계가 아니라 각 it 안에서 해석한다 — 테이블 결함이 파일 전체 수집 실패로 번지지 않게.
    const bandsFor = () => resolveSurfaceBandParams(label.slice(0, label.indexOf('/')), type);
    it(`${label}: 다수 표면점에서 보라/마젠타 부재 (G ≥ min(R,B) 위배 없음)`, () => {
      const bands = bandsFor();
      let violations = 0;
      for (let i = 0; i < 200; i++) {
        // 구면 표면점 샘플 (정규화).
        const t = i * 0.0314;
        const x = Math.sin(t * 1.7) * Math.cos(t);
        const y = Math.cos(t * 0.9);
        const z = Math.sin(t * 0.5) * Math.sin(t);
        const len = Math.hypot(x, y, z) || 1;
        const p: [number, number, number] = [x / len, y / len, z / len];
        const [r, g, b] = surfaceColorMirror(base, type, p, undefined, bands);
        // 보라/마젠타 = R 과 B 가 동시에 우세하면서 G 가 결핍 (G < min(R,B)).
        if (g < Math.min(r, b) - 1e-6) violations++;
      }
      expect(violations).toBe(0);
    });

    it(`${label}: 변조 후 모든 채널 [0,1] 범위 내 (clamp 보장)`, () => {
      const bands = bandsFor();
      for (let i = 0; i < 100; i++) {
        const t = i * 0.0628;
        const p: [number, number, number] = [Math.sin(t), Math.cos(t * 1.3), Math.sin(t * 0.7)];
        const len = Math.hypot(...p) || 1;
        const np: [number, number, number] = [p[0] / len, p[1] / len, p[2] / len];
        for (const c of surfaceColorMirror(base, type, np, undefined, bands)) {
          expect(c).toBeGreaterThanOrEqual(0);
          expect(c).toBeLessThanOrEqual(1);
        }
      }
    });
  }

  it('변조는 base 색을 의미 있게 바꾼다 (단색 대비 디테일 존재 — 0 변조 아님)', () => {
    // 표면 디테일이 실제로 존재해야 한다 (변조 진폭 0 이면 단색과 동일 = feature 무의미).
    const base: [number, number, number] = [0.5, 0.5, 0.5];
    const samples: number[] = [];
    for (let i = 0; i < 50; i++) {
      const t = i * 0.13;
      const p: [number, number, number] = [Math.sin(t), Math.cos(t), Math.sin(t * 0.5)];
      const len = Math.hypot(...p) || 1;
      const np: [number, number, number] = [p[0] / len, p[1] / len, p[2] / len];
      samples.push(surfaceColorMirror(base, SurfaceType.Rocky, np)[0]);
    }
    // 분산이 0 이 아니어야 (변조 존재). max-min 으로 간이 확인.
    const spread = Math.max(...samples) - Math.min(...samples);
    expect(spread).toBeGreaterThan(0.01);
  });
});

describe('#756 procedural-planet — 변조 강도 미학 상수 SSoT (#69 drift 가드)', () => {
  it('변조 강도 상수 박제값 (measurement-first — drift 시 시각 회귀)', () => {
    expect(ROCKY_CONTRAST).toBe(0.35);
    expect(DESERT_DETAIL).toBe(0.3);
    expect(DESERT_RUST_TINT).toBe(0.18);
    expect(GAS_BAND_AMPLITUDE).toBe(0.28);
    expect(GAS_BAND_COUNT).toBe(9);
    expect(GAS_TURBULENCE).toBe(0.12);
    expect(CRATER_DEPTH).toBe(0.4);
    expect(CRATER_DENSITY).toBe(14);
  });

  it('변조 진폭은 base 색을 묻지 않는 합리 범위 (< 0.5 — base 보존)', () => {
    // 변조가 1.0 이상이면 base 색이 완전히 묻힘. 디테일 ↔ base 보존 균형 (Visual Fidelity).
    expect(ROCKY_CONTRAST).toBeGreaterThan(0);
    expect(ROCKY_CONTRAST).toBeLessThan(0.5);
    expect(DESERT_DETAIL).toBeLessThan(0.5);
    expect(GAS_BAND_AMPLITUDE).toBeLessThan(0.5);
    expect(CRATER_DEPTH).toBeLessThan(0.6);
  });

  it('GLSL fragment 에 변조 강도 uniform 선언 존재 (미러와 동기)', () => {
    expect(PLANET_FRAGMENT_SHADER).toContain('uniform float rockyContrast');
    expect(PLANET_FRAGMENT_SHADER).toContain('uniform float desertDetail');
    expect(PLANET_FRAGMENT_SHADER).toContain('uniform float gasBandAmplitude');
    expect(PLANET_FRAGMENT_SHADER).toContain('uniform float craterDepth');
  });
});

describe('#756 procedural-planet — baseColor 데이터 SSoT (ADR §결정 5)', () => {
  it('fragment shader 가 baseColor uniform 을 변조 기준으로 사용 (read-only)', () => {
    expect(PLANET_FRAGMENT_SHADER).toContain('uniform vec3 baseColor');
    expect(PLANET_FRAGMENT_SHADER).toContain('col = baseColor');
  });

  it('surfaceColorMirror: 변조 0 근처 입력에서 base 색에 근접 (base 보존 확인)', () => {
    // fbm 이 0.5 근처면 변조 ≈ 0 → base 색 유지 (변조는 base 위 합성, 대체 아님).
    const base: [number, number, number] = [0.4, 0.5, 0.6];
    // gas-bands 는 sin 밴드라 base 근처 지점이 명확 (latitude=0 + turb 작은 지점).
    const out = surfaceColorMirror(
      base,
      SurfaceType.GasBands,
      [1, 0, 0],
      undefined,
      SURFACE_BAND_PARAMS_BY_BODY.jupiter,
    );
    // latitude(y)=0 이면 sin(turb*count*π) ≈ 작음 → base 에 근접 (shade 미적용 미러).
    expect(Math.abs(out[0] - base[0])).toBeLessThan(0.35);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// Amendment 1 (#773/#775) — 광원 일관성 회귀 + 지구 대륙 mix.
// ═══════════════════════════════════════════════════════════════════════════════

describe('#773 광원식 미러 — 밤면 < 낮면 단조 + soft terminator (ADR §A1.5 DoD 1·2)', () => {
  // 단색 행성(StandardMaterial + PointLight + HemisphericLight)과 동일 명암 재현 검증.
  // 태양 방향 = +X 가정 (단색 행성 forensic 측정 §A1.2 와 동일 좌표계).
  const SUN_DIR: [number, number, number] = [1, 0, 0];

  it('낮면(N=+X) 휘도 > 밤면(N=−X) 휘도 (밤면 존재 — "밤면 없음" 회귀 해소)', () => {
    const day = luminance709(lightingShadeMirror([1, 0, 0], SUN_DIR));
    const night = luminance709(lightingShadeMirror([-1, 0, 0], SUN_DIR));
    expect(day).toBeGreaterThan(night);
    // 단색 행성 대비비 14.74x — 변조가 밤면을 살짝 올릴 수 있어 보수적 하한 5x (ADR §A1.5 DoD 1).
    expect(day / night).toBeGreaterThan(5);
  });

  it('낮→밤 단조 감소 (태양 방향에서 멀어질수록 어두움)', () => {
    // sunDir(+X) 과의 각도를 0 → 180° 로 증가시키며 휘도 단조 감소 확인.
    const samples: number[] = [];
    for (let i = 0; i <= 10; i++) {
      const theta = (i / 10) * Math.PI; // 0 (낮면) → π (밤면)
      const N: [number, number, number] = [Math.cos(theta), 0, Math.sin(theta)];
      samples.push(luminance709(lightingShadeMirror(N, SUN_DIR)));
    }
    // soft terminator smoothstep 라 strict 단조는 아닐 수 있으나 (양 끝 plateau), 전체 추세 감소.
    for (let i = 1; i < samples.length; i++) {
      const cur = samples[i] ?? Number.NaN;
      const prev = samples[i - 1] ?? Number.NaN;
      expect(cur).toBeLessThanOrEqual(prev + 1e-9);
    }
    const first = samples[0] ?? Number.NaN;
    const last = samples[samples.length - 1] ?? Number.NaN;
    expect(first).toBeGreaterThan(last);
  });

  // #1445 — 낮면은 광원 `2.5 → 1.0` 으로 `2.55 → 1.17` 이 됐다. 나머지 셋은 환경광 단독이라 불변이다.
  it('forensic 측정 §A1.2 재현 — 낮면 ≈ 1.17 (#1445) / terminator ≈ 0.17 / 밤면하단 ≈ 0.046 휘도', () => {
    // 단색 행성 라이팅 계수 (diffuseColor 곱 전) — ADR 측정값 (Rec.709 휘도) 와 정합.
    const dayCenter = luminance709(lightingShadeMirror([1, 0, 0], SUN_DIR)); // N=+X
    const terminator = luminance709(lightingShadeMirror([0, 0, 1], SUN_DIR)); // N=+Z
    const pole = luminance709(lightingShadeMirror([0, 1, 0], SUN_DIR)); // N=+Y (밤면 위쪽)
    const nightBottom = luminance709(lightingShadeMirror([0, -1, 0], SUN_DIR)); // N=−Y
    expect(dayCenter).toBeCloseTo(1.0 + terminator, 10); // 태양광 1.0 (흰빛) + 적도 환경광
    expect(dayCenter).toBeLessThan(1.3); // 정면 최대 계수 0.3 + 1.0 (ADR 20261223-1445 §4-1)
    expect(terminator).toBeGreaterThan(0.1); // 측정 0.173 (smoothstep 라 약간 변동)
    expect(terminator).toBeLessThan(0.35);
    expect(pole).toBeGreaterThan(0.25); // 측정 0.300 (hemispheric 극 그라데이션)
    expect(pole).toBeLessThan(0.35);
    expect(nightBottom).toBeGreaterThan(0.03); // 측정 0.046 (ground 단독)
    expect(nightBottom).toBeLessThan(0.07);
  });

  it('hemispheric 그라데이션 — 극(+Y) > 밤면하단(−Y) (스칼라 floor 로 재현 불가, ADR §A1.2-3)', () => {
    // 밤면이라도 위쪽(+Y) 향한 면이 아래쪽(−Y) 보다 밝다 (HemisphericLight mix). 결정 2 (B) 핵심.
    const SUN_DIR_FAR: [number, number, number] = [0, 0, 1]; // 둘 다 밤면이 되도록 sunDir=+Z
    const up = luminance709(lightingShadeMirror([0, 1, 0], SUN_DIR_FAR));
    const down = luminance709(lightingShadeMirror([0, -1, 0], SUN_DIR_FAR));
    expect(up).toBeGreaterThan(down);
  });

  it('soft terminator — clamp 가 아닌 smoothstep (경계 톱니 완화, cross-validate 이견 1)', () => {
    // terminator 근처(ndl ≈ 0) 에서 부드럽게 전이 — ndl 미세 변화에 휘도가 연속적.
    const near0a = luminance709(lightingShadeMirror([0.01, 0, 0.9999], [1, 0, 0]));
    const near0b = luminance709(lightingShadeMirror([-0.01, 0, 0.9999], [1, 0, 0]));
    // soft 폭 내에서 둘 다 0/full 이 아닌 중간 값 (clamp 였으면 한쪽이 0).
    expect(near0a).toBeGreaterThan(near0b); // ndl 양수가 더 밝음 (단조)
    // 둘 차이가 크지 않음 (smoothstep 연속) — clamp 였으면 step 불연속.
    expect(Math.abs(near0a - near0b)).toBeLessThan(1.0);
  });

  it('GLSL fragment 광원식 uniform 선언 존재 (미러와 동기)', () => {
    expect(PLANET_FRAGMENT_SHADER).toContain('uniform vec3 uSunDirection');
    expect(PLANET_FRAGMENT_SHADER).toContain('uniform float sunIntensity');
    expect(PLANET_FRAGMENT_SHADER).toContain('uniform vec3 sunDiffuse');
    expect(PLANET_FRAGMENT_SHADER).toContain('uniform float ambientIntensity');
    expect(PLANET_FRAGMENT_SHADER).toContain('uniform vec3 ambientGround');
    expect(PLANET_FRAGMENT_SHADER).toContain('uniform vec3 ambientSky');
    expect(PLANET_FRAGMENT_SHADER).toContain('uniform vec3 ambientUp');
    expect(PLANET_FRAGMENT_SHADER).toContain('uniform float softTerminatorWidth');
  });

  it('GLSL fragment 가 공통 태양 항 (soft terminator) + hemispheric mix 사용 (식 정합)', () => {
    // 식 자체는 `body-tone.ts` 가 소유한다 (#1445) — ndl ≤ 0 (밤면/terminator) 은 0, 0~W soft 전이 (ADR §A1.5 DoD 2).
    expect(PLANET_FRAGMENT_SHADER).toContain(BODY_TONE_GLSL);
    expect(PLANET_FRAGMENT_SHADER).toContain(
      'float sunFactor = bodySunFactor(ndl, softTerminatorWidth);',
    );
    expect(PLANET_FRAGMENT_SHADER).toContain('mix(ambientGround, ambientSky');
    // 고정 방향 회귀 벡터 (0.5, 0.7, 0.5) 가 더 이상 없어야 한다 (#773 회귀 원인 제거).
    expect(PLANET_FRAGMENT_SHADER).not.toContain('vec3(0.5, 0.7, 0.5)');
  });
});

describe('#773 광원식 미러 — SUN/AMBIENT 상수 일관성 (단색 행성 SSoT 일치)', () => {
  it('기본 광원값이 단색 행성 PointLight/HemisphericLight 와 동일 (DEFAULT 미전달 경로)', () => {
    // lightingShadeMirror 기본값 (DEFAULT_PLANET_LIGHTING) 이 scene 의 sunLight/ambient 와 같은 식 산출.
    // 밤면하단(N=−Y) = ambientIntensity(0.3) × groundColor(0.15,0.15,0.18) → ground 단독.
    const [r, g, b] = lightingShadeMirror([0, -1, 0], [1, 0, 0]);
    expect(r).toBeCloseTo(0.3 * 0.15, 5); // 0.045
    expect(g).toBeCloseTo(0.3 * 0.15, 5);
    expect(b).toBeCloseTo(0.3 * 0.18, 5); // 0.054
  });
});

describe('#775 지구 대륙 mix — ocean ↔ land 색 분리 (ADR §A1.5 DoD 4)', () => {
  // earth base = 청록 (ocean), land = 올리브-브라운. landMask 로 색조(hue) mix → "바다만" 회귀 해소.
  const EARTH_OCEAN: [number, number, number] = [0.23, 0.45, 0.6];

  it('rocky 대륙 mix — ocean(landMask=0) 깊이 감쇠 + land(landMask=1) 밴드색 둘 다 존재 (#1197 갱신)', () => {
    // Amendment 3 (#783) 후 land 색은 위도 의존 (biome 3밴드) + 고위도는 극관이 덮는다.
    // 따라서 박제값 대조는 밴드가 확정되는 latJ 구간으로 조건화한다:
    //  - ocean: 최심부 대역에서 baseColor 대비 상대 휘도 갭 ≥ OCEAN_DEPTH_MIN_GAP (#1197 D12 갱신)
    //  - land(tropical): continents ≥ HI && latJ ≤ TEMPERATE_LO → BIOME_TROPICAL_RGB
    //  - land(temperate): continents ≥ HI && TEMPERATE_HI ≤ latJ ≤ TUNDRA_LO → LAND_COLOR_RGB
    //
    // ⚠️ **D12 갱신 (#1197) — 삭제가 아니라 이관·교체다.** 종전 ocean 분기는 「continents ≤ LO 전
    // 구간에서 ocean === baseColor **정확 일치**」를 요구했고 Amendment 7 이 그 계약을 의도적으로
    // 깬다 (그 구간에 depth > 0 이 생긴다). 「해안 접점에서 정확히 baseColor」라는 원 계약의 **핵심**
    // 은 사라지지 않고 아래 `oceanDepthMirror` 직접 호출 테스트 (U3/U4) 로 **이관**됐다 — 그쪽이
    // 미러를 거치지 않아 `toBe(0)` 정확 비교가 가능하므로 오히려 강해졌다. 이 자리에는 원 계약이
    // 못 재던 것 (깊이가 실제로 색을 바꾸는가) 을 넣는다.
    let foundOceanDeep = false;
    let foundTropical = false;
    let foundTemperate = false;
    const oceanBaseLum = luminance709(EARTH_OCEAN);
    for (const p of spherePoints(4000)) {
      const continents = fbmMirror(p[0] * 2.4, p[1] * 2.4, p[2] * 2.4);
      const latJ = Math.abs(p[1]) + (continents - 0.5) * BIOME_LAT_JITTER;
      const [r, g, b] = surfaceColorMirror(EARTH_OCEAN, SurfaceType.Rocky, p);
      if (continents <= LAND_THRESHOLD_LO - OCEAN_DEPTH_RANGE && latJ <= ICE_LAT_LO) {
        // 최심부 (절차 경로 depth = 1) — baseColor 대비 상대 휘도 갭이 하한 이상.
        expect(1 - luminance709([r, g, b]) / oceanBaseLum).toBeGreaterThanOrEqual(
          OCEAN_DEPTH_MIN_GAP,
        );
        // deep 이 여전히 파랗다 — verify:1119 화면 분류 `b < g` 가 deep 을 육지로 오분류하지 않는다.
        expect(b).toBeGreaterThan(g);
        expect(g).toBeGreaterThan(r);
        foundOceanDeep = true;
      }
      if (continents >= LAND_THRESHOLD_HI) {
        if (latJ <= BIOME_TEMPERATE_LO) {
          expect(r).toBeCloseTo(BIOME_TROPICAL_RGB.r, 4);
          expect(g).toBeCloseTo(BIOME_TROPICAL_RGB.g, 4);
          expect(b).toBeCloseTo(BIOME_TROPICAL_RGB.b, 4);
          foundTropical = true;
        } else if (latJ >= BIOME_TEMPERATE_HI && latJ <= BIOME_TUNDRA_LO) {
          expect(r).toBeCloseTo(LAND_COLOR_RGB.r, 4);
          expect(g).toBeCloseTo(LAND_COLOR_RGB.g, 4);
          expect(b).toBeCloseTo(LAND_COLOR_RGB.b, 4);
          foundTemperate = true;
        }
      }
    }
    // 지구 표면에 깊은 바다 + 열대 대륙 + 온대 대륙이 모두 존재해야 (mix/밴드가 의미 있음).
    expect(foundOceanDeep).toBe(true);
    expect(foundTropical).toBe(true);
    expect(foundTemperate).toBe(true);
  });

  it('ocean 과 land 가 색조(hue) 다름 — "바다만 밝기 변조" 회귀 해소', () => {
    // ocean 청록 (B 우세) vs land 올리브-브라운 (R/G 우세) — B 채널 우세 관계 역전.
    expect(EARTH_OCEAN[2]).toBeGreaterThan(EARTH_OCEAN[0]); // ocean: B > R
    expect(LAND_COLOR_RGB.r).toBeGreaterThan(LAND_COLOR_RGB.b); // land: R > B
    expect(LAND_COLOR_RGB.g).toBeGreaterThan(LAND_COLOR_RGB.b); // land: G > B (녹/갈)
  });

  it('land 색 보라/마젠타 부재 (R/G 우세, G ≥ min(R,B))', () => {
    expect(LAND_COLOR_RGB.g).toBeGreaterThanOrEqual(Math.min(LAND_COLOR_RGB.r, LAND_COLOR_RGB.b));
  });

  it('GLSL rocky 분기가 mix(oceanCol, landCol, landMask) 사용 (밝기 변조 → 색 mix — #1197 oceanCol)', () => {
    // Amendment 3 (#783): 단일 landColor → 위도 밴드 합성 landCol 로 확장.
    // Amendment 7 (#1197): 첫 인자가 baseColor → oceanCol (baseColor 파생 깊이 감쇠색) 로 갱신.
    // 제목도 함께 갱신한다 (주석 계약 ↔ 구현 drift 회피).
    expect(PLANET_FRAGMENT_SHADER).toContain('mix(oceanCol, landCol, landMask)');
    expect(PLANET_FRAGMENT_SHADER).toContain('smoothstep(landThresholdLo, landThresholdHi');
    expect(PLANET_FRAGMENT_SHADER).toContain('uniform vec3 landColor');
  });
});

describe('Amendment 1 — 신규 미학 상수 SSoT (#69 drift 가드)', () => {
  it('soft terminator / 육지색 / 임계 박제값 (drift 시 시각 회귀)', () => {
    expect(SOFT_TERMINATOR_WIDTH).toBe(0.12);
    // #783 튜닝: 올리브 (0.34,0.40,0.24) → 황토 (temperate 밴드 재문서화 — §A3.3 결정 3-b,
    // DoD 2 적도>중위도 G-share 분리 마진 확보. SSoT 갱신 = 정상 경로).
    expect(LAND_COLOR_RGB).toEqual({ r: 0.44, g: 0.38, b: 0.23 });
    expect(LAND_THRESHOLD_LO).toBe(0.48);
    expect(LAND_THRESHOLD_HI).toBe(0.62);
  });

  it('LAND_THRESHOLD_LO < HI (smoothstep 유효 구간)', () => {
    expect(LAND_THRESHOLD_LO).toBeLessThan(LAND_THRESHOLD_HI);
  });

  it('soft terminator 폭이 합리 범위 (0 < W < 0.5 — 톱니 완화 ↔ 대비 보존)', () => {
    expect(SOFT_TERMINATOR_WIDTH).toBeGreaterThan(0);
    expect(SOFT_TERMINATOR_WIDTH).toBeLessThan(0.5);
  });
});

describe('Amendment 2 (#782) — 옵션 e (world normal) 계약 박제 (drift 가드, ADR §A2.3 결정 2)', () => {
  // self-rotation 도입으로 body mesh 가 회전 → vNormal(local) ≠ world normal. 옵션 e 활성화:
  // VERTEX 가 world matrix 로 vNormal 을 world 공간 변환 → 광원 dot 이 태양 방향에 고정 (자전 무관).
  // Amendment 1 의 "회전 0 전제 → local normal 직접 사용" 계약을 옵션 e 계약으로 반전한다.

  it('vertex shader 가 world uniform 으로 vNormal 을 world normal 변환 (옵션 e)', () => {
    // 옵션 e — world matrix uniform 존재 + vNormal 을 world 공간으로 변환.
    expect(PLANET_VERTEX_SHADER).toContain('uniform mat4 world');
    expect(PLANET_VERTEX_SHADER).toContain('vNormal = normalize((world * vec4(normal, 0.0)).xyz)');
    // uniform scale + 순수 회전 전제라 normalMatrix (inverse-transpose) 불요 — world matrix 로 충분
    // (cross-validate Q2 합의). normalMatrix uniform *선언* 이 도입되면 비균일 scale 전환 신호 (계약
    // 변경). 주석에 "normalMatrix 불요" 언급은 허용 — 실 GLSL 선언 (`uniform mat3 normalMatrix`) 부재만 검증.
    expect(PLANET_VERTEX_SHADER).not.toContain('uniform mat3 normalMatrix');
  });

  it('vertex shader 가 vLocalPos 는 local 유지 (절차 패턴 painted-on — self-rotation 시 mesh 추종)', () => {
    // vNormal 만 world, vLocalPos 는 local — 이 분리가 핵심 (표면 패턴은 mesh 와 함께 회전).
    expect(PLANET_VERTEX_SHADER).toContain('vLocalPos = normalize(position)');
  });

  it('fragment shader 가 vNormal(world normal) 을 광원 dot 에 직접 사용', () => {
    expect(PLANET_FRAGMENT_SHADER).toContain('vec3 N = normalize(vNormal)');
    expect(PLANET_FRAGMENT_SHADER).toContain('dot(N, uSunDirection)');
  });

  it('셰이더 주석에 옵션 e (world normal) 계약 박제 — jd 미전달 회귀 가드 포함', () => {
    // 미러 계약 주석 갱신 (N 이 world normal) + jd/큰 수 uniform 미전달 계약 (float32 jitter 차단,
    // cross-validate Q3). 후속 개발자가 시간 기반 셰이더 효과 추가 시 jd 직접 전달 회귀 차단.
    const src = PLANET_FRAGMENT_SHADER + PLANET_VERTEX_SHADER;
    expect(src).toMatch(/world normal/);
    // jd 를 셰이더 uniform 으로 넘기지 않는다는 계약 주석 (jitter/float32 가드).
    expect(src).toMatch(/jd/);
  });
});

describe('Amendment 2 (#782) — JS 미러 world normal 계약 (미러 식 불변, N 인자 좌표계만 갱신)', () => {
  // 옵션 e 는 vNormal 을 world 좌표로 변환하나, lightingShadeMirror 는 N 을 인자로 받는 순수 함수라
  // 식 자체가 불변 (N 이 무슨 좌표계든 dot 정합만 유지). world normal + world sunDir 로 자전 무관 명암.

  it('lightingShadeMirror 는 N/sunDir 좌표계 무관하게 dot 정합 유지 (밤면 < 낮면 단조)', () => {
    // world normal 이 태양을 정면으로 향할 때 (낮면) > 등질 때 (terminator) > 반대 (밤면) 순 휘도 단조.
    const sunDir: [number, number, number] = [1, 0, 0];
    const dayN: [number, number, number] = [1, 0, 0]; // 태양 정면 (낮면)
    const termN: [number, number, number] = [0, 1, 0]; // terminator
    const nightN: [number, number, number] = [-1, 0, 0]; // 태양 반대 (밤면)
    const dayLum = luminance709(lightingShadeMirror(dayN, sunDir));
    const termLum = luminance709(lightingShadeMirror(termN, sunDir));
    const nightLum = luminance709(lightingShadeMirror(nightN, sunDir));
    expect(dayLum).toBeGreaterThan(termLum);
    expect(termLum).toBeGreaterThanOrEqual(nightLum);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// Amendment 3 (#783) — 지구 극관 + biome 위도 색 변화 (ADR §A3.3 결정 3·4 + §A3.5).
// ═══════════════════════════════════════════════════════════════════════════════

describe('#783 극관 — 극 위도 ice 수렴 (landMask 양극단 — continents 무관, §A3.3 결정 4 B)', () => {
  const EARTH_OCEAN: [number, number, number] = [0.23, 0.45, 0.6];
  // §A3.5 DoD 1 near-white 산식 (/255 → [0,1] 정규화): min(R,G,B) ≥ 140/255 && max−min ≤ 40/255.
  const NEAR_WHITE_MIN = 140 / 255;
  const NEAR_WHITE_SPREAD = 40 / 255;
  const isNearWhite = (rgb: readonly [number, number, number]): boolean =>
    Math.min(...rgb) >= NEAR_WHITE_MIN && Math.max(...rgb) - Math.min(...rgb) <= NEAR_WHITE_SPREAD;

  it('정확한 남북극 (p = [0,±1,0]) 에서 near-white 수렴 — jitter 최악 경우 포함', () => {
    // 극점 latRaw=1, latJ = 1 + (continents−0.5)×0.12 ∈ [0.94, 1.06] — iceMask ≥ smoothstep(0.84,0.92,0.94)
    // = 1.0 (포화) 로 어느 continents 값이든 (ocean/land 무관) near-white 에 수렴한다.
    for (const pole of [1, -1] as const) {
      const out = surfaceColorMirror(EARTH_OCEAN, SurfaceType.Rocky, [0, pole, 0]);
      expect(isNearWhite(out)).toBe(true);
    }
  });

  it('근극 위도 (|sin lat| ≥ 0.995) 전 샘플 near-white — ocean/land(landMask 양극단) 모두', () => {
    // 남북 각각 경도 스캔 — continents 값과 무관하게 (landMask 0/1 어느 쪽이든) 극관이 덮는다.
    let north = 0;
    let south = 0;
    for (let i = 0; i < 64; i++) {
      const th = (i / 64) * Math.PI * 2;
      const rho = Math.sqrt(1 - 0.995 * 0.995);
      for (const sign of [1, -1] as const) {
        const p: [number, number, number] = [rho * Math.cos(th), sign * 0.995, rho * Math.sin(th)];
        const out = surfaceColorMirror(EARTH_OCEAN, SurfaceType.Rocky, p);
        expect(isNearWhite(out)).toBe(true);
        if (sign > 0) north++;
        else south++;
      }
    }
    expect(north).toBeGreaterThan(0);
    expect(south).toBeGreaterThan(0);
  });

  it('중·저위도 (latJ ≤ ICE_LAT_LO) 는 iceMask = 0 — 극관이 해안선 전이를 침범하지 않음 (Q2 합의)', () => {
    for (const p of spherePoints(2000)) {
      const continents = fbmMirror(p[0] * 2.4, p[1] * 2.4, p[2] * 2.4);
      const latJ = Math.abs(p[1]) + (continents - 0.5) * BIOME_LAT_JITTER;
      if (latJ > ICE_LAT_LO) continue;
      expect(smoothstepMirror(ICE_LAT_LO, ICE_LAT_HI, latJ)).toBe(0);
    }
  });
});

describe('#783 biome — 적도 vs 중위도 G-share 순서 (§A3.5 DoD 2 단위축)', () => {
  const EARTH_OCEAN: [number, number, number] = [0.23, 0.45, 0.6];
  const gShare = (rgb: readonly [number, number, number]): number =>
    rgb[1] / Math.max(rgb[0] + rgb[1] + rgb[2], 1e-6);

  it('full-land 픽셀: 적도 밴드 (|sin lat| ≤ 0.15) 평균 G-share > 중위도 밴드 (0.4–0.65)', () => {
    const eq: number[] = [];
    const mid: number[] = [];
    for (const p of spherePoints(6000)) {
      const continents = fbmMirror(p[0] * 2.4, p[1] * 2.4, p[2] * 2.4);
      if (continents < LAND_THRESHOLD_HI) continue; // full land 만 (해안 전이 배제)
      const absY = Math.abs(p[1]);
      const out = surfaceColorMirror(EARTH_OCEAN, SurfaceType.Rocky, p);
      if (absY <= 0.15) eq.push(gShare(out));
      else if (absY >= 0.4 && absY <= 0.65) mid.push(gShare(out));
    }
    // 통계 유의성 — 밴드당 표본 최소 확보 (스캔 커버리지 가드).
    expect(eq.length).toBeGreaterThan(20);
    expect(mid.length).toBeGreaterThan(20);
    const mean = (a: number[]): number => a.reduce((s, v) => s + v, 0) / a.length;
    expect(mean(eq)).toBeGreaterThan(mean(mid));
  });

  it('색 상수 제약: G-share(BIOME_TROPICAL) > G-share(LAND_COLOR=temperate) (§A3.3 결정 3-b)', () => {
    const gs = (c: { r: number; g: number; b: number }): number => c.g / (c.r + c.g + c.b);
    expect(gs(BIOME_TROPICAL_RGB)).toBeGreaterThan(gs(LAND_COLOR_RGB));
  });
});

describe('#783 anti-pattern — 신규 색 G ≥ min(R,B) (보라/마젠타 구조 회피, §A3.5 DoD 3)', () => {
  it('biome/극관 색 4종 전부 G ≥ min(R,B)', () => {
    for (const c of [BIOME_TROPICAL_RGB, BIOME_TUNDRA_RGB, ICE_COLOR_RGB, LAND_COLOR_RGB]) {
      expect(c.g).toBeGreaterThanOrEqual(Math.min(c.r, c.b));
    }
  });

  it('rocky 미러 전 표면 샘플 G ≥ min(R,B) 위배 0 (mix 결과 포함 — DoD 3 미러축)', () => {
    const EARTH_OCEAN: [number, number, number] = [0.23, 0.45, 0.6];
    let violations = 0;
    for (const p of spherePoints(4000)) {
      const [r, g, b] = surfaceColorMirror(EARTH_OCEAN, SurfaceType.Rocky, p);
      if (g < Math.min(r, b) - 1e-6) violations++;
    }
    expect(violations).toBe(0);
  });
});

describe('#783 상수 SSoT drift 가드 (#69 — 4중 SSoT: 상수/uniforms/바인딩/GLSL + 미러)', () => {
  it('박제값 (sin-space 위도 임계 — 주석 각도 병기, drift 시 시각 회귀)', () => {
    expect(BIOME_TROPICAL_RGB).toEqual({ r: 0.2, g: 0.38, b: 0.16 });
    expect(BIOME_TUNDRA_RGB).toEqual({ r: 0.55, g: 0.56, b: 0.52 });
    expect(ICE_COLOR_RGB).toEqual({ r: 0.93, g: 0.95, b: 0.96 });
    expect(BIOME_TEMPERATE_LO).toBe(0.3);
    expect(BIOME_TEMPERATE_HI).toBe(0.55);
    expect(BIOME_TUNDRA_LO).toBe(0.72);
    // #783 measurement-first 튜닝: 출발값 (TUNDRA_HI 0.88 / ICE 0.88·0.96) 은 ice ramp 가
    // DoD 1 측정 밴드 (≥0.88) 전체와 겹쳐 실측 10.2% 미달 → 0.84/0.84·0.92 하향 (상수 주석 참조).
    expect(BIOME_TUNDRA_HI).toBe(0.84);
    expect(ICE_LAT_LO).toBe(0.84);
    expect(ICE_LAT_HI).toBe(0.92);
    expect(BIOME_LAT_JITTER).toBe(0.12);
  });

  it('위도 임계 순서 — 밴드 겹침 없이 순차 (tropical → temperate → tundra → ice, Q2 합의)', () => {
    expect(BIOME_TEMPERATE_LO).toBeGreaterThan(0);
    expect(BIOME_TEMPERATE_LO).toBeLessThan(BIOME_TEMPERATE_HI);
    expect(BIOME_TEMPERATE_HI).toBeLessThanOrEqual(BIOME_TUNDRA_LO);
    expect(BIOME_TUNDRA_LO).toBeLessThan(BIOME_TUNDRA_HI);
    // 툰드라→극관 연속 전이 (이슈 "툰드라→극관 연결") — TUNDRA_HI 가 ICE_LAT_LO 와 맞닿음.
    expect(BIOME_TUNDRA_HI).toBeLessThanOrEqual(ICE_LAT_LO);
    expect(ICE_LAT_LO).toBeLessThan(ICE_LAT_HI);
    expect(ICE_LAT_HI).toBeLessThanOrEqual(1);
    // jitter 진폭 (±0.06 요동) 이 밴드 폭을 넘지 않는 합리 범위.
    expect(BIOME_LAT_JITTER).toBeGreaterThan(0);
    expect(BIOME_LAT_JITTER).toBeLessThan(0.25);
  });

  it('GLSL fragment 에 biome/극관 uniform 10종 선언 존재 (미러와 동기)', () => {
    expect(PLANET_FRAGMENT_SHADER).toContain('uniform vec3 biomeTropicalColor');
    expect(PLANET_FRAGMENT_SHADER).toContain('uniform vec3 biomeTundraColor');
    expect(PLANET_FRAGMENT_SHADER).toContain('uniform vec3 iceColor');
    expect(PLANET_FRAGMENT_SHADER).toContain('uniform float biomeTemperateLo');
    expect(PLANET_FRAGMENT_SHADER).toContain('uniform float biomeTemperateHi');
    expect(PLANET_FRAGMENT_SHADER).toContain('uniform float biomeTundraLo');
    expect(PLANET_FRAGMENT_SHADER).toContain('uniform float biomeTundraHi');
    expect(PLANET_FRAGMENT_SHADER).toContain('uniform float iceLatLo');
    expect(PLANET_FRAGMENT_SHADER).toContain('uniform float iceLatHi');
    expect(PLANET_FRAGMENT_SHADER).toContain('uniform float biomeLatJitter');
  });

  it('GLSL rocky 분기 식 계약 — §A3.3 결정 3 스케치 그대로 (fbm 신규 호출 0)', () => {
    // 위도 파라미터 (sin-space) + 기존 continents 재사용 jitter.
    expect(PLANET_FRAGMENT_SHADER).toContain('float latRaw = abs(p.y)');
    expect(PLANET_FRAGMENT_SHADER).toContain('(continents - 0.5) * biomeLatJitter');
    // 2 smoothstep 연쇄 biome mix → landMask mix → iceMask 최종 mix (합성 순서 계약).
    expect(PLANET_FRAGMENT_SHADER).toContain(
      'mix(biomeTropicalColor, landColor, smoothstep(biomeTemperateLo, biomeTemperateHi, latJ))',
    );
    expect(PLANET_FRAGMENT_SHADER).toContain(
      'mix(landCol, biomeTundraColor, smoothstep(biomeTundraLo, biomeTundraHi, latJ))',
    );
    expect(PLANET_FRAGMENT_SHADER).toContain('smoothstep(iceLatLo, iceLatHi, latJ)');
    expect(PLANET_FRAGMENT_SHADER).toContain('mix(col, iceColor, iceMask)');
    // 핵심 예측 "noise +0" — rocky 분기의 fbm 호출은 continents 1회뿐 (결정 3-c 위반 가드).
    const rockyBranch = PLANET_FRAGMENT_SHADER.slice(
      PLANET_FRAGMENT_SHADER.indexOf('uSurfaceType == 0'),
      PLANET_FRAGMENT_SHADER.indexOf('uSurfaceType == 1'),
    );
    expect((rockyBranch.match(/fbm\(/g) ?? []).length).toBe(1);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// Amendment 4 (#1119) — 지구 대륙 마스크 (ADR §A4.3 결정 2~7 / §A4.4 핵심 예측)
// ═════════════════════════════════════════════════════════════════════════════

describe('Amendment 4 (#1119) — SURFACE_MASK_BY_BODY 테이블 (§A4.3 결정 6, 데이터 SSoT 불변)', () => {
  it('지구만 등록 (마스크 파일명 — 물리 데이터 아닌 rendering 에셋 참조)', () => {
    expect(SURFACE_MASK_BY_BODY.earth).toBe('earth-land-mask.png');
    expect(Object.keys(SURFACE_MASK_BY_BODY)).toHaveLength(1);
  });

  it('테이블은 파일명만 보유 — base URL(웹 라우팅) 누수 0 (core 단방향 의존)', () => {
    for (const fileName of Object.values(SURFACE_MASK_BY_BODY)) {
      expect(fileName).not.toContain('/');
      expect(fileName).not.toMatch(/^https?:/);
    }
  });

  it('마스크 등록 body 는 표면 타입 테이블에도 있어야 한다 (셰이더 미진입 body 에 마스크 무의미)', () => {
    for (const bodyId of Object.keys(SURFACE_MASK_BY_BODY)) {
      expect(SURFACE_TYPE_BY_BODY[bodyId]).toBeDefined();
    }
  });

  it('타 표면 타입 body (mars/jupiter/moon) 는 미등록 → uMaskEnabled 0 고정 (분기 격리)', () => {
    expect(SURFACE_MASK_BY_BODY.mars).toBeUndefined();
    expect(SURFACE_MASK_BY_BODY.jupiter).toBeUndefined();
    expect(SURFACE_MASK_BY_BODY.moon).toBeUndefined();
  });
});

describe('Amendment 4 (#1119) — 마스크 상수 SSoT (#69 drift 가드)', () => {
  it('박제값 (drift 시 시각 회귀 — 워프 진폭 / 원거리 LOD 임계)', () => {
    expect(MASK_WARP_AMP).toBe(0.006);
    expect(SURFACE_MASK_MIN_DISK_PX).toBe(16);
  });

  it('워프 진폭은 texel 수 개 규모 (마스크 형상을 파괴하지 않는 상한)', () => {
    // v 축 1024×512 기준 1 texel = 1/512 ≈ 0.00195. 진폭 ±MASK_WARP_AMP/2 가 5 texel 을 넘으면
    // 대륙 윤곽 자체가 뭉개져 DoD 1 (IoU ≥ 0.80) 을 잃는다.
    const texelV = 1 / 512;
    expect(MASK_WARP_AMP / 2).toBeLessThan(5 * texelV);
    expect(MASK_WARP_AMP).toBeGreaterThan(0);
  });

  it('GLSL fragment 에 마스크 uniform 3종 + sampler 선언 존재 (미러와 동기)', () => {
    expect(PLANET_FRAGMENT_SHADER).toContain('uniform sampler2D uSurfaceMask');
    expect(PLANET_FRAGMENT_SHADER).toContain('uniform float uMaskEnabled');
    expect(PLANET_FRAGMENT_SHADER).toContain('uniform float maskWarpAmp');
  });
});

describe('Amendment 4 (#1119) — GLSL 마스크 배선 계약 (§A4.3 결정 3·4·5·7)', () => {
  it('equirectangular UV 공식이 §결정 3 박제 그대로 (본초자오선 = local +X / 북극 = v 0)', () => {
    expect(PLANET_FRAGMENT_SHADER).toContain('atan(p.z, p.x) * INV_TWO_PI + 0.5');
    expect(PLANET_FRAGMENT_SHADER).toContain('acos(clamp(p.y, -1.0, 1.0)) * INV_PI');
  });

  it('v 는 극점 clamp / u 는 clamp 없음 (주소 모드가 축마다 다르다 — cross-validate 권고 3)', () => {
    // 워프가 v 를 0.0/1.0 너머로 밀면 극에서 역투영 특이점 — CLAMP_ADDRESSMODE 는 이를 못 막는다.
    expect(PLANET_FRAGMENT_SHADER).toMatch(/maskV\s*=\s*clamp\([^;]*0\.001,\s*0\.999\)/);
    // u 는 WRAP 이라 순환이 정상 — clamp 하면 ±180° 에서 좌표가 눌려 seam 이 생긴다.
    expect(PLANET_FRAGMENT_SHADER).not.toMatch(/maskU\s*=\s*clamp\(/);
  });

  it('텍스처 샘플이 분기 밖 무조건 1회 (§결정 7 — WGSL uniformity + Phase 0 측정 구성)', () => {
    const sampleIndex = PLANET_FRAGMENT_SHADER.indexOf('texture2D(uSurfaceMask');
    expect(sampleIndex).toBeGreaterThan(0);
    // 샘플은 정확히 1회.
    expect((PLANET_FRAGMENT_SHADER.match(/texture2D\(/g) ?? []).length).toBe(1);
    // 샘플 지점이 표면 타입 dispatch 체인(`else if`) 보다 **앞**에 있어야 한다.
    const dispatchIndex = PLANET_FRAGMENT_SHADER.indexOf('} else if (uSurfaceType == 1)');
    expect(dispatchIndex).toBeGreaterThan(0);
    expect(sampleIndex).toBeLessThan(dispatchIndex);
    // 샘플이 uMaskEnabled 분기 안에 들어가면 안 된다 (소스 전체에 그런 if 자체가 없어야 함).
    expect(PLANET_FRAGMENT_SHADER).not.toMatch(/if\s*\(\s*uMaskEnabled/);
  });

  it('landMask = mix(절차, 마스크, uMaskEnabled) — 0 이면 Amendment 3 식으로 정확히 복귀', () => {
    expect(PLANET_FRAGMENT_SHADER).toContain(
      'float proceduralMask = smoothstep(landThresholdLo, landThresholdHi, continents)',
    );
    expect(PLANET_FRAGMENT_SHADER).toContain(
      'float landMask = mix(proceduralMask, maskLand, uMaskEnabled)',
    );
  });

  it('fbm 총 호출 수 — 소스 전체에서 15회 (rocky 1 + desert 1 + gas 1 + ice-giant 1 + cratered 1 + volcanic 1 + icy 2 + pluto 3 + charon 3 + 정의부 1)', () => {
    // §결정 5 "noise 샘플 ±0" 불변식. 마스크 도입이 fbm 을 새로 부르면 이 수가 늘어난다.
    // #1274 §A12.6 — ice-giant 분기 (4) 가 gas-bands 식 사본으로 1회를 더한다 (5 → 6). 한 draw 는
    // 한 분기만 진입하므로 draw 당 호출 수는 불변이다 (U9 가 인자 문자열까지 박제).
    // #1419 §5-4 — volcanic (5) 1회 · icy (6) 2회를 더한다 (6 → 9). 기존 분기의 draw 당 호출 수는 불변이다.
    // #1512 — 명왕성 (8) · 카론 (9) 분기가 3회씩 더한다 (9 → 15).
    expect((PLANET_FRAGMENT_SHADER.match(/fbm\(/g) ?? []).length).toBe(15);
  });

  it('continents 는 rocky 전용 분기 안에서만 계산 (mars/jupiter/moon fragment 비용 불변)', () => {
    expect(PLANET_FRAGMENT_SHADER).toMatch(
      /float continents = 0\.0;\s*\n\s*if \(uSurfaceType == 0\) \{\s*\n\s*continents = fbm\(p \* 2\.4\);\s*\n\s*\}/,
    );
  });
});

describe('Amendment 4 (#1119) — JS 미러 마스크 경로 (§A4.4 핵심 예측 "uMaskEnabled=0 픽셀 동일")', () => {
  const base: readonly [number, number, number] = [0.23, 0.45, 0.6];

  it('mask 미전달 == enabled 0 == Amendment 3 결과 (부동소수 완전 일치)', () => {
    for (const p of spherePoints(64)) {
      const legacy = surfaceColorMirror(base, SurfaceType.Rocky, p);
      const explicitOff = surfaceColorMirror(base, SurfaceType.Rocky, p, {
        enabled: 0,
        sample: 1,
      });
      expect(explicitOff).toEqual(legacy);
    }
  });

  it('enabled=1 이면 마스크 샘플이 landMask 를 지배 (sample 0 = 바다 / 1 = 육지)', () => {
    // 극관 밴드를 피하려고 저위도 점만 쓴다 (iceMask 가 색을 덮으면 비교가 무의미).
    const equator = spherePoints(64).filter((p) => Math.abs(p[1]) < 0.2);
    expect(equator.length).toBeGreaterThan(4);
    // ⚠️ **D12 클래스 갱신 (#1197)** — 계약이 이 테스트도 깬다 (계약 D12 열거 2건 밖의 3번째다).
    // 종전 ocean 분기는 `sample=0` 에서 「baseColor **정확 일치**」를 요구했는데 Amendment 7 이
    // 그 지점에 depth > 0 을 넣는다. 삭제하지 않고, 이 테스트가 **원래 재던 축** (마스크 샘플이
    // landMask 를 지배하는가) 을 그대로 유지하도록 술어만 「baseColor 파생 청록」으로 갱신한다.
    let oceanLike = 0;
    let landLike = 0;
    for (const p of equator) {
      const ocean = surfaceColorMirror(base, SurfaceType.Rocky, p, { enabled: 1, sample: 0 });
      const land = surfaceColorMirror(base, SurfaceType.Rocky, p, { enabled: 1, sample: 1 });
      // sample=0 → ocean 은 baseColor **파생** (성분별 감쇠 계수 ∈ (0,1] 곱) — 색은 여전히 청록
      // (B > G) 이고 각 성분이 baseColor 를 넘지 않는다.
      const derived =
        ocean[2] > ocean[1] && ocean[0] <= base[0] + 1e-9 && ocean[2] <= base[2] + 1e-9;
      if (derived) oceanLike++;
      // sample=1 → 육지색이므로 B < G (바다 청록의 반대).
      if (land[2] < land[1]) landLike++;
    }
    expect(oceanLike).toBe(equator.length);
    expect(landLike).toBe(equator.length);
  });

  it('마스크 경로도 보라/마젠타 0 (R>G && B>G 동시 우세 부재 — §A3.5 DoD 3 유지)', () => {
    let violations = 0;
    for (const p of spherePoints(200)) {
      for (const sample of [0, 0.25, 0.5, 0.75, 1]) {
        const [r, g, b] = surfaceColorMirror(base, SurfaceType.Rocky, p, { enabled: 1, sample });
        if (r > g && b > g) violations++;
      }
    }
    expect(violations).toBe(0);
  });

  it('비-rocky 타입은 mask 인자를 무시한다 (분기 격리 — 비-rocky body 픽셀 불변)', () => {
    // #1274 §A12.9 — 타입 목록을 하드코딩하지 않고 enum 에서 Rocky 를 뺀 집합으로 (drift 0).
    // #1419 — 패턴 타입 (volcanic · icy) 은 미러 범위 밖이라 throw 한다 (아래 별도 단언) — 여기서 뺀다.
    const outOfMirror = new Set([...PATTERN_SURFACE_TYPES, SurfaceType.Pluto, SurfaceType.Charon]);
    const nonRocky = Object.values(SurfaceType).filter(
      (v): v is SurfaceType =>
        typeof v === 'number' && v !== SurfaceType.Rocky && !outOfMirror.has(v),
    );
    for (const type of outOfMirror) {
      expect(() => surfaceColorMirror(base, type, [0, 1, 0])).toThrow(/미러 범위 밖/);
    }
    expect(nonRocky.length).toBeGreaterThan(0);
    for (const type of nonRocky) {
      // #1274 — 밴드 타입은 파라미터 필수. 그 타입으로 등록된 첫 body 의 행을 쓴다.
      const bodyOfType = Object.keys(SURFACE_TYPE_BY_BODY).find(
        (id) => SURFACE_TYPE_BY_BODY[id] === type,
      );
      const bands =
        BAND_SURFACE_TYPES.has(type) && bodyOfType !== undefined
          ? SURFACE_BAND_PARAMS_BY_BODY[bodyOfType]
          : undefined;
      for (const p of spherePoints(32)) {
        expect(surfaceColorMirror(base, type, p, { enabled: 1, sample: 1 }, bands)).toEqual(
          surfaceColorMirror(base, type, p, undefined, bands),
        );
      }
    }
  });
});

describe('Amendment 7 (#1197) — 바다 깊이 색 상수 SSoT (#69 drift 가드 — U1/U2)', () => {
  it('U1 — 박제값 (drift 시 시각 회귀)', () => {
    expect(DEEP_OCEAN_FACTOR).toEqual({ r: 0.35, g: 0.45, b: 0.62 });
    expect(OCEAN_DEPTH_EDGE_HI).toBe(0.68);
    expect(OCEAN_DEPTH_RANGE).toBe(0.32);
    expect(OCEAN_DEPTH_MIN_GAP).toBe(0.4);
  });

  it('U2 — DEEP_OCEAN_FACTOR 제약 4종 (§A7.3 결정 3)', () => {
    const { r, g, b } = DEEP_OCEAN_FACTOR;
    // ① 각 성분 ∈ (0, 1] — 감쇠 계수이지 증폭이 아니다 (pm 계약).
    for (const v of [r, g, b]) {
      expect(v).toBeGreaterThan(0);
      expect(v).toBeLessThanOrEqual(1);
    }
    // ② b >= g >= r — 깊을수록 어둡고 **더 파랗게**. verify:1119 화면 분류 `b < g` 의 B ≥ G 전제
    //    보존 + 보라/마젠타 anti-pattern 회피를 동시에 자동 충족 (pm 계약).
    expect(b).toBeGreaterThanOrEqual(g);
    expect(g).toBeGreaterThanOrEqual(r);
    // ③ r < 1 — 감쇠가 실재한다 ((1,1,1) 변이 차단, architect 추가).
    expect(r).toBeLessThan(1);
    // ④ b > r — 색조 이동이 실재한다 (#775 「순수 스칼라 어둡게」 회귀 차단, architect 추가).
    expect(b).toBeGreaterThan(r);
  });

  it('OCEAN_DEPTH_RANGE < LAND_THRESHOLD_LO (절차 경로 edge 반전 부재 + 양끝 갭 확보)', () => {
    // 절차 경로 edges = (LO − RANGE, LO) = (0.16, 0.48). RANGE < LO 라 continents = 0 에서
    // depth 가 1 에 도달한다 (D4 양끝 갭). 동시에 edge0 < edge1 이라 smoothstep 이 well-defined.
    expect(OCEAN_DEPTH_RANGE).toBeLessThan(LAND_THRESHOLD_LO);
    expect(OCEAN_DEPTH_RANGE).toBeGreaterThan(0);
    // 마스크 경로 edges = (EDGE_HI − RANGE, EDGE_HI) 도 같은 조건.
    expect(OCEAN_DEPTH_EDGE_HI - OCEAN_DEPTH_RANGE).toBeGreaterThanOrEqual(0);
  });
});

describe('Amendment 7 (#1197) — oceanDepthMirror 계약 (D3/D4 — 미러 직접 호출)', () => {
  it('U3 — 절차 경로 해안 접점 depth 정확히 0 (D3)', () => {
    // uMaskEnabled = 0 → 앵커 = LAND_THRESHOLD_LO. continents == LO 는 램프 상단이라 depth = 0.
    expect(oceanDepthMirror(LAND_THRESHOLD_LO, 0, 0)).toBe(0);
    // 램프 위쪽 (육지 방향) 도 0 (clamp).
    expect(oceanDepthMirror(LAND_THRESHOLD_HI, 0, 0)).toBe(0);
  });

  it('U4 — 마스크 경로 해안 접점 (landMask = 1) depth 정확히 0 — 임의 continents 8종 (D3)', () => {
    // 결정 2 의 해안 감쇠 `*= (1 - landMask)` 가 마스크 경로에서 D3 을 기하학적으로 참으로 만든다.
    for (const c of [0, 0.1, 0.2, 0.3, 0.36, 0.5, 0.68, 1]) {
      expect(oceanDepthMirror(c, 1, 1)).toBe(0);
    }
  });

  it('U5 — 해안 감쇠 실재: landMask 가 클수록 depth 가 작다 (결정 2)', () => {
    expect(oceanDepthMirror(0.3, 0.5, 1)).toBeLessThan(oceanDepthMirror(0.3, 0, 1));
  });

  it('경로별 앵커 분리 — 같은 continents 에서 마스크 경로 depth 가 절차 경로보다 크다 (결정 1)', () => {
    // 마스크 경로 앵커 (0.68) 가 절차 경로 앵커 (0.48) 보다 높아 램프가 오른쪽으로 밀린다.
    // 이 분리가 없으면 M2 (실제 바다의 59.78% 가 depth 0) 로 신호가 붕괴한다.
    for (const c of [0.36, 0.45, 0.5, 0.6]) {
      expect(oceanDepthMirror(c, 0, 1)).toBeGreaterThan(oceanDepthMirror(c, 0, 0));
    }
  });

  it('U6 — continents LO → 0 9단계 단조 비증가 + 양끝 상대 휘도 갭 ≥ OCEAN_DEPTH_MIN_GAP (D4)', () => {
    const base: readonly [number, number, number] = [0.2314, 0.4784, 0.7098]; // earth #3B7AB5
    const lums: number[] = [];
    const STEPS = 9;
    for (let i = 0; i < STEPS; i++) {
      const c = LAND_THRESHOLD_LO * (1 - i / (STEPS - 1)); // LO → 0
      const depth = oceanDepthMirror(c, 0, 0);
      const rgb: [number, number, number] = [
        base[0] * (1 + (DEEP_OCEAN_FACTOR.r - 1) * depth),
        base[1] * (1 + (DEEP_OCEAN_FACTOR.g - 1) * depth),
        base[2] * (1 + (DEEP_OCEAN_FACTOR.b - 1) * depth),
      ];
      lums.push(luminance709(rgb));
    }
    expect(lums).toHaveLength(STEPS);
    for (let i = 1; i < STEPS; i++) {
      const prev = lums[i - 1] as number;
      const cur = lums[i] as number;
      expect(cur).toBeLessThanOrEqual(prev);
    }
    const first = lums[0] as number;
    const last = lums[STEPS - 1] as number;
    expect(1 - last / first).toBeGreaterThanOrEqual(OCEAN_DEPTH_MIN_GAP);
  });

  it('depth 는 항상 [0,1] (clamp — 곱 감쇠가 색역을 벗어나지 않는 전제)', () => {
    for (const enabled of [0, 1]) {
      for (const c of [-1, 0, 0.16, 0.36, 0.5, 0.68, 1, 2]) {
        for (const lm of [0, 0.5, 1]) {
          const d = oceanDepthMirror(c, lm, enabled);
          expect(d).toBeGreaterThanOrEqual(0);
          expect(d).toBeLessThanOrEqual(1);
        }
      }
    }
  });
});

/**
 * GLSL 소스에서 `//` 행 주석을 제거한 **실행 코드만** 남긴 사본.
 *
 * ⚠️ 부정 assert (`not.toContain`) 를 raw 소스에 걸면 **주석이 스스로를 매칭** 한다 (#995 클래스).
 * Amendment 7 은 스케치의 undefined 형태를 주석에 인용하므로, 그 축은 반드시 이 사본으로 잰다.
 */
const FRAGMENT_CODE_ONLY = PLANET_FRAGMENT_SHADER.split('\n')
  .map((line) => line.replace(/\/\/.*$/, ''))
  .join('\n');

describe('Amendment 7 (#1197) — GLSL 배선 계약 (U7/U8/U9 구조 변이 차단)', () => {
  it('U7 — 깊이 식 3줄 + uniform 선언이 박제 그대로', () => {
    expect(PLANET_FRAGMENT_SHADER).toContain(
      'float depthEdgeHi = mix(landThresholdLo, oceanDepthEdgeHi, uMaskEnabled)',
    );
    expect(PLANET_FRAGMENT_SHADER).toContain(
      'float oceanDepth = 1.0 - smoothstep(depthEdgeHi - oceanDepthRange, depthEdgeHi, continents)',
    );
    expect(PLANET_FRAGMENT_SHADER).toContain('oceanDepth *= 1.0 - landMask');
    expect(PLANET_FRAGMENT_SHADER).toContain(
      'vec3 oceanCol = baseColor * mix(vec3(1.0), deepOceanFactor, oceanDepth)',
    );
    expect(PLANET_FRAGMENT_SHADER).toContain('mix(oceanCol, landCol, landMask)');
    expect(PLANET_FRAGMENT_SHADER).toContain('uniform vec3 deepOceanFactor');
    expect(PLANET_FRAGMENT_SHADER).toContain('uniform float oceanDepthEdgeHi');
    expect(PLANET_FRAGMENT_SHADER).toContain('uniform float oceanDepthRange');
    // M4 — 스케치의 감소 edge 형 (edge0 >= edge1, GLSL 명세상 undefined) 은 쓰지 않는다.
    // 주석이 그 형태를 **인용** 하므로 실행 코드 사본으로 잰다 (raw 소스면 주석이 자기 자신을 매칭).
    expect(FRAGMENT_CODE_ONLY).not.toContain('smoothstep(landThresholdLo, 0.0');
    // 양성 대조 — 사본이 실제로 코드를 담고 있다 (빈 문자열 상대의 공허한 통과 차단).
    expect(FRAGMENT_CODE_ONLY).toContain(
      'smoothstep(landThresholdLo, landThresholdHi, continents)',
    );
  });

  it('U8 — iceMask mix 가 rocky 분기의 **마지막** mix (신규 mix 가 뒤로 끼어들지 않음 — D8)', () => {
    const iceIdx = FRAGMENT_CODE_ONLY.indexOf('col = mix(col, iceColor, iceMask)');
    expect(iceIdx).toBeGreaterThan(0);
    // 깊이 mix 3종은 전부 iceMask mix **앞**에 있어야 한다.
    for (const marker of [
      'float depthEdgeHi = mix(',
      'vec3 oceanCol = baseColor * mix(',
      'col = mix(oceanCol, landCol, landMask)',
    ]) {
      expect(FRAGMENT_CODE_ONLY.indexOf(marker)).toBeLessThan(iceIdx);
    }
    // rocky 분기 종료 (desert dispatch) 까지 남은 구간에 col 재대입이 없어야 한다.
    const dispatchIdx = FRAGMENT_CODE_ONLY.indexOf('} else if (uSurfaceType == 1)');
    expect(dispatchIdx).toBeGreaterThan(iceIdx);
    const tail = FRAGMENT_CODE_ONLY.slice(
      iceIdx + 'col = mix(col, iceColor, iceMask)'.length,
      dispatchIdx,
    );
    expect(tail).not.toContain('col =');
  });

  it('U9 — 신규 noise/텍스처 샘플 0: fbm 인자 문자열까지 박제 + texture2D 1회 (D11)', () => {
    // 계수가 아니라 **호출 인자 문자열까지** 박제한다 (계수만 세면 인자 교체를 못 잡는다).
    for (const call of ['fbm(p * 2.4)', 'fbm(p * 3.6)', 'fbm(p * 5.0)']) {
      const hits = PLANET_FRAGMENT_SHADER.split(call).length - 1;
      expect(hits).toBe(1);
    }
    // #1274 §A12.6 — `fbm(p * 4.0)` 은 gas-bands (2) · ice-giant (4) 두 분기에 1회씩 = 2. 한 draw 는
    // 한 분기만 진입하므로 draw 당 fbm 호출은 그대로 1회다 (분기 4 = 분기 2 식의 사본, §A12.5).
    expect(PLANET_FRAGMENT_SHADER.split('fbm(p * 4.0)').length - 1).toBe(2);
    // 정의부 1 + 호출 5 = 6 (Amendment 4 의 5 + ice-giant 분기 1) + #1419 volcanic 1 · icy 2 = 9.
    // 신규 3회는 패턴 분기 안에만 있다 — 인자 문자열은 #1419 테스트 (procedural-planet-surface-catalog) 가 박제.
    // #1512 — 명왕성 (8) · 카론 (9) 분기가 3회씩 더한다 (9 → 15).
    expect((PLANET_FRAGMENT_SHADER.match(/fbm\(/g) ?? []).length).toBe(15);
    expect((PLANET_FRAGMENT_SHADER.match(/texture2D\(/g) ?? []).length).toBe(1);
    expect(PLANET_FRAGMENT_SHADER).toContain('texture2D(uSurfaceMask, vec2(maskU, maskV))');
  });
});

describe('Amendment 8 (#1202) — vWorldPos 공간 계약 (D4, ADR §A8.3)', () => {
  it('U10 — VERTEX 가 vWorldPos 를 world position 으로 산출', () => {
    expect(PLANET_VERTEX_SHADER).toContain('varying vec3 vWorldPos');
    expect(PLANET_VERTEX_SHADER).toContain('vWorldPos = (world * vec4(position, 1.0)).xyz');
  });

  it('U10-b — 기존 두 varying 의 공간이 하나도 바뀌지 않았다 (§A2.3 결정 2 불파괴)', () => {
    // vNormal = world / vLocalPos = local. vWorldPos 는 **제3의 공간**이고 이 둘을 건드리지 않는다.
    expect(PLANET_VERTEX_SHADER).toContain('vLocalPos = normalize(position)');
    expect(PLANET_VERTEX_SHADER).toContain('vNormal = normalize((world * vec4(normal, 0.0)).xyz)');
  });

  it('U11 — vWorldPos 가 절차 패턴 입력에 도달하지 않는다 (공간 오용 정적 차단)', () => {
    // FRAGMENT 에서 vWorldPos 의 유일한 소비처는 viewDir 산출이어야 한다. 절차 패턴 입력
    // (p / maskU / maskV / continents / latJ) 로 새면 패턴이 공간에 고정돼 mesh 가 미끄러진다.
    const uses = FRAGMENT_CODE_ONLY.split('vWorldPos').length - 1;
    expect(uses).toBe(2); // varying 선언 1 + viewDir 산출 1
    expect(FRAGMENT_CODE_ONLY).toContain('vec3 viewDir = normalize(cameraPosition - vWorldPos)');
    // 절차 패턴의 입력은 여전히 vLocalPos 파생 p 뿐이다.
    expect(FRAGMENT_CODE_ONLY).toContain('vec3 p = normalize(vLocalPos)');
    for (const consumer of ['fbm(p *', 'atan(p.z, p.x)', 'acos(clamp(p.y, -1.0, 1.0))']) {
      expect(FRAGMENT_CODE_ONLY).toContain(consumer);
    }
  });
});

describe('Amendment 8 (#1202) — rim GLSL 배선 계약 (D1/D5, ADR §A8.4·A8.5)', () => {
  it('U12 — rim 3줄 + 합성 1줄이 박제 그대로', () => {
    expect(FRAGMENT_CODE_ONLY).toContain('float rimGeom = 1.0 - clamp(dot(N, viewDir), 0.0, 1.0)');
    expect(FRAGMENT_CODE_ONLY).toContain('float rimFall = pow(rimGeom, rimFalloff)');
    // D1 핵심 — 광원각 항. 인자가 ndl 이라는 것까지 박제한다 (시선각만의 함수가 아니다).
    expect(FRAGMENT_CODE_ONLY).toContain('float rimLight = smoothstep(rimNdlLo, rimNdlHi, ndl)');
    expect(FRAGMENT_CODE_ONLY).toContain('rim = rimStrength * rimFall * rimLight');
    expect(FRAGMENT_CODE_ONLY).toContain('col += rimColor * rim');
  });

  it('U12-b — rim 계산은 rocky 분기 **안**, 합성은 분기 **밖** (§A8.4 비-rocky 비용 격리)', () => {
    // `if (uSurfaceType == 0) {` 는 정확히 2회 나온다 — ① 분기 밖 continents 사전 계산
    // (Amendment 4 §결정 5) ② 표면 타입 분기(dispatch). rim 이 속해야 할 곳은 ② 다.
    const rockyOccurrences = FRAGMENT_CODE_ONLY.split('if (uSurfaceType == 0) {').length - 1;
    expect(rockyOccurrences).toBe(2);
    const rockyIdx = FRAGMENT_CODE_ONLY.lastIndexOf('if (uSurfaceType == 0) {');
    const dispatchIdx = FRAGMENT_CODE_ONLY.indexOf('} else if (uSurfaceType == 1)');
    const rimCalcIdx = FRAGMENT_CODE_ONLY.indexOf('rim = rimStrength * rimFall * rimLight');
    const compositeIdx = FRAGMENT_CODE_ONLY.indexOf('col += rimColor * rim');
    expect(rockyIdx).toBeGreaterThan(0);
    expect(rimCalcIdx).toBeGreaterThan(rockyIdx);
    expect(rimCalcIdx).toBeLessThan(dispatchIdx); // rocky 분기 안
    expect(compositeIdx).toBeGreaterThan(dispatchIdx); // 분기 밖
    // 비-rocky 가 rim 을 0 으로 받는 유일한 근거 — 분기 앞 초기화.
    // #1274 리뷰 B1 라운드 2 — 우변까지 완전 일치 (접두 indexOf 는 `= 0.0 + x` 를 초기화로 인정했다).
    const initIdx = FRAGMENT_CODE_ONLY.search(/\bfloat\s+rim\s*=\s*0\.0\s*;/);
    expect(initIdx).toBeGreaterThan(0);
    expect(initIdx).toBeLessThan(rockyIdx);
  });

  it('U12-c — 합성 위치: col *= shade **뒤**, 밝은 끝 곡선 **앞** (§A8.5 · #1445 결정 4)', () => {
    const shadeIdx = FRAGMENT_CODE_ONLY.indexOf('col *= shade');
    const compositeIdx = FRAGMENT_CODE_ONLY.indexOf('col += rimColor * rim');
    const toneIdx = FRAGMENT_CODE_ONLY.indexOf('col = clamp(bodyTone(col)');
    expect(shadeIdx).toBeGreaterThan(0);
    expect(compositeIdx).toBeGreaterThan(shadeIdx);
    expect(toneIdx).toBeGreaterThan(compositeIdx);
  });

  it('U12-d — 합성은 **가산**이다 (mix 금지 — §A8.11 재검토 조건 5 에 대기 중인 안)', () => {
    expect(FRAGMENT_CODE_ONLY).not.toContain('mix(col, rimColor');
    expect(FRAGMENT_CODE_ONLY).not.toContain('mix(col.rgb, rimColor');
  });

  it('U13 — rim uniform 6종 GLSL 선언 (cameraPosition auto-bind 포함)', () => {
    for (const decl of [
      'uniform vec3 cameraPosition',
      'uniform vec3 rimColor',
      'uniform float rimStrength',
      'uniform float rimFalloff',
      'uniform float rimNdlLo',
      'uniform float rimNdlHi',
    ]) {
      expect(PLANET_FRAGMENT_SHADER).toContain(decl);
    }
  });

  it('U14 — rim 은 신규 noise/텍스처 샘플을 쓰지 않는다 (D5 — U9 총계 불변의 국소 근거)', () => {
    const rockyStart = FRAGMENT_CODE_ONLY.indexOf('vec3 viewDir = normalize(cameraPosition');
    const rimBlock = FRAGMENT_CODE_ONLY.slice(
      rockyStart,
      FRAGMENT_CODE_ONLY.indexOf('} else if (uSurfaceType == 1)'),
    );
    expect(rimBlock.length).toBeGreaterThan(0);
    expect(rimBlock).not.toContain('fbm(');
    expect(rimBlock).not.toContain('texture2D(');
    // ndl 재계산 금지 — 광원식에서 이미 계산된 값을 재사용한다 (volt #21).
    expect((FRAGMENT_CODE_ONLY.match(/float ndl = /g) ?? []).length).toBe(1);
  });
});

describe('Amendment 8 (#1202) — rim 미학 상수 SSoT + 정의역 불변식 (#69 drift 가드)', () => {
  it('U15 — 박제값 (drift 시 시각 회귀 — 값 변경 시 verify:1202 재측정 의무)', () => {
    expect(RIM_COLOR_RGB).toEqual({ r: 0.35, g: 0.55, b: 1.0 });
    expect(RIM_STRENGTH).toBe(0.35); // #1445 — 0.5 에서 낮춤 (노출에 맞춤)
    expect(RIM_FALLOFF).toBe(3.0);
    expect(RIM_NDL_LO).toBe(-0.25);
    expect(RIM_NDL_HI).toBe(0.15);
  });

  it('U16 — RIM_FALLOFF > 0 (pow(0.0, 0.0) 미정의 차단 — §A8.10 각주)', () => {
    // GLSL 명세상 pow 는 x < 0, 또는 x == 0 && y <= 0 에서 미정의다. rimGeom 은 clamp 로
    // [0,1] 이 보장되므로 남는 축은 지수뿐이고, 셰이더 방어 분기 대신 여기서 fail-fast 한다.
    expect(RIM_FALLOFF).toBeGreaterThan(0);
  });

  it('U17 — RIM_NDL_LO < RIM_NDL_HI (smoothstep edge0 < edge1 불변식)', () => {
    expect(RIM_NDL_LO).toBeLessThan(RIM_NDL_HI);
  });

  it('U18 — RIM_NDL_LO 는 음수 (§A8.13 — terminator 박명 호)', () => {
    // ⚠️ 근거는 설계 라운드 2 의 「저위상각에서 rim 이 사라진다」가 **아니다** — 그 산식은
    // 직교 근사라 근접 관측에서 반증됐다 (상수 선언부 주석의 실측 참조).
    // 실측 근거: 림 밴드의 ndl −0.2 / −0.1 / 0.0 구간에서 LO = −0.25 는 rim 기여
    // 0.00813 / 0.04764 / 0.10006 을 내지만 LO = +0.05 는 셋 다 0 이다 (박명 호 소멸).
    //
    // ⚠️ **이 단위 테스트만으로는 위 근거가 지켜지지 않는다.** 「음수」는 필요조건일 뿐이고
    // `LO = -0.05` 도 통과하는데 박명 호는 실측 `0.00254` 로 baseline `0.06086` 의 4.2% 만 남는다.
    // 그 축을 닫는 것은 `verify:1202-atmosphere-rim` 의 **G6 (박명 호 rim 기여 ≥ 0.02)** 이고,
    // 본 assert 는 정의역 불변식(부호)만 고정한다.
    expect(RIM_NDL_LO).toBeLessThan(0);
  });

  it('U19 — rim 색은 레일리 우세 (B > G > R) — 채도 게이트 G4 가 이 낙차에 의존', () => {
    expect(RIM_COLOR_RGB.b).toBeGreaterThan(RIM_COLOR_RGB.g);
    expect(RIM_COLOR_RGB.g).toBeGreaterThan(RIM_COLOR_RGB.r);
    // ⚠️ 「보라/마젠타 anti-pattern 회피 (G >= min(R,B))」 assert 는 **삭제했다** — 위 두 줄이
    // `b > g > r` 을 못박으므로 `min(r, b) = r` 이고 `g > r` 이 그 부등식을 함의한다. 즉 어떤
    // 입력에서도 실패할 수 없는 줄이었다 (초록인데 아무것도 안 지키는 assert).
  });
});
