/**
 * #1360 PR2 결정 C3 (ADR 1354 Q-S Amendment) — `FocusTarget.viewDirection` · `viewDirectionToArcAngles`.
 *
 * - 변환식이 Babylon ArcRotate 위치식의 역이다 — 각을 넣어 만든 카메라 위치의 방향이 요청 방향과 같다.
 * - `alpha` 는 짧은 쪽으로 돈다 (`|Δ| ≤ π`) · `beta` 는 카메라 한계로 잘린다 · 극 방향은 `alpha` 유지.
 * - `focusOn` · `reset` 은 `viewDirection` 이 있을 때만 시점 자세를 돌린다. #1459 — 시선과 화면 위를 한 묶음으로 구면 보간하므로 도중
 *   프레임과 끝 자세를 실제 렌더 프레임을 돌려 확인한다.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ArcRotateCamera, MeshBuilder, NullEngine, Scene, Vector3 } from '@babylonjs/core';
import {
  arcAnglesToViewDirection,
  CameraController,
  toCameraUpFrame,
  viewDirectionToArcAngles,
} from './camera-controller.js';
import { DEFAULT_CAMERA_ALPHA, DEFAULT_CAMERA_BETA } from './camera.js';

const disposers: Array<() => void> = [];
afterEach(() => {
  for (const d of disposers.splice(0)) d();
  vi.useRealTimers();
});

/** 전환 시간 (`TRANSITION_MS` 300) 보다 넉넉히 긴 프레임 수 (16 ms 간격). */
const SETTLE_FRAMES = 25;

/** 16 ms 간격으로 렌더 프레임을 돌린다. `vi.useFakeTimers()` 뒤에 부른다 (Babylon 애니메이션 시계 = `Date.now`). */
function renderFrames(scene: Scene, count: number, onFrame?: () => void): void {
  for (let i = 0; i < count; i++) {
    vi.advanceTimersByTime(16);
    scene.render();
    onFrame?.();
  }
}

/** 화면에 실제로 쓰인 시선 (대상 → 카메라) 과 화면 위 (둘 다 world). */
function screenFrame(camera: ArcRotateCamera): { dir: Vector3; up: Vector3 } {
  camera.getViewMatrix(true);
  return {
    dir: camera.position.subtract(camera.target).normalize(),
    up: camera.getDirection(Vector3.Up()).normalize(),
  };
}
const angleDeg = (a: Vector3, b: Vector3) =>
  (Math.acos(Math.min(1, Math.max(-1, Vector3.Dot(a, b)))) * 180) / Math.PI;

function makeCamera() {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const camera = new ArcRotateCamera('cam', 0.3, 1.1, 10, Vector3.Zero(), scene);
  scene.activeCamera = camera;
  disposers.push(() => {
    scene.dispose();
    engine.dispose();
  });
  return { scene, camera };
}

/** 각을 카메라에 넣고 Babylon 이 계산한 위치에서 대상 → 카메라 단위 방향을 읽는다. */
function cameraDirection(camera: ArcRotateCamera, alpha: number, beta: number): Vector3 {
  camera.alpha = alpha;
  camera.beta = beta;
  camera.getViewMatrix(true);
  return camera.position.subtract(camera.target).normalize();
}

