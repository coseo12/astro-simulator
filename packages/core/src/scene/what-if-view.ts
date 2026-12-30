/**
 * 「만약에 실험」 의 그림 — 원래 궤도 (점선) · 바뀐 길 (실선) · 떠돌이별 (#1501, ADR `20261230-1501`).
 */
import { Color3, MeshBuilder, StandardMaterial, type Mesh, type Scene } from '@babylonjs/core';
import { AU, GRAVITATIONAL_CONSTANT } from '@astro-simulator/shared';
import { toSceneZ } from '../coords/scene-handedness.js';
import type { LoadedSolarSystem } from '../ephemeris/solar-system-loader.js';
import { sampleOrbitEllipseAu } from '../physics/orbit-summary.js';
import { PASSING_STAR_ID, type WhatIfExperiment } from '../physics/what-if-experiment.js';
import type { BodyReferenceFrame } from './belt-particles.js';
import { createPixelRibbon, type RibbonTrack } from './pixel-ribbon.js';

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

interface Path {
  id: string;
  /** 태양 기준 [AU] — 오래된 점이 앞. */
  points: number[];
}

export interface WhatIfViewHandles {
  /** 떠돌이별 (있는 실험에서만). */
  star: Mesh | null;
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
    highlightId: string;
    /** 태양 메시의 반지름 [m] (장면 확대 포함) — 떠돌이별의 크기. */
    starRadiusMeters: number;
    frameProvider: () => BodyReferenceFrame;
  },
): WhatIfViewHandles {
  const { system, experiment, highlightId, starRadiusMeters, frameProvider } = options;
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
  ];
  const paths: Path[] = pathStyles.map(({ id }) => ({ id, points: [] }));
  const pathRibbon = createPixelRibbon(
    scene,
    'what-if-changed-paths',
    pathStyles.map(({ id, colorHex }): RibbonTrack => {
      const highlighted = id === highlightId;
      return {
        capacity: PATH_POINTS,
        colorHex: highlighted ? HIGHLIGHT_PATH_COLOR : colorHex,
        widthPx: highlighted || id === PASSING_STAR_ID ? 2.4 : 1.4,
        dashes: 0,
      };
    }),
    frameProvider,
  );

  let star: Mesh | null = null;
  let starObserver: ReturnType<typeof scene.onBeforeRenderObservable.add> | null = null;
  if (hasStar) {
    star = MeshBuilder.CreateSphere(PASSING_STAR_ID, { diameter: 2, segments: 24 }, scene);
    star.isPickable = false;
    const material = new StandardMaterial(`${PASSING_STAR_ID}-mat`, scene);
    material.disableLighting = true;
    material.emissiveColor = Color3.FromHexString(STAR_COLOR).toLinearSpace();
    star.material = material;
    const mesh = star;
    starObserver = scene.onBeforeRenderObservable.add(() => {
      const camera = scene.activeCamera;
      const engine = scene.getEngine();
      const cssHeight = engine.getRenderHeight() * engine.getHardwareScalingLevel();
      const distance = camera ? mesh.position.subtract(camera.globalPosition).length() : 0;
      const perPx = ((2 * Math.tan((camera?.fov ?? 0.8) / 2)) / cssHeight) * distance;
      const radius = Math.max(starRadiusMeters * frameProvider().scale, STAR_MIN_RADIUS_PX * perPx);
      mesh.scaling.setAll(radius);
    });
  }

  const bodyById = new Map(experiment.bodies.map((b) => [b.id, b]));
  const live = (id: string) => bodyById.get(id)!.position;

  const sample = () => {
    for (const { id, points } of paths) {
      const p = live(id);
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
      const line = [...points, p[0] / AU, p[1] / AU, p[2] / AU];
      pathRibbon.writeTrack(track, line, line.length / 3, fade);
    });
    pathRibbon.commit();
    if (star) {
      const p = live(PASSING_STAR_ID);
      const { originX, originY, originZ, scale } = frameProvider();
      star.position.set(
        (p[0] - originX) * scale,
        (p[1] - originY) * scale,
        toSceneZ((p[2] - originZ) * scale),
      );
    }
  };
  sample();
  commit();

  return {
    star,
    sample,
    commit,
    dispose: () => {
      orbits.dispose();
      pathRibbon.dispose();
      if (starObserver) scene.onBeforeRenderObservable.remove(starObserver);
      star?.dispose(false, true);
    },
  };
}
