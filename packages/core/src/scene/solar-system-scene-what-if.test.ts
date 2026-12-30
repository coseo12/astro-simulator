/**
 * #1501 — 「만약에 실험」 이 장면에 붙는 방식 (NullEngine 실 장면). 물리 값 자체는 `what-if-experiment.test.ts`.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ArcRotateCamera, NullEngine, Scene, Vector3 } from '@babylonjs/core';
import { createSolarSystemScene, type SolarSystemSceneHandles } from './solar-system-scene.js';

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

const START = 2_461_405;
const YEAR = 365.25;
const open: Array<() => void> = [];
afterEach(() => open.splice(0).forEach((close) => close()));

function makeScene() {
  const engine = new NullEngine({
    renderWidth: 1280,
    renderHeight: 800,
    textureSize: 512,
    deterministicLockstep: false,
    lockstepMaxSteps: 1,
  });
  const scene = new Scene(engine);
  scene.activeCamera = new ArcRotateCamera('cam', 0, Math.PI / 3, 35, Vector3.Zero(), scene);
  const handles = createSolarSystemScene(scene, {
    surfaceDetail: false,
    starfield: false,
    initialJulianDate: START,
  });
  open.push(() => {
    handles.dispose();
    scene.dispose();
    engine.dispose();
  });
  return { scene, handles };
}

const positions = (handles: SolarSystemSceneHandles) =>
  new Map([...handles.meshes].map(([id, mesh]) => [id, mesh.position.clone()]));
const slowEarth = {
  setup: { kind: 'speed', bodyId: 'earth', factor: 0.6 },
  highlightId: 'earth',
} as const;

describe('setWhatIfExperiment', () => {
  it('걸기만 해서는 아무것도 움직이지 않는다', () => {
    const { handles } = makeScene();
    const before = positions(handles);
    handles.setWhatIfExperiment(slowEarth, START);
    for (const [id, p] of positions(handles)) {
      expect(Vector3.Distance(p, before.get(id)!), id).toBeLessThan(1e-4);
    }
    expect(handles.getWhatIfElapsedDays()).toBe(0);
  });

  it('시간이 흐르면 지구가 원래 자리를 벗어나고, 달은 실제와 같은 거리로 따라간다', () => {
    const { handles } = makeScene();
    handles.updateAt(START + 60);
    const real = positions(handles);
    handles.updateAt(START);
    handles.setWhatIfExperiment(slowEarth, START);
    handles.updateAt(START + 60);
    const now = positions(handles);
    expect(Vector3.Distance(now.get('earth')!, real.get('earth')!)).toBeGreaterThan(1);
    const moonOffset = (at: Map<string, Vector3>) => at.get('moon')!.subtract(at.get('earth')!);
    expect(Vector3.Distance(moonOffset(now), moonOffset(real))).toBeLessThan(1e-4);
  });

  it('시작 시각으로 풀면 실제 태양계와 비트 동일하고, 엔진 · 질량 설정이 그대로다', () => {
    const { handles } = makeScene();
    handles.setPhysicsEngine('newton');
    handles.setBodyMassMultiplier('jupiter', 10);
    handles.updateAt(START);
    const before = positions(handles);
    handles.setWhatIfExperiment(slowEarth, START);
    handles.updateAt(START + 2 * YEAR);
    handles.setWhatIfExperiment(null, START);
    expect(handles.getPhysicsEngine()).toBe('newton');
    for (const [id, p] of positions(handles)) {
      expect(p.equals(before.get(id)!), id).toBe(true);
    }
  });

  it('실제 궤도선을 숨기고, 배율 단계가 바뀌어도 숨긴 채이며, 풀면 사용자 설정대로 돌아온다', () => {
    const { scene, handles } = makeScene();
    const shown = () => scene.getMeshByName('orbit-lines')!.isVisible;
    handles.setWhatIfExperiment(slowEarth, START);
    expect(shown()).toBe(false);
    handles.setTier('inner');
    expect(shown()).toBe(false);
    expect(scene.getMeshByName('what-if-changed-paths')).not.toBeNull();
    handles.setWhatIfExperiment(null, START);
    expect(shown()).toBe(true);
    expect(scene.getMeshByName('what-if-changed-paths')).toBeNull();
    handles.setOrbitLinesVisible(false);
    handles.setWhatIfExperiment(slowEarth, START);
    handles.setWhatIfExperiment(null, START);
    expect(shown()).toBe(false);
  });

  it('떠돌이별은 실험하는 동안만 있다', () => {
    const { scene, handles } = makeScene();
    handles.setWhatIfExperiment(
      {
        setup: { kind: 'passing-star', missDistanceAu: 3 },
        highlightId: 'earth',
      },
      START,
    );
    expect(scene.getMeshByName('passing-star')).not.toBeNull();
    handles.setWhatIfExperiment(null, START);
    expect(scene.getMeshByName('passing-star')).toBeNull();
  });
});

describe('연구 모드 — 위성 유지', () => {
  it('Newton 으로 1초 1달 재생을 5초 해도 달 · 이오 · 포보스가 곁에 남는다', () => {
    const { handles } = makeScene();
    handles.setPhysicsEngine('newton');
    const gap = (id: string, parent: string) => {
      const { pos } = handles.getBodyState(id, parent)!;
      return Math.hypot(...pos);
    };
    const pairs = [
      ['moon', 'earth'],
      ['io', 'jupiter'],
      ['phobos', 'mars'],
    ] as const;
    const first = pairs.map(([m, p]) => gap(m, p));
    for (let f = 1; f <= 300; f += 1) handles.updateAt(START + f / 2);
    pairs.forEach(([m, p], i) => {
      const ratio = gap(m, p) / first[i]!;
      expect(ratio, m).toBeGreaterThan(0.8);
      expect(ratio, m).toBeLessThan(1.2);
    });
  });
});
