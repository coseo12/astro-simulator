import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { describe, expect, it } from 'vitest';
import { auToSceneUnit } from '@/components/layout/scale-control-utils';
import {
  OVERVIEW_EARTH_DIP_LANDSCAPE_RAD,
  OVERVIEW_EARTH_DIP_PORTRAIT_RAD,
  OVERVIEW_ELEVATION_RAD,
  OVERVIEW_MIN_DISTANCE,
  overviewDistance,
  overviewView,
} from './overview-view';

/** 카메라 거리 (scene unit) 와 지구 거리 — 앱 개요와 같은 비 (2.79 AU : 1 AU). */
const CAMERA_DISTANCE = 35;
const EARTH_DISTANCE = 12.54;

/** 실제 카메라처럼 (좌수계 lookAt + 원근) 지구를 투영한 화면 좌표 — x 오른쪽, y 위. Babylon 행렬은 Float32 라 6 자리까지 본다. */
function projectEarth(longitudeRad: number, portrait: boolean) {
  const earth = new Vector3(Math.cos(longitudeRad), Math.sin(longitudeRad), 0).scale(
    EARTH_DISTANCE,
  );
  const view = overviewView(earth, portrait)!;
  const { viewDirection: d, viewUp: u } = view;
  const eye = new Vector3(d.x, d.y, d.z).scale(CAMERA_DISTANCE);
  const matrix = Matrix.LookAtLH(eye, Vector3.Zero(), new Vector3(u.x, u.y, u.z));
  const p = Vector3.TransformCoordinates(earth, matrix);
  return { x: p.x / p.z, y: p.y / p.z, depth: p.z, view };
}

const LONGITUDES = Array.from({ length: 24 }, (_, i) => (i * Math.PI) / 12);

describe('overviewView (#1483)', () => {
  it.each([
    ['가로 화면', false, OVERVIEW_EARTH_DIP_LANDSCAPE_RAD],
    ['세로 화면', true, OVERVIEW_EARTH_DIP_PORTRAIT_RAD],
  ])('%s — 지구가 어느 날짜든 오른쪽 아래 같은 자리에, 태양보다 앞에 온다', (_, portrait, dip) => {
    const first = projectEarth(0, portrait);
    for (const longitude of LONGITUDES) {
      const p = projectEarth(longitude, portrait);
      expect(Math.atan2(-p.y, p.x)).toBeCloseTo(dip, 6);
      expect(p.x).toBeCloseTo(first.x, 6);
      expect(p.y).toBeCloseTo(first.y, 6);
      expect(p.depth).toBeLessThan(CAMERA_DISTANCE);
    }
  });

  it('황도 북쪽에서 정한 고도로 내려다보고 화면 위는 황도 북극 (장면 −Z)', () => {
    for (const longitude of LONGITUDES) {
      const { view } = projectEarth(longitude, false);
      const { x, y, z } = view.viewDirection;
      expect(Math.hypot(x, y, z)).toBeCloseTo(1, 12);
      expect(Math.asin(-z)).toBeCloseTo(OVERVIEW_ELEVATION_RAD, 12);
      expect(view.viewUp).toEqual({ x: 0, y: 0, z: -1 });
    }
  });

  it('지구 방향을 정할 수 없으면 undefined', () => {
    expect(overviewView({ x: 0, y: 0, z: 1 }, false)).toBeUndefined();
    expect(overviewView({ x: Number.NaN, y: 0, z: 0 }, false)).toBeUndefined();
  });
});

describe('overviewDistance (#1495)', () => {
  const FOV = 0.8;
  const AU_UNIT = auToSceneUnit(1, 'solar');

  /** 지구가 공전하는 동안의 화면 가로 좌표 최댓값 (반폭 = 1). */
  function widestEarth(aspect: number): number {
    const { viewDirection: d, viewUp: u } = overviewView({ x: 1, y: 0, z: 0 }, aspect < 1)!;
    const eye = new Vector3(d.x, d.y, d.z).scale(overviewDistance(aspect, FOV));
    const matrix = Matrix.LookAtLH(eye, Vector3.Zero(), new Vector3(u.x, u.y, u.z));
    const xs = Array.from({ length: 366 }, (_, day) => {
      const a = (day / 366) * 2 * Math.PI;
      const earth = new Vector3(Math.cos(a), Math.sin(a), 0).scale(1.017 * AU_UNIT);
      const p = Vector3.TransformCoordinates(earth, matrix);
      return Math.abs(p.x / p.z) / (Math.tan(FOV / 2) * aspect);
    });
    return Math.max(...xs);
  }

  it.each([
    ['375×812', 375 / 812],
    ['430×932', 430 / 932],
    ['768×1024', 768 / 1024],
  ])('%s — 지구 궤도의 좌우가 화면 폭의 85% 를 채운다', (_, aspect) => {
    expect(overviewDistance(aspect, FOV)).toBeGreaterThan(OVERVIEW_MIN_DISTANCE);
    expect(widestEarth(aspect)).toBeCloseTo(0.85, 3);
  });

  it.each([1024 / 768, 1280 / 720, 1440 / 900, 812 / 375])(
    '가로 화면 (%f) 은 종전 거리',
    (aspect) => {
      expect(overviewDistance(aspect, FOV)).toBe(OVERVIEW_MIN_DISTANCE);
    },
  );

  it('크기를 모르면 종전 거리', () => {
    expect(overviewDistance(Number.NaN, FOV)).toBe(OVERVIEW_MIN_DISTANCE);
    expect(overviewDistance(0, FOV)).toBe(OVERVIEW_MIN_DISTANCE);
  });
});
