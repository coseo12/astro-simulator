import { coords as coordsApi } from '@astro-simulator/core';
import type { CameraView, ViewDirectionLike } from '@astro-simulator/core/scene';
import { Vector3 } from '@babylonjs/core';

/**
 * #1459 — 천체를 선택했을 때의 햇빛 구도 (ADR `docs/decisions/20261224-1459-sunlit-focus-view.md` §4).
 *
 * 천체 종류를 가리지 않는 한 규칙이다: 태양과 카메라의 사이각 45°, 황도 북극이 화면 위, 햇빛은 화면 왼쪽, 25° 기울여 본다.
 * 입력은 모두 tier 를 적용한 뒤의 장면 좌표이고, `×` 는 장면 성분으로 그대로 계산한 외적이다 (`SCENE_Z_SIGN` 은 황도 북극에만 들어간다).
 */

const DEG = Math.PI / 180;
/** 위상각 — 천체에서 본 태양 방향과 카메라 방향의 사이각 (§8 Q2). */
const PHASE_RAD = 45 * DEG;
/** 기울기 — 태양을 축으로 한 원뿔 위에서 가로축으로부터 올라간 각. 고리가 열리고 줄무늬는 거의 가로다 (§3-2). */
const TILT_RAD = 25 * DEG;
/** 모행성이 가릴 때 쓰는 큰 기울기. */
const STEEP_TILT_RAD = 60 * DEG;
/** 고리 법선과 태양이 이보다 나란하면 (지점의 천왕성) 고리 대신 황도 북극을 기준으로 쓴다. */
const RING_POLE_MAX_ALIGNMENT = 0.98;
/** 모행성 가림 판정에서 모행성 반경에 두는 여유. */
const PARENT_RADIUS_MARGIN = 1.1;

/** 햇빛이 화면 왼쪽 / 오른쪽 — 시간이 흐를 때 태양이 카메라 쪽으로 오는 왼쪽이 기본이다 (§4-1). */
const LEFT = -1;
const RIGHT = 1;

/** 황도 북극 (데이터 +Z) 의 장면 방향 — 화면 위. */
export const ECLIPTIC_NORTH_VIEW_UP: ViewDirectionLike = { x: 0, y: 0, z: coordsApi.SCENE_Z_SIGN };

export interface SunlitViewInput {
  /** 천체 → 태양 (정규화 불요). */
  toSun: ViewDirectionLike;
  /** 고리 면 법선 (북쪽 단위 벡터). 고리가 없으면 `null`. */
  ringNormal: ViewDirectionLike | null;
  /** 위성만 — 가림을 검사할 모행성. */
  parent: {
    /** 위성 → 모행성. */
    toParent: ViewDirectionLike;
    parentRadius: number;
    bodyRadius: number;
    /** 카메라가 설 거리. */
    cameraDistance: number;
  } | null;
}

const toVector = (v: ViewDirectionLike) => new Vector3(v.x, v.y, v.z);

/** 카메라와 위성 사이에 모행성이 오거나 카메라가 모행성 안에 들어가면 참 (시선 선분 ↔ 모행성 구). */
function isBlockedByParent(
  direction: Vector3,
  parent: NonNullable<SunlitViewInput['parent']>,
): boolean {
  const toParent = toVector(parent.toParent);
  const along = Math.min(parent.cameraDistance, Math.max(0, Vector3.Dot(toParent, direction)));
  const clearance = toParent.subtract(direction.scale(along)).length();
  return clearance <= parent.parentRadius * PARENT_RADIUS_MARGIN + parent.bodyRadius;
}

/** 햇빛 구도. 방향을 정할 수 없으면 (태양과 겹침 · 기준 축과 나란함 · 비유한 입력) `undefined`. */
export function sunlitView(input: SunlitViewInput): CameraView | undefined {
  const s = toVector(input.toSun).normalize();
  const ringNormal = input.ringNormal ? toVector(input.ringNormal) : null;
  const ringDotSun = ringNormal ? Vector3.Dot(ringNormal, s) : 0;
  const pole =
    ringNormal && Math.abs(ringDotSun) < RING_POLE_MAX_ALIGNMENT
      ? ringNormal
      : toVector(ECLIPTIC_NORTH_VIEW_UP);
  // 태양을 축으로 한 원뿔의 가로축 h · 세로축 k.
  const h = Vector3.Cross(pole, s).normalize();
  const k = Vector3.Cross(s, h);
  // 고리는 태양이 있는 쪽 면으로 기울인다.
  const up = ringDotSun < 0 ? -1 : 1;
  const directionAt = (tilt: number, side: number, vertical: number) =>
    s
      .scale(Math.cos(PHASE_RAD))
      .addInPlace(h.scale(Math.sin(PHASE_RAD) * Math.cos(tilt) * side))
      .addInPlace(k.scale(Math.sin(PHASE_RAD) * Math.sin(tilt) * vertical));

  const first = directionAt(TILT_RAD, LEFT, up);
  // 영벡터 · 비유한 입력이면 길이가 1 이 아니거나 NaN 이다.
  if (!(Math.abs(first.length() - 1) < 1e-6)) return undefined;

  const { parent } = input;
  if (!parent) return { viewDirection: first, viewUp: ECLIPTIC_NORTH_VIEW_UP };
  // 가리면 반대쪽 → 더 큰 기울기 순으로 바꾼다. 위상각은 지킨다 (§4-2).
  const candidates = [
    first,
    directionAt(TILT_RAD, RIGHT, up),
    directionAt(STEEP_TILT_RAD, LEFT, up),
    directionAt(STEEP_TILT_RAD, RIGHT, up),
    directionAt(STEEP_TILT_RAD, LEFT, -up),
    directionAt(STEEP_TILT_RAD, RIGHT, -up),
  ];
  return {
    viewDirection: candidates.find((c) => !isBlockedByParent(c, parent)) ?? first,
    viewUp: ECLIPTIC_NORTH_VIEW_UP,
  };
}
