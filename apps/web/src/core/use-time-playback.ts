import { time as timeApi } from '@astro-simulator/core';
import { useState } from 'react';
import { useSimCommand } from '@/core/sim-context';
import { useSandboxStore } from '@/store/sandbox-store';
import { useSimStore } from '@/store/sim-store';

/**
 * 재생 · 정지 · 배속 · 「지금」 — 연구 모드 타임바와 관찰 · 교육 모드의 한 줄 조절이 함께 쓴다 (#1488).
 *
 * #841 — 정지하면 store 배속이 0 이라 이전 값을 알 수 없다. 마지막 비 0 배속 (역행 부호 포함) 을 기억해 두고 재생할 때 되돌린다.
 * 처음부터 정지 상태면 1초에 1일이다. 모드를 바꿔도 기억이 남도록 `TimeArea` 가 한 번만 부르고 내려준다.
 */
export function useTimePlayback() {
  const scale = useSimStore((s) => s.timeScale);
  const sendCommand = useSimCommand();
  const [lastScale, setLastScale] = useState<number>(timeApi.TimeScalePreset.DAY_PER_SEC);
  // #1501 — 실험의 빠르기는 기억하지 않는다.
  const inSandbox = useSandboxStore((s) => s.startJd !== null);
  if (scale !== 0 && scale !== lastScale && !inSandbox) setLastScale(scale);

  const setScale = (v: number) => sendCommand({ type: 'setTimeScale', scale: v });
  const isPaused = scale === 0;
  return {
    scale,
    /** 재생 중이면 지금 배속, 정지 중이면 재생할 때 쓸 배속. */
    nextScale: isPaused ? lastScale : scale,
    isPaused,
    setScale,
    play: () => setScale(lastScale),
    pause: () => setScale(0),
    /** 빠르기만 바꾼다 — 정지 중이면 정지한 채로 둔다. 방향은 유지한다. */
    setSpeed: (speed: number) => {
      const next = (isPaused ? lastScale : scale) < 0 ? -speed : speed;
      if (isPaused) setLastScale(next);
      else setScale(next);
    },
    toggleReverse: () => {
      if (isPaused) setLastScale(-lastScale);
      else setScale(-scale);
    },
    // #1288 D1 — 시점만 현재 시각으로 옮긴다. 배속 (재생 · 정지 · 역행 포함) 은 건드리지 않는다.
    jumpToNow: () =>
      sendCommand({
        type: 'jumpToJulianDate',
        julianDate: timeApi.dateToJulianDate(new Date()),
      }),
  };
}

export type TimePlayback = ReturnType<typeof useTimePlayback>;
