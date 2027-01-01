/**
 * #1512 — 명왕성 · 카론 표면: 지형 위치와 서로 마주 보는 방향.
 *
 *   1. 지형 표 — 지도에서 읽은 대표 지점이 알맞은 지형 안에 있다 (노이즈 제외).
 *   2. 셰이더 — 표의 좌표가 GLSL 에 그대로 들어간다.
 *   3. 방향 — 여러 날짜에서 경도 0° 가 상대를 향하고, 자전축 · 회전 방향이 궤도와 맞는다.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ArcRotateCamera,
  NullEngine,
  Quaternion,
  Scene,
  Vector3,
  type AbstractMesh,
} from '@babylonjs/core';
import { getSolarSystem } from '../ephemeris/solar-system-loader.js';
import {
  CHARON_BRANCH_GLSL,
  PLUTO_BRANCH_GLSL,
  PLUTO_FEATURES,
  plutoRegionStrength,
  type PlutoRegion,
} from './pluto-surface.js';
import { PLANET_FRAGMENT_SHADER, SurfaceType } from './procedural-planet-shader.js';
import { computeMutualLockQuaternion, orbitNormalInScene } from './self-rotation.js';
import { createSolarSystemScene, type SolarSystemSceneHandles } from './solar-system-scene.js';

const DEG = Math.PI / 180;

describe('#1512 명왕성 지형 위치 — NASA PIA11707 에서 읽은 지점', () => {
  // [지점, 동경, 북위, 있어야 할 지형]. 경도는 지도 표기 (0 ~ 360) 그대로 — 표의 ±180 표기와 섞여도 같아야 한다.
  const LANDMARKS: ReadonlyArray<[string, number, number, PlutoRegion | null]> = [
    ['스푸트니크 평원 중심', 178.7, 19.5, 'left'],
    ['스푸트니크 평원 남쪽 끝 부근', 183, -12, 'left'],
    ['하트 오른쪽', 215, 15, 'right'],
    ['적갈색 띠 서쪽', 50, -3, 'dark'],
    ['적갈색 띠 가운데', 110, -5, 'dark'],
    ['적갈색 띠 동쪽', 155, -5, 'dark'],
    ['하트 남동쪽 어두운 얼룩', 208, -13, 'dark'],
    ['북극', 0, 88, null],
    ['카론을 향한 면의 북반구', 0, 30, null],
  ];
  it.each(LANDMARKS)('%s (%f°E, %f°)', (_name, lon, lat, expected) => {
    for (const region of ['dark', 'right', 'left'] as const) {
      const strength = plutoRegionStrength(region, lon, lat);
      if (region === expected) expect(strength, region).toBeGreaterThan(0.8);
      // 나중에 덮는 지형만 배타적이다 (`dark → right → left`). 아래에 깔린 것은 보이지 않는다.
      else if (expected !== 'left' && !(expected === 'right' && region === 'dark')) {
        expect(strength, region).toBeLessThan(0.2);
      }
    }
  });

  it('촬영되지 않은 남위 40° 아래에는 지형을 두지 않는다', () => {
    for (let lon = -180; lon < 180; lon += 5) {
      for (let lat = -90; lat <= -40; lat += 5) {
        for (const region of ['dark', 'right', 'left'] as const) {
          expect(plutoRegionStrength(region, lon, lat), `${region} ${lon} ${lat}`).toBe(0);
        }
      }
    }
  });

  it('표의 지형이 빠짐없이 셰이더에 있다', () => {
    expect(PLUTO_BRANCH_GLSL.match(/regionEllipse\(/g)).toHaveLength(PLUTO_FEATURES.length);
    for (const [type, body] of [
      [SurfaceType.Pluto, PLUTO_BRANCH_GLSL],
      [SurfaceType.Charon, CHARON_BRANCH_GLSL],
    ] as const) {
      expect(PLANET_FRAGMENT_SHADER).toContain(`} else if (uSurfaceType == ${type}) {${body}`);
    }
    expect(PLUTO_BRANCH_GLSL).toContain('vec2(176.0, 25.0), vec2(18.0, 22.0)');
    // GLSL 은 `smoothstep` 의 첫 인자가 둘째보다 크면 결과가 정해지지 않는다.
    for (const [, lo, hi] of PLANET_FRAGMENT_SHADER.matchAll(
      /smoothstep\((-?[\d.]+), (-?[\d.]+),/g,
    )) {
      expect(Number(lo)).toBeLessThan(Number(hi));
    }
  });
});

describe('#1512 computeMutualLockQuaternion', () => {
  const run = (toPartner: Vector3, pole: Vector3): Quaternion | null => {
    const out = new Quaternion();
    return computeMutualLockQuaternion(toPartner, pole, new Vector3(), new Vector3(), out)
      ? out
      : null;
  };
  it('극축과 나란하거나 길이가 0 이면 방향을 바꾸지 않는다', () => {
    const pole = new Vector3(0, 1, 0);
    expect(run(new Vector3(0, 5, 0), pole)).toBeNull();
    expect(run(Vector3.Zero(), pole)).toBeNull();
    expect(run(new Vector3(3, 5, 0), pole)).not.toBeNull();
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

describe('#1512 장면 — 명왕성과 카론이 늘 같은 면을 마주 본다', () => {
  const T0 = 2461406;
  const PERIOD_DAYS = 6.387;
  const globalWithCanvas = globalThis as { OffscreenCanvas?: unknown };
  let saved: unknown;
  let scene: Scene;
  let handles: SolarSystemSceneHandles;
  const make = (selfRotation: boolean): SolarSystemSceneHandles =>
    createSolarSystemScene(scene, { initialJulianDate: T0, surfaceDetail: true, selfRotation });
  beforeAll(() => {
    saved = globalWithCanvas.OffscreenCanvas;
    globalWithCanvas.OffscreenCanvas = StubOffscreenCanvas;
    scene = new Scene(new NullEngine());
    scene.activeCamera = new ArcRotateCamera('cam', 0, 1, 50, Vector3.Zero(), scene);
    handles = make(true);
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
  const angleDeg = (a: Vector3, b: Vector3): number =>
    Math.acos(Math.min(1, Math.max(-1, Vector3.Dot(a.normalizeToNew(), b.normalizeToNew())))) / DEG;
  const pair = (): [AbstractMesh, AbstractMesh] => [
    handles.meshes.get('pluto')!,
    handles.meshes.get('charon')!,
  ];

  it('경도 0° 와 상대 방향의 차이가 1° 이하다 — 1년 안팎의 여러 날짜와 24년 뒤', () => {
    for (const days of [0, 1.6, 3.2, 4.8, 100.3, 365.25, -400, 9000]) {
      handles.updateAt(T0 + days);
      const [pluto, charon] = pair();
      const toCharon = charon.position.subtract(pluto.position);
      expect(angleDeg(axis(pluto, Vector3.Right()), toCharon), `명왕성 ${days}`).toBeLessThan(1);
      expect(
        angleDeg(axis(charon, Vector3.Right()), toCharon.negate()),
        `카론 ${days}`,
      ).toBeLessThan(1);
    }
  });

  it('북극은 카론 궤도의 법선이고, 자전은 동쪽으로 돈다', () => {
    handles.updateAt(T0);
    const [pluto, charon] = pair();
    const normal = orbitNormalInScene(
      getSolarSystem().bodies.find((b) => b.id === 'charon')!.orbit!,
      new Vector3(),
    );
    const before = axis(pluto, Vector3.Right());
    const east = axis(pluto, new Vector3(0, 0, 1));
    expect(angleDeg(axis(pluto, Vector3.Up()), normal)).toBeLessThan(0.01);
    expect(angleDeg(axis(charon, Vector3.Up()), normal)).toBeLessThan(0.01);
    handles.updateAt(T0 + PERIOD_DAYS / 4);
    // 1/4 바퀴 뒤 경도 0° 는 처음의 동경 90° 가 있던 쪽에 온다.
    expect(angleDeg(before, axis(pluto, Vector3.Right()))).toBeCloseTo(90, 0);
    expect(angleDeg(east, axis(pluto, Vector3.Right()))).toBeLessThan(1);
  });

  it('2027년 초 태양은 명왕성 북위 약 60° 위에 있다 (북극이 뒤집히지 않았다)', () => {
    handles.updateAt(T0);
    const [pluto] = pair();
    const toSun = handles.meshes.get('sun')!.position.subtract(pluto.position);
    const latitude = 90 - angleDeg(axis(pluto, Vector3.Up()), toSun);
    expect(latitude).toBeGreaterThan(55);
    expect(latitude).toBeLessThan(65);
  });

  it('자전을 끄면 (selfRotation=false) 회전하지 않는다', () => {
    const still = make(false);
    still.updateAt(T0 + 1);
    expect(still.meshes.get('pluto')!.rotationQuaternion).toBeNull();
    still.dispose();
  });
});
