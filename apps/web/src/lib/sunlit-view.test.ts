import { describe, expect, it } from 'vitest';
import {
  coords as coordsApi,
  ephemeris,
  resolveBodyChainPosition,
  siderealPeriodOf,
  twoBodyMu,
} from '@astro-simulator/core';
import {
  FOCUS_USER_RADIUS_MULTIPLIER_SATELLITE,
  getOrbitVisualScale,
  type ViewDirectionLike,
} from '@astro-simulator/core/scene';
import { getBodyScale } from '@/constants/body-scale';
import { indexBodies } from './body-distance';
import { sunlitView, toParentOverOrbit, type SunlitViewInput } from './sunlit-view';

/**
 * #1459 — 햇빛 구도 (ADR `20261224-1459` §4-1 · §4-2 · §4-6). 기대값은 식을 다시 쓰지 않고 계약 (위상각 · 화면에서 태양 · 북극이 오는
 * 쪽 · 모행성 가림) 으로 잰다.
 */

type V = ViewDirectionLike;
const dot = (a: V, b: V) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: V, b: V): V => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
const scale = (a: V, k: number): V => ({ x: a.x * k, y: a.y * k, z: a.z * k });
const sub = (a: V, b: V): V => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const len = (a: V) => Math.hypot(a.x, a.y, a.z);
const unit = (a: V) => scale(a, 1 / len(a));
const DEG = 180 / Math.PI;
const fromData = (x: number, y: number, z: number): V => {
  const [sx, sy, sz] = coordsApi.toScene([x, y, z]);
  return { x: sx, y: sy, z: sz };
};
const NORTH = fromData(0, 0, 1);

/** 화면 축 (Babylon 왼손 — 시선 = −dir, 오른쪽 = 화면 위 × 시선). */
function screenAxes(dir: V, viewUp: V) {
  const forward = scale(unit(dir), -1);
  const right = unit(cross(viewUp, forward));
  return { right, up: cross(forward, right) };
}

const plain = (toSun: V): SunlitViewInput => ({ toSun, ringNormal: null, parent: null });
/** 황도면 위의 태양 방향 (황경 lon°, 황위 lat°). */
const sunAt = (lon: number, lat = 0) =>
  fromData(
    Math.cos(lat / DEG) * Math.cos(lon / DEG),
    Math.cos(lat / DEG) * Math.sin(lon / DEG),
    Math.sin(lat / DEG),
  );

describe('#1459 §4-1 — 고정 구도', () => {
  it.each([0, 37, 90, 180, 271])(
    '태양 황경 %i° — 위상각 45°, 황도 북극이 화면 위, 햇빛은 화면 왼쪽, 북쪽에서 내려다본다',
    (lon) => {
      const toSun = scale(sunAt(lon), 230);
      const { viewDirection, viewUp } = sunlitView(plain(toSun))!;
      expect(len(viewDirection)).toBeCloseTo(1, 9);
      expect(Math.acos(dot(viewDirection, unit(toSun))) * DEG).toBeCloseTo(45, 6);
      const screen = screenAxes(viewDirection, viewUp);
      expect(dot(screen.up, NORTH)).toBeGreaterThan(0.9);
      expect(dot(screen.right, toSun)).toBeLessThan(0);
      expect(dot(viewDirection, NORTH)).toBeGreaterThan(0);
    },
  );

  it('시간이 앞으로 흐르면 태양이 카메라 쪽으로 온다 (위상각이 줄어든다)', () => {
    // 천체가 공전하면 천체 → 태양 황경이 늘어난다.
    const { viewDirection } = sunlitView(plain(sunAt(100)))!;
    expect(Math.acos(dot(viewDirection, sunAt(115))) * DEG).toBeLessThan(45);
  });

  it('정할 수 없는 입력 (영벡터 · 북극과 나란함 · 비유한) 은 undefined', () => {
    expect(sunlitView(plain({ x: 0, y: 0, z: 0 }))).toBeUndefined();
    expect(sunlitView(plain(scale(NORTH, 5)))).toBeUndefined();
    expect(sunlitView(plain({ x: Number.NaN, y: 1, z: 0 }))).toBeUndefined();
    expect(sunlitView(plain({ x: Number.POSITIVE_INFINITY, y: 1, z: 0 }))).toBeUndefined();
  });
});

