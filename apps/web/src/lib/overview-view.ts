/**
 * #1483 — 개요 (앱 첫 화면 · 「전체 보기」) 시점.
 *
 * 황도 북쪽 위에서 비스듬히 내려다보고 화면 위는 황도 북극이다. 방위는 **지금 지구가 있는 쪽**으로 정해, 시점을 정한 순간
 * 지구가 날짜와 무관하게 화면의 같은 방향 (오른쪽 아래) 에 온다. 그 뒤 재생하면 지구는 공전해 자리를 옮긴다. 종전 고정 각은 날짜에 따라 지구가 위쪽 막대 밑이나 (1280×720) 화면 밖 (375×812) 으로 나갔다.
 * 교육 투어의 `ecliptic-oblique` 시점은 별개다 (`absoluteViewDirection` — 종전 고정 각 그대로).
 */
import {
  renderScaleForTier,
  type CameraView,
  type ViewDirectionLike,
} from '@astro-simulator/core/scene';
import { AU } from '@astro-simulator/shared';
import { ECLIPTIC_NORTH_VIEW_UP } from './sunlit-view';

const RAD_PER_DEG = Math.PI / 180;

/** 황도면 위로 카메라를 올린 각 [rad]. rendering-only 구도 상수 (사용자 승인 시안). */
export const OVERVIEW_ELEVATION_RAD = 40.5 * RAD_PER_DEG;
/** 태양에서 본 지구의 화면 방향 — 수평선 아래로 내린 각 [rad]. 세로 화면은 좌우가 좁아 더 아래로 내린다. */
export const OVERVIEW_EARTH_DIP_LANDSCAPE_RAD = 50 * RAD_PER_DEG;
export const OVERVIEW_EARTH_DIP_PORTRAIT_RAD = 72 * RAD_PER_DEG;
/** 개요의 가장 가까운 카메라 거리 (scene unit, 2.79 AU). 4:3 보다 넓은 가로 화면은 이 거리다. */
export const OVERVIEW_MIN_DISTANCE = 35;
/** 지구가 태양에서 가장 멀 때의 거리 (AU). 화면에 담을 궤도 크기다. */
const EARTH_APHELION_AU = 1.017;
/** 화면 반폭 중 지구 궤도가 차지할 비율 — 나머지는 지구와 이름표가 놓일 여백이다. */
const ORBIT_WIDTH_FILL = 0.85;
/** 태양 → 지구 방향이 정해지지 않는 길이 하한 (scene unit). */
const MIN_EARTH_DISTANCE = 1e-9;

/**
 * @param sunToEarth 태양 → 지구 (장면 좌표, 정규화 불요). 황도면 성분만 쓴다.
 * @param portrait 화면이 세로로 긴가.
 * @returns 시점. 지구 방향을 정할 수 없으면 `undefined`.
 *
 * 유도 — 카메라가 있는 쪽의 황도면 방향을 `h`, 화면 오른쪽을 `r` (`h × 북극`), 지구 방향을 `cos φ·h + sin φ·r` 라 하면 화면 좌표의 비는
 * `x : −y = sin φ : cos φ·sin(고도)` 다. 원근은 두 축을 같이 나누므로 거리와 무관하다. 따라서 `tan φ = sin(고도) / tan(내린 각)`.
 */
export function overviewView(
  sunToEarth: ViewDirectionLike,
  portrait: boolean,
): CameraView | undefined {
  const { x, y } = sunToEarth;
  const length = Math.hypot(x, y);
  if (!(length > MIN_EARTH_DISTANCE) || !Number.isFinite(length)) return undefined;
  const dip = portrait ? OVERVIEW_EARTH_DIP_PORTRAIT_RAD : OVERVIEW_EARTH_DIP_LANDSCAPE_RAD;
  const sinElevation = Math.sin(OVERVIEW_ELEVATION_RAD);
  const phi = Math.atan2(sinElevation, Math.tan(dip));
  const north = ECLIPTIC_NORTH_VIEW_UP;
  // `r = h × 북극` 은 `h` 를 장면 z 축 둘레로 `−north.z × 90°` 돌린 것이라, 지구 방향을 그 반대로 `φ` 만큼 돌리면 `h` 다.
  const angle = Math.atan2(y, x) + north.z * phi;
  const planar = Math.cos(OVERVIEW_ELEVATION_RAD);
  return {
    viewDirection: {
      x: planar * Math.cos(angle),
      y: planar * Math.sin(angle),
      z: north.z * sinElevation,
    },
    viewUp: north,
  };
}

/** 개요 시점 + 카메라 거리 (scene unit). */
export type OverviewFrame = CameraView & { distance: number };

/**
 * #1495 — 개요의 카메라 거리 (scene unit). 재생하는 동안 지구가 좌우로 나가지 않게 궤도의 좌우가 들어오는 거리로 물러난다. 종전에는
 * 화면 비율과 무관하게 {@link OVERVIEW_MIN_DISTANCE} 라 375×812 에서 1년 중 234일 동안 지구가 화면 밖이었다.
 *
 * 장면 좌표의 지구 거리가 아니라 AU 로 셈한다 — 천체에 다가가 있을 때는 장면 배율이 다르고, 복귀 거리는 늘 태양계 배율이다.
 *
 * @param aspect 화면 폭 / 높이.
 * @param verticalFovRad 세로 시야각 [rad].
 *
 * 유도 — 거리 `D`, 궤도 반지름 `a`, 고도 `e` 에서 지구의 화면 가로 좌표는 `a·sin φ / (D − a·cos e·cos φ)` 이고 최댓값은
 * `a / √(D² − (a·cos e)²)` 다. 이것을 `tan(가로 반각) × 채울 비율` 과 같게 놓고 `D` 를 푼다.
 */
export function overviewDistance(aspect: number, verticalFovRad: number): number {
  const halfWidth = Math.tan(verticalFovRad / 2) * aspect * ORBIT_WIDTH_FILL;
  if (!(halfWidth > 0) || !Number.isFinite(halfWidth)) return OVERVIEW_MIN_DISTANCE;
  const distanceAU =
    EARTH_APHELION_AU * Math.hypot(1 / halfWidth, Math.cos(OVERVIEW_ELEVATION_RAD));
  return Math.max(OVERVIEW_MIN_DISTANCE, distanceAU * AU * renderScaleForTier('solar'));
}
