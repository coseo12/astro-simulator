/**
 * #1445 — LOD 전환 중 단색 (`Plain`) 천체의 투명도 가드 (NullEngine — 실 GPU 불필요).
 *
 * 결함: `Plain` 표면 셰이더가 `material.alpha` 를 읽지 않아 200 ms 전환의 첫 프레임부터 불투명했다. 포커스 직후
 * 카메라는 천체 표면 바로 앞이라 화면 전체가 천체 색으로 번쩍였다 (목성 → 명왕성).
 *
 * 여기서 재는 것은 **그 프레임에 실제로 올라간 uniform 값**이다. `ShaderMaterial` 은 bind 에서 uniform 을 먼저 올리고
 * `onBindObservable` 을 알리므로, 거기서 `material.setFloat` 으로 쓰면 값이 한 프레임 늦는다 — 저장값만 읽는 단언은 그
 * 지연을 못 본다.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  ArcRotateCamera,
  BaseTexture,
  Effect,
  NullEngine,
  Scene,
  Vector3,
  type AbstractMesh,
  type Mesh,
  type ShaderMaterial,
} from '@babylonjs/core';
import { getSolarSystem } from '../ephemeris/solar-system-loader.js';
import { createSolarSystemScene, type SolarSystemSceneHandles } from './solar-system-scene.js';
import {
  createProceduralPlanetMaterial,
  resolveSurfaceType,
  SurfaceType,
} from './procedural-planet-shader.js';

const RENDER_WIDTH = 1280;
const RENDER_HEIGHT = 720;
const T_JD = 2461398;
/** 전환 시간 200 ms (`LOD_FADE_DURATION_MS`) 의 1/4 지점 — toVariant 0.25 · fromVariant 0.75. */
const QUARTER_FADE_MS = 50;
const AFTER_FADE_MS = 1000;
const UNIFORM = 'fadeOpacity';

/** 절차 표면은 1×1 placeholder 를 `OffscreenCanvas` 로 만든다 (`solar-system-scene-display-toggles.test.ts` 헤더). */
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

const disposers: Array<() => void> = [];
afterEach(() => {
  for (const d of disposers.splice(0)) d();
  vi.restoreAllMocks();
});

function makeEngineScene(): Scene {
  // NullEngine 은 placeholder 텍스처 업로드를 하지 않아 영영 not ready 다 — 그러면 effect 가 만들어지지 않는다.
  vi.spyOn(BaseTexture.prototype, 'isReady').mockReturnValue(true);
  const engine = new NullEngine({
    renderWidth: RENDER_WIDTH,
    renderHeight: RENDER_HEIGHT,
    textureSize: 512,
    deterministicLockstep: false,
    lockstepMaxSteps: 1,
  });
  const scene = new Scene(engine);
  scene.activeCamera = new ArcRotateCamera('cam', 0, Math.PI / 2, 50, Vector3.Zero(), scene);
  disposers.push(() => {
    scene.dispose();
    engine.dispose();
  });
  return scene;
}

/** 한 번 bind 해서 effect 에 **마지막으로** 올라간 불투명도를 읽는다 (그리기 직전 상태). */
function uploadedOpacity(mesh: AbstractMesh): number | undefined {
  const material = mesh.material as ShaderMaterial;
  const subMesh = mesh.subMeshes[0]!;
  expect(material.isReadyForSubMesh(mesh, subMesh), mesh.name).toBe(true);
  const spy = vi.spyOn(subMesh.effect as Effect, 'setFloat');
  // 직전 bind 의 material 캐시가 남으면 uniform 업로드가 통째로 생략된다 — 매번 새 프레임처럼 시작한다.
  material.getScene().resetCachedMaterial();
  material.bindForSubMesh(mesh.computeWorldMatrix(true), mesh as Mesh, subMesh);
  const last = spy.mock.calls.filter(([name]) => name === UNIFORM).at(-1)?.[1];
  spy.mockRestore();
  return last;
}

const meshByName = (scene: Scene, name: string): AbstractMesh => {
  const mesh = scene.getMeshByName(name);
  expect(mesh, name).not.toBeNull();
  return mesh!;
};

