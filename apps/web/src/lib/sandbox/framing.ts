import { overviewDistance } from '@/lib/overview-view';
import { sceneUnitToAU } from '@/components/layout/scale-control-utils';
import { AU } from '@astro-simulator/shared';
import { useSandboxStore } from '@/store/sandbox-store';
import { getExperiment } from './experiments';
import { THROW_ID } from './throw';

/** 화성 궤도까지 들어오는 거리 [AU] — 가로 화면의 실험 시작 거리 (시안). */
const LANDSCAPE_START_AU = 4.6;
/** 천체까지 거리 대비 카메라 거리의 하한 — 넓은 화면에서도 위아래 여백을 남긴다. */
const MIN_FACTOR = 2.6;
/** 화면 반폭 중 주인공까지의 거리가 차지할 비율 — 나머지는 이름표 자리다. */
const SUBJECT_WIDTH_FILL = 0.8;
/** 함께 담을 천체 (목성 · 떠돌이별) 는 화면 끝에 걸쳐도 된다 — 여유를 두면 좁은 화면에서 주인공이 너무 작아진다. */
const COMPANION_WIDTH_FILL = 1;
/** 떠나는 천체를 끝까지 쫓지 않는다 — 안쪽 행성들이 점이 되기 전에 멈춘다. */
const MAX_SUBJECT_AU = 13;
/** 세로 화면의 상한. 가로 화면은 위 값에 먼저 걸려 34 AU 에서 멈춘다. */
const MAX_DISTANCE_AU = 60;

/** 주인공과 함께 담을 천체가 화면에 들어오는 카메라 거리 [AU]. */
export function sandboxDistanceAu(
  subjectAu: number,
  companionAu: number,
  aspect: number,
  verticalFovRad: number,
): number {
  const halfWidth = Math.tan(verticalFovRad / 2) * aspect;
  const reach = (au: number, fill: number) =>
    Math.min(MAX_SUBJECT_AU, au) * Math.max(MIN_FACTOR, 1 / (halfWidth * fill));
  const overview = sceneUnitToAU({
    sceneUnit: overviewDistance(aspect, verticalFovRad),
    tier: 'solar',
    AU,
  });
  const start = aspect < 1 ? overview : Math.max(LANDSCAPE_START_AU, overview);
  const wanted = Math.max(
    reach(subjectAu, SUBJECT_WIDTH_FILL),
    reach(companionAu, COMPANION_WIDTH_FILL),
  );
  return Math.max(start, Math.min(MAX_DISTANCE_AU, wanted));
}

/** 지금 고른 실험이 화면에 들어오는 카메라 거리 [AU]. 실험을 걸기 전이면 시작 거리다. */
export function currentSandboxDistanceAu(
  orbitOf: (bodyId: string) => { now: { distanceAu: number } } | null,
  aspect: number,
  verticalFovRad: number,
): number {
  const { experimentId, thrown } = useSandboxStore.getState();
  const distanceOf = (id: string | undefined) => (id && orbitOf(id)?.now.distanceAu) || 0;
  const [subjectAu, companionAu] =
    experimentId === THROW_ID
      ? [distanceOf('earth'), Math.max(0, ...thrown.map((t) => distanceOf(t.id)))]
      : [
          distanceOf(getExperiment(experimentId).subject.id),
          distanceOf(getExperiment(experimentId).companion?.id),
        ];
  return sandboxDistanceAu(subjectAu, companionAu, aspect, verticalFovRad);
}
