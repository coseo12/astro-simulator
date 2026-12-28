/**
 * #1293 — `getBodyScreenInfo()` (라벨용 화면 투영 pull API) 를 NullEngine scene 에서 잰다.
 *
 * 기준은 Babylon `Vector3.Project` (body-picking 의 화면거리 fallback 이 쓰는 식) 이다 — 라벨이 picking 과 같은
 * 화면 좌표계를 쓰는지가 D4 의 전제다. CSS px 환산은 `getHardwareScalingLevel` 을 고정해 따로 잰다.
 *
 * 절차 표면 · 별 배경을 끈다 — 이 테스트의 판정 대상이 아니고 좌표는 그 옵션과 무관하다. LOD low 의 billboard
 * alpha mask 가 `DynamicTexture` 를 만들어 node 에서 `OffscreenCanvas` 가 필요하다 — 2D 호출을 삼키는 스텁만 둔다
 * (`solar-system-scene-display-toggles.test.ts` 와 같은 처리).
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ArcRotateCamera, Matrix, NullEngine, Scene, Vector3, Viewport } from '@babylonjs/core';
import { AU } from '@astro-simulator/shared';
import { createSolarSystemScene, type SolarSystemSceneHandles } from './solar-system-scene.js';
import { getSolarSystem } from '../ephemeris/solar-system-loader.js';

const RENDER_WIDTH = 1280;
const RENDER_HEIGHT = 720;

interface Fixture {
  engine: NullEngine;
  scene: Scene;
  handles: SolarSystemSceneHandles;
}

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
const globalWithCanvas = globalThis as { OffscreenCanvas?: unknown };
let savedOffscreenCanvas: unknown;
beforeAll(() => {
  savedOffscreenCanvas = globalWithCanvas.OffscreenCanvas;
  globalWithCanvas.OffscreenCanvas = StubOffscreenCanvas;
});
afterAll(() => {
  globalWithCanvas.OffscreenCanvas = savedOffscreenCanvas;
});

const fixtures: Fixture[] = [];
afterEach(() => {
  for (const f of fixtures.splice(0)) {
    f.handles.dispose();
    f.scene.dispose();
    f.engine.dispose();
  }
  vi.restoreAllMocks();
});

function makeScene(options: Parameters<typeof createSolarSystemScene>[1] = {}): Fixture {
  const engine = new NullEngine({
    renderWidth: RENDER_WIDTH,
    renderHeight: RENDER_HEIGHT,
    textureSize: 512,
    deterministicLockstep: false,
    lockstepMaxSteps: 1,
  });
  const scene = new Scene(engine);
  scene.activeCamera = new ArcRotateCamera('cam', 0, Math.PI / 3, 50, Vector3.Zero(), scene);
  const handles = createSolarSystemScene(scene, {
    surfaceDetail: false,
    starfield: false,
    ...options,
  });
  const f = { engine, scene, handles };
  fixtures.push(f);
  return f;
}

/** 렌더 루프 1틱과 같은 순서 — 프레임 위상 → render (행렬 갱신). */
function tick(f: Fixture) {
  f.handles.runFramePass();
  f.scene.render();
}