describe('#1360 PR2 — viewDirectionToArcAngles', () => {
  const dirs: ReadonlyArray<[number, number, number]> = [
    [1, 0, 0],
    [0, 0, 1],
    [-0.6, -0.72, 0.35],
    [0.2, 0.9, -0.4],
    [-1, 0.1, -0.05],
  ];
  for (const d of dirs) {
    it(`방향 (${d.join(', ')}) — 각 → 카메라 위치 방향이 요청과 같다`, () => {
      const { camera } = makeCamera();
      const dir = new Vector3(...d);
      const { alpha, beta } = viewDirectionToArcAngles(dir, camera.alpha, 0.01, Math.PI - 0.01);
      const got = cameraDirection(camera, alpha, beta);
      expect(Vector3.Dot(got, dir.normalizeToNew())).toBeCloseTo(1, 9);
    });
  }

  it('alpha 는 현재 값에서 짧은 쪽 (|Δ| ≤ π) — 감긴 현재 값 (alpha = 7π) 에서도', () => {
    const dir = new Vector3(Math.cos(0.1), 0, Math.sin(0.1));
    for (const current of [0, 6.2, 7 * Math.PI, -20]) {
      const { alpha } = viewDirectionToArcAngles(dir, current, null, null);
      expect(Math.abs(alpha - current)).toBeLessThanOrEqual(Math.PI);
      // 같은 방향 (2π 배수 차이).
      const k = (alpha - 0.1) / (2 * Math.PI);
      expect(k).toBeCloseTo(Math.round(k), 9);
    }
  });

  it('beta 는 카메라 한계로 잘린다 · 극 방향은 alpha 유지 · 영벡터는 beta NaN (호출부가 무시)', () => {
    expect(viewDirectionToArcAngles(new Vector3(0, 1, 0), 0.7, 0.01, 3).beta).toBe(0.01);
    expect(viewDirectionToArcAngles(new Vector3(0, 1, 0), 0.7, 0.01, 3).alpha).toBe(0.7);
    expect(viewDirectionToArcAngles(new Vector3(0, -1, 0), 0.7, 0.01, 3).beta).toBe(3);
    expect(Number.isNaN(viewDirectionToArcAngles(new Vector3(0, 0, 0), 0.7, 0.01, 3).beta)).toBe(
      true,
    );
  });
});

/** 카메라에 걸린 애니메이션의 (속성 → 끝 값). */
function animatedProperties(scene: Scene, camera: ArcRotateCamera): Map<string, number> {
  const out = new Map<string, number>();
  for (const animatable of scene.getAllAnimatablesByTarget(camera)) {
    for (const runtime of animatable.getAnimations()) {
      const keys = runtime.animation.getKeys();
      out.set(runtime.animation.targetProperty, keys[keys.length - 1]!.value as number);
    }
  }
  return out;
}

describe('#1360 PR2 — CameraController.focusOn viewDirection', () => {
  it('viewDirection 이 있으면 전환이 끝났을 때 alpha · beta 가 그 방향 각이다', () => {
    vi.useFakeTimers();
    const { scene, camera } = makeCamera();
    const mesh = MeshBuilder.CreateSphere('m', { diameter: 2 }, scene);
    mesh.position.set(5, 0, 0);
    const controller = new CameraController(camera, scene);
    const dir = new Vector3(-0.6, -0.72, 0.35);
    const expected = viewDirectionToArcAngles(
      dir,
      0.3,
      camera.lowerBetaLimit,
      camera.upperBetaLimit,
    );
    controller.focusOn({ mesh, radius: 8, viewDirection: dir });
    renderFrames(scene, SETTLE_FRAMES);
    expect(camera.alpha).toBeCloseTo(expected.alpha, 12);
    expect(camera.beta).toBeCloseTo(expected.beta, 12);
    expect(camera.radius).toBe(8);
    expect(camera.target.subtract(mesh.absolutePosition).length()).toBeLessThan(1e-9);
  });

  it('viewDirection 생략 — alpha · beta 애니메이션 없음 (현행 — 시점 각 유지)', () => {
    const { scene, camera } = makeCamera();
    const mesh = MeshBuilder.CreateSphere('m', { diameter: 2 }, scene);
    const controller = new CameraController(camera, scene);
    controller.focusOn({ mesh, radius: 8 });
    const props = animatedProperties(scene, camera);
    expect(props.has('alpha')).toBe(false);
    expect(props.has('beta')).toBe(false);
    expect(props.has('radius')).toBe(true);
  });
});

