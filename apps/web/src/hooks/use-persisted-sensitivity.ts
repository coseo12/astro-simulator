import { useEffect } from 'react';
import { useSimStore } from '@/store/sim-store';
import {
  loadPersistedSensitivity,
  type FreeFlySensitivityAxis,
} from '@/store/free-fly-sensitivity';

const AXES: readonly FreeFlySensitivityAxis[] = ['wasd', 'zoomoutFactor', 'panning', 'zoom'];

/**
 * 저장된 카메라 감도를 mount 후 1회 store 에 넣는다 (#704 — 서버 렌더는 default 고정이라 store 생성 시 읽지 않는다).
 *
 * 감도 창이 아니라 `AppShell` 이 부른다 (#1488). 창은 연구 모드에만 있지만 감도는 모든 모드의 카메라에 적용되므로, 창이
 * 읽으면 관찰 모드로 접속한 사람의 저장값이 무시된다. 다시 저장 (persist) 하는 것은 손상된 축을 정정한 결과를 남기기 위해서다.
 */
export function usePersistedSensitivity(): void {
  const setSensitivity = useSimStore((s) => s.setFreeFlySensitivity);
  useEffect(() => {
    const loaded = loadPersistedSensitivity();
    for (const axis of AXES) setSensitivity(axis, loaded[axis], true);
  }, [setSensitivity]);
}
