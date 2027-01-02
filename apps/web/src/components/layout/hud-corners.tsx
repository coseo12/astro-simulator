'use client';

import { useSimStore } from '@/store/sim-store';
import { isSimpleLayout } from './simple-ui';

/**
 * 알림 자리 — 위 가운데. 관찰 모드 휴대폰은 둘째 줄의 시간 조절 아래로, 교육 모드는 왼쪽 위 투어 목록 (휴대폰은 위쪽 가로 목록) 을
 * 피해 오른쪽 위 (휴대폰은 목록 아래) 로 옮긴다 (#1488).
 */
const NOTICE_CENTER = 'left-1/2 -translate-x-1/2 max-w-[min(28rem,calc(100vw-1rem))]';
const NOTICE_POSITION = {
  default: `top-14 ${NOTICE_CENTER}`,
  observe: `top-[112px] md:top-16 ${NOTICE_CENTER}`,
  // 왼쪽 위 (휴대폰은 위쪽 가로 줄) 에 실험 목록이 있다.
  sandbox:
    'top-[176px] left-2 max-w-[calc(100vw-9rem)] sm:top-16 sm:left-auto sm:right-2 sm:max-w-[min(28rem,calc(100vw-320px))]',
  education:
    'top-[212px] left-2 max-w-[calc(100vw-1rem)] sm:top-16 sm:left-auto sm:right-2 sm:max-w-[min(28rem,calc(100vw-320px))]',
} as const;

/** 알림 아래에 두는 간격 (px). */
const NOTICE_GAP_PX = 6;

/** 알림이 차지하는 높이를 `--engine-notice-h` 로 알린다 — 같은 자리에 뜨는 조작 안내가 그 아래로 비켜 선다 (#1530). 닫으면 지운다. */
function publishNoticeHeight(el: HTMLDivElement) {
  const root = document.documentElement;
  const observer = new ResizeObserver(() =>
    root.style.setProperty('--engine-notice-h', `${el.offsetHeight + NOTICE_GAP_PX}px`),
  );
  observer.observe(el);
  return () => {
    observer.disconnect();
    root.style.removeProperty('--engine-notice-h');
  };
}

/**
 * 코너 HUD — 반투명 + 블러. 좌상 시각, 우상 렌더러/FPS, 상단 중앙 알림.
 *
 * #1281 — 좌하 `focus · <id>` 칩과 우하 고정 `정확도 · T1 관측` 범례를 제거했다.
 *   - 선택 천체 정보는 관찰 모드 좌하 카드(`body-info-card.tsx`)가, 연구 모드는 우 패널이 보인다
 *     (raw id 노출 경로 0 — 계약 D4).
 *   - 데이터 출처 Tier 는 카드의 한 줄로 옮겼고 데이터 파일 루트 `tier` 에서 읽는다 (계약 D8).
 */
export function HudCorners() {
  const mode = useSimStore((s) => s.mode);
  // #1488 — 관찰 · 교육 모드는 JD 와 렌더러 이름을 보이지 않는다. 오류 · 불러오는 중 · URL 로 켠 측정 배지는 남는다.
  const simple = isSimpleLayout(mode);
  const renderer = useSimStore((s) => s.rendererKind);
  const engineError = useSimStore((s) => s.engineError);
  const engineNotice = useSimStore((s) => s.engineNotice);
  const dismissEngineNotice = useSimStore((s) => s.dismissEngineNotice);
  const julianDate = useSimStore((s) => s.julianDate);
  const fps = useSimStore((s) => s.fps);
  const integrator = useSimStore((s) => s.integrator);
  // P5-B #177 — ?fps=1 URL 옵트인 시 실시간 fps 카운터 표시 (실기기 측정용).
  const showFps =
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('fps') === '1';
  // P7-B #207 — ?integrator 옵트인 감지 (URL 존재 여부). 기본값 VV 이면 배지 숨김.
  // URL 에 명시적으로 지정된 경우에만 표시 (디버그 가시성 + 사용자 신뢰 확보).
  const showIntegratorBadge =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('integrator') !== null;

  return (
    <>
      {/* 좌상 — 현재 시각 */}
      <div
        data-testid="hud-top-left"
        className="absolute top-14 left-2 flex flex-col gap-1 text-caption num text-fg-secondary pointer-events-none"
      >
        {!simple && julianDate !== null && (
          <div data-hud-chip className="hud-chip px-2 py-1">
            JD {julianDate.toFixed(3)}
          </div>
        )}
      </div>

      {/* 우상 — 렌더러/FPS */}
      <div
        data-testid="hud-top-right"
        data-r1-region="hud-top-right"
        className={`absolute ${simple ? 'top-16' : 'top-14'} right-2 flex flex-col gap-1 text-caption num text-fg-secondary items-end pointer-events-none`}
      >
        {(!simple || engineError || !renderer) && (
          <div data-hud-chip className="hud-chip px-2 py-1">
            {engineError
              ? `${simple ? '화면을 그리지 못했습니다' : 'ERR'} · ${engineError}`
              : renderer
                ? `renderer · ${renderer}`
                : simple
                  ? '불러오는 중…'
                  : 'initializing…'}
          </div>
        )}
        {showFps && fps !== null && (
          <div data-testid="hud-fps" data-hud-chip className="hud-chip px-2 py-1">
            {Math.round(fps)} fps
          </div>
        )}
        {showIntegratorBadge && (
          <div data-testid="integrator-badge" data-hud-chip className="hud-chip px-2 py-1">
            integrator · {integrator}
          </div>
        )}
      </div>

      {/* 상단 중앙 — 비-fatal 알림 (P3-0 #124, dismissible)
          P7-D #209: { key, message } 구조 — data-notice-key로 key별 시각 분리 가능. */}
      {engineNotice && (
        <div
          ref={publishNoticeHeight}
          data-testid="engine-notice"
          data-notice-key={engineNotice.key}
          role="status"
          className={`absolute ${NOTICE_POSITION[mode === 'research' ? 'default' : mode]} z-[calc(var(--z-hud)_+_2)] w-max text-caption num text-fg-primary bg-bg-surface/90 backdrop-blur px-3 py-1.5 rounded-sm border border-border-subtle flex items-center gap-2`}
        >
          <span>{engineNotice.message}</span>
          <button
            type="button"
            data-testid="engine-notice-dismiss"
            aria-label="알림 닫기"
            onClick={() => dismissEngineNotice()}
            className="text-fg-secondary hover:text-fg-primary px-1"
          >
            ×
          </button>
        </div>
      )}
    </>
  );
}
