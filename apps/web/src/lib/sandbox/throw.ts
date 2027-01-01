import { THROWN_BODY_IDS, type ThrownBodyId } from '@astro-simulator/core';
import type { OrbitSummary, ThrowPrediction } from '@astro-simulator/core/scene';
import { AU, GRAVITATIONAL_CONSTANT, SOLAR_MASS } from '@astro-simulator/shared';
import { describeOrbit, formatAu, formatYears, withParticle } from './describe-result';

/** #1509 — 샌드박스 「행성 던지기」. 목록에서 실험들과 나란한 한 칸이다. */
export const THROW_ID = 'throw';

type Vec3 = readonly [number, number, number];

/** 무게 · 반지름은 실제 값 [kg · m], `radiusPx` 는 화면에 그리는 크기다. */
export const THROW_KINDS = [
  {
    id: 'earth',
    name: '지구만 한 행성',
    short: '지구만 한',
    noun: '행성',
    massKg: 5.972e24,
    radius: 6.371e6,
    radiusPx: 5,
  },
  {
    id: 'jupiter',
    name: '목성만 한 행성',
    short: '목성만 한',
    noun: '행성',
    massKg: 1.898e27,
    radius: 6.991e7,
    radiusPx: 7.5,
  },
  {
    id: 'star',
    name: '작은 별',
    short: '작은 별',
    noun: '별',
    massKg: 0.2 * SOLAR_MASS,
    // 이 무게의 적색왜성 — 태양의 0.22배.
    radius: 1.53e8,
    radiusPx: 10,
  },
] as const;
export type ThrowKind = (typeof THROW_KINDS)[number];
export type ThrowKindId = ThrowKind['id'];
export const getThrowKind = (id: ThrowKindId): ThrowKind => THROW_KINDS.find((k) => k.id === id)!;

export interface ThrownEntry {
  id: ThrownBodyId;
  number: number;
  /** `새 행성 1`. */
  name: string;
}

export const MAX_THROWN = THROWN_BODY_IDS.length;

/** 던질 자리. 떨어진 천체의 길은 되도록 오래 남긴다. 가득 찼으면 `null`. */
export const nextThrownId = (
  thrown: readonly ThrownEntry[],
  fallenIds: readonly ThrownBodyId[],
): ThrownBodyId | null =>
  THROWN_BODY_IDS.find((id) => !thrown.some((t) => t.id === id) && !fallenIds.includes(id)) ??
  fallenIds[0] ??
  null;

export const thrownEntry = (
  id: ThrownBodyId,
  kind: ThrowKind,
  thrown: readonly ThrownEntry[],
): ThrownEntry => {
  const number = Math.max(0, ...thrown.map((t) => t.number)) + 1;
  return { id, number, name: `새 ${kind.noun} ${number}` };
};

/** 이보다 짧게 끌면 던지지 않는다 [CSS px]. */
export const THROW_DEAD_ZONE_PX = 8;
/** 이만큼 끌면 지구가 달리는 빠르기다 [CSS px]. */
const EARTH_SPEED_DRAG_PX = { wide: 120, narrow: 80 };
const EARTH_SPEED = Math.sqrt((GRAVITATIONAL_CONSTANT * SOLAR_MASS) / AU);
const MAX_SPEED = 80_000;
/** 던질 수 있는 거리 [AU]. 안쪽은 화면의 태양에 가리고, 화면이 누우면 손끝이 한없이 먼 곳을 가리킨다. */
const START_RANGE_AU = { min: 0.3, max: 60 };

export const isThrowableStart = (point: Vec3): boolean => {
  const au = Math.hypot(...point) / AU;
  return au >= START_RANGE_AU.min && au <= START_RANGE_AU.max;
};

/** 끈 방향과 길이로 정한 속도 [m/s]. `start` · `towards` 는 태양 기준 황도면 위의 점 [m] 이다. */
export function throwVelocity(
  start: Vec3,
  towards: Vec3,
  dragPx: number,
  narrow: boolean,
): [number, number, number] {
  const d = [towards[0] - start[0], towards[1] - start[1]] as const;
  const length = Math.hypot(...d);
  if (dragPx <= THROW_DEAD_ZONE_PX || length === 0) return [0, 0, 0];
  const dragged = (dragPx - THROW_DEAD_ZONE_PX) / EARTH_SPEED_DRAG_PX[narrow ? 'narrow' : 'wide'];
  const speed = Math.min(MAX_SPEED, dragged * EARTH_SPEED);
  return [(d[0] / length) * speed, (d[1] / length) * speed, 0];
}

/** 「대신 던져 주기」 — 거리 [AU] · 방향 [도] · 둥근 궤도 빠르기의 배수. 자리마다 다르게 던져 겹치지 않는다. */
const READY_THROWS: Readonly<Record<ThrownBodyId, readonly [number, number, number]>> = {
  'thrown-1': [1.25, 110, 1.12],
  'thrown-2': [0.55, 210, 1.2],
  'thrown-3': [1.8, 230, 0.75],
  'thrown-4': [0.85, 290, 0.8],
  'thrown-5': [2.3, 160, 0.9],
};

export function readyThrow(id: ThrownBodyId): {
  position: [number, number, number];
  velocity: [number, number, number];
} {
  const [au, degrees, factor] = READY_THROWS[id];
  const angle = (degrees * Math.PI) / 180;
  const speed = (EARTH_SPEED / Math.sqrt(au)) * factor;
  return {
    position: [au * AU * Math.cos(angle), au * AU * Math.sin(angle), 0],
    velocity: [-Math.sin(angle) * speed, Math.cos(angle) * speed, 0],
  };
}

const formatPeriod = (years: number) =>
  years < 1 ? `${Math.max(1, Math.round(years * 12))}달` : `${formatYears(years)}년`;

/** 이보다 느리면 놓아둔 것과 같다 [m/s]. */
const AT_REST_SPEED = 600;

/** 끄는 동안 보여 줄 말. */
export function describeAim(
  { orbit, falls }: ThrowPrediction,
  speedMetersPerSecond: number,
): { outcome: string; speed: string } {
  const shape = describeOrbit(orbit);
  const outcome = falls
    ? speedMetersPerSecond < AT_REST_SPEED
      ? '그대로 두면 태양에 떨어져요'
      : '태양에 떨어져요'
    : shape.leaving
      ? '태양계를 떠나요'
      : `${shape.elongated ? '길쭉하게' : '둥글게'} 돌아요 · 한 바퀴 ${formatPeriod(orbit.periodYears)}`;
  return { outcome, speed: `초속 ${Math.round(speedMetersPerSecond / 1_000)} km` };
}

/** 던진 천체의 지금 상태. */
export function describeThrown(
  name: string,
  now: OrbitSummary,
  captorName: string | null,
  hitsSun: boolean,
): { sentence: string; distance: string; period: string | null } {
  const { leaving, elongated } = describeOrbit(now);
  const subject = withParticle(name, '이', '가');
  const sentence = captorName
    ? `${subject} ${captorName}에 붙잡혔습니다`
    : hitsSun
      ? `${subject} 태양으로 떨어지고 있습니다`
      : leaving
        ? `${subject} 태양계를 떠나고 있습니다`
        : `${subject} ${elongated ? '길쭉하게' : '둥글게'} 돕니다`;
  return {
    sentence,
    distance: `태양까지 ${formatAu(now.distanceAu)} AU`,
    period: leaving || captorName || hitsSun ? null : `한 바퀴 ${formatPeriod(now.periodYears)}`,
  };
}
