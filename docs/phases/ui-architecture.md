# UI 아키텍처

프로젝트: 웹 기반 천체물리 시뮬레이터
상태: 확정 (2026-04-13)
관련 문서: `architecture.md`, `design-tokens.md`

---

## 1. 컴포넌트 구현 원칙

### 1.1 일반 UI (Radix Primitives 기반)

- **Phase별 필요분만** 구현 (pull-based)
- 사전에 전체 라이브러리 만들지 않음
- 각 컴포넌트는 Radix Primitive + 자체 디자인 토큰 + CVA variants 조합

### 1.2 시뮬레이터 특화 (자체 구현)

- **Phase별 필수 항목 지정** 시 반드시 구현
- 일반 UI와 같은 디자인 언어 유지 (통합된 느낌)

### 1.3 Phase별 컴포넌트 배정

| Phase | 일반 UI (필요분)                                                                                                          | 시뮬레이터 특화 (필수)                                                                                                                                                  |
| ----- | ------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1    | Button, Input, Select, Slider, Switch, Tabs, Dialog, Tooltip, Toast, Card, ScrollArea, DropdownMenu, Dock/Panel/SplitPane | TimeScrubber, ScaleControl, DateTimePicker, CelestialTree, CelestialInfoPanel, TierBadge, ModeSwitcher, SpeedControl (UnitToggle 은 #841 에서 제거 — display-only 잔재) |
| P2    | NumberInput, Combobox, ContextMenu, Accordion, Table                                                                      | CameraBookmark, OrbitalElementsEditor, DataExporter                                                                                                                     |
| P3    | Progress, Skeleton                                                                                                        | (추가 필요 시 정의)                                                                                                                                                     |
| P4+   | 필요 시 정의                                                                                                              | HRDiagram, SpectrumView, GalaxyMap 등                                                                                                                                   |

---

## 2. 레이아웃 전략

### 2.1 모드별 최적화 (전략 C)

4개 모드가 **완전히 다른 레이아웃 템플릿**을 가진다. 단일 레이아웃으로 모든 모드를 커버하지 않는다.

- 모드 전환: 300ms fade + layout transition
- 모드 전환 시 카메라/시간 상태는 유지
- 모드별 사용자 커스터마이징은 localStorage 저장, 세션 내 유지

### 2.2 치수 규격

| 영역    | 크기                                 |
| ------- | ------------------------------------ |
| 좌 패널 | 280px (천체 계층 트리 들여쓰기 여유) |
| 우 패널 | 340px (모노스페이스 수치 + 레이블)   |
| TopBar  | 48px                                 |
| TimeBar | 64px                                 |

### 2.3 반응형 브레이크

| 브레이크         | 동작                                |
| ---------------- | ----------------------------------- |
| xl (1280px) 이상 | 기본 레이아웃                       |
| lg (1024px) 이상 | 우 패널 기본 접힘                   |
| md (768px) 이상  | 좌 패널도 기본 접힘 (플로팅 드로어) |
| sm (640px) 미만  | 라이트 뷰 (관찰 전용, P1~P2 수준)   |

sm 미만 현행 — **연구 모드** (#1281). 관찰 · 교육 모드는 모든 폭에서 §3.1 · §3.3 의 단순 배치 하나를 쓴다 (#1488):

- 상단 바 — 우측 그룹(날짜 · 엔진 · 설정 버튼)은 가로 스크롤러다. 카메라 · 표시 · 북마크 · 조작 가이드는 아이콘만 보이고 라벨은 스크린 리더용으로 남긴다 (카메라 · 북마크 · 조작 가이드는 1536 미만 데스크톱에서도 아이콘만 — §3.1).
- 연구 모드 — 좌 트리와 우 정보 패널을 동시에 띄우지 않는다. 패널 위에 탭 바 [트리] [정보] [닫기] 를 두고 한 번에 하나만 보인다 (「닫기」 는 캔버스를 돌려준다).
- 타임바 — UTC 표기를 숨긴다 (시각은 HUD 좌상 JD 와 날짜 입력에 남는다). 내용이 폭을 넘으면 좌측으로 잘리지 않고 가로 스크롤된다.

### 2.4 패널 동작

- **고정 도킹** (리사이저블 미구현)
- 3단 폭 프리셋: 닫힘 / 보통 / 넓음
- 단축키: `[`/`]` (개별 토글), `Shift+[`/`Shift+]` (넓힘)

### 2.5 몰입 토글 3단계

| Level | 단축키    | 상태                           |
| ----- | --------- | ------------------------------ |
| 0     | (기본)    | 모드별 레이아웃                |
| 1     | Tab       | 패널 숨김, TopBar/TimeBar 유지 |
| 2     | Shift+Tab | 모든 UI 숨김, 순수 캔버스      |

마우스 이동 시 TopBar 자동 페이드인 (Level 1/2 공통).

### 2.6 HUD 4코너 배치

```
┌────────────────────────────────┐
│ 좌상: 시각 (JD/UTC/지역)       │
│                    우상: FPS, 좌표, 스케일 │
│         (캔버스 중앙)          │
│ 좌하: 선택 천체 정보 카드(관찰) │
│                                │
└────────────────────────────────┘
```

HUD 요소는 `backdrop-filter: blur(8px)` + 반투명.

- 좌하 — 관찰 모드에서 천체를 선택하면 정보 카드가 뜬다 (#1281, `body-info-card.tsx`). 연구 모드는 우 패널이 같은 역할을 하므로 카드를 띄우지 않는다. 종전의 raw id 칩(`focus · <id>`)은 제거했다.
- 우하 — 종전의 고정 `정확도 · T1 관측` 범례는 제거했다 (#1281).
- 시각 (JD) · renderer 글자는 연구 모드에만 있다. 관찰 · 교육 모드는 불러오는 중이거나 화면을 그리지 못했을 때만 우상에 알린다 (#1488).

---

## 3. 모드별 레이아웃 상세

### 3.1 관찰/몰입 모드 (Observe)

**철학**: 창밖을 바라보듯, UI는 필요할 때만.

- 배치 (#1488 — 모든 폭에서 같은 구성, 코드는 `simple-*.ts(x)` · `planet-dock.tsx` · `time-pill.tsx` · `zoom-buttons.tsx`):
  - 왼쪽 위 — 모드 메뉴 · 「천체 찾기」 · 「전체 보기」.
  - 위 가운데 — 시간: 재생 / 일시정지 · 날짜 (사용자 시간대) · 빠르기 메뉴 (「1초에 1일」) · 「지금」. 펼치면 1900~2100 막대 · 거꾸로 · 날짜 고르기 · 천문 현상 목록이 나온다. 768px 미만에서는 둘째 줄에 있고 「지금」 은 펼친 칸에 있다.
  - 오른쪽 위 「⋯」 — 표시 설정 · 링크 복사 · 자유 시점 · 조작 가이드 · 데이터 출처. 목록 밖을 누르면 닫힌다.
  - 오른쪽 가운데 — `+` `−` (한 번에 1.5배, 누르고 있으면 계속). 휴대폰 세로 화면은 행성 줄 바로 위, 폭 360px 미만은 시간 줄 아래다.
  - 아래 — 행성 줄: 태양과 여덟 행성, 나머지 천체는 「더 보기」. 좁으면 가로로 스크롤되고, 높이 480px 이하에서는 낮은 줄로 바뀐다.
- 엔진 선택 · 감도 설정 · 기준점(거리 자) 정하기는 연구 모드에만 있다. 링크에 기준점이 있으면 카드에 거리와 끄기 버튼이 나온다.
- TopBar: 마우스 비활성 3초 후 페이드아웃. 터치(`pointerdown`)도 활동으로 센다. 「⋯」 · 표시 패널(#1265) · 메뉴가 열려 있는 동안은 숨기지 않는다. 시간 · 행성 줄 · `+` `−` 는 숨지 않는다.
- 메뉴 키보드는 WAI-ARIA Menu Button 패턴(Enter/Space/↓ 열기 · ↓↑ · Home/End · Esc 닫기)이고, 메뉴를 닫는 Esc 는 자유시점을 켜지 않는다.
- 천체 선택 시: **좌하 고정 정보 카드** (패널 아님, #1281). 이름 · 종류 · 지구와 견준 크기 · 태양에서의 거리 (위성은 모체에서의 거리도 함께, 4Hz 갱신) · 한 바퀴 도는 시간 · 「자세히」 (연구 모드로). 반지름 · AU · 영문 이름 · 출처 Tier 는 연구 모드 우 패널이 보인다.
  - × 는 카드만 접는다. 카메라 포커스(`selectedBodyId`)는 유지되고, 접힌 칩을 누르거나 다른 천체를 선택하면 다시 열린다. Esc 는 기존대로 자유시점에 진입하며 카드도 사라진다.
- 배경음악 옵션 (기본 off)

### 3.2 연구 모드 (Research)

**철학**: 데이터가 주인공, 정보 밀도 극대화.

- 좌/우 패널: 펼침 (기본 폭)
- HUD: 상세 (X/Y/Z 좌표, 속도 벡터, 거리, 스케일 바)
- 캔버스 오버레이: 좌표축 그리드 (ecliptic/equatorial 전환 가능), 거리 ruler
- 우 패널 탭: **기본 / 궤도 / 물리 / 관측 / 데이터**
- TimeBar: 풀 스크러버 + 로그 눈금 + 이벤트 마커 (일식, 근지점 등)
- 우클릭 메뉴: "측정 시작", "CSV 내보내기", "기준점 설정"

### 3.3 교육 모드 (Education)

**철학**: 가이드 투어, 설명이 콘텐츠.

- 현행 (#1488): 관찰 모드와 같은 단순 배치에서 행성 줄 대신 투어 카드를 쓴다. 투어 목록은 왼쪽 위 (640px 미만은 위쪽 가로 스크롤 카드), 시간은 아래에 둬 태양과 지구를 가리지 않는다. 아래 항목은 초안이다.
- 좌/우 패널: 접힘
- 하단: 설명 시네마틱 바 (120~160px)
- 상하 레터박스 (기본 ON, 옵션 OFF)
- 투어 챕터 네비 + 진행바
- 포인터 하이라이트 (설명 중인 객체 강조)
- 핵심 용어 hover 시 정의 툴팁
- Primary 자동 전환: `star-g` (따뜻한 황)
- 키보드: `→/Space` 다음, `←` 이전, `ESC` 모드 해제

### 3.4 샌드박스 모드 (Sandbox)

**철학**: 실험실. 하나를 바꾸고 무슨 일이 생기는지 본다.

- 현행 (#1501 — ADR [`20261230-1501`](../decisions/20261230-1501-sandbox-what-if.md), 코드는 `sandbox-*.tsx` · `lib/sandbox/`): 관찰 모드와 같은 단순 배치에서 「만약에 실험」 넷을 고른다.
  - 왼쪽 위 — 모드 메뉴 · 「전체 보기」. 그 아래 실험 목록 (640px 미만은 시간 줄 아래 가로로 미는 한 줄).
  - 위 가운데 — 재생 · 실험을 시작한 뒤 흐른 시간 · 빠르기 (1초에 1일 · 1달 · 1년). 날짜는 보이지 않는다.
  - 아래 가운데 — 실험 카드: 설명 · 슬라이더 하나 · 시작 / 멈추기 / 이어서 · 「처음부터」 · 결과 문장.
  - 오른쪽 아래 (640px 미만은 오른쪽 위) — 선 설명: 점선은 원래 궤도, 실선은 바뀐 길.
  - 목록 맨 위의 「행성 던지기」 (#1509 — ADR [`20270101-1509`](../decisions/20270101-1509-planet-throw.md), 코드는 `throw-aim.tsx` · `use-throw.ts` · `lib/sandbox/throw.ts`) 는 빈 곳에서 끌어 새 천체를 날린다. 카드에는 슬라이더 대신 던질 천체 셋 · 「대신 던져 주기」 · 「마지막 것 빼기」 · 「처음부터」 가 있다. 이때 시점은 마우스 오른쪽 버튼 · 두 손가락으로 돌린다.
  - 천체 선택 · 자유 시점 · 표시 설정 · 링크 복사는 없다. 나가면 들어올 때의 시각과 빠르기로 돌아간다.
- 아래 항목은 초안이다.
- 좌 패널: 천체 라이브러리 + 드래그 배치
- 우 패널: 선택 천체의 실시간 파라미터 편집기
- 우클릭: "천체 추가", "충돌 실험", "궤도 교란"
- Undo/Redo (`Cmd+Z` / `Shift+Cmd+Z`)
- 시나리오 저장/불러오기/공유 URL
- Warning 색 (star-k) 빈번 (불안정 궤도, 충돌 경고)

### 3.5 모드별 토큰 자동 전환

```css
[data-mode='observe'] {
  --primary: var(--star-o);
  --ui-opacity: 0.85;
}
[data-mode='research'] {
  --primary: var(--star-o);
  --ui-opacity: 1;
}
[data-mode='education'] {
  --primary: var(--star-g);
  --ui-opacity: 0.95;
}
[data-mode='sandbox'] {
  --primary: var(--star-o);
  --grid-visible: 1;
}
```

---

## 4. URL 상태 동기화 (전체)

딥링크 대상:

| 파라미터 | 예시                      |
| -------- | ------------------------- |
| mode     | `?mode=research`          |
| time     | `?t=2026-04-13T00:00:00Z` |
| focus    | `?focus=jupiter`          |
| camera   | `?cam=<compact>`          |
| speed    | `?speed=86400`            |

- URL이 길어지므로 **Base64 compact encoding** 또는 **시나리오 ID 간접 참조** 적용
- 구현 라이브러리: `nuqs` (타입 안전)

---

## 5. 상태 관리 스택

### 5.1 전역 구조

```
Simulation State (Core 소유, GPU/CPU)    UI State (React 소유)
├─ 현재 시간 (JD)                        ├─ 패널 개폐
├─ 카메라 (pos/target)                   ├─ 현재 모드
├─ 선택 천체                              ├─ 폼 입력 값
├─ 시간 속도                              ├─ 다이얼로그 상태
├─ 물리 파라미터                          └─ 토스트 큐
└─ 천체 데이터
```

### 5.2 라이브러리 선택

| 역할                | 선택                | 크기  | 도입 Phase |
| ------------------- | ------------------- | ----- | ---------- |
| UI 전역 상태        | **Zustand**         | ~1KB  | P1         |
| URL 상태            | **nuqs**            | ~4KB  | P1         |
| Core↔UI 이벤트 버스 | **mitt**            | ~200B | P1         |
| 외부 데이터 페칭    | **TanStack Query**  | ~13KB | P1         |
| 스키마 검증         | **zod**             | ~12KB | P1         |
| 복잡 폼             | **react-hook-form** | ~9KB  | P2         |

### 5.3 Core ↔ UI 통신 패턴

```ts
// @space/core — 순수 TS, React 무관
import mitt from 'mitt';

type CoreEvents = {
  timeChanged: { julianDate: number };
  bodySelected: { id: string };
  modeChanged: { mode: Mode };
};

class SimulationCore {
  private emitter = mitt<CoreEvents>();
  on = this.emitter.on;
  off = this.emitter.off;
  // ...
}

// UI 어댑터
const core = new SimulationCore(canvas);
core.on('timeChanged', ({ julianDate }) => {
  useSimStore.getState().setTime(julianDate);
});

// UI → Core 명령
core.command({ type: 'setTimeScale', value: 86400 });
```

### 5.4 원칙

- Core는 Zustand store 직접 접근 금지 — 이벤트만 emit
- UI 어댑터 계층이 이벤트 ↔ store 매핑 담당
- React 외부(Core, 서비스 워커 등)에서도 `store.getState()` 활용 가능
- 고빈도 업데이트(FPS, 좌표)는 선택적 구독으로 필요한 컴포넌트만 리렌더

---

## 6. 애니메이션 전략

### 6.1 라이브러리

**Framer Motion (선별적 사용)**

- `LazyMotion` + `m` 컴포넌트로 초기 번들 ~5KB로 축소
- `domAnimation` 기본, 필요 시 `domMax` 로드

### 6.2 사용 기준

| 용도                                    | 사용 도구                      |
| --------------------------------------- | ------------------------------ |
| 모드 전환 (layout animation)            | Framer Motion `layout` prop    |
| 드래그 제스처 (샌드박스, 북마크 재정렬) | Framer Motion `drag`           |
| 수치 카운트업                           | Framer Motion `useMotionValue` |
| 교육 모드 시네마틱 시퀀스               | Framer Motion                  |
| 단순 호버/포커스                        | CSS transition                 |
| 단순 fade                               | CSS `@keyframes`               |
| 장식 애니메이션                         | **금지**                       |

### 6.3 원칙

1. 기능적 애니메이션만 — 상태 이해를 돕는 것
2. 장식 금지 — 반짝임, 파티클 배경, 무의미한 움직임
3. 빠르게 — 대부분 120~200ms, 최대 350ms
4. 자연스러운 이징 — 선형 금지, `ease-out` 또는 스프링
5. `prefers-reduced-motion` 완벽 지원 (`MotionConfig reducedMotion="user"`)
6. 성능 — `transform`/`opacity`만 애니메이션 (repaint 금지)

---

## 7. 접근성 (비협상)

- 전체 키보드 탐색 (시뮬레이션 제어 포함)
- 색약 친화 팔레트 (흑체복사 기반이 유리 — 청/주 대비)
- 최소 대비율 WCAG AA, 가능 시 AAA
- 스크린 리더 라이브 영역 — 수치 변화 선택적 읽기
- 포커스 링 명확 (다크 배경에서 특히)
- `prefers-reduced-motion` 완벽 지원
- 텍스트 스케일링 200%까지 레이아웃 유지

---

## 8. 국제화 (i18n)

> **[제거됨 — #908, 2026-08-01]** 아래는 P1 시점 계획. 카탈로그 소비 0 (전 화면 한국어 하드코딩) 상태로 배선만 유지되어 i18n 인프라를 전면 제거했다 (한국어 단일 + `/ko` → `/` 308 하위호환). 재도입 시 이슈 [#908](https://github.com/coseo12/astro-simulator/issues/908) 의 제거 커밋 revert 기점 참조.

- 한국어 우선, 영어 병행
- 라이브러리: `next-intl` (Next App Router 호환 우수)
- 천체 이름: 한국천문연구원 공식 명칭 우선, 영문 병기
- 단위: 로케일별 기본값 (한국 광년/AU, 영문 ly/AU)
- 숫자 형식: `Intl.NumberFormat` (자리 구분자 로케일 반영)

---

## 9. 프로젝트 의존성 목록 (P1 기준)

```json
{
  "dependencies": {
    "@babylonjs/core": "^8.x",
    "@radix-ui/react-dialog": "^1.x",
    "@radix-ui/react-tooltip": "^1.x",
    "@radix-ui/react-select": "^2.x",
    "@radix-ui/react-slider": "^1.x",
    "@radix-ui/react-switch": "^1.x",
    "@radix-ui/react-tabs": "^1.x",
    "@radix-ui/react-scroll-area": "^1.x",
    "@radix-ui/react-dropdown-menu": "^2.x",
    "@radix-ui/react-toast": "^1.x",
    "class-variance-authority": "^0.7.x",
    "clsx": "^2.x",
    "tailwind-merge": "^2.x",
    "lucide-react": "^0.x",
    "framer-motion": "^11.x",
    "zustand": "^5.x",
    "nuqs": "^2.x",
    "mitt": "^3.x",
    "@tanstack/react-query": "^5.x",
    "zod": "^3.x",
    "next-intl": "^3.x",
    "next": "^15.x",
    "react": "^19.x",
    "react-dom": "^19.x"
  }
}
```

버전은 P1 착수 시점 최신 안정판 기준 재확정.

---

## 10. 변경 이력

- 2026-04-13: 초안 작성. 토론 기반 확정.
- 2026-10-05: #1281 — §2.6 HUD 좌하 정보 카드 · 우하 Tier 범례 제거, §3.1 천체 선택 시 좌하 고정 카드.
- 2026-10-05: #1281 PR2 — §2.3 sm 미만 현행 (상단 바 아이콘 · 연구 모드 패널 탭 · 타임바), §3.1 TopBar 자동 숨김(터치 · 메뉴 열림 예외) · 「천체 ▾」 메뉴.
