/**
 * 샌드박스의 그림 — 원래 궤도 (점선) · 바뀐 길 (실선) · 떠돌이별 (#1501, ADR `20261230-1501`) · 던진 천체와 앞으로 갈 길 (#1509).
 */
import { Color3, MeshBuilder, StandardMaterial, type Mesh, type Scene } from '@babylonjs/core';
import { AU, GRAVITATIONAL_CONSTANT } from '@astro-simulator/shared';
import { toSceneZ } from '../coords/scene-handedness.js';
import type { LoadedSolarSystem } from '../ephemeris/solar-system-loader.js';
import { sampleOrbitEllipseAu } from '../physics/orbit-summary.js';
import { PASSING_STAR_ID, type WhatIfExperiment } from '../physics/what-if-experiment.js';
import {
  THROWN_BODY_COLORS,
  THROWN_BODY_IDS,
  type ThrownBodyId,
} from '../physics/thrown-bodies.js';
import type { BodyReferenceFrame } from './belt-particles.js';
import { createPixelRibbon, type PixelRibbonHandles, type RibbonTrack } from './pixel-ribbon.js';

const ORBIT_SEGMENTS = 240;
const PATH_POINTS = 640;
/** 점 사이 최소 간격 — 태양에서 먼 천체는 거리에 비례해 드문드문 남긴다. 지구 한 바퀴가 약 390 점이다. */
const PATH_SPACING_AU = 0.016;

const ORIGINAL_COLOR = '#7f8bd0';
const ORIGINAL_ALPHA = 0.5;
const HIGHLIGHT_ORIGINAL_COLOR = '#a9b8ff';
const HIGHLIGHT_ORIGINAL_ALPHA = 0.95;
/** 주인공 (결과 문장의 천체) 이 지나간 길. 범례의 「바뀐 길」 과 같은 색이다. */
const HIGHLIGHT_PATH_COLOR = '#ffb45e';
const STAR_COLOR = '#ff9d6b';
const TAIL_ALPHA = 0.1;
/** 떠돌이별은 멀리서도 점으로 보이게 최소 크기를 둔다 [CSS px 반지름]. */
const STAR_MIN_RADIUS_PX = 5;

/** 앞으로 갈 길의 점 수 상한과, 화면 가운데에서 점 하나가 차지하는 길이 [CSS px] — 지구의 원래 궤도 (긴 점선) 와 구분된다. */
const AIM_POINTS = 240;
const AIM_DASH_PX = 8;

interface Marker {
  id: string;
  mesh: Mesh;
  /** 실제 (장면 확대 포함) 반지름 [m] 과 최소 반지름 [CSS px] 중 큰 쪽으로 그린다. */
  radiusMeters: number;
  minRadiusPx: number;
}

interface Path {
  id: string;
  /** 태양 기준 [AU] — 오래된 점이 앞. */
  points: number[];
}

export interface WhatIfViewHandles {
  /** 실험이 더한 천체 (떠돌이별 · 던진 천체) 의 그림. */
  readonly markers: readonly { id: string; mesh: Mesh }[];
  /** 던진 천체를 그리기 시작한다. 그 자리에 남아 있던 길은 지운다. */
  addThrown(id: ThrownBodyId, radiusPx: number): void;
  /** 던진 천체를 지운다. `keepPath` 면 지나온 길은 남긴다. */
  removeThrown(id: ThrownBodyId, keepPath: boolean): void;
  /** 앞으로 갈 길을 그린다 (`null` = 지운다). */
  showAim(aim: { id: ThrownBodyId; path: readonly number[] } | null): void;
  /** 지금 위치를 바뀐 길에 남긴다. */
  sample(): void;
  /** 남긴 길을 그림에 반영한다. */
  commit(): void;
  dispose(): void;
}