describe('#1390 Amendment 1 — arcAnglesToViewDirection · CameraController.reset viewDirection', () => {
  it('각 → 방향 → 각 왕복 (앱 첫 화면 각) — Babylon 위치 방향과 같다', () => {
    const { camera } = makeCamera();
    const angles = { alpha: DEFAULT_CAMERA_ALPHA, beta: DEFAULT_CAMERA_BETA };
    const dir = arcAnglesToViewDirection(angles);
    expect(Math.hypot(dir.x, dir.y, dir.z)).toBeCloseTo(1, 12);
    const got = cameraDirection(camera, angles.alpha, angles.beta);
    expect(got.x * dir.x + got.y * dir.y + got.z * dir.z).toBeCloseTo(1, 9);
    const back = viewDirectionToArcAngles(dir, DEFAULT_CAMERA_ALPHA, null, null);
    expect(back.alpha).toBeCloseTo(DEFAULT_CAMERA_ALPHA, 12);
    expect(back.beta).toBeCloseTo(DEFAULT_CAMERA_BETA, 12);
  });

  it('reset 에 viewDirection 을 주면 시작 각과 무관하게 같은 alpha · beta 로 끝난다', () => {
    vi.useFakeTimers();
    const angles = { alpha: DEFAULT_CAMERA_ALPHA, beta: DEFAULT_CAMERA_BETA };
    for (const [alpha0, beta0] of [
      [0.3, 1.1],
      [-0.26, 1.79], // 실측 — 1→7 순회 시 개요 진입 각 (beta 102.6°)
      [0, 0.85], // 실측 — 일식 투어 직후 (beta 48.5°)
    ] as const) {
      const { scene, camera } = makeCamera();
      camera.alpha = alpha0;
      camera.beta = beta0;
      const controller = new CameraController(camera, scene);
      controller.reset(35, undefined, arcAnglesToViewDirection(angles));
      renderFrames(scene, SETTLE_FRAMES);
      expect(camera.beta).toBeCloseTo(DEFAULT_CAMERA_BETA, 12);
      expect(camera.alpha).toBeCloseTo(DEFAULT_CAMERA_ALPHA, 12);
      expect(camera.radius).toBe(35);
    }
  });

  it('reset 인자 생략 — alpha · beta 애니메이션 없음 (각을 지정하지 않는 계약)', () => {
    const { scene, camera } = makeCamera();
    const controller = new CameraController(camera, scene);
    controller.reset(35);
    const props = animatedProperties(scene, camera);
    expect(props.has('alpha')).toBe(false);
    expect(props.has('beta')).toBe(false);
    expect(props.get('radius')).toBe(35);
    expect(props.has('target')).toBe(true);
  });
});