describe('#1293 getBodyScreenInfo', () => {
  it('runLodPass 전에는 빈 배열', () => {
    const f = makeScene();
    expect(f.handles.getBodyScreenInfo()).toHaveLength(0);
  });

  it('행 = getLodInfo 행 (id 순서 동일) · 좌표 = Vector3.Project (hardwareScaling 1)', () => {
    const f = makeScene();
    tick(f);
    const info = f.handles.getBodyScreenInfo();
    const lod = f.handles.getLodInfo();
    expect(info.map((r) => r.id)).toEqual(lod.map((r) => r.id));
    expect(info.length).toBeGreaterThan(0);

    const viewport = new Viewport(0, 0, RENDER_WIDTH, RENDER_HEIGHT);
    for (const row of info) {
      if (!row.inFront) continue;
      const mesh = f.handles.meshes.get(row.id)!;
      const p = Vector3.Project(
        mesh.getAbsolutePosition(),
        Matrix.Identity(),
        f.scene.getTransformMatrix(),
        viewport,
      );
      expect(row.x).toBeCloseTo(p.x, 2);
      expect(row.y).toBeCloseTo(p.y, 2);
      expect(row.cameraDistance).toBeCloseTo(
        Vector3.Distance(f.scene.activeCamera!.globalPosition, mesh.getAbsolutePosition()),
        6,
      );
    }
    // 태양은 카메라 target (원점) — 화면 중앙.
    const sun = info.find((r) => r.id === 'sun')!;
    expect(sun.onScreen).toBe(true);
    expect(sun.x).toBeCloseTo(RENDER_WIDTH / 2, 1);
    expect(sun.y).toBeCloseTo(RENDER_HEIGHT / 2, 1);
  });

  it('CSS px 환산 — hardwareScalingLevel 0.5 (DPR 2) 면 좌표·반지름이 엔진 px 의 절반', () => {
    const f = makeScene();
    tick(f);
    const engineRows = f.handles.getBodyScreenInfo().map((r) => ({ ...r }));
    vi.spyOn(f.engine, 'getHardwareScalingLevel').mockReturnValue(0.5);
    const cssRows = f.handles.getBodyScreenInfo();
    const lod = f.handles.getLodInfo();
    cssRows.forEach((row, i) => {
      const e = engineRows[i]!;
      expect(row.id).toBe(e.id);
      if (row.inFront) {
        expect(row.x).toBeCloseTo(e.x / 2, 6);
        expect(row.y).toBeCloseTo(e.y / 2, 6);
      }
      expect(row.radius).toBeCloseTo(lod[i]!.screenCoverage * 0.5, 9);
    });
  });

  it('embeddedInParent = 렌더된 위성 구가 렌더된 모체 구 안에 완전히 들어감 (메시 실측 반경 · 모든 행)', () => {
    const f = makeScene();
    tick(f);
    const radius = (id: string) => {
      const m = f.handles.meshes.get(id)!;
      return m.getBoundingInfo().boundingBox.extendSize.x * Math.abs(m.absoluteScaling.x);
    };
    const info = new Map(f.handles.getBodyScreenInfo().map((r) => [r.id, r]));
    let withParent = 0;
    // 모체 관계는 데이터 SSoT 에서 — 판정식을 독립적으로 다시 계산해 대조한다.
    for (const b of getSolarSystem().bodies) {
      const row = info.get(b.id);
      if (!row) continue;
      if (!b.parentId) {
        expect(row.embeddedInParent).toBe(false);
        continue;
      }
      const c = f.handles.meshes.get(b.id)!.getAbsolutePosition();
      const p = f.handles.meshes.get(b.parentId)!.getAbsolutePosition();
      expect(row.embeddedInParent).toBe(
        Vector3.Distance(c, p) + radius(b.id) <= radius(b.parentId),
      );
      withParent += 1;
    }
    expect(withParent).toBeGreaterThan(0);
  });

  it('onScreen = inFront ∧ 중심이 캔버스 안 (모든 행)', () => {
    const f = makeScene();
    tick(f);
    for (const row of f.handles.getBodyScreenInfo()) {
      const inside = row.x >= 0 && row.x <= RENDER_WIDTH && row.y >= 0 && row.y <= RENDER_HEIGHT;
      expect(row.onScreen).toBe(row.inFront && inside);
    }
  });
});

