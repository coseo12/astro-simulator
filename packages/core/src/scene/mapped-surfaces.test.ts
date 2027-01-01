/**
 * #1517 — 화성 · 목성 · 달 표면: 지형 위치와 달의 방향.
 *
 *   1. 지형 표 — 지도에서 읽은 대표 지점이 알맞은 지형 안에 있다 (노이즈 제외).
 *   2. 셰이더 — 표의 좌표가 GLSL 에 그대로 들어간다.
 *   3. 방향 — 여러 날짜에서 달의 경도 0° 가 지구를 향하고, 북극이 뒤집히지 않았다.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ArcRotateCamera, NullEngine, Scene, Vector3, type AbstractMesh } from '@babylonjs/core';
import {
  JUPITER_BRANCH_GLSL,
  JUPITER_RED_SPOT,
  MARS_BRANCH_GLSL,
  MARS_BRIGHT,
  MARS_BRIGHT_SOFT,
  MARS_CANYON,
  MARS_CANYON_SOFT,
  MARS_DARK,
  MARS_DARK_SOFT,
  MOON_BRANCH_GLSL,
  MOON_MARE_SOFT,
  MOON_MARIA,
  spotStrength,
  type Spot,
} from './mapped-surfaces.js';
import { PLANET_FRAGMENT_SHADER, SurfaceType } from './procedural-planet-shader.js';
import { createSolarSystemScene, type SolarSystemSceneHandles } from './solar-system-scene.js';

const DEG = Math.PI / 180;

describe('#1517 지형 위치 — 전구 지도에서 읽은 지점', () => {
  const at = (list: readonly Spot[], soft: number, lon: number, lat: number): number =>
    spotStrength(list, soft, lon, lat);

  // 경도는 지도 표기 (동경 0 ~ 360) 그대로 — 표의 ±180 표기와 섞여도 같아야 한다.
  it.each([
    ['시르티스 대평원', 69.5, 9, 'dark'],
    ['메리디아니', 2, -3, 'dark'],
    ['아키달리아', 330, 47, 'dark'],
    ['시레눔', 224, -33, 'dark'],
    ['헬라스 분지', 70, -42, 'bright'],
    ['아르기레 분지', 317, -50, 'bright'],
    ['올림푸스 산 부근', 226, 18, null],
  ] as const)('화성 %s (%f°E, %f°)', (_name, lon, lat, expected) => {
    const dark = at(MARS_DARK, MARS_DARK_SOFT, lon, lat);
    const bright = at(MARS_BRIGHT, MARS_BRIGHT_SOFT, lon, lat);
    if (expected === 'dark') expect(dark).toBeGreaterThan(0.6);
    else expect(dark).toBeLessThan(0.2);
    if (expected === 'bright') expect(bright).toBeGreaterThan(0.6);
  });

  it('마리네리스 협곡은 서경 90 ~ 50° 의 적도 바로 남쪽이다', () => {
    expect(at(MARS_CANYON, MARS_CANYON_SOFT, 285, -7)).toBeGreaterThan(0.6);
    expect(at(MARS_CANYON, MARS_CANYON_SOFT, 75, -7)).toBe(0);
    expect(at(MARS_CANYON, MARS_CANYON_SOFT, 285, 7)).toBe(0);
  });

  it.each([
    ['비의 바다', -16, 33, true],
    ['폭풍의 대양', -57, 18, true],
    ['고요의 바다', 31, 8, true],
    ['위난의 바다', 59, 17, true],
    ['모스크바의 바다', 148, 27, true],
    ['남쪽 고지 (티코 부근)', -11, -43, false],
    ['뒷면 고지', 180, 10, false],
    ['위난의 바다의 거울상 자리', -59, -17, false],
  ] as const)('달 %s (%f°E, %f°)', (_name, lon, lat, isMare) => {
    const mare = at(MOON_MARIA, MOON_MARE_SOFT, lon, lat);
    if (isMare) expect(mare).toBeGreaterThan(0.8);
    else expect(mare).toBeLessThan(0.1);
  });

  it('목성의 대적점은 남반구에 있고 동서로 길다', () => {
    expect(JUPITER_RED_SPOT.lat).toBeLessThan(-15);
    expect(JUPITER_RED_SPOT.lat).toBeGreaterThan(-28);
    expect(JUPITER_RED_SPOT.lonRadius).toBeGreaterThan(JUPITER_RED_SPOT.latRadius);
    expect(JUPITER_BRANCH_GLSL).toContain('lonLatDelta(lonLat, vec2(-50.0, -21.5))');
  });

  it('표의 지형이 빠짐없이 제 분기에 있다', () => {
    const count = (glsl: string): number => glsl.match(/mapSpot\(/g)?.length ?? 0;
    expect(count(MARS_BRANCH_GLSL)).toBe(
      MARS_DARK.length + MARS_BRIGHT.length + MARS_CANYON.length,
    );
    expect(count(MOON_BRANCH_GLSL)).toBe(MOON_MARIA.length);
    for (const [type, body] of [
      [SurfaceType.Mars, MARS_BRANCH_GLSL],
      [SurfaceType.Jupiter, JUPITER_BRANCH_GLSL],
      [SurfaceType.Moon, MOON_BRANCH_GLSL],
    ] as const) {
      expect(PLANET_FRAGMENT_SHADER).toContain(`  if (uSurfaceType == ${type}) {${body}`);
    }
  });
});

// 거울상 · 남북 반전은 표가 옳아도 좌표 식 한 줄로 생긴다.
describe('#1517 셰이더 좌표 — 좌우와 남북', () => {
  it('화성 · 목성은 X 축 반 바퀴 회전으로 북극을 세우고, 달은 local 좌표를 그대로 쓴다', () => {
    for (const glsl of [MARS_BRANCH_GLSL, JUPITER_BRANCH_GLSL]) {
      expect(glsl).toContain('vec3 g = vec3(p.x, -p.y, -p.z);');
    }
    expect(MOON_BRANCH_GLSL).toContain('vec3 g = p;');
    for (const glsl of [MARS_BRANCH_GLSL, JUPITER_BRANCH_GLSL, MOON_BRANCH_GLSL]) {
      expect(glsl).toContain('float lat = asin(clamp(g.y, -1.0, 1.0)) * 57.29578;');
      expect(glsl).toContain('vec2 lonLat = vec2(atan(g.z, g.x) * 57.29578, lat);');
    }
  });

  it('티코의 광조는 앞면 남서쪽에서 나온다', () => {
    const [x, y, z] = /near = dot\(p, vec3\(([^)]+)\)/
      .exec(MOON_BRANCH_GLSL)![1]!
      .split(',')
      .map(Number) as [number, number, number];
    expect(Math.atan2(z, x) / DEG).toBeCloseTo(-11.4, 1);
    expect(Math.asin(y) / DEG).toBeCloseTo(-43.3, 1);
  });

  it('목성의 색 표는 남에서 북으로 이어지고, 가장 짙은 띠는 북적도대다', () => {
    const rows = [
      ...JUPITER_BRANCH_GLSL.matchAll(
        /mix\(col, vec3\(([^)]+)\), smoothstep\(([-\d.]+), ([-\d.]+), bandLat\)\)/g,
      ),
    ].map(([, rgb, from, to]) => ({
      sum: rgb!.split(',').reduce((acc, v) => acc + Number(v), 0),
      from: Number(from),
      to: Number(to),
    }));
    expect(rows.length).toBeGreaterThan(30);
    rows.forEach((row, i) => {
      expect(row.from).toBeLessThan(row.to);
      if (i > 0) expect(row.from).toBe(rows[i - 1]!.to);
    });
    const darkest = rows.reduce((a, b) => (b.sum < a.sum ? b : a));
    expect(darkest.to).toBeGreaterThan(6);
    expect(darkest.to).toBeLessThan(19);
  });

  it('정의되지 않는 연산을 쓰지 않는다 — 음수일 수 있는 밑의 pow · 정수 리터럴', () => {
    for (const glsl of [MARS_BRANCH_GLSL, JUPITER_BRANCH_GLSL, MOON_BRANCH_GLSL]) {
      for (const [, base] of glsl.matchAll(/pow\((.{0,12})/g)) expect(base).toMatch(/^length\(/);
      expect(glsl).not.toMatch(/vec[23]\([^()]*(?<![\w.])\d+(?![\w.])[^()]*\)/);
    }
  });
});

// 절차 표면의 1×1 placeholder 가 `OffscreenCanvas` 를 쓴다 (`plain-surface.test.ts` 와 같은 처리).
class StubOffscreenCanvas {
  constructor(
    public width: number,
    public height: number,
  ) {}
  getContext(): unknown {
    return new Proxy({} as Record<string | symbol, unknown>, {
      get: (target, key) =>
        key in target ? target[key] : () => ({ data: new Uint8ClampedArray(4) }),
      set: (target, key, value) => {
        target[key] = value;
        return true;
      },
    });
  }
}

describe('#1517 장면 — 달은 늘 같은 면을 지구로 향한다', () => {
  const T0 = 2461406;
  const PERIOD_DAYS = 27.32;
  const globalWithCanvas = globalThis as { OffscreenCanvas?: unknown };
  let saved: unknown;
  let scene: Scene;
  let handles: SolarSystemSceneHandles;
  beforeAll(() => {
    saved = globalWithCanvas.OffscreenCanvas;
    globalWithCanvas.OffscreenCanvas = StubOffscreenCanvas;
    scene = new Scene(new NullEngine());
    scene.activeCamera = new ArcRotateCamera('cam', 0, 1, 50, Vector3.Zero(), scene);
    handles = createSolarSystemScene(scene, {
      initialJulianDate: T0,
      surfaceDetail: true,
      selfRotation: true,
    });
  });
  afterAll(() => {
    handles.dispose();
    const engine = scene.getEngine();
    scene.dispose();
    engine.dispose();
    globalWithCanvas.OffscreenCanvas = saved;
  });

  const axis = (mesh: AbstractMesh, local: Vector3): Vector3 =>
    local.applyRotationQuaternion(mesh.rotationQuaternion!).normalize();

  /** 달 표면에서 본 지구의 경위도 (도). */
  const subEarth = (): { lon: number; lat: number } => {
    const moon = handles.meshes.get('moon')!;
    const to = handles.meshes.get('earth')!.position.subtract(moon.position).normalize();
    const x = Vector3.Dot(to, axis(moon, Vector3.Right()));
    const z = Vector3.Dot(to, axis(moon, new Vector3(0, 0, 1)));
    return {
      lon: Math.atan2(z, x) / DEG,
      lat: Math.asin(Vector3.Dot(to, axis(moon, Vector3.Up()))) / DEG,
    };
  };

  it('지구는 늘 경도 0° 위에 있다 — 1년 안팎의 여러 날짜와 24년 뒤', () => {
    for (const days of [0, 3.5, 9, 14, 20.2, 100.3, 365.25, -400, 9000]) {
      handles.updateAt(T0 + days);
      const { lon, lat } = subEarth();
      expect(Math.abs(lon), `${days}`).toBeLessThan(1);
      // 궤도가 황도에서 5.1° 기울어 위도 쪽으로만 흔들린다.
      expect(Math.abs(lat), `${days}`).toBeLessThan(5.5);
    }
  });

  it('동경 90° 는 달이 나아가는 방향의 반대쪽이고, 북극은 황도의 북쪽이다', () => {
    handles.updateAt(T0);
    const moon = handles.meshes.get('moon')!;
    const east = axis(moon, new Vector3(0, 0, 1));
    // 장면은 황도의 z 를 뒤집어 놓는다 (#1366) — 황도의 북쪽은 장면 −Z 다.
    expect(axis(moon, Vector3.Up()).z).toBeLessThan(-0.999);
    const relative = (): Vector3 => moon.position.subtract(handles.meshes.get('earth')!.position);
    const before = relative();
    handles.updateAt(T0 + PERIOD_DAYS / 100);
    const motion = relative().subtract(before).normalize();
    // 지구에서 달을 볼 때 달은 동쪽으로 나아가고, 달의 동경 쪽 (위난의 바다) 은 하늘의 서쪽 = 진행 반대쪽이다.
    expect(Vector3.Dot(motion, east)).toBeLessThan(-0.9);
  });
});
