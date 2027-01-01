import { useEffect, useRef } from 'react';
import { AU } from '@astro-simulator/shared';
import { auToSceneUnit, sceneUnitToAU } from '@/components/layout/scale-control-utils';
import { getExperiment } from '@/lib/sandbox/experiments';
import { currentSandboxDistanceAu } from '@/lib/sandbox/framing';
import { THROW_ID } from '@/lib/sandbox/throw';
import { useSandboxStore } from '@/store/sandbox-store';
import { useSimStore } from '@/store/sim-store';
import { useSimCameraTier, useSimCommand, useSimWhatIf } from './sim-context';

/** 자동 확대 · 축소가 목표 거리로 다가가는 빠르기 [1/s]. */
const ZOOM_RATE_PER_SECOND = 3;
/** 우리가 마지막으로 둔 거리에서 이만큼 벗어나 있으면 사용자가 직접 움직인 것이다. */
const MANUAL_ZOOM_RATIO = 0.004;

/**
 * #1501 — 샌드박스 모드에 있는 동안만 마운트되는 실행부.
 *
 *  - 들어오면 시각 · 배속을 기억하고 멈춘 뒤 전체 보기로 돌린다. 나가면 실험을 풀고 기억한 상태로 되돌린다.
 *  - 실험 · 슬라이더 값 · 「처음부터」 가 바뀔 때마다 시작 시각에서 실험을 새로 건다.
 *  - 천체가 멀어지면 화면을 물린다. 사용자가 직접 확대 · 축소하면 손을 뗀다.
 */
export function useSandboxController(): void {
  const sendCommand = useSimCommand();
  const whatIf = useSimWhatIf();
  const { camera, getActiveTier } = useSimCameraTier();
  const experimentId = useSandboxStore((s) => s.experimentId);
  const value = useSandboxStore((s) => s.value);
  const run = useSandboxStore((s) => s.run);
  const startJd = useSandboxStore((s) => s.startJd);
  const viewEpoch = useSandboxStore((s) => s.viewEpoch);
  const clockReady = useSimStore((s) => s.julianDate !== null);

  useEffect(() => {
    if (!whatIf || !clockReady) return;
    const { julianDate, timeScale } = useSimStore.getState();
    const entryJd = julianDate!;
    sendCommand({ type: 'setTimeScale', scale: 0 });
    sendCommand({ type: 'resetCamera' });
    useSandboxStore.getState().enter(entryJd);
    return () => {
      whatIf.setExperiment(null, entryJd);
      sendCommand({ type: 'jumpToJulianDate', julianDate: entryJd });
      sendCommand({ type: 'setTimeScale', scale: timeScale });
      sendCommand({ type: 'resetCamera' });
      useSandboxStore.getState().leave();
    };
  }, [whatIf, clockReady, sendCommand]);

  useEffect(() => {
    if (!whatIf || startJd === null) return;
    const experiment = experimentId === THROW_ID ? null : getExperiment(experimentId);
    sendCommand({ type: 'setTimeScale', scale: 0 });
    whatIf.setExperiment(
      experiment
        ? { setup: experiment.setup(value), highlightId: experiment.subject.id }
        : { setup: { kind: 'throw' }, highlightId: 'earth' },
      startJd,
    );
    sendCommand({ type: 'jumpToJulianDate', julianDate: startJd });
  }, [whatIf, startJd, experimentId, value, run, sendCommand]);

  /** 우리가 마지막으로 둔 카메라 거리 [AU]. 전체 보기로 돌아갈 때마다 지운다. */
  const heldRef = useRef<number | null>(null);
  useEffect(() => {
    heldRef.current = null;
  }, [viewEpoch]);

  useEffect(() => {
    if (!whatIf || !camera || !getActiveTier || startJd === null) return;
    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const store = useSandboxStore.getState();
      for (const { id } of store.thrown) {
        if (whatIf.throw.hasFallen(id)) store.markFallen(id);
      }
      // 맞추는 동안 화면이 움직이면 손끝과 어긋난다.
      if (store.aiming) return;
      // 전체 보기 전환이 끝난 뒤에 이어받는다 — 같은 카메라 거리를 둘이 쓰면 떨린다.
      if (!store.autoZoom || whatIf.isViewResetting()) return;
      const tier = getActiveTier();
      const current = sceneUnitToAU({ sceneUnit: camera.radius, tier, AU });
      const held = heldRef.current;
      if (held !== null && Math.abs(current / held - 1) > MANUAL_ZOOM_RATIO) {
        store.stopAutoZoom();
        return;
      }
      const { clientWidth, clientHeight } = document.documentElement;
      const target = currentSandboxDistanceAu(
        whatIf.orbitOf,
        clientWidth / clientHeight,
        camera.fov,
      );
      const next = current + (target - current) * Math.min(1, dt * ZOOM_RATE_PER_SECOND);
      sendCommand({ type: 'setCameraRadius', radius: auToSceneUnit(next, tier) });
      heldRef.current = next;
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [whatIf, camera, getActiveTier, startJd, sendCommand]);
}