describe('#1390 PR3 (Amendment 2) — FocusTarget.viewUp (from-sun 의 황도 북극 위)', () => {
  /** 황도 북극 (장면 — #1366 `S_z`). */
  const ECLIPTIC_NORTH = new Vector3(0, 0, -1);

  it('지점 (至點) 처럼 시점 방향이 장면 +Y 와 평행해도 정확히 그 방향이고, 황도 북극이 화면 위다', () => {
    // 기본 위 (+Y) 로는 beta 가 한계 0.01 rad 에 잘려 0.57° 벗어나고 alpha 가 이전 값에 묶인다 (실측 — 사이각 0.189°).
    vi.useFakeTimers();
    for (const d of [new Vector3(0.006, 1, 0), new Vector3(-0.006, -1, 0), new Vector3(1, 0, 0)]) {
      const { scene, camera } = makeCamera();
      const mesh = MeshBuilder.CreateSphere('m', { diameter: 2 }, scene);
      const controller = new CameraController(camera, scene);
      controller.focusOn({ mesh, radius: 8, viewDirection: d, viewUp: ECLIPTIC_NORTH });
      renderFrames(scene, SETTLE_FRAMES);
      expect(camera.upVector.equalsWithEpsilon(ECLIPTIC_NORTH, 1e-12)).toBe(true);
      const { dir, up } = screenFrame(camera);
      expect(Vector3.Dot(dir, d.normalizeToNew())).toBeCloseTo(1, 9);
      expect(Vector3.Dot(up, ECLIPTIC_NORTH)).toBeGreaterThan(0.999);
    }
  });

  it('viewDirection · viewUp 을 모두 생략하면 기본 +Y 로 되돌리고, 그 순간 카메라 위치는 움직이지 않는다', () => {
    vi.useFakeTimers();
    const { scene, camera } = makeCamera();
    const mesh = MeshBuilder.CreateSphere('m', { diameter: 2 }, scene);
    const controller = new CameraController(camera, scene);
    // 회전축 (X) 위가 아닌 방향이어야 두 프레임의 같은 각이 다른 위치가 된다 — 하지 방향 (거의 +Y).
    const solstice = new Vector3(0.006, 1, 0.2);
    controller.focusOn({ mesh, radius: 8, viewDirection: solstice, viewUp: ECLIPTIC_NORTH });
    renderFrames(scene, SETTLE_FRAMES);
    const before = camera.position.clone();
    controller.focusOn({ mesh, radius: 8 });
    expect(camera.upVector.equals(Vector3.Up())).toBe(true);
    camera.getViewMatrix(true);
    expect(camera.position.subtract(before).length()).toBeLessThan(1e-9);
    // reset 도 같다.
    controller.focusOn({
      mesh,
      radius: 8,
      viewDirection: new Vector3(1, 0, 0),
      viewUp: ECLIPTIC_NORTH,
    });
    renderFrames(scene, SETTLE_FRAMES);
    controller.reset(35);
    expect(camera.upVector.equals(Vector3.Up())).toBe(true);
  });

  it('기본 위 방향 (viewUp 생략) — toCameraUpFrame 항등 · 끝 각이 종전 각과 비트 동일 · 끝 upVector 는 정확히 +Y', () => {
    vi.useFakeTimers();
    const d = { x: -0.6, y: -0.72, z: 0.35 };
    expect(toCameraUpFrame(d, { x: 0, y: 1, z: 0 })).toBe(d);
    const { scene, camera } = makeCamera();
    const mesh = MeshBuilder.CreateSphere('m', { diameter: 2 }, scene);
    const controller = new CameraController(camera, scene);
    const expected = viewDirectionToArcAngles(d, 0.3, camera.lowerBetaLimit, camera.upperBetaLimit);
    controller.focusOn({ mesh, radius: 8, viewDirection: new Vector3(d.x, d.y, d.z) });
    renderFrames(scene, SETTLE_FRAMES);
    expect(camera.upVector.equals(Vector3.Up())).toBe(true);
    expect(camera.alpha).toBe(expected.alpha);
    expect(camera.beta).toBe(expected.beta);
  });
});

