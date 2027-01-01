/**
 * 화면에서 두께가 일정한 선 묶음 (#1501 — 샌드박스의 원래 궤도 · 바뀐 길).
 *
 * `LinesMesh` 는 어느 렌더러에서나 1 기기 픽셀이라 고해상도 화면에서 흐리고 두께로 강조할 수 없다. 여기서는 점마다 좌우 두
 * 정점을 두고 정점 셰이더가 시선에 수직인 쪽으로 벌린다 (태양 홍염 리본과 같은 방식).
 *
 * 점은 태양 기준 [AU] 다. 기준계 (원점 · 배율) 는 그리기 직전에 메시 변환으로 얹으므로 카메라가 움직여도 버퍼를 다시 쓰지 않는다.
 */
import { Color3, Constants, Effect, Mesh, ShaderMaterial, type Scene } from '@babylonjs/core';
import { AU } from '@astro-simulator/shared';
import { toSceneZ } from '../coords/scene-handedness.js';
import type { BodyReferenceFrame } from './belt-particles.js';
import { LOG_DEPTH_FRAGMENT_WRITE_GLSL, LOG_DEPTH_VERTEX_Z_GLSL } from './log-depth.js';

const SHADER_NAME = 'pixelRibbon';
const TANGENT_FADE_KIND = 'tangentFade';
const STYLE_KIND = 'ribbonStyle';
const COLOR_KIND = 'ribbonColor';

const VERTEX = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec4 ${TANGENT_FADE_KIND};
attribute vec3 ${STYLE_KIND};
attribute vec3 ${COLOR_KIND};
uniform mat4 world;
uniform mat4 viewProjection;
uniform vec3 cameraPosition;
uniform float uWorldPerPx;
varying vec4 vColor;
varying vec3 vAcross;
varying float vFragmentDepth;

vec3 safeNormalize(vec3 v) { return v * inversesqrt(max(dot(v, v), 1e-24)); }

void main(void) {
  vec3 center = (world * vec4(position, 1.0)).xyz;
  vec3 tangent = safeNormalize(mat3(world) * ${TANGENT_FADE_KIND}.xyz);
  vec3 toCenter = center - cameraPosition;
  vec3 side = safeNormalize(cross(tangent, safeNormalize(toCenter)));
  // 가장자리를 부드럽게 지우는 반 픽셀을 더 벌린다.
  float halfPx = ${STYLE_KIND}.y * 0.5 + 0.5;
  vec3 p = center + side * (${STYLE_KIND}.x * halfPx * uWorldPerPx * length(toCenter));
  vec4 clip = viewProjection * vec4(p, 1.0);
  gl_Position = clip;
  ${LOG_DEPTH_VERTEX_Z_GLSL}
  vFragmentDepth = 1.0 + clip.w;
  vColor = vec4(${COLOR_KIND}, ${TANGENT_FADE_KIND}.w);
  vAcross = vec3(${STYLE_KIND}.x * halfPx, halfPx, ${STYLE_KIND}.z);
}
`;

const FRAGMENT = /* glsl */ `
precision highp float;
varying vec4 vColor;
varying vec3 vAcross;
varying float vFragmentDepth;
uniform float logDepthConstant;

