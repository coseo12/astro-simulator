'use client';

import { useTimePlayback } from '@/core/use-time-playback';
import { useSimStore } from '@/store/sim-store';
import { isSimpleLayout } from './simple-ui';
import { SandboxTimePill } from './sandbox-time-pill';
import { TimeBar } from './time-bar';
import { TimeControls } from './time-controls';
import { TimePill } from './time-pill';
import { TimeScrubber } from './time-scrubber';

/** 시간 조절 — 모드에 맞는 모양을 고른다. 재생 상태는 여기서 한 번만 만들어 모드를 바꿔도 이어진다 (#1488). */
export function TimeArea() {
  const playback = useTimePlayback();
  const mode = useSimStore((s) => s.mode);
  if (mode === 'sandbox') return <SandboxTimePill />;
  if (isSimpleLayout(mode)) {
    return <TimePill key={mode} playback={playback} atTop={mode === 'observe'} />;
  }
  return (
    <TimeBar>
      <TimeControls playback={playback} />
      {/* #1288 D6~D8 — 2행 스크러버. */}
      <TimeScrubber />
    </TimeBar>
  );
}