describe('#1459 §4-5 — 시선 · 화면 위 묶음 전환', () => {
  const NORTH = new Vector3(0, 0, -1);
  /** 첫 화면 각에서 시작하는 장면 + 구 2개. */
  function setup() {
    vi.useFakeTimers();
    const { scene, camera } = makeCamera();
    camera.alpha = DEFAULT_CAMERA_ALPHA;
    camera.beta = DEFAULT_CAMERA_BETA;
    const a = MeshBuilder.CreateSphere('a', { diameter: 2 }, scene);
    a.position.set(30, 0, 0);
    const b = MeshBuilder.CreateSphere('b', { diameter: 2 }, scene);
    b.position.set(0, 60, 0);
    const controller = new CameraController(camera, scene);
    renderFrames(scene, 1);
    return { scene, camera, a, b, controller };
  }
  const SUNLIT = { viewDirection: new Vector3(-0.7, 0.6, -0.3), viewUp: NORTH };

  it('도중 프레임에서 시선과 화면 위가 함께 돌고, 한 프레임에 한꺼번에 바뀌지 않는다', () => {
    const { scene, camera, a, controller } = setup();
    const start = screenFrame(camera);
    controller.focusOn({ mesh: a, radius: 8, ...SUNLIT });
    let prev = start;
    let maxStep = 0;
    renderFrames(scene, SETTLE_FRAMES, () => {
      const now = screenFrame(camera);
      maxStep = Math.max(maxStep, angleDeg(prev.dir, now.dir), angleDeg(prev.up, now.up));
      prev = now;
    });
    // 전체 회전은 크지만 (화면 위 > 60°) 60 fps 한 프레임은 그 일부다.
    expect(angleDeg(start.up, prev.up)).toBeGreaterThan(60);
    expect(maxStep).toBeLessThan(20);
    expect(angleDeg(prev.dir, SUNLIT.viewDirection.normalizeToNew())).toBeLessThan(1e-3);
    expect(camera.upVector.equals(NORTH)).toBe(true);
  });

  it('도중에 다른 천체를 고르면 그 순간의 자세에서 이어지고 새 대상에서 끝난다', () => {
    const { scene, camera, a, b, controller } = setup();
    controller.focusOn({ mesh: a, radius: 8, ...SUNLIT });
    renderFrames(scene, 8);
    const mid = screenFrame(camera);
    const next = new Vector3(0.2, -0.9, -0.3);
    controller.focusOn({ mesh: b, radius: 5, viewDirection: next, viewUp: NORTH });
    renderFrames(scene, 1);
    expect(angleDeg(screenFrame(camera).up, mid.up)).toBeLessThan(1);
    expect(angleDeg(screenFrame(camera).dir, mid.dir)).toBeLessThan(1);
    // 옛 전환이 끝났을 시각을 지나도 새 대상을 따라간다.
    renderFrames(scene, SETTLE_FRAMES);
    expect(camera.target.subtract(b.absolutePosition).length()).toBeLessThan(1e-9);
    expect(camera.radius).toBe(5);
    expect(angleDeg(screenFrame(camera).dir, next.normalizeToNew())).toBeLessThan(1e-3);
  });

  it('도중에 개요로 돌아가면 첫 화면 각 · 원점에서 끝난다 (옛 대상으로 다시 끌려가지 않는다)', () => {
    const { scene, camera, a, controller } = setup();
    controller.focusOn({ mesh: a, radius: 8, ...SUNLIT });
    renderFrames(scene, 8);
    controller.reset(
      35,
      undefined,
      arcAnglesToViewDirection({ alpha: DEFAULT_CAMERA_ALPHA, beta: DEFAULT_CAMERA_BETA }),
    );
    renderFrames(scene, SETTLE_FRAMES);
    expect(camera.alpha).toBeCloseTo(DEFAULT_CAMERA_ALPHA, 12);
    expect(camera.beta).toBeCloseTo(DEFAULT_CAMERA_BETA, 12);
    expect(camera.upVector.equals(Vector3.Up())).toBe(true);
    expect(camera.target.length()).toBeLessThan(1e-9);
    expect(camera.radius).toBe(35);
  });

  it('도중에 자유 시점으로 들어가면 끝 위치 · 끝 자세로 바로 맞추고 더 움직이지 않는다', () => {
    const { scene, camera, a, controller } = setup();
    controller.focusOn({ mesh: a, radius: 8, ...SUNLIT });
    renderFrames(scene, 8);
    controller.clearFollow();
    const check = () => {
      expect(camera.upVector.equals(NORTH)).toBe(true);
      expect(angleDeg(screenFrame(camera).dir, SUNLIT.viewDirection.normalizeToNew())).toBeLessThan(
        1e-3,
      );
      expect(camera.target.subtract(new Vector3(30, 0, 0)).length()).toBeLessThan(1e-9);
      expect(camera.radius).toBe(8);
    };
    check();
    a.position.set(99, 0, 0); // follow 가 남아 있으면 target 이 따라간다.
    renderFrames(scene, SETTLE_FRAMES);
    check();
  });

  it('settledView — 멈춘 상태는 지금 자세, 전환 도중은 끝 자세. 그대로 넘기면 화면이 움직이지 않는다', () => {
    const { scene, camera, a, b, controller } = setup();
    controller.focusOn({ mesh: a, radius: 8, ...SUNLIT });
    renderFrames(scene, 8);
    const during = controller.settledView();
    expect(during.viewUp).toMatchObject({ x: 0, y: 0, z: -1 });
    renderFrames(scene, SETTLE_FRAMES);
    const settled = screenFrame(camera);
    const d = during.viewDirection;
    expect(angleDeg(new Vector3(d.x, d.y, d.z), settled.dir)).toBeLessThan(1e-3);

    controller.focusOn({ mesh: b, radius: 5, ...controller.settledView() });
    let drift = 0;
    renderFrames(scene, SETTLE_FRAMES, () => {
      const now = screenFrame(camera);
      drift = Math.max(drift, angleDeg(now.dir, settled.dir), angleDeg(now.up, settled.up));
    });
    expect(drift).toBeLessThan(1e-2);
  });
});

