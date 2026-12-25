import {
  coords as coordsApi,
  parentRelativePositionAt,
  siderealPeriodOf,
  twoBodyMu,
  type OrbitPositionBody,
} from '@astro-simulator/core';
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
/** 모행성이 가릴 때 기울기를 키우는 간격 · 끝 (태양과 기준 축이 놓인 면 위 — 왼쪽 · 오른쪽이 만난다). */
const TILT_STEP_RAD = 5 * DEG;
const MAX_TILT_RAD = 90 * DEG;
/** 위성 공전 한 바퀴를 나누는 표본 수 (2° 간격 — 표본 사이는 {@link PARENT_RADIUS_MARGIN} 이 덮는다). */
const ORBIT_SAMPLES = 180;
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
    /** 위성 → 모행성, 공전 한 바퀴 ({@link toParentOverOrbit}). 카메라는 고른 방향 그대로 위성을 따라가므로 지금만 보면 안 된다. */
    toParentOverOrbit: readonly ViewDirectionLike[];
    parentRadius: number;
    bodyRadius: number;
    /** 카메라가 설 거리. */
    cameraDistance: number;
  } | null;
}

const toVector = (v: ViewDirectionLike) => new Vector3(v.x, v.y, v.z);

/**
 * 위성 → 모행성 벡터의 공전 한 바퀴 표본 (첫 표본 = 지금 장면). 궤도 모양 · 면은 데이터에서, 크기는 지금 장면 거리와의 비로 맞춘다
 * (위성 궤도 시각 배율 · tier 배율은 한 위성 안에서 상수다). 궤도를 모르면 지금만 돌려준다.
 */
export function toParentOverOrbit(
  body: OrbitPositionBody | undefined,
  parent: OrbitPositionBody | undefined,
  julianDate: number,
  toParentNow: ViewDirectionLike,
): ViewDirectionLike[] {
  if (!body?.orbit || !parent) return [toParentNow];
  const periodDays = siderealPeriodOf(body.orbit, twoBodyMu(parent.mass, body.mass)) / 86_400;
  const localAt = (jd: number) => parentRelativePositionAt(body, parent, null, jd);
  const scale = toVector(toParentNow).length() / Math.hypot(...localAt(julianDate));
  const samples = [toParentNow];
  for (let i = 1; i < ORBIT_SAMPLES; i++) {
    const [x, y, z] = coordsApi.toScene(localAt(julianDate + (periodDays * i) / ORBIT_SAMPLES));
    samples.push({ x: -x * scale, y: -y * scale, z: -z * scale });
  }
  return samples;
}

/** 이 방향으로 서 있을 때 공전 한 바퀴 중 모행성이 시선을 막거나 (선분 ↔ 구) 카메라를 삼키는 표본 수. */
function countBlocked(direction: Vector3, parent: NonNullable<SunlitViewInput['parent']>): number {
  const clearRadius = parent.parentRadius * PARENT_RADIUS_MARGIN + parent.bodyRadius;
  let blocked = 0;
  for (const sample of parent.toParentOverOrbit) {
    const toParent = toVector(sample);
    const along = Math.min(parent.cameraDistance, Math.max(0, Vector3.Dot(toParent, direction)));
    if (toParent.subtract(direction.scale(along)).length() <= clearRadius) blocked++;
  }
  return blocked;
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
  // 한 바퀴 동안 안 가리는 가장 작은 기울기. 위상각은 지킨다. 없으면 가림이 가장 짧은 후보 (Amendment 1).
  let best = first;
  let bestBlocked = Infinity;
  for (const vertical of [up, -up]) {
    for (let tilt = TILT_RAD; tilt <= MAX_TILT_RAD + 1e-9; tilt += TILT_STEP_RAD) {
      for (const side of [LEFT, RIGHT]) {
        const candidate = directionAt(tilt, side, vertical);
        const blocked = countBlocked(candidate, parent);
        if (blocked < bestBlocked) {
          best = candidate;
          bestBlocked = blocked;
        }
        if (blocked === 0) return { viewDirection: best, viewUp: ECLIPTIC_NORTH_VIEW_UP };
      }
    }
  }
  return { viewDirection: best, viewUp: ECLIPTIC_NORTH_VIEW_UP };
}
