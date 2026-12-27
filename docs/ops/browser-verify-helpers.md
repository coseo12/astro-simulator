# browser-verify 공용 헬퍼 — 사용 규약 + 리뷰 체크리스트

> SSoT 구현: [`scripts/browser-verify-utils.mjs`](../../scripts/browser-verify-utils.mjs)
> 회귀 가드: [`scripts/browser-verify-utils.test.mjs`](../../scripts/browser-verify-utils.test.mjs) (ci.yml 배선)
> 근거: [#846](https://github.com/coseo12/astro-simulator/issues/846) (전수 감사 2026-07-18)

## 왜 필요했나 (현행 실측 2026-07-26)

| 항목                        | 감사 시점 (07-18) | 현행 (#844 고아 스크립트 34개 삭제 후) |
| --------------------------- | ----------------- | -------------------------------------- |
| `chromium.launch` 포함 파일 | 73                | **44**                                 |
| `localhost:3000` 하드코딩   | 40                | **27**                                 |
| console 에러 수집 인라인    | 43                | **19**                                 |
| `__solarScene` 부트스트랩   | 36                | **28**                                 |
| `--use-angle=metal` 사용    | 7                 | **6**                                  |
| swiftshader 사용            | 3                 | **10**                                 |

핵심 문제는 줄 수가 아니라 **재현 조건 drift** 였다. launch 인자가 파일별로 제각각이라
(`--use-angle=metal` / `--use-angle=swiftshader` / 무인자) 같은 가드를 로컬과 CI 에서 돌렸을 때
어느 렌더러로 측정됐는지 호출부를 열어봐야 알 수 있었다. 픽셀 측정 가드에서 이 축은 결과를 바꾼다.

또 인라인 console 수집본 상당수가 `pageerror` 리스너를 빠뜨려 **미포착 예외를 놓쳤다**.

## 헬퍼 6종

```js
import {
  launchBrowser, // chromium.launch + 렌더러 축(gpu) 단일 선언 + HEADFUL/HEADED 흡수
  withBrowser, // launch → try fn → finally close (에러 경로 잔존 차단, #927)
  bootstrapScene, // goto + window.__solarScene 등 dev 전역 노출 대기 + settle
  collectConsoleErrors, // console.error + pageerror 두 채널 동시 등록 (라이브 배열 반환)
  saveCapture, // mkdir -p + writeFile
  resolveBaseUrl, // BASE_URL 정규화 (후행 슬래시 제거)
} from '../../../scripts/browser-verify-utils.mjs'; // apps/web/scripts 기준 상대 경로
```

### 시작 시각 고정 — `pinStartDate` ([#1469](https://github.com/coseo12/astro-simulator/issues/1469))

앱은 주소에 `t` 가 없으면 접속한 순간의 시각에서 시작한다. 그대로 두면 검증 화면이 실행한 날짜마다 달라지므로,
`launchBrowser` · `withBrowser` 가 연 페이지는 앱 코드보다 먼저 주소에 `t=2451545` (J2000) 를 넣는다. 스크립트가 `t` 를
직접 주면 그 값이 우선이다. 두 함수를 쓰지 않는 스크립트는 `pinStartDate(browser)` 를 직접 부른다.

「접속한 순간에 시작」 자체를 확인하려면 playwright 를 직접 띄운다 — 이 헬퍼를 거치면 그 경로를 타지 않는다.

### headed 창 위치 — `BROWSER_VERIFY_WINDOW`

headed(`HEADED=1`/`HEADFUL=1`) 실행에서 창을 띄울 화면 좌표를 `BROWSER_VERIFY_WINDOW="x,y"` 로 지정한다
(`--window-position=x,y` 로 전달). 어느 모니터를 쓸지는 기계마다 달라 코드가 아니라 환경변수로 받는다.

- 미지정이면 인자를 붙이지 않는다 (Chrome 기본 위치). headless 에서는 무시한다 — CI 영향 없음.
- 형식이 틀리면 throw 한다 (조용히 무시하면 창이 엉뚱한 모니터에 떠도 원인을 모른다).
- 적용 경로는 둘이다. ① `buildLaunchOptions` (`launchBrowser` 포함) — headed 면 `args` 맨 뒤에 붙인다
  (같은 스위치는 마지막 값이 이기므로 `options.args` 보다 우선). ② `withBrowser` 의 기본 launch — 넘어온
  옵션이 `headless: false` 이고 `--window-position` 이 아직 없으면 붙인다. `withBrowser({ headless: true }, …)`
  · `withBrowser({}, …)` 처럼 headless 로 띄우는 호출은 창이 없으므로 해당 없다.
- `chromium.launch(...)` 를 직접 부르는 스크립트와 에이전트의 임시 측정 스크립트는 읽지 않는다 — `args` 에
  직접 넣어야 한다.

### 클릭 헬퍼 — 조용한 실패 금지 ([#1209](https://github.com/coseo12/astro-simulator/issues/1209))

`page.click(sel).catch(() => {})` 는 **셀렉터가 사라져도 스크립트를 통과시킨다**. 그러면 이후 측정은
「직전 화면」을 새 시나리오 이름으로 재게 되고, 그 값이 baseline 과 비교돼 정상 판정으로 흐른다.

| 헬퍼                             | 규약                                                                                            |
| -------------------------------- | ----------------------------------------------------------------------------------------------- |
| `clickTestId(page, id, opts)`    | pre-assert 후 클릭. 부재 시 throw. `skipIfAbsent: true` 는 **상태 의존 셀렉터 전용**             |
| `pressTimePlay(page, opts)`      | `clickTestId(page, 'time-play', …)` 의 얇은 래퍼 (#210 계약·에러 문구 불변)                      |
| `setTimePlayback(page, mode)`    | 셀렉터가 아니라 **상태**를 단언 (`'paused'` / `'playing'`). 토글 쌍이 **둘 다 부재면 throw**     |
| `openBodyMenu(page, opts)`       | 「천체 ▾」 메뉴 열기 (#1281). **멱등** — 이미 열려 있으면 no-op. 트리거 부재 시 throw              |
| `clickFocusBody(page, id, opts)` | `openBodyMenu` → `focus-<id>` 클릭. 항목 부재 시 throw. 선택하면 메뉴는 닫힌다                    |

`time-controls.tsx` 는 한 버튼의 testid 를 상태로 갈아 끼우므로(`isPaused ? 'time-play' : 'time-pause'`)
한쪽 부재가 「이미 그 상태」일 수 있다. `setTimePlayback` 은 그 허용을 **형제 셀렉터의 존재**로
가둬서, 「없으면 건너뛴다」가 컨트롤 소실까지 통과시키는 것을 막는다.

⚠️ `clickTestId` 기본 타임아웃은 `2_000ms`(`pressTimePlay` 승계)다. **메인 스레드가 포화되는
측정 구간**(N-sweep 등)에서는 클릭 디스패치 자체가 늦어지므로 호출부가 `timeout` 을 명시한다
(`bench-scene.mjs` 의 `PREP_CLICK_TIMEOUT_MS` 참조 — `N=10000` 에서 `9_377ms` 실측).

천체 바로가기 `focus-<id>` 는 #1281 부터 메뉴 항목이라 **메뉴가 닫혀 있으면 DOM 에 없다**. 직접
`page.click('[data-testid="focus-earth"]')` 하지 말고 `clickFocusBody` 를 쓴다 (속성만 읽을 때는
`openBodyMenu` 후 판독).

렌더러 축은 `GPU_LAUNCH_ARGS` 가 SSoT다.

| `gpu` 값      | chromium 인자             | 용도                           |
| ------------- | ------------------------- | ------------------------------ |
| `default`     | (없음)                    | 플랫폼 기본 백엔드             |
| `swiftshader` | `--use-angle=swiftshader` | CI 결정성 우선 (GPU 편차 제거) |
| `metal`       | `--use-angle=metal`       | macOS 로컬 실 GPU 재현         |

오타난 축(`swiftshadre` 등)은 **조용히 `default` 로 흡수되지 않고 즉시 throw** 한다 — 픽셀 가드가
다른 백엔드로 측정하고도 PASS 하는 사고를 막기 위한 fail-fast다
(CLAUDE.md §가드 설계 원칙 — drift 가드는 fail-fast 만, fallback 분기 금지).

## `bootstrapScene` 부팅 계측 `[boot]` ([#1234](https://github.com/coseo12/astro-simulator/issues/1234))

`bootstrapScene` 은 호출마다 **진단 2줄**을 stdout 에 찍는다. 판정·임계·타임아웃과 무관하고,
예외는 **원본 그대로** 다시 던진다 (계측이 실패를 삼키지 않는다).

```
[boot] browser-verify-1226-night-lights.mjs #5 P1b — ok goto 1043ms · handles 2455ms · settle 2801ms · total 6299ms · ctx 5/page 5 · t0 62.4s
[boot] {"guard":"browser-verify-1226-night-lights.mjs","seq":5,"label":"P1b",...}
```

- 두 줄 다 `[boot] ` 로 시작한다 — `grep '^\[boot\]'` 가 전건, `grep '^\[boot\] {'` 가 **JSON 만** 모은다.
- `seq` 는 그 프로세스의 N 번째 호출이다 (가드 1개 = node 프로세스 1개). 호출부가 `label` 을 주면
  요약·JSON 에 함께 실린다 — 한 가드가 페이지를 여럿 여는 경우 `P1` ↔ `P1b` 를 가르는 축이다.
- **실패 시**에만 채워지는 필드: `failedPhase`(`goto`/`handles`/`settle`) · `failedPhaseMs` ·
  `state`(`readyState` / `__simCore`·`__solarScene` 의 `typeof` / `performance.now()`) ·
  `server`(node 측 `fetch` 로 잰 dev server 응답 — 「서버가 느린가 ↔ 페이지가 멈췄나」를 가른다) ·
  `consoleErrors` · `pagesAtFail`.
- 완주 소요(`gotoMs`/`handlesMs`/`settleMs`)는 **완주한 구간만** 채운다. 실패 구간의 소비 시간을
  같은 필드에 넣으면 「완주 소요」 분포에 타임아웃 상수가 섞이므로 `failedPhaseMs` 로 분리한다.
- 셀 수 없는 축(`contexts`/`pages`)은 `0` 이 아니라 `null` + `countError` 다 — 「0 개」와
  「못 셌다」가 같은 값이면 이 축으로 원인을 가르려는 쪽이 거짓 분포를 읽는다.

### 단계 계측 `bootPhases` (C2-H3)

`state` 가 「`__simCore` 는 있고 `__solarScene` 만 없다」 까지 좁힌 **그 안쪽**을 가르는 축이다.
성공·실패 **양쪽**에서 채운다 (실패 표본만 있으면 기준선이 없다).

```
… · phases 17 last scene:orbit-lines@2481ms · top engine:webgl2-ctor 980ms, scene:body-meshes 412ms, web:effect-start 388ms
```

- 출처는 apps/web `src/core/boot-phases.ts` 가 **dev 빌드에서만** 노출하는 `window.__bootPhases`
  (`__solarScene` 과 같은 게이트 계약). prod 서버(`next start`) 대조군에서는 `null` 이 **정상**이다.
- 각 항목은 `{ name, atMs, deltaMs }` — `atMs` 는 네비게이션 기준 경과, `deltaMs` 는 **직전 구간과의
  차**(= 그 구간 소요)다. 첫 항목의 `atMs` 가 곧 「초기화 effect 진입까지 걸린 시간」이다.
- 이름 접두는 구간 소유자다: `web:`(sim-canvas 배선) · `engine:`(어댑터/컨텍스트) ·
  `core:`(Scene 생성·렌더 루프) · `scene:`(장면 구축 내부).
- probe 가 실패하면 `null` 이 아니라 `{ phasesError }` 다 — 「전역이 없다」와 「못 읽었다」를 가른다.
- 성공 경로의 읽기 비용은 `phasesProbeMs` 로 분리돼 있다 (`totalMs` 에 포함된 몫).
- **`-timeout` 으로 끝나는 마크는 C3-A 상한 발화다** (`gpu:adapter-timeout` ·
  `gpu:adapter-info-timeout` · `engine:probe-adapter-timeout` · `engine:features-adapter-timeout`).
  건강한 부팅에는 **하나도 없어야 정상**이다 — 하나라도 보이면 그 페이지에서 GPU 어댑터 조회가
  `GPU_ADAPTER_TIMEOUT_MS`(12 s) 를 넘겼다는 뜻이고, 앱은 WebGL2 로 폴백해 계속 돈다
  (`packages/core/src/gpu/adapter-timeout.ts` §상한 값 근거). 반대로 `gpu:adapter-call` 이
  **마지막 마크인 채로** 12 s 를 넘겼다면 상한 자체가 안 걸린 것이므로 (타이머 큐가 막혔다)
  어댑터가 아니라 호스트 쪽을 본다.

## 리뷰 체크리스트 (신규 verify 스크립트)

신규 `browser-verify-*.mjs` 가 PR 에 포함되면 아래를 확인한다.

- [ ] `chromium.launch(...)` 직접 호출 대신 `launchBrowser()` — 렌더러는 `gpu` 옵션으로 명시
- [ ] **위 1·2 조합**: 렌더러 옵션을 쓰면서 에러 경로 보장도 필요하면
      `withBrowser(buildLaunchOptions({ gpu: 'swiftshader' }), fn)` — `withBrowser` 는 인자를
      **가공 없이 `launch` 로 전달**하므로 `withBrowser({ gpu: … })` 는 조용히 무시된다
      (`buildLaunchOptions` 의 렌더러 fail-fast 를 우회하게 되므로 금지)
- [ ] `launch → … → close` 를 일직선으로 나열하지 말고 `withBrowser(launchOptions, fn)` — `page.goto`
      실패 등 **에러 경로에서도 `close()` 도달**을 보장한다 (#927). 콜백 안에서 `process.exit()` 를
      부르면 finally 가 실행되지 않으므로, 조기 종료는 값을 반환해 호출부에서 처리한다
- [ ] `page.goto` + `waitForFunction(window.__solarScene …)` 수기 조합 대신 `bootstrapScene()` —
      한 프로세스에서 페이지를 여럿 열면 `label` 을 넘긴다 (§`[boot]` 부팅 계측)
- [ ] `page.on('console', …)` 인라인 대신 `collectConsoleErrors()` — `pageerror` 누락 방지
- [ ] `mkdir` + `writeFile` 수기 조합 대신 `saveCapture()`
- [ ] `process.env.BASE_URL ?? 'http://localhost:3000'` 대신 `resolveBaseUrl()`
- [ ] `page.click(sel).catch(() => {})` 금지 — `clickTestId()` / `setTimePlayback()` (§클릭 헬퍼).
      「없으면 건너뛴다」를 남기려면 **무엇이 그 부재를 정상으로 만드는지**를 코드로 표현한다
      (형제 셀렉터 존재 등). 그냥 삼키면 다른 화면을 잰 값이 판정까지 흘러간다 (#1209)
- [ ] `locator('canvas').screenshot()` 으로 픽셀을 재면 캡처 전에 `hideDomOverlays(page)` — element
      캡처는 캔버스 **위에 겹친 DOM** (HUD · 토스트) 을 함께 찍는다. #1219 (glow-marker 가 UI 글리프를
      세던 사고) · #1228 (토스트 소멸이 주입 전후 diff 에 섞여 결함 판 `exit 0`) 두 번 실사고가 났다
      (`visibility` 사용 — `display:none` 은 캡처 박스가 `0×0` 이 된다)
- [ ] ci.yml 에 배선한다면 **dev 서버를 새로 띄우지 않는다** — 공용 `:3002` 를 `BASE_URL` 로 받는다
      (§아래 "ci.yml 배선 규약")

## 기존 스크립트 전환 정책

**전면 전환은 비목표다** (#846 스프린트 계약 명시). 목표는 신규 유입 차단이다.

- 기존 파일은 다른 이유로 손대는 김에 점진 전환하되, **동작 불변이 확인된 범위에서만** 바꾼다
- 전환 시 변환 전후 출력을 대조하고 PR 에 박제한다
- 판정 로직·임계값은 전환 대상이 아니다 — 부트스트랩 보일러플레이트만 위임한다

> **"출력 바이트 동일" 은 조건부 주장이다** (#885). #846 은 `browser-verify-627-satellite-orbit.mjs`
> 전환에서 전후 출력 바이트 동일을 실측했지만, 그 전환은 진단용 `collectConsoleErrors` 도입을
> 동반했다. 즉 (a) `[진단] 콘솔 에러 N건` 라인은 **콘솔 에러 ≥ 1건일 때만** 출력되고,
> (b) `--json` 모드에는 `consoleErrors` 필드가 **추가**된다. 바이트 동일은 **콘솔 에러 0 +
> 비-json 출력** 조건에서만 성립한다.
>
> 전환 검증에서 대조해야 할 불변량은 바이트가 아니라 **종료 코드 + 판정(PASS/FAIL) + 판정 근거
> 라인**이다 (#933 이 7종 전환에서 채택한 기준 — "종료 코드 + 출력 구조 대조"). 바이트 동일이
> 관측되면 보너스로 박제하되, **불변 계약으로 승격하지 말 것** — 진단 라인 하나만 늘어도
> 깨지는 과잉 제약이고, 깨졌을 때 판정 회귀로 오독된다.

## CI 배선 — 어느 워크플로에 거는가 ([#1207](https://github.com/coseo12/astro-simulator/issues/1207))

브라우저 verify 가드가 도는 워크플로는 둘이다. **본 절이 분담 기준의 정본**이다 — 종전에는
ADR [`20260705-759`](../decisions/20260705-759-shader-verify-ci-guard.md) 의 대상 열거와
`ci.yml` step 주석에만 암묵적으로 있었고, 그래서 `verify:1204-sun-light` 처럼 *"픽셀 가드가 두
워크플로에 갈려 있는데 어디가 정본인지 모르겠다"* 가 반복됐다.

- `.github/workflows/ci.yml` — `detect-and-test` job 의 브라우저 회귀 가드 구간 (dev 서버 `:3002` 공용)
- `.github/workflows/shader-pixel-guard.yml` — 단독 job (dev 서버 `:3001`)

> **갈림축이 *아닌* 것 [실측 2026-09-22~23]**: **서버 방식이 아니다.** 둘 다
> [`scripts/ci-dev-server.sh`](../../scripts/ci-dev-server.sh) 로 **`next dev`** 를 띄운다 (`:3002` /
> `:3001` — 포트만 다르다. shader-pixel-guard 쪽은 `setup-and-build` composite 의
> `start-dev-server: 'true'` 경로). 호출 관용구(`node apps/web/scripts/*.mjs` ↔
> `pnpm --filter @astro-simulator/web run verify:*`)도 갈림축이 아니라 각 워크플로의 지역 관례다.

### 규범

- **R1 (기본 — 판정량)**: 판정량이 **캔버스 픽셀의 색·밝기·분포**면 `shader-pixel-guard.yml`.
  **씬 상태·좌표·material 참조·DOM·콘솔**이면 `ci.yml`.
- **R2 (우선 — 지대)**: R1 과 무관하게, 가드가 지키는 대상이 **ADR 759 가 열거한 셰이더 feature
  지대**(표면 / 표시 크기 곡선 / 광원 / 태양 / 자전 / 지구 디테일 / 대륙 마스크 / 바다 / 대기 rim /
  구름 / 야간 불빛)면 `shader-pixel-guard.yml` 이다. 그 워크플로의 존재 이유가 *그 지대의 상시
  가드*이므로 (ADR 759 §배경), 같은 지대는 같은 job 에서 같이 깨지는 편이 진단이 빠르다.
- **R3 (예외 — 명시 의무)**: R1·R2 와 다른 배치를 하려면 **해당 step 주석에 배치 근거를 한 문장**
  남긴다. 근거 없는 예외는 두지 않는다.

**R1 이 곧 「픽셀을 찍는가」가 아니다.** 여러 가드가 산출물 박제용으로 `page.screenshot()` 을
부르지만 판정에는 쓰지 않는다 (`verify:762-monotonic` / `verify:lod`). 기준은 **PASS/FAIL 을
가르는 값이 무엇인가** 하나다.

### 현행 전수 분류 (2026-09-22~23 — 반례 검사 결과)

`ci.yml` 배선 (본 PR 의 `379-lod` · `391-billboard` 포함):

| 판정량 | 스크립트 |
| --- | --- |
| 씬 상태 · 좌표 · material · DOM | `378-focus` · `focus-transition` · `r-phase-allowlist` · `627-satellite-orbit` · `629-freefly-zoom` · `631-freefly-tier` · `693-freefly-panning` · `699-freefly-unified` · `704-sensitivity` · `848-modal-focus` · `737-onboarding` · `mobile-p7d` · `lod` · `1204-sun-light` · `1205-pause-lod` · **`379-lod`** · **`391-billboard`** |
| **픽셀** | **`glow-marker` (#675)** ← R1 반례 |

`shader-pixel-guard.yml` 배선:

| 판정량 | 스크립트 |
| --- | --- |
| 픽셀 | `756-surface` · `773-light` · `774-sun` · `782-rotation` · `783-earth-detail`(+`MODE=ocean`) · `1119-earth-mask`(`dod`/`lod`/`seam`) · `1202-atmosphere-rim` · `1215-cloud-layer` · `1226-night-lights` |
| **NDC 기하 (px diameter)** | **`762-monotonic`** ← R2 로 설명됨 (표시 크기 곡선 지대) |
| **부팅 구조 (`bootPhases` / `rendererKind` / 콘솔)** | **`1234-adapter-stall`** ← R3 예외 (근거 기박제) |

**반례는 3 건이고 전부 설명된다.**

1. **`762-monotonic`** — 판정량은 `boundingSphere.radiusWorld` 의 NDC 투영(픽셀 readback 금지,
   #728 SSoT)이라 R1 로는 `ci.yml` 이지만, 지키는 대상이 **표시 크기 비율 곡선**이라 **R2 가
   우선**한다. ADR 759 가 처음부터 이 스크립트를 셰이더 feature 트랙으로 열거했다.
2. **`1234-adapter-stall`** — 픽셀을 전혀 안 본다. 배치 근거가 워크플로 step 주석에 이미 있다 —
   *"맨 앞에 둔다: 부팅이 깨지면 아래 12 step 이 전부 같은 증상으로 죽으므로"*. **R3 예외의 선례**이고,
   근거가 판정량이 아니라 **운영(fail-fast 선행)** 이라는 점이 핵심이다.
3. **`glow-marker` (#675)** — luminance cluster 계수라 R1 로는 `shader-pixel-guard.yml` 이다.
   다만 `ci.yml` 배선일이 **2026-06-13** (`eedd595`) 로 `shader-pixel-guard.yml` 신설
   **2026-07-05** (`2a86ce0`) 보다 **앞선다** — 갈 곳이 없던 시절의 배치다. **옮기지 않는다**:
   실피해 `0` 이고, 이동은 `ci.yml` 공용 dev 서버 구조에서 떼어내는 비용만 든다
   (CLAUDE.md §검증 강도 게이트 의 *"범위 밖 발견의 기본 처분은 PR 코멘트 기록"*). 다음에
   `glow-marker` 를 건드릴 때 함께 재판정한다 — **접촉 기준**이다.

**본 규범은 현행 배선을 하나도 움직이지 않는다.** `verify:1204-sun-light` 의 위치 모호성(#1207
본문 §함께 볼 것)도 이동이 아니라 분류로 닫힌다 — 그 술어는 `|sunPos − meshAbsPos| > 0` 즉
**좌표**라 R1 상 `ci.yml` 이 맞다.

### 거는가 마는가 — 「있으니 돌리자」 차단

배선 자체가 항상 옳지는 않다. **CI 환경에서 그 가드의 고유 대역이 측정되지 않으면 배선은 표면만
늘린다** (CLAUDE.md §검증 강도 게이트). 선례: `browser-verify-738-starfield.mjs` 는 CI 가 소프트웨어
렌더러라 별이 계약대로 비활성이고, 그러면 고유 대역 S2 가 **SKIP** 된다 — 그래서 수동 전용으로
남겼다. 근거와 **재판정 조건**은 그 스크립트 헤더 §왜 이 스크립트는 CI 에 걸지 않는가 에 박제돼
있다. 배선을 보류할 때는 같은 형식으로 **헤더에 근거 + 재판정 조건**을 남긴다.

배선할 때는 **판별력 실증이 선행 조건**이다 — 「가드가 있다 ≠ 그 가드가 작동한다」
([#1123](https://github.com/coseo12/astro-simulator/issues/1123) / [#1127](https://github.com/coseo12/astro-simulator/issues/1127)).
그리고 「배선했다」와 「돈다」도 다른 명제라 **도입 PR 의 실 run 로그에서 step 발화를 확인**한다
([#1096](https://github.com/coseo12/astro-simulator/issues/1096)).

> **「CI 호출 `0` 건」은 #1207 이 다룬 3 종이 전부가 아니다** [직접 계수 2026-09-23 · rev `8b5f2c3`].
> 술어: 루트·`apps/web` `package.json` 에 등록된 `browser-verify-*.mjs` 전건에 대해 `.github/**` 에서
> **파일명** 또는 **`run <스크립트명>`** 호출을 찾는다.
>
> - `apps/web/scripts/` 소속은 본 PR 의 배선 **전** 기준 **7 종**이었다 — `379-lod` · `391-billboard` ·
>   `738-starfield` · `380-zoom` · `732-overview` · `790-focus-zoom` · `818-focus-zoom`. 앞 둘을 배선한
>   뒤 남는 것은 **5 종**이고, 그중 근거가 박제된 것은 `738-starfield` 하나다 (나머지 4 종은 미조사).
> - 루트 `scripts/` 소속까지 넓히면 **9 파일**이 더 있다 (`browser-verify.mjs` · `scale` · `mobile` ·
>   `mobile-p4c` · `perf` · `a11y` · `webgpu` · `belt-nbody` · `click-select` — 마지막 하나는
>   `verify:713-click-select` · `verify:719-overlap-cycle` 두 키가 공유한다). 이 중 8 개는 수동 번들
>   `verify:smoke` 소속이라 「호출 0」이 곧 방치는 아니다.
>
> ⇒ 계수는 universe 에 따라 갈리므로(같은 시점에 **7** ↔ **16**) 「N 종」을 쓸 때는 **술어를 함께**
> 적는다. 위 4 종(`380-zoom` · `732-overview` · `790-focus-zoom` · `818-focus-zoom`)은 **접촉 시
> 재판정** 대상으로 남긴다 — 실피해 `0` 이라 지금 일괄 배선하지 않는다 (CLAUDE.md §검증 강도 게이트).

## ci.yml 배선 규약 (#846)

브라우저 회귀 가드는 **dev 서버를 각자 띄우지 않는다.** `ci.yml` 이
[`scripts/ci-dev-server.sh`](../../scripts/ci-dev-server.sh) 로 `:3002` 에 1회 기동하고,
배선된 가드 전부가 이를 직렬 공용한다. 정리는 맨 아래 `if: always()` step 이 단독 책임진다.

> **가드 개수는 표기하지 않는다** (#935). `ci.yml` / `ci-dev-server.sh` / 본 문서 3곳에 박힌
> "가드 N종" 표기가 가드 추가 PR 마다 손 갱신을 요구했고, 실제로 2회 연속 누락돼 drift 했다
> (`#848` 도입 시 11번째 가드 추가 → 표기 10 잔존 → PR #934 가 그 오차를 승계).
> 개수는 주석의 장식이고 정확성 유지 비용이 정보 가치를 넘는다 — 배선 이력이 필요하면
> CHANGELOG (시점 기록 SSoT) 를 본다.
>
> **예외 — 명시 열거를 동반한 개수는 유지**한다 (예: p7d 헤더의 "스크립트 7종(A / B / …)").
> 열거가 곧 자기검증이라 drift 하면 즉시 눈에 띈다. 후속 PR 이 이런 표기까지 일괄 제거하지 말 것.

readiness 는 **HTTP 200 으로만 통과**한다 (#885). `curl -sf` 는 3xx 에서 exit 0 을 내므로
(리다이렉트를 따라가지 않는다) ready path 가 리다이렉트면 **대상 라우트를 한 줄도 컴파일하지
않은 채** READY 로 통과한다. `ci-dev-server.sh` 는 상태 코드를 직접 읽어 200 만 인정하고 3xx 는
즉시 exit 1 한다. 현행 라우팅(#908 i18n 제거 후)에서 실제 페이지는 `/` 이고 `/ko` 는 308 → `/` 다.

개별 step 안에 `kill` 을 두지 말 것 — Actions run step 기본 셸은 `bash -e {0}` 라
**가드가 실패하면 그 줄에서 step 이 즉시 종료되어 뒤따르는 `kill` 이 실행되지 않는다.**
이것이 #846 이 걷어낸 "GUARD_EXIT 죽은 코드" 패턴이다.

> **예외 — `set +e` 로 판정 구간을 감싼 형태는 허용한다** (#885). 금지 대상은 kill 자체가
> 아니라 **`bash -e` 하에서 실패 시 도달하지 못하는 kill** 이다. `ci.yml` 의 r1-guard 4/4 step
> (`set +e` → 가드 실행 → `GUARD_EXIT=$?` → `set -e` → `kill` → `exit $GUARD_EXIT`) 은
> 성공/실패 양쪽에서 정리에 도달하므로 위 실패 모드가 없다 — #846 이 죽은 코드를 **이 형태로
> 고친** 것이다. 이 예외가 없으면 문서(무조건 금지)와 `ci.yml`(inline kill 유지)이 자기 불일치다.
>
> 다만 신규 step 의 **기본값은 정리를 `if: always()` step 에 위임**하는 쪽이다. r1 은 자기
> `next start`(:3001) 를 소유하는 특수 케이스이고, 공용 dev 서버(:3002)를 쓰는 가드는 애초에
> 정리할 프로세스가 없다.

```yaml
# ✅ 권장
- name: '#NNN 회귀 가드'
  run: BASE_URL=http://localhost:3002 node apps/web/scripts/browser-verify-NNN.mjs

# ❌ 금지 — 실패 시 kill 미도달(서버 잔존) + next cold-boot 중복
- name: '#NNN 회귀 가드'
  run: |
    pnpm --filter @astro-simulator/web exec next dev -p 30XX &
    WEB_PID=$!
    ...
    node apps/web/scripts/browser-verify-NNN.mjs
    GUARD_EXIT=$?
    kill $WEB_PID || true
    exit $GUARD_EXIT
```
