/**
 * #1445 — 단색 (`Plain`) 천체의 LOD 전환 투명도 · 셰이더 변형 가드 (NullEngine — 실 GPU 불필요).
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
  MeshBuilder,
  NullEngine,
  Scene,
  Vector3,
  type AbstractMesh,
  type Mesh,
  type ShaderMaterial,
} from '@babylonjs/core';
import { WebGL2ShaderProcessor } from '@babylonjs/core/Engines/WebGL/webGL2ShaderProcessors.js';
import { getSolarSystem } from '../ephemeris/solar-system-loader.js';
import { enableLogarithmicDepth } from './log-depth.js';
import { createSolarSystemScene, type SolarSystemSceneHandles } from './solar-system-scene.js';
import {
  createProceduralPlanetMaterial,
  FADING_SURFACE_TYPES,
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
      getSolarSystem().bodies.find((b) => b.id === 'ceres')!,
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

  it('전 body — alpha 를 바꾼 바로 그 bind 에서 단색 · 명왕성 · 카론은 alpha, 나머지 타입은 1 이 올라간다', () => {
    const scene = makeEngineScene();
    const handles = createSolarSystemScene(scene, { initialJulianDate: T_JD, surfaceDetail: true });
    disposers.unshift(() => handles.dispose());
    expect(FADING_SURFACE_TYPES).toEqual(
      new Set([SurfaceType.Plain, SurfaceType.Pluto, SurfaceType.Charon]),
    );
    let fading = 0;
    let opaque = 0;
    for (const body of getSolarSystem().bodies) {
      const type = resolveSurfaceType(body);
      if (type === null) continue;
      const mesh = handles.meshes.get(body.id)!;
      const fades = FADING_SURFACE_TYPES.has(type);
      if (fades) fading += 1;
      else opaque += 1;
      for (const alpha of [0, 0.25, 1]) {
        (mesh.material as ShaderMaterial).alpha = alpha;
        expect(uploadedOpacity(mesh), `${body.id} alpha ${alpha}`).toBe(fades ? alpha : 1);
      }
    }
    expect(fading).toBeGreaterThan(0);
    expect(opaque).toBeGreaterThan(0);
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

describe('#1445 단색 변형 — 무늬 구간을 컴파일하지 않고 광원 · 곡선 식은 공유한다', () => {
  /** NullEngine 은 전처리기가 없어 `#ifndef` 를 그대로 남긴다 — WebGL2 엔진이 쓰는 전처리기를 꽂는다. */
  function makePreprocessingScene(): Scene {
    const scene = makeEngineScene();
    const processor = new WebGL2ShaderProcessor();
    vi.spyOn(
      scene.getEngine() as unknown as { _getShaderProcessor: () => unknown },
      '_getShaderProcessor',
    ).mockReturnValue(processor);
    return scene;
  }

  /** Babylon 전처리 (`#ifndef` 해석) 를 거쳐 실제로 컴파일에 넘어가는 fragment 소스의 코드 줄 (주석 · 빈 줄 제외). */
  async function compiledLines(scene: Scene, bodyId: string): Promise<string[]> {
    const body = getSolarSystem().bodies.find((b) => b.id === bodyId)!;
    const mesh = MeshBuilder.CreateSphere(bodyId, { segments: 4 }, scene);
    const material = createProceduralPlanetMaterial(scene, body, `${bodyId}-mat`)!;
    mesh.material = material;
    const subMesh = mesh.subMeshes[0]!;
    material.isReadyForSubMesh(mesh, subMesh);
    // 소스 처리는 비동기다 — 준비될 때까지 기다린다.
    await vi.waitFor(() => expect(material.isReadyForSubMesh(mesh, subMesh)).toBe(true));
    return subMesh
      .effect!.fragmentSourceCode.split('\n')
      .map((line) => line.replace(/\/\/.*$/, '').trim())
      .filter((line) => line !== '' && !line.startsWith('#define') && !line.startsWith('//'));
  }

  const PATTERN_ONLY = /\b(fbm|valueNoise|hash33|hash13)\s*\(|uSurfaceType\s*==|texture(2D)?\s*\(/;

  /** 컴파일에 넘어가는 소스에 남은 `uSurfaceType == N` 의 N (중복 제거 · 오름차순). */
  const compiledBranches = (lines: string[]): number[] =>
    [
      ...new Set(
        lines.flatMap((l) => [...l.matchAll(/uSurfaceType == (\d+)/g)].map(([, n]) => Number(n))),
      ),
    ].sort((a, b) => a - b);

  it('단색은 노이즈 · 타입 분기 · 마스크 샘플이 없고, 공용 타입은 공용 분기만 갖는다', async () => {
    const scene = makePreprocessingScene();
    expect((await compiledLines(scene, 'ceres')).filter((l) => PATTERN_ONLY.test(l))).toEqual([]);
    const shared = [
      SurfaceType.Rocky,
      SurfaceType.Cratered,
      SurfaceType.IceGiant,
      SurfaceType.Volcanic,
      SurfaceType.Icy,
    ];
    for (const id of ['earth', 'saturn', 'callisto']) {
      expect(compiledBranches(await compiledLines(scene, id)), id).toEqual(shared);
    }
  });

  // #1517 — 한 프로그램에 모두 넣으면 처음 보는 프레임의 멈춤이 지형을 더할 때마다 길어진다.
  it('고유 지형은 자기 분기 하나만 컴파일한다', async () => {
    const scene = makePreprocessingScene();
    for (const [id, type] of [
      ['mars', SurfaceType.Mars],
      ['jupiter', SurfaceType.Jupiter],
      ['moon', SurfaceType.Moon],
      ['mercury', SurfaceType.Mercury],
      ['pluto', SurfaceType.Pluto],
      ['charon', SurfaceType.Charon],
    ] as const) {
      const lines = await compiledLines(scene, id);
      expect(compiledBranches(lines), id).toEqual([type]);
      expect(
        lines.some((l) => /texture(2D)?\s*\(/.test(l)),
        id,
      ).toBe(false);
    }
  });

  it('단색 소스는 무늬 소스에서 줄을 뺀 것뿐이다 — 광원 · 식 그림자 · 곡선 · 출력 · depth 를 따로 쓰지 않는다', async () => {
    const scene = makePreprocessingScene();
    const plain = await compiledLines(scene, 'ceres');
    const patterned = await compiledLines(scene, 'earth');
    // 부분 수열 판정 — 단색에만 있는 줄 (식 복제 · 별도 분기) 이나 순서가 바뀐 줄이 있으면 남는다.
    let at = 0;
    const extra = plain.filter((line) => {
      const found = patterned.indexOf(line, at);
      if (found < 0) return true;
      at = found + 1;
      return false;
    });
    expect(extra).toEqual([]);
    expect(plain.length).toBeLessThan(patterned.length);
    for (const shared of [
      'float sunFactor = bodySunFactor(ndl, softTerminatorWidth);',
      'vec3 shade = ambientShade + sunShade;',
      'vec2 ecl = eclipseShadow(N);',
      'col *= shade;',
      'col = clamp(bodyTone(col) + nightLightColor * lights, 0.0, 1.0);',
    ]) {
      expect(
        plain.filter((l) => l === shared),
        shared,
      ).toHaveLength(1);
    }
    expect(plain.some((l) => /gl_FragDepth\s*=/.test(l))).toBe(true);
    expect(plain.some((l) => l.includes(`vec4(col, ${UNIFORM})`))).toBe(true);
  });

  it('부팅 뒤에 생긴 mid 는 high 와 같은 effect 를 쓴다 — 단계가 바뀔 때 다시 컴파일하지 않는다', () => {
    const scene = makeEngineScene();
    scene.getEngine().getCaps().fragmentDepthSupported = true; // NullEngine 기본값 false 면 플래그가 켜지지 않는다
    const handles = createSolarSystemScene(scene, { initialJulianDate: T_JD, surfaceDetail: true });
    disposers.unshift(() => handles.dispose());
    enableLogarithmicDepth(scene); // 앱 (`sim-canvas.tsx`) 과 같은 순서 — scene 생성 뒤, mid 지연 생성 전
    handles.setLodOverride('mid');
    handles.runFramePass();
    const effectOf = (name: string) => {
      const mesh = meshByName(scene, name);
      const subMesh = mesh.subMeshes[0]!;
      expect(mesh.material!.isReadyForSubMesh(mesh, subMesh), name).toBe(true);
      return subMesh.effect;
    };
    expect(effectOf('ceres-lod-mid')).toBe(effectOf('ceres'));
    expect(effectOf('earth-lod-mid')).toBe(effectOf('earth'));
    expect(effectOf('ceres')).not.toBe(effectOf('earth'));
  });
});