describe('#1530 — 날아가는 길이 천체를 뚫으면 바로 도착한다', () => {
  const FRONT = { viewDirection: new Vector3(1, 0, 0), viewUp: Vector3.Up() };
  /** 앞 (+X) 에서 행성을 보는 카메라와, `x` · `y` 에 놓인 위성. */
  function setup(x: number, y: number) {
    vi.useFakeTimers();
    const { scene, camera } = makeCamera();
    camera.alpha = 0;
    camera.beta = Math.PI / 2;
    camera.radius = 20;
    const planet = MeshBuilder.CreateSphere('planet', { diameter: 8 }, scene);
    const moon = MeshBuilder.CreateSphere('moon', { diameter: 1 }, scene);
    moon.position.set(x, y, 0);
    for (const mesh of [planet, moon]) mesh.computeWorldMatrix(true);
    const controller = new CameraController(camera, scene, () => [planet, moon]);
    renderFrames(scene, 1);
    const distances: number[] = [];
    const record = () =>
      distances.push(Vector3.Distance(camera.globalPosition, planet.getAbsolutePosition()));
    return { scene, camera, planet, moon, controller, distances, record };
  }

  it('위성이 행성 뒤에 있으면 첫 프레임에 끝 화면이고 행성 안을 지나지 않는다', () => {
    const { scene, camera, moon, controller, distances, record } = setup(-15, 0);
    controller.focusOn({ mesh: moon, radius: 5, ...FRONT });
    expect(camera.radius).toBe(5);
    expect(camera.target.equals(moon.position)).toBe(true);
    renderFrames(scene, SETTLE_FRAMES, record);
    expect(Math.min(...distances)).toBeGreaterThan(4);
  });

  it('돌아올 때도 같다', () => {
    const { scene, moon, planet, controller, distances, record } = setup(-15, 0);
    controller.focusOn({ mesh: moon, radius: 5, ...FRONT });
    renderFrames(scene, SETTLE_FRAMES);
    controller.focusOn({ mesh: planet, radius: 20, ...FRONT });
    renderFrames(scene, SETTLE_FRAMES, record);
    expect(Math.min(...distances)).toBeGreaterThan(4);
    expect(distances.at(-1)).toBeCloseTo(20, 3);
  });

  it('바로 도착한 뒤에는 움직이는 위성을 곧장 따라간다', () => {
    const { scene, camera, moon, controller } = setup(-15, 0);
    controller.focusOn({ mesh: moon, radius: 5, ...FRONT });
    expect(controller.isMoving).toBe(false);
    moon.position.y = 6;
    renderFrames(scene, 1);
    expect(camera.target.equals(moon.position)).toBe(true);
  });

  it('날아가는 동안 `isMoving` 이 참이고, 풀릴 때는 이미 도착해 있다', () => {
    const { scene, camera, moon, controller } = setup(0, 15);
    const radiusWhenFree: number[] = [];
    scene.onBeforeRenderObservable.add(() => {
      if (!controller.isMoving) {
        radiusWhenFree.push(Vector3.Distance(camera.globalPosition, camera.target));
      }
    });
    controller.focusOn({ mesh: moon, radius: 5, ...FRONT });
    expect(controller.isMoving).toBe(true);
    renderFrames(scene, SETTLE_FRAMES);
    expect(radiusWhenFree.length).toBeGreaterThan(0);
    for (const r of radiusWhenFree) expect(r).toBeCloseTo(5, 3);
  });

  it('길이 비어 있으면 지금 자리에서 날아간다', () => {
    const { scene, camera, moon, controller } = setup(0, 15);
    controller.focusOn({ mesh: moon, radius: 5, ...FRONT });
    expect(camera.radius).toBe(20);
    renderFrames(scene, 3);
    expect(camera.radius).toBeLessThan(20);
    expect(camera.radius).toBeGreaterThan(5);
  });
});

