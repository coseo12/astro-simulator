import { useCallback } from 'react';
import type { ThrowSpec } from '@astro-simulator/core/scene';
import { getThrowKind, nextThrownId, readyThrow, thrownEntry } from '@/lib/sandbox/throw';
import { useSandboxStore } from '@/store/sandbox-store';
import { useSimWhatIf } from './sim-context';
import { useSandboxPlayback } from './use-sandbox-playback';

/** 휴대폰 화면 — 카드가 아래쪽을 모두 쓰는 폭 (`max-sm`) 과 같다. */
export const isNarrowScreen = () => window.matchMedia?.('(max-width: 639px)').matches ?? false;
/** 휴대폰에서는 던진 천체를 조금 작게 그린다. */
const NARROW_BODY_SCALE = 0.8;
export const bodyRadiusPx = (radiusPx: number) =>
  radiusPx * (isNarrowScreen() ? NARROW_BODY_SCALE : 1);

/** #1509 — 던지기 · 대신 던져 주기 · 마지막 것 빼기. */
export function useThrow() {
  const whatIf = useSimWhatIf();
  const { play } = useSandboxPlayback();

  const launch = (spec: ThrowSpec) => {
    const store = useSandboxStore.getState();
    const kind = getThrowKind(store.throwKind);
    whatIf?.throw.launch(spec, bodyRadiusPx(kind.radiusPx));
    store.addThrown(thrownEntry(spec.id, kind, store.thrown));
    play();
  };

  return {
    launch,
    launchReady: () => {
      const { thrown, fallenIds, throwKind, aiming } = useSandboxStore.getState();
      const id = nextThrownId(thrown, fallenIds);
      // 끌고 있는 천체가 그 자리를 이미 잡아 두었다.
      if (!id || aiming) return;
      const { massKg, radius } = getThrowKind(throwKind);
      launch({ id, massKg, radius, ...readyThrow(id) });
    },
    removeLast: useCallback(() => {
      const { thrown, removeThrown } = useSandboxStore.getState();
      const last = thrown.at(-1);
      if (!last) return;
      whatIf?.throw.remove(last.id);
      removeThrown(last.id);
    }, [whatIf]),
  };
}