describe('#1445 단색 천체 — material.alpha 가 셰이더 출력 불투명도가 된다', () => {
  it('셰이더가 fadeOpacity 를 출력 alpha 로 쓴다', () => {
    const scene = makeEngineScene();
    createProceduralPlanetMaterial(
      scene,
      getSolarSystem().bodies.find((b) => b.id === 'pluto')!,
      'm',
    );
    const source = Object.entries(Effect.ShadersStore)
      .filter(([, src]) => src.includes('uniform int uSurfaceType;'))
      .map(([, src]) => src);
    expect(source).toHaveLength(1);
    expect(source[0]).toContain(`uniform float ${UNIFORM};`);
    // 출력문은 하나뿐이고 alpha 자리에 이 uniform 이 온다.
    expect(source[0]!.match(/gl_FragColor\s*=.*;/g)).toEqual([
      `gl_FragColor = vec4(col, ${UNIFORM});`,
    ]);
  });

  it('전 body — alpha 를 바꾼 바로 그 bind 에서 단색은 alpha, 나머지 타입은 1 이 올라간다', () => {
    const scene = makeEngineScene();
    const handles = createSolarSystemScene(scene, { initialJulianDate: T_JD, surfaceDetail: true });
    disposers.unshift(() => handles.dispose());
    let plain = 0;
    let patterned = 0;
    for (const body of getSolarSystem().bodies) {
      const type = resolveSurfaceType(body);
      if (type === null) continue;
      const mesh = handles.meshes.get(body.id)!;
      const isPlain = type === SurfaceType.Plain;
      if (isPlain) plain += 1;
      else patterned += 1;
      for (const alpha of [0, 0.25, 1]) {
        (mesh.material as ShaderMaterial).alpha = alpha;
        expect(uploadedOpacity(mesh), `${body.id} alpha ${alpha}`).toBe(isPlain ? alpha : 1);
      }
    }
    expect(plain).toBeGreaterThan(0);
    expect(patterned).toBeGreaterThan(0);
  });
});

describe('#1445 단색 천체 — LOD 전환 흐름', () => {
  let now = 0;
  function makeFading(): { scene: Scene; handles: SolarSystemSceneHandles } {
    now = 10_000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const scene = makeEngineScene();
    const handles = createSolarSystemScene(scene, { initialJulianDate: T_JD, surfaceDetail: true });
    disposers.unshift(() => handles.dispose());
    return { scene, handles };
  }
  /** `from` 에 정착시킨 뒤 `to` 로 전환을 시작한다 (전환 0 ms 프레임까지 진행). */
  function startFade(
    handles: SolarSystemSceneHandles,
    from: 'high' | 'mid' | 'low',
    to: typeof from,
  ) {
    handles.setLodOverride(from);
    handles.runFramePass();
    now += AFTER_FADE_MS;
    handles.runFramePass();
    handles.setLodOverride(to);
    handles.runFramePass();
  }

  it('low → high: 첫 프레임은 완전히 투명하고, 진행만큼 나타나고, 끝나면 불투명 경로로 돌아온다', () => {
    const { scene, handles } = makeFading();
    startFade(handles, 'low', 'high');
    const pluto = meshByName(scene, 'pluto');
    expect(pluto.isVisible).toBe(true);
    expect(uploadedOpacity(pluto)).toBe(0);
    expect(pluto.material!.needAlphaBlendingForMesh(pluto)).toBe(true);

    now += QUARTER_FADE_MS;
    handles.runFramePass();
    expect(uploadedOpacity(pluto)).toBeCloseTo(0.25, 6);

    now += AFTER_FADE_MS;
    handles.runFramePass();
    expect(uploadedOpacity(pluto)).toBe(1);
    // 정착 상태가 투명 큐에 남으면 정렬 · 깊이 기록이 달라진다.
    expect(pluto.material!.needAlphaBlendingForMesh(pluto)).toBe(false);
  });

  it('high → mid: 두 단계가 반대로 움직이고, 같은 전환의 지구는 1 을 유지한다', () => {
    const { scene, handles } = makeFading();
    startFade(handles, 'high', 'mid');
    now += QUARTER_FADE_MS;
    handles.runFramePass();
    expect(uploadedOpacity(meshByName(scene, 'pluto'))).toBeCloseTo(0.75, 6);
    expect(uploadedOpacity(meshByName(scene, 'pluto-lod-mid'))).toBeCloseTo(0.25, 6);

    const earthMid = meshByName(scene, 'earth-lod-mid');
    expect(earthMid.material!.alpha).toBeCloseTo(0.25, 6);
    expect(uploadedOpacity(earthMid)).toBe(1);
  });
});