describe('#1464 — 개요 복귀 진행 표식 (isResetting)', () => {
  it('reset 전환 동안 참 — 풀린 프레임의 onBeforeRender 가 보는 카메라 위치는 이미 끝 위치다', () => {
    vi.useFakeTimers();
    const { scene, camera } = makeCamera();
    const controller = new CameraController(camera, scene);
    const radiusWhenFree: number[] = [];
    scene.onBeforeRenderObservable.add(() => {
      if (!controller.isResetting) {
        radiusWhenFree.push(Vector3.Distance(camera.globalPosition, camera.target));
      }
    });
    controller.reset(35);
    expect(controller.isResetting).toBe(true);
    renderFrames(scene, SETTLE_FRAMES);
    expect(controller.isResetting).toBe(false);
    expect(radiusWhenFree.length).toBeGreaterThan(0);
    for (const r of radiusWhenFree) expect(r).toBeCloseTo(35, 3);
  });

  it('도중에 다른 천체를 선택하거나 자유 시점에 들어가면 바로 풀린다', () => {
    vi.useFakeTimers();
    const { scene, camera } = makeCamera();
    const controller = new CameraController(camera, scene);
    const mesh = MeshBuilder.CreateSphere('body', { diameter: 1 }, scene);
    controller.reset(35);
    renderFrames(scene, 3);
    controller.focusOn({ mesh, radius: 5 });
    expect(controller.isResetting).toBe(false);
    controller.reset(35);
    renderFrames(scene, 3);
    controller.clearFollow();
    expect(controller.isResetting).toBe(false);
  });
});

/** #1483 — 앱 개요 시점: 첫 화면은 전환 없이, 복귀는 화면 위까지 함께 맞춘다. */
describe('개요 시점 (#1483)', () => {
  const view = {
    viewDirection: { x: 0.6, y: 0, z: -0.8 },
    viewUp: { x: 0, y: 0, z: -1 },
  };
  const wantDir = new Vector3(0.6, 0, -0.8);
  /** 화면 위 = 북극 (−Z) 을 시선에 수직으로 투영한 방향. */
  const wantUp = new Vector3(-0.8, 0, -0.6);

  it('`snapTo` — 프레임을 돌리지 않아도 그 자세이고 target · radius 는 그대로다', () => {
    const { scene, camera } = makeCamera();
    const controller = new CameraController(camera, scene);
    controller.snapTo(view);
    const { dir, up } = screenFrame(camera);
    expect(angleDeg(dir, wantDir)).toBeLessThan(1e-3);
    expect(angleDeg(up, wantUp)).toBeLessThan(1e-3);
    expect(camera.radius).toBe(10);
    expect(camera.target.length()).toBe(0);
    controller.snapTo(view, 75);
    expect(camera.radius).toBe(75);
    expect(angleDeg(screenFrame(camera).dir, wantDir)).toBeLessThan(1e-3);
  });

  it('`snapTo` 뒤 같은 시점으로 `reset` — 도중 어느 프레임에도 화면이 돌지 않는다', () => {
    vi.useFakeTimers();
    const { scene, camera } = makeCamera();
    const controller = new CameraController(camera, scene);
    controller.snapTo(view);
    controller.reset(35, undefined, view.viewDirection, view.viewUp);
    renderFrames(scene, SETTLE_FRAMES, () => {
      const { dir, up } = screenFrame(camera);
      expect(angleDeg(dir, wantDir)).toBeLessThan(1e-3);
      expect(angleDeg(up, wantUp)).toBeLessThan(1e-3);
    });
    expect(camera.radius).toBeCloseTo(35, 6);
  });

  it('`reset` 에 화면 위를 주면 다른 자세에서도 그 화면 위로 도착한다', () => {
    vi.useFakeTimers();
    const { scene, camera } = makeCamera();
    const controller = new CameraController(camera, scene);
    controller.reset(35, undefined, view.viewDirection, view.viewUp);
    renderFrames(scene, SETTLE_FRAMES);
    const { dir, up } = screenFrame(camera);
    expect(angleDeg(dir, wantDir)).toBeLessThan(1e-3);
    expect(angleDeg(up, wantUp)).toBeLessThan(1e-3);
  });
});
