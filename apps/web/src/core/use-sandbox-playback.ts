import { useCallback, useEffect, useState } from 'react';
import { useSandboxStore } from '@/store/sandbox-store';
import { useSimStore } from '@/store/sim-store';
import { useSimCommand } from './sim-context';

/** 실험 숫자를 다시 읽는 간격 (ms) — 매 프레임 바꾸면 읽을 수 없다. */
const READ_INTERVAL_MS = 250;

/** #1501 — 실험의 시작 · 멈추기 · 빠르기. 카드와 위쪽 시간 줄이 함께 쓴다. */
export function useSandboxPlayback() {
  const sendCommand = useSimCommand();
  const started = useSandboxStore((s) => s.started);
  const speed = useSandboxStore((s) => s.speed);
  const ready = useSandboxStore((s) => s.startJd !== null);
  const isPaused = useSimStore((s) => s.timeScale === 0);
  return {
    /** 장면이 뜨고 실험이 걸렸다. 그 전에 누르면 들어올 때의 배속을 잘못 기억한다. */
    ready,
    started,
    speed,
    isPaused: isPaused || !ready,
    play: () => {
      useSandboxStore.getState().markStarted();
      sendCommand({ type: 'setTimeScale', scale: speed });
    },
    pause: () => sendCommand({ type: 'setTimeScale', scale: 0 }),
    setSpeed: (next: number) => {
      useSandboxStore.getState().setSpeed(next);
      if (!isPaused) sendCommand({ type: 'setTimeScale', scale: next });
    },
  };
}

/** 실험이 도는 동안 장면에서 값을 주기적으로 읽는다. 시작 전에는 `null`. */
export function useSandboxReading<T>(read: () => T | null): T | null {
  const started = useSandboxStore((s) => s.started);
  const [value, setValue] = useState<T | null>(null);
  const update = useCallback(() => setValue(read()), [read]);
  useEffect(() => {
    if (!started) return;
    const timer = setInterval(update, READ_INTERVAL_MS);
    return () => {
      clearInterval(timer);
      setValue(null);
    };
  }, [started, update]);
  return started ? value : null;
}
