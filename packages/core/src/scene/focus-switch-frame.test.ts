/** #1530 — 천체를 옮길 때 길이 단위 (tier) 가 바뀌어도 카메라는 직전에 보던 자리에서 출발한다. */
import { ArcRotateCamera, NullEngine, Scene, Vector3 } from '@babylonjs/core';
import { afterEach, describe, expect, it } from 'vitest';
import { createSolarSystemScene } from './solar-system-scene.js';

const J2000 = 2_451_545.0;
const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});

function setup() {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const camera = new ArcRotateCamera('cam', 0.4, Math.PI / 3, 35, Vector3.Zero(), scene);
  scene.activeCamera = camera;
  const handles = createSolarSystemScene(scene, {
    surfaceDetail: false,
    starfield: false,
    initialJulianDate: J2000,
  });
  cleanups.push(() => {
    handles.dispose();
    scene.dispose();
    engine.dispose();
  });
  const positionOf = (id: string) => {
    const mesh = scene.getMeshByName(id)!;
    mesh.computeWorldMatrix(true);
    return mesh.getAbsolutePosition().clone();
  };
  /** 단위와 원점에 무관한 카메라 자리 — 태양 · 해왕성 사이 거리로 나눈 상대 위치. */
  const place = () => {
    const unit = Vector3.Distance(positionOf('sun'), positionOf('neptune'));
    camera.getViewMatrix(true);
    return camera.globalPosition.subtract(positionOf('sun')).scale(1 / unit);
  };
  const pick = (id: string, distanceMeters: number) => {
    handles.setFocusOrigin(id);
    handles.applyFocusTier(id, distanceMeters);
  };
  return { camera, handles, pick, place };
}

const FAR_M = 1e11;
const NEAR_M = 1e8;
/** 해왕성 거리의 1억분의 1 (약 45 km). */
const SAME_PLACE = 1e-8;

describe('천체를 옮기는 첫 프레임의 카메라', () => {
  it('전체 보기 → 행성 → 위성 → 행성 → 전체 보기에서 단위가 바뀌어도 자리가 같다', () => {
    const { camera, handles, pick, place } = setup();
    const steps: [string, () => void][] = [
      ['inner', () => pick('jupiter', FAR_M)],
      ['body', () => pick('io', NEAR_M)],
      ['inner', () => pick('jupiter', FAR_M)],
      ['solar', () => handles.clearFocus()],
    ];
    for (const [tier, step] of steps) {
      const before = place();
      step();
      expect(handles.getTier()).toBe(tier);
      expect(Vector3.Distance(place(), before)).toBeLessThan(SAME_PLACE);
      expect(camera.radius).toBeGreaterThan(0);
    }
  });
});
