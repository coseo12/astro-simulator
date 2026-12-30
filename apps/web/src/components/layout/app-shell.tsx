'use client';

import { TopBar } from './top-bar';
import { TimeArea } from './time-area';
import { HudCorners } from './hud-corners';
import { BodyInfoCard } from './body-info-card';
import { LodDevOverlay } from './lod-dev-overlay';
import { FocusQuickButtons } from './focus-quick-buttons';
import { BodySearch } from './body-search';
import { ModeSwitcher } from './mode-switcher';
import { AboutModal } from './about-modal';
import { SidePanels } from './side-panels';
import { ScaleControl } from './scale-control';
import { ZoomButtons } from './zoom-buttons';
import { PlanetDock } from './planet-dock';
import { SandboxPanel } from './sandbox-panel';
import { FreeFlyMenuItem, SandboxNav, SimpleNav } from './simple-nav';
import { SIMPLE_MENU_ITEM, isSimpleLayout } from './simple-ui';
import { useSimStore } from '@/store/sim-store';
import { usePersistedSensitivity } from '@/hooks/use-persisted-sensitivity';
import { DateTimePicker } from './date-time-picker';
import { PhysicsEngineToggle } from './physics-engine-toggle';
import { SensitivitySettingsModal } from './sensitivity-settings-modal';
import { OnboardingModal } from './onboarding-modal';
import { BookmarkButton } from './bookmark-button';
import { DisplayPanel } from './display-panel';
import { TourCard } from './tour-card';
import { UrlSync } from '../../core/url-sync';
import { SimCanvasDynamic } from '../sim-canvas.dynamic';
import { SatelliteZoomTooltip } from '../ui/satellite-zoom-tooltip';
import { FreeFlyKeyHint } from '../ui/free-fly-key-hint';

/**
 * 전역 레이아웃 컨테이너.
 * 캔버스 배경 위에 모드별 배치를 얹는다.
 *  - 연구: TopBar(48) + TimeBar(64) + 좌우 패널 + 4코너 HUD.
 *  - 관찰 · 교육 (#1488): 모드 · 찾기 · 전체 보기 + 「⋯」 + 한 줄 시간 조절 + `+` `−`. 관찰은 행성 고르기 줄 · 정보 카드, 교육은 투어.
 *  - 샌드박스 (#1501): 같은 단순 배치에 실험 목록 · 카드.
 * Persistent Layout — 라우트 전환 시에도 캔버스 유지(P1은 단일 라우트라 확장 여지만 남김).
 */
export function AppShell() {
  const mode = useSimStore((s) => s.mode);
  const simple = isSimpleLayout(mode);
  const sandbox = mode === 'sandbox';
  usePersistedSensitivity();
  return (
    <div className="fixed inset-0 bg-bg-base text-fg-primary overflow-hidden">
      <SimCanvasDynamic>
        <TopBar
          left={
            <div className="flex items-center gap-2">
              <ModeSwitcher />
              {sandbox ? (
                <SandboxNav />
              ) : simple ? (
                <SimpleNav />
              ) : (
                <>
                  {/* #1293 — 천체 검색 버튼. 좌측 그룹(`shrink-0`, 모든 폭에서 보존)에 둬 375 에서도 스크롤 없이 닿는다.
                      단축 바(`shortcut-bar`) 밖에 두는 이유: 그 영역은 R1 가드 · a11y 폰트 측정 대상이라 범위를 넓히지 않는다. */}
                  <BodySearch />
                  <FocusQuickButtons />
                </>
              )}
            </div>
          }
          right={
            // #1488 — 두 배치가 같은 요소를 같은 자리에 둔다. 배치마다 따로 그리면 모드를 바꿀 때 다시 마운트되어 조작 가이드의 첫 방문
            // 자동 표시가 또 열린다.
            // #1281 — `w-max`: 우측 그룹 스크롤러(`top-bar.tsx`) 안에서 이 래퍼가 가용폭으로 줄어들면 flex 축소가
            // 버튼 글자를 세로로 눌렀다 (375 실측 카메라 28×76 · 조작 가이드 28×93). 내용 폭을 유지하고 넘침은 스크롤로.
            // #1313 — 모바일(`max-sm`) 은 이 그룹이 「⋯」 패널로 펼쳐지므로 패널 폭 안에서 줄바꿈한다 (스크롤 없음).
            <div
              className={
                simple
                  ? 'flex flex-col'
                  : 'flex w-max items-center gap-2 max-sm:w-auto max-sm:flex-wrap'
              }
            >
              {simple ? null : (
                <>
                  <DateTimePicker />
                  {/* #841 — UnitToggle 제거. unitSystem 소비자 0 (display-only 버그 패턴) +
                      "P2 확장" 은 폐기된 v2 로드맵 잔재. 재도입 시 실 포매터와 함께 신규 이슈로. */}
                  <PhysicsEngineToggle />
                  <SensitivitySettingsModal />
                </>
              )}
              {/* #1265 — 표시 효과 런타임 토글 (ADR 20260927-1265 결정 6 — 감도 설정과 북마크 사이). */}
              {/* #1501 — 샌드박스는 실험 화면을 정해진 모습으로 보이고 공유하지 않는다. */}
              {sandbox ? null : <DisplayPanel menuItem={simple} />}
              {sandbox ? null : <BookmarkButton menuItem={simple} />}
              {simple && !sandbox ? <FreeFlyMenuItem className={SIMPLE_MENU_ITEM} /> : null}
              {/* #737 — "조작 가이드"(조작법) 와 "?"(데이터 출처) 는 의미 직교 → 버튼 분리 공존. */}
              <OnboardingModal menuItem={simple} />
              <AboutModal menuItem={simple} />
            </div>
          }
        />
        <UrlSync />
        <HudCorners />
        {/* #1281 — 관찰 모드 선택 천체 정보 카드 (좌하 고정, 종전 `focus · <id>` 칩 대체). */}
        <BodyInfoCard />
        {/* #1390 — 교육 모드 가이드 투어 카드 (하단 중앙 · 375 바텀시트). 관찰 카드 (observe 전용) 와 모드가 겹치지 않는다. */}
        <TourCard />
        <LodDevOverlay />
        <SidePanels />
        {simple ? <ZoomButtons /> : <ScaleControl />}
        <TimeArea />
        {mode === 'observe' ? <PlanetDock /> : null}
        {sandbox ? <SandboxPanel /> : null}
        <SatelliteZoomTooltip />
        <FreeFlyKeyHint />
      </SimCanvasDynamic>
    </div>
  );
}