describe('#1472 정지 중 focus 이동 · 질량 변경', () => {
  it('body tier 에서 정지한 채 focus 를 옮겨도 LOD 거리 · 화면 크기가 바로 고른 것과 같다', () => {
    const focus = (f: Fixture, id: string) => {
      f.handles.setFocusOrigin(id);
      f.handles.applyFocusTier(id, 1e6);
      const camera = f.scene.activeCamera as ArcRotateCamera;
      // tier 전환 애니메이션이 거리를 되돌리지 않게 멈추고, 먼 평면은 실제 카메라 (`setupArcRotateCamera`) 와 같게 둔다.
      f.scene.stopAllAnimations();
      camera.maxZ = 1e14;
      camera.target.copyFrom(f.handles.meshes.get(id)!.position);
      camera.radius = 259_080;
      tick(f);
      tick(f);
    };
    const rows = (f: Fixture) =>
      ['pluto', 'charon'].map((id) => f.handles.getLodInfo().find((r) => r.id === id)!);

    // 화면과 비슷한 시각 과장 — 없으면 위성이 어느 경로로든 점이라 비교가 공허하다.
    const options = { bodyScale: () => 1000 };
    const direct = makeScene(options);
    focus(direct, 'pluto');
    const moved = makeScene(options);
    focus(moved, 'ceres');
    focus(moved, 'pluto');
    // #1474 — 정지 중이라 `updateAt` 이 없어도 메시는 이미 명왕성 기준계에 있다.
    expect(moved.handles.meshes.get('pluto')!.position.length()).toBe(0);

    expect(rows(direct)[1]!.level).toBe('high');
    rows(moved).forEach((row, i) => {
      const expected = rows(direct)[i]!;
      expect(row.level).toBe(expected.level);
      expect(row.pxDiameter / expected.pxDiameter).toBeCloseTo(1, 2);
    });
  });

  it('재생 중 — origin 이 메시보다 한 프레임 앞서도 LOD 는 메시가 놓인 기준계로 잰다', () => {
    const at = (...days: number[]) => {
      const f = makeScene({ bodyScale: () => 1000, initialJulianDate: 2_461_402 + days[0]! });
      f.handles.setFocusOrigin('pluto');
      f.handles.applyFocusTier('pluto', 1e6);
      f.scene.stopAllAnimations();
      for (const day of days) f.handles.updateAt(2_461_402 + day);
      const camera = f.scene.activeCamera as ArcRotateCamera;
      camera.maxZ = 1e14;
      camera.radius = 259_080;
      camera.target.copyFrom(f.handles.meshes.get('pluto')!.position);
      tick(f);
      tick(f);
      return f;
    };
    const px = (f: Fixture) => f.handles.getLodInfo().find((r) => r.id === 'charon')!.pxDiameter;
    const playing = at(0, 30);
    // 전제 — 메시가 놓인 기준계와 지금 origin 이 다르다.
    const frame = playing.handles.getBodyReferenceFrame();
    expect(frame.originX).not.toBe(playing.handles.floatingOrigin.originOffset[0]);
    expect(px(playing) / px(at(30))).toBeCloseTo(1, 3);
  });

  it.each(['newton', 'barnes-hut'] as const)(
    '%s — 진행 중 질량을 바꿔도 위치가 이어지고, 이후 궤도는 새 질량을 따른다',
    (physicsEngine) => {
      const start = 2_451_545;
      const run = (...sunMasses: number[]) => {
        const f = makeScene({ physicsEngine, initialJulianDate: start });
        f.handles.setBodyMassMultiplier('sun', 0.5);
        f.handles.updateAt(start + 120);
        const before = f.handles.meshes.get('earth')!.position.clone();
        for (const mass of sunMasses) f.handles.setBodyMassMultiplier('sun', mass);
        f.handles.updateAt(start + 120);
        const after = f.handles.meshes.get('earth')!.position.clone();
        f.handles.updateAt(start + 150);
        return { before, after, later: f.handles.meshes.get('earth')!.position.clone() };
      };
      const changed = run(2);
      const kept = run();
      expect(changed.after.equals(changed.before)).toBe(true);
      // 전제 — 태양이 가벼워 지구가 Kepler 궤도 (약 1 AU) 를 벗어나 있다.
      const kepler = makeScene({ initialJulianDate: start + 120 });
      expect(
        changed.before.length() / kepler.handles.meshes.get('earth')!.position.length(),
      ).toBeGreaterThan(1.3);
      expect(changed.later.length()).toBeLessThan(kept.later.length());
      // 속도도 이어진다 — 바꿨다가 되돌리면 바꾸지 않은 실행과 같은 궤도다.
      const restored = run(2, 0.5);
      expect(Vector3.Distance(restored.later, kept.later) / kept.later.length()).toBeLessThan(1e-6);
    },
  );
});

