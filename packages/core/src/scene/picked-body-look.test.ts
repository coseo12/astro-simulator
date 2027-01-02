/** #1527 — 저성능 모드 (강제 low) 에서 고른 천체만 공으로 그린다. */
import { ArcRotateCamera, NullEngine, Scene, Vector3 } from '@babylonjs/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSolarSystemScene, type PickedBodyLook } from './solar-system-scene.js';

// NullEngine 은 점의 원형 마스크를 그릴 2D 캔버스가 없다 — 테스트는 어떤 메시가 보이는지만 본다.
vi.mock('./billboard-alpha-mask.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getOrCreateBillboardAlphaMask: () => null,
}));

const J2000 = 2_451_545.0;
/** 화면용 확대 배율 — 점은 이 배율을 받지 않는다 (#1527 의 원인). */
const BODY_SCALE = 2000;
const FADE_MARGIN_MS = 10_000;
const cleanups: (() => void)[] = [];
afterEach(() => {
  vi.restoreAllMocks();
  for (const cleanup of cleanups.splice(0)) cleanup();
});

function setup(look?: PickedBodyLook) {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const camera = new ArcRotateCamera('cam', 0, Math.PI / 3, 35, Vector3.Zero(), scene);
  scene.activeCamera = camera;
  const handles = createSolarSystemScene(scene, {
    surfaceDetail: false,
    starfield: false,
    initialJulianDate: J2000,
    bodyScale: () => BODY_SCALE,
  });
  cleanups.push(() => {
    handles.dispose();
    scene.dispose();
    engine.dispose();
  });
  let now = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  const settle = () => {
    // 화면 크기 판정이 카메라 행렬을 읽는다 — 실제 렌더에서는 엔진이 프레임마다 갱신한다.
    scene.updateTransformMatrix(true);
    handles.runFramePass();
    now += FADE_MARGIN_MS;
    handles.runFramePass();
  };
  /** 이 천체의 메시 가운데 실제로 보이는 것. */
  const shown = (id: string) =>
    [id, `${id}-lod-mid`, `${id}-lod-low`, `${id}-lod-plain`].filter(
      (name) => scene.getMeshByName(name)?.isVisible,
    );
  const radius = (name: string) => {
    const mesh = scene.getMeshByName(name)!;
    mesh.computeWorldMatrix(true);
    return mesh.getBoundingInfo().boundingBox.extendSize.x * mesh.absoluteScaling.x;
  };
  /** 고르고, 화면에 크게 보이는 거리로 다가간다. */
  const pick = (id: string) => {
    handles.setFocusOrigin(id);
    const distance = radius(id) * 4;
    camera.setTarget(scene.getMeshByName(id)!.getAbsolutePosition().clone());
    camera.radius = distance;
    settle();
  };
  handles.setLodOverride('low', look);
  settle();
  return { scene, camera, handles, pick, radius, settle, shown };
}

describe('고른 천체의 모습', () => {
  it('고르지 않으면 모두 점이다', () => {
    const { handles, shown } = setup('surface');
    expect(handles.getLodStats()).toMatchObject({ override: 'low', high: 0, mid: 0 });
    expect(shown('earth')).toEqual(['earth-lod-low']);
  });

  it.each([
    ['surface', 'jupiter'],
    ['plain', 'jupiter-lod-plain'],
    [undefined, 'jupiter-lod-low'],
  ] as const)('%s → %s 만 보인다', (look, expected) => {
    const { pick, shown } = setup(look);
    pick('jupiter');
    expect(shown('jupiter')).toEqual([expected]);
    expect(shown('mars')).toEqual(['mars-lod-low']);
  });

  it('다른 천체를 고르면 앞의 천체는 점으로 돌아가고, 전체 보기로 나가면 모두 점이 된다', () => {
    const { handles, pick, settle, shown } = setup('plain');
    pick('earth');
    pick('mars');
    expect(shown('earth')).toEqual(['earth-lod-low']);
    expect(shown('mars')).toEqual(['mars-lod-plain']);
    handles.clearFocus();
    settle();
    expect(shown('mars')).toEqual(['mars-lod-low']);
  });

  it('자유 시점으로 바꿔도 공으로 남는다', () => {
    const { handles, pick, settle, shown } = setup('plain');
    pick('earth');
    handles.detachFocus();
    settle();
    expect(shown('earth')).toEqual(['earth-lod-plain']);
  });

  it.each(['surface', 'plain'] as const)('%s: 너무 작게 보일 만큼 멀어지면 점이 된다', (look) => {
    const { camera, pick, settle, shown } = setup(look);
    pick('earth');
    expect(shown('earth')).not.toEqual(['earth-lod-low']);
    camera.radius *= 1000;
    settle();
    expect(shown('earth')).toEqual(['earth-lod-low']);
  });

  it('무늬 없는 공은 원래 공과 크기가 같고 눌러서 고를 수 있으며, 장면과 함께 지워진다', () => {
    const { scene, handles, pick, radius } = setup('plain');
    pick('saturn');
    expect(radius('saturn-lod-plain')).toBeCloseTo(radius('saturn'), 6);
    const plain = scene.getMeshByName('saturn-lod-plain')!;
    expect(plain.parent).toBe(scene.getMeshByName('saturn'));
    expect(plain.metadata).toMatchObject({ bodyId: 'saturn' });
    handles.dispose();
    expect(plain.isDisposed()).toBe(true);
  });
});