describe('#1459 §4-2 — 고리 천체', () => {
  // 장면의 고리는 장면 X 축 둘레로만 기운다 (`ring-shader.ts`). 북쪽 면 법선, 기울기 [°].
  const TILTS = { jupiter: 3.13, saturn: 26.73, uranus: 97.77, neptune: 28.32 };
  it.each(Object.entries(TILTS))(
    '%s — 황경 전체에서 카메라와 태양이 고리의 같은 쪽, 고리 열림 15° 이상',
    (_id, tilt) => {
      const raw = fromData(0, Math.sin(tilt / DEG), Math.cos(tilt / DEG));
      const ringNormal = dot(raw, NORTH) < 0 ? scale(raw, -1) : raw;
      for (let lon = 0; lon < 360; lon += 1) {
        const toSun = sunAt(lon);
        const { viewDirection } = sunlitView({ toSun, ringNormal, parent: null })!;
        const opening = Math.asin(dot(viewDirection, ringNormal)) * DEG;
        expect(Math.abs(opening), `황경 ${lon}`).toBeGreaterThan(15);
        const sunElevation = dot(toSun, ringNormal);
        if (Math.abs(sunElevation) > 1e-9)
          expect(Math.sign(opening), `황경 ${lon}`).toBe(Math.sign(sunElevation));
        expect(Math.acos(dot(viewDirection, toSun)) * DEG).toBeCloseTo(45, 6);
      }
    },
  );
});