export function createWhatIfView(
  scene: Scene,
  options: {
    system: LoadedSolarSystem;
    experiment: WhatIfExperiment;
    /** 원래 궤도를 밝게 그릴 천체. */
    highlightId: string;
    /** 그 천체의 바뀐 길도 범례 색으로 굵게 그린다. */
    highlightPath: boolean;
    /** 태양 메시의 반지름 [m] (장면 확대 포함) — 떠돌이별의 크기. */
    starRadiusMeters: number;
    frameProvider: () => BodyReferenceFrame;
  },
): WhatIfViewHandles {
  const { system, experiment, highlightId, highlightPath, starRadiusMeters, frameProvider } =
    options;
  const planets = system.bodies.filter((b) => b.kind === 'planet');
  const mu = GRAVITATIONAL_CONSTANT * experiment.originalSunMass;

  const orbits = createPixelRibbon(
    scene,
    'what-if-original-orbits',
    planets.map((b): RibbonTrack => {
      const highlighted = b.id === highlightId;
      return {
        capacity: ORBIT_SEGMENTS + 1,
        colorHex: highlighted ? HIGHLIGHT_ORIGINAL_COLOR : ORIGINAL_COLOR,
        widthPx: highlighted ? 1.6 : 1.1,
        dashes: 90,
      };
    }),
    frameProvider,
  );
  planets.forEach((b, track) => {
    const start = experiment.original.get(b.id)!;
    const points = sampleOrbitEllipseAu(start.position, start.velocity, mu, ORBIT_SEGMENTS).flat();
    const alpha = b.id === highlightId ? HIGHLIGHT_ORIGINAL_ALPHA : ORIGINAL_ALPHA;
    orbits.writeTrack(track, points, points.length / 3, () => alpha);
  });
  orbits.commit();

  const hasStar = experiment.bodies.some((b) => b.id === PASSING_STAR_ID);
  const pathStyles = [
    ...planets.map((b) => ({ id: b.id, colorHex: b.colorHint?.hex ?? '#c9cfdf' })),
    ...(hasStar ? [{ id: PASSING_STAR_ID, colorHex: STAR_COLOR }] : []),
    ...THROWN_BODY_IDS.map((id) => ({ id, colorHex: THROWN_BODY_COLORS[id] })),
  ];
  const paths: Path[] = pathStyles.map(({ id }) => ({ id, points: [] }));
  const pathRibbon = createPixelRibbon(
    scene,
    'what-if-changed-paths',
    pathStyles.map(({ id, colorHex }): RibbonTrack => {
      const highlighted = highlightPath && id === highlightId;
      const added = id === PASSING_STAR_ID || id in THROWN_BODY_COLORS;
      return {
        capacity: PATH_POINTS,
        colorHex: highlighted ? HIGHLIGHT_PATH_COLOR : colorHex,
        widthPx: highlighted || added ? 2.4 : 1.4,
        dashes: 0,
      };
    }),
    frameProvider,
  );

  let markers: Marker[] = [];
  const addMarker = (id: string, color: Color3, radiusMeters: number, minRadiusPx: number) => {
    const mesh = MeshBuilder.CreateSphere(id, { diameter: 2, segments: 24 }, scene);
    mesh.isPickable = false;
    const material = new StandardMaterial(`${id}-mat`, scene);
    material.disableLighting = true;
    material.emissiveColor = color;
    mesh.material = material;
    markers = [...markers, { id, mesh, radiusMeters, minRadiusPx }];
  };
  const removeMarker = (id: string) => {
    markers.find((m) => m.id === id)?.mesh.dispose(false, true);
    markers = markers.filter((m) => m.id !== id);
  };
  if (hasStar)
    addMarker(
      PASSING_STAR_ID,
      Color3.FromHexString(STAR_COLOR).toLinearSpace(),
      starRadiusMeters,
      STAR_MIN_RADIUS_PX,
    );
  /** 거리 1 에서 1 CSS px 이 차지하는 길이. */
  const worldPerPx = () => {
    const engine = scene.getEngine();
    const cssHeight = engine.getRenderHeight() * engine.getHardwareScalingLevel();
    return (2 * Math.tan((scene.activeCamera?.fov ?? 0.8) / 2)) / cssHeight;
  };
  const sizeObserver = scene.onBeforeRenderObservable.add(() => {
    const camera = scene.activeCamera;
    for (const { mesh, radiusMeters, minRadiusPx } of markers) {
      const distance = camera ? mesh.position.subtract(camera.globalPosition).length() : 0;
      const perPx = worldPerPx() * distance;
      mesh.scaling.setAll(Math.max(radiusMeters * frameProvider().scale, minRadiusPx * perPx));
    }
  });

  /** 지금 위치 (태양 기준 [m]). 떨어지거나 뺀 천체는 `undefined`. */
  const live = (id: string) => experiment.bodies.find((b) => b.id === id)?.position;

  const sample = () => {
    for (const { id, points } of paths) {
      const p = live(id);
      if (!p) continue;
      const x = p[0] / AU;
      const y = p[1] / AU;
      const z = p[2] / AU;
      const n = points.length;
      if (n > 0) {
        const moved = Math.hypot(x - points[n - 3]!, y - points[n - 2]!, z - points[n - 1]!);
        if (moved < PATH_SPACING_AU * Math.max(1, Math.hypot(x, y, z))) continue;
      }
      points.push(x, y, z);
      // 마지막 한 칸은 지금 위치 몫이다.
      if (points.length > 3 * (PATH_POINTS - 1)) points.splice(0, 3);
    }
  };

  const fade = (t: number) => TAIL_ALPHA + (1 - TAIL_ALPHA) * t;
  const commit = () => {
    paths.forEach(({ id, points }, track) => {
      const p = live(id);
      const line = p ? [...points, p[0] / AU, p[1] / AU, p[2] / AU] : points;
      pathRibbon.writeTrack(track, line, line.length / 3, fade);
    });
    pathRibbon.commit();
    const { originX, originY, originZ, scale } = frameProvider();
    for (const { id, mesh } of markers) {
      const p = live(id);
      if (!p) continue;
      mesh.position.set(
        (p[0] - originX) * scale,
        (p[1] - originY) * scale,
        toSceneZ((p[2] - originZ) * scale),
      );
    }
  };

  const setPath = (id: ThrownBodyId, points: number[]) => {
    paths.find((path) => path.id === id)!.points = points;
  };
  /** 색은 선을 만들 때 정해지므로 던질 자리가 바뀌면 새로 만든다. */
  let aim: { id: ThrownBodyId; ribbon: PixelRibbonHandles } | null = null;
  const clearAim = () => {
    aim?.ribbon.dispose();
    aim = null;
  };
  sample();
  commit();

  return {
    get markers() {
      return markers;
    },
    sample,
    commit,
    addThrown: (id, radiusPx) => {
      removeMarker(id);
      // 화살표 · 길과 같은 색으로 보이게 그대로 넣는다.
      addMarker(id, Color3.FromHexString(THROWN_BODY_COLORS[id]), 0, radiusPx);
      setPath(id, []);
      sample();
      commit();
    },
    removeThrown: (id, keepPath) => {
      removeMarker(id);
      if (!keepPath) setPath(id, []);
      commit();
    },
    showAim: (next) => {
      if (!next) {
        clearAim();
        return;
      }
      if (aim?.id !== next.id) {
        clearAim();
        const track: RibbonTrack = {
          capacity: AIM_POINTS,
          colorHex: THROWN_BODY_COLORS[next.id],
          widthPx: 2,
          dashes: 0,
        };
        aim = {
          id: next.id,
          ribbon: createPixelRibbon(scene, 'what-if-aim', [track], frameProvider),
        };
      }
      const count = Math.min(AIM_POINTS, next.path.length / 3);
      const camera = scene.activeCamera;
      const sunDistance = camera
        ? Math.hypot(
            camera.globalPosition.x + frameProvider().originX * frameProvider().scale,
            camera.globalPosition.y + frameProvider().originY * frameProvider().scale,
            camera.globalPosition.z + toSceneZ(frameProvider().originZ * frameProvider().scale),
          )
        : 1;
      const dashPeriodAu =
        (AIM_DASH_PX * worldPerPx() * sunDistance) / (AU * frameProvider().scale);
      aim!.ribbon.writeTrack(0, next.path, count, () => 1, dashPeriodAu);
      aim!.ribbon.commit();
    },
    dispose: () => {
      orbits.dispose();
      pathRibbon.dispose();
      clearAim();
      scene.onBeforeRenderObservable.remove(sizeObserver);
      for (const { id } of markers) removeMarker(id);
    },
  };
}