describe('#1474 origin 이 옮겨질 때 장면과 카메라가 함께 간다', () => {
  const START = 2_461_402;
  const camera = (f: Fixture) => f.scene.activeCamera as ArcRotateCamera;
  /** 카메라 target 에서 본 천체 위치 — 화면에 보이는 배치. */
  const seen = (f: Fixture, id: string) =>
    f.handles.meshes.get(id)!.position.subtract(camera(f).target);
  /** body tier 로 들어가 세레스를 화면 중앙에 두고 정지한 상태. */
  const atCeres = (options: Parameters<typeof makeScene>[0] = {}) => {
    const f = makeScene({ initialJulianDate: START, ...options });
    f.handles.setFocusOrigin('ceres');
    f.handles.applyFocusTier('ceres', 1e6);
    f.scene.stopAllAnimations();
    camera(f).target.copyFrom(f.handles.meshes.get('ceres')!.position);
    camera(f).radius = 259_080;
    tick(f);
    return f;
  };

  it('정지 중 — 화면 배치는 그대로고 새 천체가 원점에 온다. 재생을 시작해도 이어진다', () => {
    const f = atCeres();
    expect(f.handles.getTier()).toBe('body');
    const before = ['ceres', 'pluto', 'sun'].map((id) => seen(f, id));
    f.handles.setFocusOrigin('pluto');
    ['ceres', 'pluto', 'sun'].forEach((id, i) => {
      const drift = Vector3.Distance(seen(f, id), before[i]!) / before[1]!.length();
      expect(drift, id).toBeLessThan(1e-12);
    });
    expect(f.handles.meshes.get('pluto')!.position.length()).toBe(0);
    // 뷰 행렬도 같은 순간 새 자리다 — 다음 렌더 전에 도는 LOD 판정이 읽는다.
    const position = camera(f).globalPosition.clone();
    f.scene.render();
    expect(Vector3.Distance(camera(f).globalPosition, position)).toBeLessThan(1e-6 * 259_080);

    // 도착해서 자유 시점으로 바꾸고 재생 — 같은 시각을 다시 써도 명왕성이 카메라 target 에 남는다.
    camera(f).target.copyFrom(f.handles.meshes.get('pluto')!.position);
    f.handles.detachFocus();
    f.scene.render();
    f.handles.updateAt(START);
    expect(seen(f, 'pluto').length()).toBeLessThan(1);
  });

  it('T1/T2 에서는 origin 을 옮기지 않는다 — 다음 updateAt 에서 천체가 카메라를 떠나지 않는다', () => {
    const f = makeScene({ initialJulianDate: START });
    f.handles.setTier('inner');
    f.handles.setFocusOrigin('earth');
    f.handles.setFocusOrigin('mars');
    expect(f.handles.floatingOrigin.originOffset).toEqual([0, 0, 0]);
    const before = f.handles.meshes.get('mars')!.position.clone();
    f.handles.updateAt(START);
    expect(Vector3.Distance(f.handles.meshes.get('mars')!.position, before)).toBeLessThan(1e-9);
  });

  it('자유 시점 safety net — origin 은 한 번만 옮겨지고 화면 배치가 유지된다', () => {
    const f = atCeres();
    const ceres = [...f.handles.floatingOrigin.originOffset];
    f.handles.detachFocus();
    // 카메라를 임계 (1 AU) 넘게 옮긴다. 렌더 없이 `updateAt` 이 온다 — 전환 도중 자유 시점 진입과 같은 순서.
    camera(f).target.copyFrom(f.handles.meshes.get('sun')!.position.scale(0.7));
    const origins: number[][] = [];
    const before = seen(f, 'sun');
    for (let i = 0; i < 3; i += 1) {
      f.handles.updateAt(START);
      f.scene.render();
      origins.push([...f.handles.floatingOrigin.originOffset]);
    }
    // 전제 — 실제로 옮겨졌다.
    expect(origins[0]).not.toEqual(ceres);
    expect(origins[1]).toEqual(origins[0]);
    expect(origins[2]).toEqual(origins[0]);
    expect(Vector3.Distance(seen(f, 'sun'), before) / before.length()).toBeLessThan(1e-9);
  });

  it.each([
    ['earth', 'body', 1.2, 0.12, 'inner'],
    ['jupiter', 'inner', 5.2, 5.2, 'solar'],
    ['sun', 'inner', 0.2, 0.2, 'body'],
  ] as const)(
    '#1478 자유 시점 줌 crossing — %s 를 보던 자리가 %s 를 떠나도 그대로다',
    (id, from, fromSunAu, fromAnchorAu, to) => {
      const f = makeScene({ initialJulianDate: START });
      if (id !== 'sun') f.handles.setFocusOrigin(id);
      f.handles.setTier(from);
      f.scene.stopAllAnimations();
      f.handles.detachFocus();
      // 천체에서 조금 비껴 본 자리 — 한가운데로 다시 맞추는 것이 아니라 보던 곳을 지킨다.
      const scale = f.handles.getBodyReferenceFrame().scale;
      const aside = new Vector3(0.01, 0.02, 0.03).scale(AU * scale);
      camera(f).target.copyFrom(f.handles.meshes.get(id)!.position).addInPlace(aside);
      const { alpha, beta } = camera(f);
      const before = seen(f, id).scale(1 / scale);
      const pan = (camera(f) as unknown as { movement: { _panVelocity: Vector3 } }).movement
        ._panVelocity;
      pan.set(300, 0, 0);

      f.handles.updateTierByCamera(fromSunAu * AU, fromAnchorAu * AU, from === 'body' ? id : null);
      expect(f.handles.getTier()).toBe(to);
      const newScale = f.handles.getBodyReferenceFrame().scale;
      const after = seen(f, id).scale(1 / newScale);
      expect(Vector3.Distance(after, before) / before.length()).toBeLessThan(1e-6);
      expect([camera(f).alpha, camera(f).beta]).toEqual([alpha, beta]);
      // 끌던 관성도 같은 실제 거리로 — 옛 단위로 남으면 다음 프레임에 보던 곳을 떠난다.
      expect(pan.x / newScale / (300 / scale)).toBeCloseTo(1, 6);
    },
  );
});