describe('#1459 §4-2 — 위성은 모행성에 가리지 않는다', () => {
  const bodies = indexBodies(ephemeris.getSolarSystem().bodies);
  const satellites = [...bodies.values()].filter((b) => b.parentId && b.parentId !== 'sun');
  /** 렌더 반경 (m — renderScale 은 모든 항에 공통이라 소거). */
  const renderRadius = (id: string) => bodies.get(id)!.radius * getBodyScale(id);
  /** box 외접구 (`boundingSphere.radiusWorld` 의 최솟값) — 카메라 거리의 기준 반경. */
  const BOUNDING_FACTOR = Math.sqrt(3);
  /** 고르는 시각 — 목성 공전 (11.9년) 을 넘게 훑는다. */
  const PICKS = 24;
  const PICK_STEP_DAYS = 197.3;
  /** 고른 뒤 한 바퀴를 나누는 수 — 구현의 표본 (180) 과 어긋나게 잡는다. */
  const PHASES = 97;

  it('표본이 비어 있지 않다 (공허 통과 방지)', () => {
    expect(satellites.length).toBeGreaterThanOrEqual(16);
  });

  it.each(satellites.map((s) => s.id))(
    '%s — 고른 방향을 그대로 두고 한 바퀴 공전해도 시선이 모행성을 지나지 않고 위상각은 45° 다',
    (id) => {
      const body = bodies.get(id)!;
      const parentId = body.parentId!;
      const parentRadius = renderRadius(parentId);
      const bodyRadius = renderRadius(id);
      const cameraDistance = bodyRadius * BOUNDING_FACTOR * FOCUS_USER_RADIUS_MULTIPLIER_SATELLITE;
      const periodDays =
        siderealPeriodOf(body.orbit!, twoBodyMu(bodies.get(parentId)!.mass, body.mass)) / 86_400;
      // 장면과 같은 배치 — 모행성은 물리 위치, 위성은 모행성 기준 위치 × 궤도 시각 배율.
      const toParentAt = (jd: number) => {
        const [x, y, z] = resolveBodyChainPosition(bodies, id, jd)!.local!;
        return scale(fromData(x, y, z), -getOrbitVisualScale(parentId, id));
      };
      let blocked = 0;
      for (let i = 0; i < PICKS; i++) {
        const jd = 2461399 + i * PICK_STEP_DAYS;
        const [px, py, pz] = resolveBodyChainPosition(bodies, parentId, jd)!.world;
        const toSun = sub(toParentAt(jd), fromData(px, py, pz));
        const { viewDirection } = sunlitView({
          toSun,
          ringNormal: null,
          parent: {
            toParentOverOrbit: toParentOverOrbit(body, bodies.get(parentId), jd, toParentAt(jd)),
            parentRadius,
            bodyRadius,
            cameraDistance,
          },
        })!;
        expect(Math.acos(dot(viewDirection, unit(toSun))) * DEG).toBeCloseTo(45, 5);
        for (let n = 0; n < PHASES; n++) {
          const toParent = toParentAt(jd + (periodDays * n) / PHASES);
          // 카메라 → 위성 선분을 잘게 나눠 모행성 표면까지의 거리를 직접 잰다.
          for (let k = 0; k <= 60; k++) {
            const point = scale(viewDirection, (cameraDistance * k) / 60);
            if (len(sub(point, toParent)) <= parentRadius) {
              blocked++;
              break;
            }
          }
        }
      }
      expect(blocked).toBe(0);
    },
  );

  it('첫 구도가 가리면 반대쪽 → 5° 씩 큰 기울기 순서로 바꾼다', () => {
    const toSun = sunAt(0);
    const viewWithParentsAt = (directions: readonly V[], parentRadius: number) =>
      sunlitView({
        toSun,
        ringNormal: null,
        parent: {
          toParentOverOrbit: directions.map((d) => scale(unit(d), 10)),
          parentRadius,
          bodyRadius: 0.1,
          cameraDistance: 50,
        },
      })!.viewDirection;
    const sunOnScreenRight = (dir: V) => dot(screenAxes(dir, NORTH).right, toSun) > 0;
    const elevationAtTilt = (tilt: number) => Math.sin(45 / DEG) * Math.sin(tilt / DEG);

    const first = sunlitView(plain(toSun))!.viewDirection;
    // 첫 구도 정면의 작은 모행성 → 같은 기울기의 반대쪽.
    const second = viewWithParentsAt([first], 1);
    expect(sunOnScreenRight(second)).toBe(true);
    expect(dot(second, NORTH)).toBeCloseTo(elevationAtTilt(25), 9);
    // 지금은 비어 있어도 한 바퀴 안에 양쪽을 모두 지나면 → 기울기를 키운 왼쪽.
    const away = scale(toSun, -1);
    const third = viewWithParentsAt([away, first, second], 0.6);
    expect(sunOnScreenRight(third)).toBe(false);
    expect(dot(third, NORTH)).toBeCloseTo(elevationAtTilt(35), 9);
    expect(Math.acos(dot(third, toSun)) * DEG).toBeCloseTo(45, 6);
  });

  it('어느 후보로도 피할 수 없으면 가림이 가장 짧은 후보를 고른다', () => {
    const toSun = sunAt(0);
    const first = sunlitView(plain(toSun))!.viewDirection;
    const at = (d: V, k: number) => scale(unit(d), k);
    // 모행성 안에 있는 시각 하나는 어떤 방향으로도 못 피하고, 첫 구도 정면은 피할 수 있다.
    const { viewDirection } = sunlitView({
      toSun,
      ringNormal: null,
      parent: {
        toParentOverOrbit: [at(toSun, 0.5), at(first, 10)],
        parentRadius: 1,
        bodyRadius: 0.1,
        cameraDistance: 50,
      },
    })!;
    expect(dot(viewDirection, first)).toBeLessThan(0.99);
  });

  it('궤도를 모르면 지금 위치만 본다', () => {
    const now = { x: 1, y: 2, z: 3 };
    expect(toParentOverOrbit(undefined, undefined, 2461399, now)).toEqual([now]);
  });
});