void main(void) {
  // z 는 점선 위상 — 정수부마다 앞 절반만 칠한다. 실선은 늘 0 이다.
  if (fract(vAcross.z) > 0.5) discard;
  float edge = clamp(vAcross.y - abs(vAcross.x), 0.0, 1.0);
  gl_FragColor = vec4(vColor.rgb, vColor.a * edge);
  ${LOG_DEPTH_FRAGMENT_WRITE_GLSL}
}
`;

export interface RibbonTrack {
  /** 이 선이 가질 수 있는 최대 점 수. */
  capacity: number;
  colorHex: string;
  /** 두께 [CSS px]. */
  widthPx: number;
  /** 선 전체를 나눌 점선 개수. 0 이면 실선. */
  dashes: number;
}

export interface PixelRibbonHandles {
  mesh: Mesh;
  /**
   * `track` 번째 선의 점을 쓴다. `alphaAt(0)` 이 첫 점, `alphaAt(1)` 이 끝 점의 불투명도다. `dashPeriodAu` 를 주면 개수 대신 이
   * 길이마다 점선 하나를 놓는다 — 길이가 제각각인 선도 점선이 고르다.
   */
  writeTrack(
    track: number,
    points: ArrayLike<number>,
    count: number,
    alphaAt: (t: number) => number,
    dashPeriodAu?: number,
  ): void;
  /** 쓴 점을 그래픽 메모리로 올린다. */
  commit(): void;
  dispose(): void;
}

export function createPixelRibbon(
  scene: Scene,
  name: string,
  tracks: readonly RibbonTrack[],
  frameProvider: () => BodyReferenceFrame,
): PixelRibbonHandles {
  const total = tracks.reduce((sum, t) => sum + t.capacity, 0);
  const positions = new Float32Array(total * 2 * 3);
  const tangents = new Float32Array(total * 2 * 4);
  const styles = new Float32Array(total * 2 * 3);
  const colors = new Float32Array(total * 2 * 3);
  const indices: number[] = [];
  const starts: number[] = [];
  let start = 0;
  for (const track of tracks) {
    starts.push(start);
    const color = Color3.FromHexString(track.colorHex);
    for (let i = 0; i < track.capacity; i += 1) {
      for (const side of [0, 1]) {
        const v = (start + i) * 2 + side;
        styles[3 * v] = side === 0 ? -1 : 1;
        styles[3 * v + 1] = track.widthPx;
        styles[3 * v + 2] = track.dashes > 0 ? (i / (track.capacity - 1)) * track.dashes : 0;
        color.toArray(colors, 3 * v);
      }
      if (i + 1 < track.capacity) {
        const v = (start + i) * 2;
        indices.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
      }
    }
    start += track.capacity;
  }

  Effect.ShadersStore[`${SHADER_NAME}VertexShader`] = VERTEX;
  Effect.ShadersStore[`${SHADER_NAME}FragmentShader`] = FRAGMENT;

  const mesh = new Mesh(name, scene);
  mesh.setVerticesData('position', positions, true, 3);
  mesh.setVerticesData(TANGENT_FADE_KIND, tangents, true, 4);
  mesh.setVerticesData(STYLE_KIND, styles, true, 3);
  mesh.setVerticesData(COLOR_KIND, colors, false, 3);
  mesh.setIndices(indices);
  mesh.isPickable = false;
  mesh.alwaysSelectAsActiveMesh = true;

  const material = new ShaderMaterial(
    `${name}-mat`,
    scene,
    { vertex: SHADER_NAME, fragment: SHADER_NAME },
    {
      attributes: ['position', TANGENT_FADE_KIND, STYLE_KIND, COLOR_KIND],
      uniforms: ['world', 'viewProjection', 'cameraPosition', 'uWorldPerPx', 'logDepthConstant'],
      needAlphaBlending: true,
    },
  );
  material.alphaMode = Constants.ALPHA_COMBINE;
  material.disableDepthWrite = true;
  material.backFaceCulling = false;
  mesh.material = material;

  // 기준계는 렌더 목록을 만들기 전에 얹는다 — 메시 자신의 그리기 직전에는 월드 행렬이 이미 정해져 있다.
  const applyFrame = (): void => {
    const frame = frameProvider();
    const unit = AU * frame.scale;
    mesh.scaling.set(unit, unit, toSceneZ(unit));
    mesh.position.set(
      -frame.originX * frame.scale,
      -frame.originY * frame.scale,
      toSceneZ(-frame.originZ * frame.scale),
    );
    const camera = scene.activeCamera;
    const engine = scene.getEngine();
    const cssHeight = engine.getRenderHeight() * engine.getHardwareScalingLevel();
    material.setFloat('uWorldPerPx', (2 * Math.tan((camera?.fov ?? 0.8) / 2)) / cssHeight);
    material.setFloat('logDepthConstant', 2 / Math.log2((camera?.maxZ ?? 1e14) + 1));
  };
  applyFrame();
  const observer = scene.onBeforeRenderObservable.add(applyFrame);

  let stylesChanged = false;
  return {
    mesh,
    writeTrack: (track, points, count, alphaAt, dashPeriodAu) => {
      const first = starts[track]!;
      const { capacity } = tracks[track]!;
      const last = count - 1;
      let length = 0;
      if (dashPeriodAu) stylesChanged = true;
      for (let i = 0; i < capacity; i += 1) {
        // 남는 칸은 끝 점에 겹쳐 두어 그려지지 않게 한다.
        const at = Math.max(0, Math.min(i, last));
        const prev = Math.max(0, at - 1);
        const next = Math.max(0, Math.min(at + 1, last));
        const alpha = count < 2 ? 0 : alphaAt(at / last);
        if (dashPeriodAu && i > 0 && i <= last) {
          length += Math.hypot(
            points[3 * i]! - points[3 * prev]!,
            points[3 * i + 1]! - points[3 * prev + 1]!,
            points[3 * i + 2]! - points[3 * prev + 2]!,
          );
        }
        for (let side = 0; side < 2; side += 1) {
          const v = (first + i) * 2 + side;
          for (let c = 0; c < 3; c += 1) {
            positions[3 * v + c] = points[3 * at + c] ?? 0;
            tangents[4 * v + c] = (points[3 * next + c] ?? 0) - (points[3 * prev + c] ?? 0);
          }
          tangents[4 * v + 3] = alpha;
          if (dashPeriodAu) styles[3 * v + 2] = length / dashPeriodAu;
        }
      }
    },
    commit: () => {
      mesh.updateVerticesData('position', positions, false, false);
      mesh.updateVerticesData(TANGENT_FADE_KIND, tangents, false, false);
      if (stylesChanged) mesh.updateVerticesData(STYLE_KIND, styles, false, false);
      stylesChanged = false;
    },
    dispose: () => {
      scene.onBeforeRenderObservable.remove(observer);
      material.dispose();
      mesh.dispose();
    },
  };
}
