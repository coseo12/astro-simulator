'use client';

import { Orbit } from 'lucide-react';
import { useSimCommand } from '@/core/sim-context';
import { useEscToFreeFly } from '@/hooks/use-esc-free-fly';
import { useSandboxStore } from '@/store/sandbox-store';
import { BodySearch } from './body-search';
import { SIMPLE_BAR, SIMPLE_BUTTON } from './simple-ui';

/** #1501 — 샌드박스는 천체를 고르지 않으므로 「전체 보기」 만 둔다. */
export function SandboxNav() {
  const showWhole = useSandboxStore((s) => s.showWhole);
  return (
    <div className={SIMPLE_BAR} data-testid="simple-nav">
      <OverviewButton onReset={showWhole} />
    </div>
  );
}

function OverviewButton({ onReset }: { onReset?: () => void }) {
  const sendCommand = useSimCommand();
  return (
    <button
      type="button"
      data-testid="focus-reset"
      aria-label="전체 보기"
      title="태양계 전체 보기"
      onClick={() => {
        sendCommand({ type: 'resetCamera' });
        onReset?.();
      }}
      className={SIMPLE_BUTTON}
    >
      <Orbit size={16} aria-hidden="true" />
      전체<span className="max-lg:hidden">보기</span>
    </button>
  );
}

/** 관찰 · 교육 모드 왼쪽 위의 「천체 찾기」 「전체 보기」 (#1488). 1024px 미만에서는 「천체」 「전체」 로 줄인다. */
export function SimpleNav() {
  useEscToFreeFly();

  return (
    <div className={SIMPLE_BAR} data-testid="simple-nav">
      <BodySearch labeled />
      <OverviewButton />
    </div>
  );
}

/** 「⋯」 메뉴의 「자유 시점」. */
export function FreeFlyMenuItem({ className }: { className: string }) {
  const sendCommand = useSimCommand();
  return (
    <button
      type="button"
      data-testid="focus-free-fly"
      title="자유 시점 (Esc)"
      onClick={() => sendCommand({ type: 'enterFreeFly' })}
      className={className}
    >
      <Orbit size={16} aria-hidden="true" />
      자유 시점
    </button>
  );
}
