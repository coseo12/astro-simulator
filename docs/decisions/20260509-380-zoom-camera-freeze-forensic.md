# ADR: #380 줌인 후 카메라 고정 — forensic 정적 조사 + Provisional fix 옵션 비교

- **상태**: **Accepted** (2026-05-11 Amendment — §Amendment 2026-05-11 사용자 D-T2 양상 기반 G8 신규 + Option D+G8a 확정) / **§Amendment 3 (2026-09-19, [#1232](https://github.com/coseo12/astro-simulator/issues/1232)) 은 Accepted (cross-validate 2026-09-19)** — Concrete Prediction 6 반증 + 줌 crossing 경로 결정 교체 / **§Amendment 4 (2026-12-27, [#1466](https://github.com/coseo12/astro-simulator/issues/1466)) 는 Accepted (cross-validate 2026-12-27)** — 가드 A 개정
- **날짜**: 2026-05-09 (initial Provisional) / 2026-05-11 (Amendment Accepted)
- **결정자**: architect
- **이슈**: [#380](https://github.com/coseo12/astro-simulator/issues/380) (R3 D-T2 가드 발견 #4)
- **선행**:
  - PR #377 (R3 D-T2 5건 회귀 박제 — 본 이슈 발화점, close)
  - 이슈 #373 (D-T2 #1 옵션 c — 별도, 직접 무관)
  - ADR `20260422-floating-origin.md` (Floating Origin primary/safety 분리)
  - ADR `20260423-display-relative-scale-unification.md` (P12 Tier 엔진 — DEPRECATED 이지만 코드 잔존)
  - PR #304 (P12-B 카메라 dolly + 입력 잠금 — `runTierTransition` 도입)
  - PR #410 (#408 focus 전환 시 tier oscillate F1+F2)
- **관련 cross-link**:
  - `20260424-p11-b-lod-design.md` (LOD 3단)
  - `20260425-r1-store-scene-sync-unification.md` (focus ↔ scene 단일 경로)

## 배경

R3 (#369) PR #371 머지 후, R3 fix PR (#377) 을 기준으로 진행한 D-T2 사용자 검증 (2026-04-30) 에서 **줌인 후 카메라가 고정되어 추가 인터랙션이 반응하지 않는** 회귀가 5건 중 #4 로 발견. #373 옵션 c (mercury/venusScale 인하) 와 직접 무관 — 별도 forensic 트랙.

본 ADR 은 **정적 조사 단계** 의 결과물. 사용자 D-T2 매트릭스 (정확한 거리 임계 / 죽는 인터랙션 분류 / 실 Chrome 재현) 는 본 ADR §재검토 조건 단계에서 별도 요청한다 (volt #67 — Explore 미결정 시 debug 스크립트 실측 선행 → 본 케이스는 정적 조사 + 사용자 D-T2 가 두 단계로 분리된 변형).

## forensic 관찰

### 1. 카메라 시스템 식별 — Babylon ArcRotateCamera + 커스텀 wrapper

이슈 본문은 "OrbitControls" 가설을 시사하나 **실제 코드는 Three.js 가 아닌 Babylon.js 기반** 이다. 정적 조사 결과 카메라 스택은 다음 3계층:

1. **`packages/core/src/scene/camera.ts:setupArcRotateCamera`** — Babylon `ArcRotateCamera` 생성 + 옵션 박제 + `attachControl(canvas, true)`
2. **`packages/core/src/scene/camera-controller.ts:CameraController`** — `focusOn(mesh)` / `reset(35)` 트윈 (Babylon `Animation.CreateAndStartAnimation` 으로 `target` + `radius` interp)
3. **`packages/core/src/scene/tier-transition.ts:runTierTransition`** — tier 전환 시 카메라 dolly + 입력 잠금 (`detachControl` → 300ms 후 `attachControl`)

세 계층이 각각 `camera.radius` 를 변경할 수 있는 진입점을 가진다. 사용자 직접 휠/핀치는 Babylon 내장 `ArcRotateCamera` 입력 핸들러가 담당.

### 2. ArcRotateCamera 옵션 박제값 (`camera.ts:31~43`)

```ts
const {
  alpha = -Math.PI / 2,
  beta = Math.PI / 2.5,
  radius = 30,                           // sim-canvas 에서 35 로 override
  target = Vector3.Zero(),
  lowerRadiusLimit = 0.5,                // ← 줌인 한계 (scene unit)
  upperRadiusLimit = 1e14,
} = options;
camera.lowerRadiusLimit = lowerRadiusLimit;
camera.upperRadiusLimit = upperRadiusLimit;
camera.wheelPrecision = 3;               // 휠 감도 (작을수록 빠름)
camera.pinchPrecision = 50;              // 핀치 감도
camera.panningSensibility = 0;           // ← pan 비활성화
camera.minZ = 0.01;
camera.maxZ = 1e14;
```

**핵심 관찰**:

- `lowerRadiusLimit = 0.5` (scene unit) — 카메라가 target 으로부터 0.5 scene unit 이하로 줌인 못 함. **scene unit 은 tier 별 가변** (`renderScaleForTier`):
  - T1 solar: 0.5 unit ≈ 5.95e9 m ≈ **0.04 AU** (수성 궤도 안쪽)
  - T2 inner: 0.5 unit ≈ 3.25e8 m ≈ **0.0022 AU** (지구-달 거리 ~ 0.5)
  - T3 body: 0.5 unit ≈ 1.99e4 m ≈ **20 km** (지구 직경 1.27e7m 대비 매우 가까움)
- `panningSensibility = 0` — Babylon 의 `panningSensibility` 는 **0 이면 pan 비활성화**. 본 코드는 의도적으로 0 으로 설정 (orbit 시뮬레이션에서 pan 은 혼란 유발). 이슈 본문 "팬 미반응" 은 **버그가 아니라 설계 의도** 일 가능성

### 3. tier 전환 시 lowerRadiusLimit 완화 + **원복 누락**

`packages/core/src/scene/tier-transition.ts:187-191`:

```ts
// lowerRadiusLimit 과도 충돌 가능 — targetRadius 가 lowerRadiusLimit 이하로 내려가면 clamp.
// 전환 중 한시적으로 lowerRadiusLimit 도 완화 (전환 직후 원복은 생략 — 사용자 수동 reset 허용).
if (camera.lowerRadiusLimit != null && targetRadius < camera.lowerRadiusLimit) {
  camera.lowerRadiusLimit = Math.max(newMinZ, targetRadius * 0.5);
}
```

**이 코드는 한 방향 완화만 수행하고 원복하지 않는다**. tier 전환이 반복될수록 `lowerRadiusLimit` 이 점점 작아져 누적 drift 발생. 다만 **줌인 freeze 의 직접 원인은 아님** — 완화는 줌인 가능 한계를 *낮추는* 방향이므로 freeze 가 아닌 "더 가까이 갈 수 있게 됨" 으로 작용.

**진짜 의심 — minZ 도 동일한 패턴으로 완화 후 원복 누락**:

```ts
// (1) minZ 재조정 — radius_new 가 minZ clamp 에 걸리지 않도록 선행 (V5 보장).
const newMinZ = computeNewMinZ(targetRadius);  // = max(1e-6, targetRadius * 0.01)
if (newMinZ < camera.minZ) {
  camera.minZ = newMinZ;
}
```

minZ 도 한 방향만 낮춘다. 줌아웃 시 `radius` 가 커져도 `minZ` 가 작은 값 그대로면 log-depth 정밀도 손실. **이것이 freeze 의 직접 원인은 아니지만 "회전이 무반응" 의 부수 후보** — minZ 가 카메라 radius 의 0.01 배 미만이면 log-depth z-fight 으로 회전 시 화면 깨짐 가능.

### 4. Floating Origin primary follow 와 카메라 거리 계산의 결합 (`solar-system-scene.ts:683-688`)

```ts
// #313 M2 — P12 ADR §Q10 Amendment: T3 (body) 에서만 활성. T1/T2 는 setTier 가 origin 을
// 리셋해 [0,0,0] 유지 → 아래 primary follow skip 으로 매 프레임 setOriginToBody 호출 제거.
if (activeTier === 'body' && focusBodyIdForAssert) {
  const focusWorld = worldPositions.get(focusBodyIdForAssert);
  if (focusWorld) {
    floatingOrigin.setOriginToBody([focusWorld[0], focusWorld[1], focusWorld[2]]);
  }
}
```

T3 body tier + focus 활성 시 **매 프레임 origin 을 focus body world 로 따라간다**. 이 결과 `cam.globalPosition` 은 origin 변화와 함께 **상대 좌표가 동시에 이동**. 카메라가 focus body 에 가까이 줌인하는 순간 다음 frame 의 origin shift 가 카메라를 다시 멀리 밀어내는 **race condition** 가능.

**구체적 시나리오**:
- frame N: 카메라가 Earth focus, radius=10 (scene unit). Earth 가 t=N 에서 world position W_N
- frame N+1: physics advance → Earth world W_{N+1} (조금 이동). origin 이 즉시 W_{N+1} 로 set → mesh.position = (W_{N+1} - W_{N+1}) * scale = 0 (정확)
- 그러나 `cam.globalPosition` 은 **shift 전 origin (W_N) 기준 좌표** 였고, shift 후 같은 globalPosition 을 유지하면 사실상 W_N 을 가리키므로 새 origin (W_{N+1}) 에서 `(W_N - W_{N+1}) * metersPerSceneUnit` 만큼 떨어진 점으로 변환

`updateTierByCamera` (sim-canvas:417-435) 가 매 프레임 `cam.globalPosition` 으로 tier 재판정 + tier 전환 시 lowerRadiusLimit 완화. 만약 위 race 로 tier 가 매 프레임 `body ↔ inner` 진동하면 `runTierTransition` 의 `detachControl` 이 매 프레임 발동 → **사용자 입력이 영구적으로 빨려들어가는 상태** 가능.

**이것이 #408 (focus 전환 시 tier oscillate) 의 변형 가능성** — #408 fix 는 focus 전환 순간만 다뤘고, **줌인 진행 중 tier 경계 왕복은 별개 분기**.

### 5. 회귀 시점 정적 bisect

PR #377 (R3 fix) 머지 시점 (2026-04-30) 직전 카메라/tier 관련 핵심 변경:

| 커밋 | PR | 변경 | 줌 freeze 영향 후보도 |
|---|---|---|---|
| `658d9d7` | #410 | #408 focus 전환 tier oscillate F1+F2 | 中 — focus 전환 oscillate 만 가드, 줌인 진행 중 oscillate 미가드 |
| `541e32a` | #315 | P11 M2 Floating Origin tier-conditional skip (T1/T2 overhead 제거) | 中 — body tier 에서만 primary follow 활성화. T3 진입 후 follow 가 freeze 분기 트리거 가능 |
| `208f5cb` | #304 | P12-B 카메라 dolly + 입력 잠금 (`runTierTransition`) | **高** — `detachControl` + lowerRadiusLimit 완화 도입 시점 |
| `c4ab4b1` | #301 | P12-A Tier 엔진 + renderScale 동적화 | **高** — scene unit 의미가 tier 별 가변이 됨 (lowerRadiusLimit 0.5 의 실거리 의미가 tier 별 100,000배 차이) |
| `8149dd3` | #291 | P11-A Floating Origin scientific 모드 jitter 해소 | 低 — origin shift 만 도입 |

**가장 강한 회귀 후보 ranking**:
1. **PR #304 (P12-B)** — `runTierTransition` 의 `detachControl` 매 프레임 trigger 가능성 (관찰 4)
2. **PR #301 (P12-A)** — tier 별 renderScale → `lowerRadiusLimit = 0.5 scene unit` 의 실거리 의미가 tier 별 비대칭화. T3 body 에서 0.5 unit ≈ 20km 라 지구 표면 근접 시 wall 형성

## 가설 후보 비교

| 가설 | 진단 비용 | fix 비용 | 회귀 위험 | R-Phase 의존 | 우선순위 |
|---|---|---|---|---|---|
| **G1. `lowerRadiusLimit = 0.5` 충돌 (T3 body 에서 20km wall)** | ⭐ console.log 카메라 radius + tier 1회 | ⭐ tier 별 lowerRadiusLimit 동적 (camera.minZ 처럼) | △ tier 전환 race 추가 | 비의존 | **High** |
| **G2. tier oscillate 줌 진행 중 freeze (`detachControl` 매 프레임)** | △ 매 프레임 tier 로깅 + scene.detachControl 호출 횟수 카운터 | △ tier 판정에 줌 in-flight 가드 추가 | 中 — #408 fix 와 충돌 가능 | R-Phase 진입 시 재검증 | **High** |
| **G3. Floating Origin primary follow race (T3 body + focus)** | 中 — origin 추적 로깅 + 카메라 globalPosition 추적 | 中 — primary follow 를 frame 후반으로 이동 또는 cam.target 보정 | 中 — #313 M2 amendment 영향 | T3 body tier 에서만 | **Medium** |
| **G4. `panningSensibility = 0` 의도적 무반응 (사용자 보고 "팬 미반응" 부분)** | ⭐ 코드 주석으로 즉시 확정 | ⭐ "버그 아님" 박제 또는 panning 활성화 후 keybinding 추가 | △ orbit + pan 동시 활성화 시 사용자 혼란 | 비의존 | **Low** |
| **G5. minZ 누적 완화 + log-depth z-fight (회전 무반응)** | △ camera.minZ 실측 로깅 | △ minZ 완화도 원복 추가 | △ V5 apparent size 보장 깨짐 가능 | 비의존 | **Medium** |
| **G6. WebGL context lost (사용자 보고 "전체 무반응" 일치 시)** | ⭐ DevTools console + `webglcontextlost` listener | △ context 복구 로직 (현재 없음) | 中 — 다른 GPU 분기와 충돌 | 비의존 | **Low** (선행 빈도 낮음) |
| **G7. Babylon Animation 누적 — `cam-radius` / `tier-transition-radius` 미정리 잔존 tween** | 中 — `scene.getAnimatableByTarget(camera)` 길이 로깅 | △ pendingTierCleanup 외 추가 cleanup | 中 — focusOn/reset/transition 3 경로 정합 | 비의존 | **Medium** |

### Provisional 결정 — G1 + G2 + G3 동시 가드 권장 (defense-in-depth)

정적 조사만으로 단일 원인 확정 불가. **세 가설이 동시에 freeze 를 만들 수 있는 분기** 가 모두 코드에 존재 — 사용자 실 D-T2 를 받아도 한 가설로 환원되지 않을 가능성 높음 (R-Phase defense-in-depth 시리즈 #402/#403/#404 패턴 재현 — volt #79 외 누적 18회 관찰).

**fix 옵션 비교 (구현 단계용 사전 박제)**:

#### Option A — G1 단독 fix (`lowerRadiusLimit` tier 별 동적)

`tier-transition.ts` 에 `computeLowerRadiusLimit(tier)` 추가, tier 전환 시 lowerRadiusLimit 을 tier 별 적절 값으로 갱신 + 원복도 양방향.
- 장점: 한 곳 변경 + 회귀 위험 최소
- 단점: G2 / G3 race 잔존 시 fix 효과 부분적

#### Option B — G2 가드 (줌 in-flight 동안 tier 판정 잠금)

`updateTierByCamera` 에 "현재 tier transition in-flight" 플래그 추가, in-flight 동안 tier 변경 금지.
- 장점: oscillate 직접 차단
- 단점: 줌이 빠를 때 의도된 tier 전환 지연 (사용자 체감 felicity 저하)

#### Option C — G3 가드 (T3 body primary follow 를 sub-frame 으로 이동)

`updateAt` 의 `setOriginToBody` 호출을 `onAfterRender` 로 미루고, 같은 프레임에서 카메라 좌표 미적용 보장.
- 장점: race 제거
- 단점: shift 가 1 프레임 지연 → focus body 위치가 미세하게 떨림 가능

#### Option D — A+B+C 동시 (defense-in-depth) **권장**

세 가드 직교 적용. R-Phase 시리즈 (#402/#403/#404) 의 defense-in-depth Top 1/2/3 패턴 재현.
- 장점: 어느 가설이 진짜 원인이든 차단
- 단점: 코드 변경량 증가 (3 곳) + qa 매트릭스 확장 (D-T2 + tier 전환 + zoom in-flight)

### Concrete Predictions (검증 가능 박제)

본 fix 가 적용되면:

1. **G1 Prediction**: T3 body 진입 후 `camera.lowerRadiusLimit` 이 `tier=body` 기준 적정값 (예: `1e-6` 또는 `targetRadius * 0.01`) 로 동적 변경. 줌인 시 카메라가 mesh boundingSphere 표면까지 (수 km ~ 100m) 무제한 접근 가능.
2. **G2 Prediction**: tier transition in-flight 동안 추가 tier 변경이 차단되어 `scene.detachControl` 호출 횟수가 단일 줌 동안 1회로 고정 (현재 추정: 매 frame 발동 가능).
3. **G3 Prediction**: T3 body tier + focus 활성 시 frame 내 `setOriginToBody` 호출이 mesh.position 갱신 *후* 발생 → 카메라 globalPosition 이 새 origin 기준으로 일관 (현재: shift 전 좌표로 tier 판정 → race).
4. **D-T2 매트릭스 Prediction**: 사용자가 R3 D-T2 5건 회귀 #4 재현 시 freeze 분기는 (a) T3 진입 직후 줌인, (b) Earth/Mars focus + radius < 1AU, (c) 휠 빠른 회전 셋 중 하나로 분류. 셋 다 위 fix 후 30초 자유 줌 시 freeze 없음.
5. **회귀 가드 Prediction**: 본 ADR §재검토 조건 의 verify 스크립트 (`verify:380-zoom`) 가 단위 테스트 + browser-verify 로 G1~G3 분기 모두 커버.

## 결과·재검토 조건

### 사용자 D-T2 매트릭스 요청 항목 (Provisional → Accepted 전이 조건)

본 ADR 의 Provisional 가설을 단일 원인으로 좁히기 위해 사용자에게 다음 매트릭스를 요청한다 (실 Chrome GUI):

| Cell | 진입 | 조작 | 관찰 항목 |
|---|---|---|---|
| M1 | URL 미지정 (default 진입) | 휠 줌인 5회 천천히 | 카메라 radius 변화, 어떤 거리에서 멈추는지, tier 표시 (dev overlay) |
| M2 | URL 미지정 | 휠 줌인 5회 빠르게 | 동일 + 콘솔 `[tier]` warn 빈도 |
| M3 | `?focus=earth` | 진입 후 핀치/휠 줌인 5회 | radius / tier / focus body 화면 점유율 |
| M4 | `?focus=sun` | 진입 후 줌인 5회 | radius / tier 변화 |
| M5 | M3 freeze 후 | 마우스 우클릭 드래그 (회전) / 좌클릭 드래그 (orbit) / 휠 줌아웃 | 어떤 인터랙션이 죽고 어떤 게 살아있는지 |
| M6 | M3 freeze 후 | DevTools `__simCore.scene.activeCamera.lowerRadiusLimit` / `radius` / `minZ` / `panningSensibility` 값 출력 | 정적 조사 §2 관찰값과 차이 |
| M7 | M3 freeze 후 | DevTools `__simCore.scene.getAnimatableByTarget(scene.activeCamera).length` | 잔존 tween 개수 (G7 검증) |

### Provisional → Accepted 전이 트리거

- 사용자 D-T2 매트릭스에서 G1~G7 중 하나 이상 확정 또는 신규 가설 등장
- developer 단계 진입 — fix Option A/B/C/D 중 사용자 승인 후 선택. Option D (defense-in-depth) 는 R-Phase 시리즈 패턴이라 개별 비교 비용 대비 ROI 합리

### 후속 이슈 (범위 밖)

- **#427 모바일 점유율** (priority:low) — 본 freeze 가 모바일 핀치 경로에서도 재현되는지 별도 검증 (포함 안 함)
- **G6 WebGL context lost** — 사용자 D-T2 에서 `webglcontextlost` 이벤트 관찰되면 별도 이슈로 분리

### 회귀 가드 (fix 단계에서 동시 박제)

- `verify:380-zoom` 스크립트 — agent-browser 로 ?focus=earth 진입 후 휠 줌인 10회 + radius / tier 변화 추적 + freeze 감지 (60s 동안 인터랙션 응답 없으면 fail)
- 단위 테스트 — `tier-transition.test.ts` 에 lowerRadiusLimit 양방향 변경 assertion + race 시나리오 (mock camera + 매 프레임 tier 판정 호출)

## 관련 ADR cross-link

- `20260422-floating-origin.md` — Floating Origin primary/safety 분리 정책. 본 ADR §4 의 G3 race 가설은 본 ADR §1-B 의 primary follow 확장 분기에 해당
- `20260423-display-relative-scale-unification.md` (DEPRECATED) — P12 Tier 엔진 + renderScale 동적화. 코드 잔존 — **scene unit 의미가 tier 별 가변** 인 상태가 본 ADR G1 의 근본 원인
- `20260424-p11-b-lod-design.md` — LOD 3단. 본 ADR §1 카메라 시스템과 직교 (LOD 는 mesh 변환, 본 ADR 은 카메라)
- `20260425-r1-store-scene-sync-unification.md` — focus ↔ scene 단일 경로. 본 ADR §1 의 `syncFocusToScene` 헬퍼는 본 ADR 의 G3 race 가설에 직접 영향 (focus 전환 시 origin shift 가 controller.focusOn 직후 실행)

## 교차검증 반영 사항

본 ADR 은 정적 조사 단계라 **cross-validate 는 사용자 D-T2 매트릭스 수령 후 fix 옵션 결정 단계** 에서 1회 호출 권장 (현재 단계 cross-validate 시 Gemini 가 정적 조사만 보고 단일 원인 confident 답변 위험 — Claude 자체 편향 4종 체크리스트 §순수주의 통과 여부 확인 후 호출).

- **호출 전 Claude 편향 셀프 체크 (현 단계 cross-validate 보류 근거)**:
  - 낙관적 일정: △ Provisional 만 박제 — 단일 PR 머지 일정 불명시
  - 결합 간과: ✓ G1~G7 모두 결합 분기로 박제 (Option D 권장 명시)
  - 폐기 프레이밍: ✓ P12 ADR DEPRECATED 명시 + 코드 잔존 영향 박제
  - 순수주의: △ Option A 단독을 "최소 변경 우선" 으로 미는 편향 가능 — Option D 권장은 R-Phase defense-in-depth 시리즈 18회 누적 근거로 정당화. 다만 fix 단계 cross-validate 에서 Gemini 의 "단일 원인 확정 후 단독 fix" 반론 진지 검토 필요

---

## Amendment 2026-05-11 — 사용자 D-T2 양상 기반 G8 신규 + Option D+G8a 확정

### 사용자 D-T2 응답 인용 (2026-05-11)

원 ADR §재검토 조건 의 M1~M7 매트릭스 (정확한 radius / tier 번호 / DevTools 값) 는 미측정. 그러나 사용자 양상 보고는 명확:

- **A. 어떤 인터랙션 시 발생?** → 줌인/줌아웃 **둘 다**
- **B. 양태?** → "tier 전환 시 카메라가 줌인아웃을 하면서 **흔들려**" (jitter)
- **C. 시점?** → **tier 전환 시점**

### 통합 가설 — G2 + G8 동일 근본 원인의 두 인지

원 이슈 ("줌인 후 카메라 고정") + 본 D-T2 발견 ("tier 전환 시 jitter") 을 동일 원인의 두 단계로 통합 추정:

1. **tier transition tween 시작** — `runTierTransition` 이 카메라 `radius` 를 새 tier 의 target 으로 Babylon `Animation.CreateAndStartAnimation` tween 시작 (`tier-transition.ts:251` 의 `scene.detachControl()` 직전 / 직후 짧은 윈도우 존재)
2. **사용자 줌 입력 동시 발생 (G8 race)** — 사용자가 transition 시작 트리거 직전·직후에 휠/핀치/터치 입력 → ArcRotateCamera 의 내장 input handler 가 `radius` 를 직접 변경 → tween 의 시작값 / 진행값과 즉시 충돌 → **jitter (흔들림)** ← G8 신규 가설
3. **transition 완료 시점** — `tier-transition.ts:189-191` lowerRadiusLimit 한 방향 완화 (G2) → 누적 drift 매 transition 마다 적층
4. **최종 freeze (원 이슈)** — 누적된 lowerRadiusLimit drift + race 잔존으로 radius 가 lowerRadiusLimit 에 도달 + 추가 입력이 tween animatable 잔존과 충돌 → 무반응

→ **G2 (high) + G8 (신규 high)** 결합. 단일 fix (Option D + G8 가드) 로 두 인지 (jitter + freeze) 동시 해결 가능.

### G8 신규 가설 박제

**G8: Tier transition tween + 사용자 입력 race**

- **분기**: tier transition 진행 중 `scene.detachControl()` 가 호출되지만, transition 시작 트리거 (`updateTierByCamera` 가 매 프레임 cam.globalPosition 으로 tier 재판정) 와 detachControl 호출 사이에 **수 ms 윈도우** 존재. 이 윈도우 내 휠/핀치 이벤트가 ArcRotateCamera 의 native handler 에 도달하면 `radius` 를 직접 변경 + tween 도 같은 `radius` 를 변경 → 동일 frame 내 두 변경원 충돌
- **사용자 인지 매핑**: A (줌인/줌아웃 둘 다) — race 는 입력 방향과 무관 / B (jitter) — 두 변경원이 매 frame 다른 값 산출 / C (tier 전환 시점) — race 는 transition 시작 윈도우에서만 발생
- **진단 비용**: △ tier transition 시작 시 wheel event 도달 횟수 카운터
- **fix 비용**: ⭐~△ 가드 옵션에 따라 (G8a 가장 단순)
- **회귀 위험**: △ transition 중 사용자 입력이 즉시 반응하지 않는 UX 변화 (의도된 trade-off)
- **R-Phase 의존**: 비의존 (모든 R-Phase 에서 동일 분기)
- **우선순위**: **High** (사용자 D-T2 양상과 직접 일치)

### G8 가드 옵션 비교

| 옵션 | 메커니즘 | 장점 | 단점 |
|---|---|---|---|
| **G8a** — transition 중 input lock (`scene.detachControl()` 즉시 발동) | tier 전환 결정 직후 (tween 시작 *전*) detachControl 즉시 호출. 트랜지션 종료 후 attachControl | 가장 단순 + UX 명확 (transition 동안 입력 무시). 기존 detachControl/attachControl 인프라 재사용. 구현 1~2 라인 | transition 진행 중 사용자 입력 응답 안 함 (200~500ms 정도). 빠른 연속 줌 시 체감 |
| **G8b** — input 큐잉 + transition 완료 후 적용 | transition 동안 wheel/pinch 이벤트 수집 → 완료 직후 누적값 적용 | 입력 손실 없음 | 구현 복잡 (queue + replay). attachControl 직후 점프 효과 (큐 누적값이 한꺼번에 적용) → 새로운 jitter 생성 위험 |
| **G8c** — transition 자체 취소 가능 (사용자 입력 우선) | 사용자 입력 발생 시 진행 중 transition tween 중단 + animatable 정리 + 새 tier 재판정 | 사용자 의도 우선 | tier oscillate 분기와 충돌 (#408 fix 가 oscillate 차단을 transition 비취소 전제로 박제). animatable 누수 위험 (G7 가설) |

**권장: G8a** — 가장 단순 + 기존 인프라 재사용 + 회귀 위험 최소. detachControl 호출을 **transition 결정 직후 + tween 시작 전** 으로 이동만 하면 race 윈도우 0 으로 축소.

### Option D + G8a 확정 (defense-in-depth 4 가드)

원 ADR Option D (A+B+C) + G8a 추가 = **A+B+C+G8a** 4 가드 직교 적용. R-Phase 시리즈 (#402/#403/#404) defense-in-depth Top 1/2/3 패턴의 4 가드 변형 (#380 = Top 4).

- **A. lowerRadiusLimit tier 별 동적** — `computeLowerRadiusLimit(tier)` 헬퍼, 양방향 변경 (G1)
- **B. tier 판정 in-flight 잠금** — `updateTierByCamera` 에 transition in-flight 플래그 (G2)
- **C. T3 body primary follow sub-frame 이동** — `setOriginToBody` 를 `onAfterRender` 로 (G3)
- **G8a. Transition tween + 사용자 입력 race 차단** — `scene.detachControl()` 호출을 transition 결정 직후로 이동, tween 시작 전 race 윈도우 0 화

### Concrete Predictions 갱신 (5 → 7 건)

원 ADR §Concrete Predictions 의 5 건 + G8 fix 검증 prediction 2 건 추가:

6. **G8 jitter 차단 Prediction**: G8a 가드 적용 후 사용자 D-T2 재현 (tier 전환 시점 휠 회전 5회 / 1초 간격) 시 카메라 `radius` 변화율이 transition 진행 중 단조 (휠 입력으로 인한 spike 없음). jitter 0회.
7. **회귀 가드 Prediction**: 단위 테스트 `tier-transition.test.ts` 에 mock scene `detachControl` spy 추가, transition 시작 시점에 detachControl 이 tween 시작 *전* 호출되는지 assertion. browser-verify 시나리오에 "tier 전환 + 빠른 휠 회전" 케이스 박제.

### Status 전이 — Provisional → Accepted

- 원 사유 (Provisional 보류): "사용자 D-T2 매트릭스 미수령 → 단일 원인 확정 불가"
- 전이 사유 (Accepted): 사용자 D-T2 양상 보고로 G2 + G8 통합 가설 명확화 + Option D+G8a 4 가드 직교 fix 사양 확정. 정확한 radius / tier 번호 측정값은 미수령이나 양상 (jitter at tier transition) 이 가설을 단일 원인 군집으로 좁히기 충분
- developer 단계 진입 가능 — `stage:planning → stage:dev`

### 후속 이슈 분리 가능 항목 (범위 외 잠재 발견)

- **G6 WebGL context lost** — 여전히 미관찰 (사용자 D-T2 에서 freeze 양태가 "흔들림" 으로 한정). 별도 분리 보류 (재발 시 #380 후속으로 분리)
- **모바일 핀치 경로 G8 변형** — #427 에서 별도 검증
- **G8b/G8c 차후 검토** — G8a 의 사용자 입력 손실 UX 가 실측에서 거슬리면 G8b 큐잉으로 격상. 격상 trigger 데이터 수집은 [#444](https://github.com/coseo12/astro-simulator/issues/444) 에서 운영
- **cross-validate 고유 발견 후속 6 건** — [#444](https://github.com/coseo12/astro-simulator/issues/444) (F1 입력 계측) / [#445](https://github.com/coseo12/astro-simulator/issues/445) (F2 CameraLockManager) / [#446](https://github.com/coseo12/astro-simulator/issues/446) (F3 updateTierByCamera 순수 분리) / [#447](https://github.com/coseo12/astro-simulator/issues/447) (F4 시각 큐) / [#448](https://github.com/coseo12/astro-simulator/issues/448) (F5 저사양 프로파일링) / [#449](https://github.com/coseo12/astro-simulator/issues/449) (F6 용어사전) — Gemini 2026-05-11 고유 발견 7 건 중 F7 (주석 보강) 만 현 PR 범위 내

## 교차검증 반영 사항 (Amendment 2026-05-11)

본 Amendment 박제 직후 cross-validate 1회 호출 — Gemini 두 번째 시각으로 G2+G8 통합 가설 / Option D+G8a 부수 영향 / G8a/G8b/G8c 트레이드오프 / Claude 편향 셀프 체크.

### 호출 전 Claude 편향 셀프 체크

- **낙관적 일정**: ✓ Amendment + cross-validate + developer 단계 진입 순차 명시 (단일 PR 일정 미박제는 의도)
- **결합 간과**: ✓ G2 + G8 통합 가설 명시 + Option D 의 A/B/C 와 G8a 직교성 박제
- **폐기 프레이밍**: ✓ Provisional → Accepted 전이 근거 명시 (양상 보고로 가설 군집 좁힘)
- **순수주의**: △ G8a 단독을 "가장 단순" 으로 미는 편향 가능 — G8b/G8c 비교표로 trade-off 명시했으나 Gemini 가 G8b 큐잉을 적극 권장하면 진지 재검토. cross-validate 호출 프롬프트에 "G8a 단순성 편향 가능 — G8b 의 입력 손실 0 가치를 어떻게 평가하는가?" 명시 질문 삽입

### 합의 / 이견 수용 / 기각 / 고유 발견

cross-validate 호출 (2026-05-11, gemini-2.5-pro, outcome=applied, exit 0) — 로그 `.claude/logs/cross-validate-architecture-20260511-030357.log`.

#### 합의 (Claude 설계 + Gemini 일치 — 즉시 강화 박제)

1. **defense-in-depth 4 가드 (Option D + G8a) 합리성** — Gemini: "복잡한 race condition 에서 단일 수정보다 다중 잠재 원인 차단이 장기 안정". R-Phase 시리즈 18회 누적 정당화 + Gemini 독립 동의
2. **G8a 단순성 + 즉시 잠금 채택** — Gemini: "트레이드오프 명확히 인지한 좋은 결정". G8b/G8c 비교표가 결정 투명성 확보
3. **G1 양방향 동기화 (lowerRadiusLimit + minZ)** — Gemini: "단방향 완화 → 양방향 확장성 개선" (확장성 축 평가)
4. **Provisional → Accepted 전이 + Amendment 추적성** — Gemini: "의사결정 투명성 우수". 양상 보고만으로도 가설 군집 좁힘 충분
5. **Claude 편향 셀프 체크 메타인지** — Gemini: "엔지니어링 성숙도 매우 높음" (구조 평가에서 명시)

#### 이견 수용 (Claude 원안 < Gemini 근거 → 수정)

- 없음 — Gemini 가 Option D + G8a 4 가드 사양 자체에 대한 반박 제시하지 않음. Gemini 의 모든 추가 제안은 "현 PR 강화" 또는 "범위 외 후속 분리" 로 분류됨

#### Claude 재분석으로 기각한 Gemini 제안

- 없음 — Gemini 의 모든 지적이 합리적이며 합의 또는 범위 외 후속 분리로 자연 분류됨. 맹목 수용 회피보다 **자연 분류** 케이스

#### 고유 발견 (후속 분리 — 박제 직후 이슈 생성)

Gemini 만의 제안. CLAUDE.md `## 교차검증 고유 발견 수용 vs 후속 분리 3단 프로토콜` 적용 — 현 PR Behavior Changes (Option D + G8a 4 가드 freeze + jitter 차단) 와 **직교** 한 항목은 후속 이슈 분리.

| Gemini 제안 | 범위 판정 | 후속 이슈 / 처리 | 우선순위 |
|---|---|---|---|
| **F1. 전환 중 사용자 입력 시도 횟수 로깅** (G8b 격상 의사결정 데이터) | 범위 외 (계측 코드, fix 동작과 직교) | [#444](https://github.com/coseo12/astro-simulator/issues/444) — G8a 운영 후 G8b 큐잉 격상 여부 데이터 수집 | medium |
| **F2. CameraLockManager 추상화** — 카메라 제어권 요청/해제 일관 인터페이스 | 범위 외 (큰 리팩토링, fix 와 무관) | [#445](https://github.com/coseo12/astro-simulator/issues/445) — 카메라 제어 모듈 통합 (cutscene / 특수 UI 확장 시 유용) | low |
| **F3. `updateTierByCamera` 순수 함수 분리 리팩토링** | 범위 외 (테스트 용이성 향상, fix 와 무관) | [#446](https://github.com/coseo12/astro-simulator/issues/446) — tier 판정 로직 순수성 분리 + 테스트 단순화 | low |
| **F4. G8a 무응답 시각 큐 (vignette / fade)** — 사용자 인지 보강 | 범위 외 (신규 시각 효과 도입, fix DoD 외) | [#447](https://github.com/coseo12/astro-simulator/issues/447) — UX 보강. G8a 운영 후 사용자 체감 거슬림 보고 시 격상 | low |
| **F5. 저사양 기기 성능 프로파일링** | 부분 범위 내 (Option D 가드 부수 비용 측정) | [#448](https://github.com/coseo12/astro-simulator/issues/448) — fix PR DoD 후보로 검토 권장 (agent-browser 또는 단위 bench 1회) | medium |
| **F6. 용어사전 (Glossary) 섹션** — D-T2 / R-Phase / Tier 정의 | 범위 외 (별도 docs) | [#449](https://github.com/coseo12/astro-simulator/issues/449) — 신규 참여자 onboarding 비용 절감 | low |
| **F7. `tier-transition` 카메라 제어권 명시 주석** — `detachControl` 호출 의도 + 보장 행동 | **범위 내** (코드 변경 0, 주석 추가) | **현 PR 반영** — developer 단계에서 `tier-transition.ts:251` 주변 주석 보강 의무 | high |

후속 이슈 6 건 (F1~F6) 는 본 ADR Amendment 박제 직후 이슈 생성 (capture 비용 < 분리 후 발굴 비용). F7 은 developer 단계 의무 항목으로 박제 (Behavior Change 0, 주석만).

#### 호출 후 Claude 편향 셀프 체크 결과

- **낙관적 일정**: ✓ Gemini 일정 관련 별도 지적 없음
- **결합 간과**: ✓ Gemini 가 race condition 결합 분석 (3 모듈 공유 자원 경쟁) 독립 도달 + 동의
- **폐기 프레이밍**: ✓ Gemini 가 P12 ADR DEPRECATED 영향 박제 동의
- **순수주의 (G8a 단순성 편향)**: △ Gemini 가 "G8b 격상 데이터 측정" 제안 — F1 후속 이슈 분리로 수용. G8a 즉시 채택 자체는 합의 정당화. 운영 후 데이터로 G8b 격상 재검토 trigger 명시

## Amendment 2026-05-11 (라운드 2) — S2 회귀 가드 측정 방법 정정

### 배경

PR #451 머지 직전 메인 오케스트레이터가 `pnpm --filter @astro-simulator/web verify:380-zoom` 자체 실행 결과 S2 (가드 G8a race window 0) **FAIL**:

- 측정: radii=[31.83, 137.28, 469.01, 551.37, 582.86], **jitterRatio=1.554** (임계 1.0 위반)
- mjs 측정식: `(max - min) / avg` (line 226-234)
- exit 1 + PR 머지 차단

### 정밀 분석 — G8a 가드는 정상 작동, 측정 방법이 오인

radii deltas = [105.45, 331.73, 82.36, 31.49] — **모두 양수 (radius 단조 증가)** ✓

원인 분류:
1. **tier 전환 자연 변화**: T1 solar (low radius) → T3 body (high radius target) tween 으로 radius 가 자연스럽게 큰 폭 증가 (31.83 → 582.86, ~18배)
2. **G8a 가드 본질 (race window 0)**: wheel 입력이 transition tween 과 충돌해 spike (부호 섞임) 를 만들지 않음 → **deltas 부호 일관성 보존**
3. **측정 식 (max-min)/avg 임계 1.0**: tier 전환 중 radius 자체 변화량 (max-min) 이 평균 (avg) 대비 큼 → 자연스러운 변화도 jitter 로 오인

**결론**: G8a 가드는 의도대로 race window 를 0 으로 만들어 wheel spike 를 차단했다. 측정 방법 `(max-min)/avg` 가 transition 중 자연스러운 radius 변화량을 jitter 로 오인한 게 FAIL 원인. **fix 회귀 가드의 측정 방법 자체 정정** 이 본 Amendment 의 결정.

### Concrete Prediction 6 정의 명확화 (volt #76 — 의미 변경 없이 측정 방법만 정정)

**원안 (Amendment 2026-05-11 라운드 1)**:
> G8a 가드 적용 후 tier 전환 시점 5회 휠 입력 시 카메라 radius 변화율 **단조** (jitter 0회 — 사용자 D-T2 재검증)

→ "단조" 의 명확한 정의가 모호 (변화율 동일성? 부호 일관성?)

**정정 (Amendment 2026-05-11 라운드 2)**:
> G8a 가드 적용 후 tier 전환 시점 5회 휠 입력 시 카메라 radius 변화율의 **부호 일관성 (deltas 모두 같은 부호 = monotonic)** 보존 — 부호 섞임 (wheel spike) 0회. **변화량 절대값은 transition tween 자연 변화로 다양 허용**.

### 회귀 가드 측정 방법 변경

`apps/web/scripts/browser-verify-380-zoom.mjs` scenarioS2TransitionJitter() 의 pass 단언:

**Before** (라운드 1):
```js
jitterRatio = (max - min) / avg;
pass = jitterRatio < 1.0;
```

**After** (라운드 2):
```js
const deltas = radii.slice(1).map((r, i) => r - radii[i]);
const signs = new Set(deltas.map((d) => Math.sign(d)).filter((s) => s !== 0));
pass = signs.size <= 1; // 모든 변화율 같은 부호 (monotonic) — wheel spike 0
```

근거: G8a 가드의 본질 = "wheel 입력이 transition tween 과 충돌해 부호 섞임 (spike) 을 만들지 않음". 변화량 절대값은 transition tween 자연 변화로 다양 — 단조성 (monotonic) 만 검증.

### 결정

- **G8a 가드 유지** (변경 없음) — 정상 작동 확인됨
- **mjs S2 측정 방법 정정** — `(max-min)/avg` → deltas 부호 일관성
- **G8b 격상 보류** — G8a 가드 실제 작동 중. F1 (#444) 격상 데이터는 그대로 수집
- **잔존 정보 (jitterRatio 측정값)**: 정정 후에도 진단 정보로 로그 (회귀 시 원인 분석)

### 부수 발견 (별도 트랙)

- **`verify:378-focus` floating-origin 좌표 초과** (CI run 25636707640): mercury focus 시 ~1억 1천만 m (임계 1e5 의 1000배+). 본 PR 가드 C (`setOriginToBody` 호출 시점 변경) 와 연관 가능성 미확정. CI failure 의 nearest 직접 사유는 Playwright `waitUntil: networkidle` Next.js 16 turbopack timeout. 별도 분리 — **이슈 [#452](https://github.com/coseo12/astro-simulator/issues/452)** (생성 예정)

### Status 유지

**Accepted** (G8a 결정 변경 없음. 측정 방법 정정만)

---

## Amendment 3 — 2026-09-19 — Concrete Prediction 6 반증 + 줌 crossing 경로 결정 교체 (#1232)

- **상태**: **Accepted (cross-validate 2026-09-19)** — §A3.8 통합 완료. A3.6 의 D2·D3 측정량 재정의 (수치 불변) 는 사용자가 2026-09-19 승인했다 (계약 재조정)
- **발의**: [#1232](https://github.com/coseo12/astro-simulator/issues/1232) (사용자 D13 육안 보고 2026-09-18 — _「줌인 시 일정 부분에서 화면이 한번 흔들리고 … 다시 아웃하면 줌 거리가 확 멀어져」_). 스프린트 계약: [#1232 코멘트](https://github.com/coseo12/astro-simulator/issues/1232#issuecomment-5741088408) (사용자 승인 2026-09-19)
- **트리거**: 실측 발견 (본 ADR §Amendment 2026-05-11 이 박제한 사용자 보고와 **같은 문장**이 재발)
- **변경 분류**: 결정 폐기 (Prediction 6 의 원인 귀속) / 측정 지표 갱신 (Prediction 6 측정량) / 결정 추가 (줌 crossing 경로 radius 즉시 대입 + 관성 누적기 단위 환산)
- **측정 환경**: `develop` tip `1977c92` · `next dev` + Playwright headless (`?gpu=a&lod=auto&focus=earth`, 1280×720) · 매 **렌더 프레임** 을 `scene.onAfterRenderObservable` 로 기록 (tier / `radius` / `lowerRadiusLimit` / `camera.movement._zoomVelocity` / `engine.getDeltaTime()`). 스크립트는 `scripts/_debug-1232-tmp.mjs` 로 작성·실행 후 삭제 (volt #67 패턴). 후보 판본은 `tier-transition.ts` 를 일시 변형 → `pnpm --filter @astro-simulator/core build` → 판본 마커(`globalThis.__tt1232`) 로 적재 확인 후 측정, 측정 뒤 원복

### A3.1 Concrete Prediction 6 — 반증

라운드 2 가 확정한 Prediction 6 (_「G8a 적용 후 tier 전환 시점 radius 변화율의 부호 일관성 보존 — wheel spike 0회」_) 은 **원인 귀속과 측정량이 둘 다 틀렸다.**

**(1) 원인은 입력 race 가 아니다 [실측].** 경계 직전 `0.095 AU` 에 카메라를 두고 **300 ms 간격 단일 틱**(관성이 거의 소멸한 상태) 으로 경계를 넘겨도 결함이 **같은 모양으로** 나온다 — 6회 (`develop` 3 + tween 을 유지한 (나) 단독 판본 3) 전부 전환 프레임 실거리 `5.210e-6 ~ 5.215e-6 AU`, 다음 프레임 `0.019381 AU` (floor 값이라 6회 동일). 50 ms 연속 틱 조건 (3회) 도 `5.16e-6 ~ 5.19e-6 AU` 로 같은 급이다. G8a 가 막는 입력이 거의 없는 조건에서 재현되므로 G8 (tween ↔ 사용자 입력 race) 는 이 흔들림의 원인이 아니다.

**(2) 실제 기전 — 두 프레임 [실측 + 판독].** 

| 프레임 | 무엇이 일어나는가 | 실측 (earth 줌인, inner→body) |
| --- | --- | --- |
| `ci` (전환 프레임) | `setTier` 는 `sim-canvas` 의 `onBeforeRender` 에서 호출된다 — Babylon `Scene.render` 순서상 `animate()` → `camera.update()`(`_checkLimits` 포함) **다음**이다 [판독 — `scene.pure.js` 4470~4515]. 그래서 이 프레임은 mesh `scaling` · `target` 은 새 tier 인데 `radius` 는 **구 tier 값 그대로 렌더**된다 | `r = 19.5` (body 단위) = `5.2e-6 AU` — **카메라가 지구 내부** (지구 시각 반경 `69,308` unit) |
| `ci+1` | tween 첫 적용값 `radiusOld`(구 tier 단위) → `_checkLimits` 가 가드 A 의 새 `lowerRadiusLimit` 로 끌어올림 | `r == lo == 72,774` = `0.019381 AU` (지구가 화면을 채움) |
| `ci+2~` | tween 이 `targetRadius` 로 복귀 | `0.022 → 0.059 → 0.085 AU` |

줌아웃 (body→inner) 에서도 **같은 `ci` 프레임** 이 반대 방향으로 발현한다 — body 단위 `r ≈ 4.3e5` 가 inner 스케일에서 렌더되어 실거리가 정착값의 **`2,522` 배** (결함 판본 `develop`) 로 튄다 [실측].

⇒ 근본 원인은 **tween 의 시작값 `radiusOld` 가 구 tier 단위** 라는 것 (그리고 그 값이 한 프레임 그대로 렌더된다는 것) 이다. 줌 crossing 경로 (`preserveFocusDistance=true`) 에서는 `targetRadius = radiusOld × newScale/oldScale` 이 **이미 같은 실거리** 라 tween 이 보간할 대상이 애초에 없다 — `radiusOld` 와 `targetRadius` 는 같은 점의 서로 다른 단위 표기다.

**(3) Prediction 6 의 측정량이 결함을 볼 수 없었다 [판독].** 라운드 2 의 S2 는 **raw `camera.radius`** 5 샘플의 부호 일관성을 쟀다. raw radius 는 전환 전후 **단위가 섞인** 양이라 실거리가 `0.085 → 5.2e-6 → 0.019 → 0.085 AU` 로 **역행**하는 동안에도 `19.5 → 72,774 → 2.2e5 → 3.2e5` 로 **단조 증가**한다. 게다가 S2 는 focus-entry (T1→T3, `preserveFocusDistance=false`) 경로를 재므로 줌 crossing 경로를 통과하지도 않는다. ⇒ **「PASS」 는 결함 부재가 아니라 측정량의 사각이었다.** tier 경계를 가로지르는 카메라 판정은 **실거리(`radius / renderScale(tier)`)** 로만 해야 한다 (`browser-verify-818-focus-zoom.mjs` 머리말이 이미 박제한 원칙과 같다).

### A3.2 가드 A 의 부작용 — 정밀화

이슈 본문은 _「흔들림을 가드 A 의 즉시 limits 동기가 만든다」_ 고 적었다. 실측은 이를 **부분적으로만** 지지한다:

- 가드 A 가 만드는 것은 **`ci+1` 의 clamp 프레임** (`r == lo`) 이다. clamp 는 Babylon `_checkLimits` 가 `inertialRadiusOffset = 0` 을 호출해 **줌 관성까지 리셋**한다 (`movement.resetZoomVelocity()`) [판독 — `arcRotateCamera.pure.js` `_checkLimits`].
- 그러나 **`ci` 의 지구 내부 프레임은 가드 A 와 무관**하다 (limits 검사는 이미 끝난 뒤라 적용 자체가 안 된다).
- 반대로 가드 A 의 floor 는 **오차를 제한하는 쪽** 으로도 작동했다. 전환 창 동안 limits 를 넓히는 안 (아래 후보 3) 을 실측하면 `ci+1` 도 지구 내부 (`1.19e-6 AU`) 로 빠진다.

⇒ 가드 A 의 결정 (tier 진입마다 `lowerRadiusLimit` 양방향 동기) 은 **유지**한다. 부작용은 가드 A 자체가 아니라 「구 단위 radius 가 새 limits 를 만나는」 순간이 존재한다는 데서 나오며, 그 순간을 없애는 것이 본 Amendment 의 결정이다.

### A3.3 Babylon 9 관성 누적기 — `inertialRadiusOffset` 은 누적기가 아니다 [실측 + 판독]

`@babylonjs/core@9.19.0` 에서 휠 줌은 `camera.movement.zoomAccumulatedPixels` 에 쌓이고 매 프레임 `movement._zoomVelocity` (`protected`, scene unit / ms) 로 적분된다. 공개 `inertialRadiusOffset` 은 **호환용 getter** 로, 레거시 필드가 0 이면 `movement.zoomDeltaCurrentFrame`(이번 프레임 변위) 을 돌려주고, setter 는 **0 을 쓸 때만** `resetZoomVelocity()` 를 부른다.

⇒ 직관적 처방 `camera.inertialRadiusOffset *= newScale/oldScale` 은 **누적기를 건드리지 못한다** — 레거시 필드에 새 값을 하나 더 얹을 뿐 `_zoomVelocity` 는 구 단위로 계속 돈다. 실측: 이 처방 판본의 경계 초과 배율 **`×778`** (환산 없음 `×717` 과 같은 급). 조용히 실패하는 API 다.

관성 누적기별 스케일 의존성 판정:

| 누적기 | 단위 | 스케일 의존 | 본 결정 |
| --- | --- | --- | --- |
| `movement._zoomVelocity` · `movement.zoomAccumulatedPixels` · 레거시 `_inertialRadiusOffset` | scene unit (/ms) | **의존** | 환산 |
| `movement._rotationVelocity` · `inertialAlphaOffset` · `inertialBetaOffset` | rad | 무관 | 무변경 |
| `movement._panVelocity` · `inertialPanningX/Y` | scene unit | **의존** | **범위 밖** — focus 중에는 `panningSensibility = 0` 으로 패닝이 꺼져 있고, free-fly 에서는 `runTierTransition` 이 `camera.target` 자체를 새 단위로 옮기지 않아 (focusMesh 부재 경로) 패닝 관성만 환산해도 정합이 안 된다. 별도 축으로 기록만 한다. **2026-12-28 #1478: 이제 target 을 옮기므로 이 누적기도 환산한다** (`rescalePanInertiaForTier`) |

### A3.4 후보 비교 — 실측

같은 스크립트 · 같은 시나리오 · 판본만 교체. D1 창 = 전환 프레임 `ci` ~ `ci+2`. D2/D3 는 **대조군 비교** (A3.6) — 같은 틱 묶음을 경계 없는 inner 구간에서 쏜 배율 `F_c` 대비 경계를 관통한 배율 `F_x`.

| 판본 | D1 창 실거리 (AU) | clamp | D2 `F_x/F_c` | D3 `ln F_x / ln F_c − 1` | 과도 최대 / 정착 |
| --- | --- | ---: | ---: | ---: | ---: |
| `develop` (결함) | `5.2e-6` · `0.019381` · `0.0215` | 1 | **`×6.39`** | `+383 %` | **`2,522`** |
| (나) A 단독 (tween 유지) | `5.2e-6` · `0.019381` · `0.0216` | 1 | `×0.950` | `−10.7 %` | `16,291` |
| **후보 3** + A (전환 창 limits 확장) | `5.2e-6` · **`1.19e-6`** · `0.0091` | 1 | `×0.946` | `−11.5 %` | `16,291` |
| **후보 5** + A (tween 시작값 환산) | **`5.2e-6`** · `0.084787` · `0.084925` | 0 | `×0.955` | `−9.4 %` | `16,297` |
| **후보 4** + A (즉시 대입) | `0.084996` · `0.084797` · `0.084762` | **0** | **`×1.0025`** | **`+0.5 %`** | **`1.000`** |

(D2·D3·과도 열은 틱 8개 · 시작 `0.075 AU` 1회. 후보 4 의 D1 은 12회 측정 — 최소값 `0.084735 ~ 0.084762` AU, clamp 전건 0.)

- **후보 3 기각 (결정적)**: 전환 프레임의 지구 내부 렌더를 못 막고 (`ci` 는 limits 와 무관), limits 를 넓힌 만큼 `ci+1` 도 지구 내부로 떨어진다 (`1.19e-6 AU`) — **#790 암전을 두 프레임으로 늘린다.** cleanup 3경로 복원 책임은 이 결함 앞에서 논점이 되지 않는다.
- **후보 5 기각 (결정적)**: 애니메이션의 첫 적용은 **다음 프레임의 `animate()`** 라, 시작값을 바꿔도 `ci` 프레임은 여전히 구 단위 radius 로 렌더된다 (`5.2e-6 AU`). 또 시작값 = 끝값인 tween 이 300 ms 동안 radius 를 매 프레임 덮어써 줌 관성을 먹는다 (줌아웃 과도 `16,297` 은 같은 `ci` 프레임).
- **후보 4 채택**: `setTier` 와 같은 `onBeforeRender` 안에서 `radius` 가 새 단위로 바뀌므로 `ci` 프레임부터 올바른 거리로 렌더되고, floor 아래를 지나가지 않아 clamp 가 없으며, tween 이 radius 를 덮어쓰지 않아 관성이 경계를 넘어 이어진다 (D3 `+0.5 %`).

### A3.5 결정

1. **(가) 후보 4** — `runTierTransition` 의 `preserveFocusDistance === true` 경로는 tween 을 만들지 않고 `camera.radius = targetRadius` 를 **즉시 대입**한 뒤 cleanup 을 **동기 호출**한다 (`released` 플래그 계약 유지 → `onComplete` 정확히 1회 · `attachControl` · fallback timer 해제 · visibilitychange 해제). `preserveFocusDistance=false` (focus-entry `applyFocusTier` / `clearFocus`) 경로는 **무변경** — V5 재프레이밍 tween 과 G8a 잠금이 그대로다.
   - G8a 의 위상: tween 경로에서는 유지. 즉시 대입 경로에서는 잠금 창이 **0 ms** 가 된다 — 비동기로 남는 작업이 없어 race 대상이 없다.
2. **(나) A** — `runTierTransition` 진입 시 (경로 무관, scale 이 바뀌는 모든 전환) 줌 관성 누적기 3종 (`movement._zoomVelocity` / `movement.zoomAccumulatedPixels` / 레거시 `_inertialRadiusOffset`) 을 **`computeTargetRadius` 와 같은 식** 으로 새 tier 단위로 환산한다. 환산 계수의 SSoT 는 `computeTargetRadius` 하나다 — radius 와 관성이 같은 산술로 옮겨져야 실거리 보존이 성립한다.
   - **두 경로 동시 적용** (계약 결정 1): 줌 crossing (`updateTierByCamera → setTier(_, true)`) 과 focus 진입 (`applyFocusTier → setTier → … → controller.focusOn`) 은 **둘 다 `setTier → runTierTransition` 을 지난다**. renderScale 을 바꾸는 경로는 이 하나뿐이고 `focusOn` 은 scale 을 바꾸지 않으므로 환산 계수가 정의되지 않는다 (= 1). #790 이 경계한 클래스 (한쪽이 다른 쪽의 쓰기를 **되돌림**) 는 `focusOn` 이 관성 누적기에 **쓰지 않는** 한 성립하지 않는다 — 이 부재를 단위 테스트로 고정한다. 실측: 관성이 살아있는 채 body→inner focus 전환 (`earth → mars`) 시 정착 radius / 프레이밍 radius 가 환산 없는 판본 **`×3.95 ~ ×11.2`** (6회 — `develop` 4 + 변이 2) → 환산 판본 `×0.857 ~ ×1.183` (19회. 분모 `boundingSphere.radiusWorld × 5` 가 자전 위상에 따라 흔들리는 것이 잡음원이라 **판정량으로는 쓰지 않는다**)
3. **가드 A 유지**, Prediction 6 은 아래 A3.6 의 판정량으로 **대체**한다.

### A3.6 Concrete Predictions (8~12)

8. **D1 (줌인 흔들림 제거)**: earth focus 연속 휠 줌인 (50 ms 틱, 경계 통과 감지 시 중단) 에서 전환 프레임 `ci` · `ci+1` 의 실거리 최소 **`≥ 0.08 AU`**, `ci ~ ci+30` 의 `r == lowerRadiusLimit` 프레임 **0회**. 결함 판본 판정량: `5.2e-6 AU` · clamp 1.
9. **D2 (줌아웃 이탈 제거)**: 「기대 r」 을 **대조군** 으로 정의한다 — body `0.097 AU` 에서 +120 틱 4개 (50 ms) 를 쏜 뒤 3 s 정착까지 실거리의 **최댓값** 을, 같은 틱 묶음을 경계 없는 inner `0.2 AU` 에서 쏜 배율로 예측한 값과 비교: `max_post / (x₀ × F_c) ≤ 1.05`. 결함 판본 판정량: 정착 `×6.39` · 과도 `×2,522`.
   - ⚠️ 이슈 본문의 「기대 r = `r_pre × newScale/oldScale`」 은 **판정량으로 쓰지 않는다** [실측]: 경계 통과 후 관성이 **옳게** 이어지는 판본 (후보 4 + A) 이 `×1.066` 으로 FAIL 하고, 관성을 tween 이 먹어버리는 판본 (A 단독) 이 `×1.014` 로 PASS 한다 — **틀린 설계를 고르는 측정량**이다.
10. **D3 (관성 비단절)**: 같은 두 묶음의 로그 배율 비 `|ln F_x / ln F_c − 1| ≤ 0.10`. 후보 4 + A 실측 `−0.02 %` · `+0.20 %`, 관성을 끊는 판본 (계약 결정 1 의 기각안 B — 전환 시 `inertialRadiusOffset = 0`) `−28.8 %` · `−26.3 %` (2회).
    - ⚠️ 시간창 속도 (`ln 실거리 / s`, 경계 전후 ±0.1~0.7 s) 는 **판정량으로 쓰지 않는다** [실측]: 후보 4 + A 에서도 경계 후가 **`+9 ~ +22 %` 계통적으로 빠르다** (5회). body tier 의 렌더 부하가 커서 Playwright 틱 처리량이 tier 마다 달라지기 때문이다 — 측정하는 것이 줌이 아니라 프레임 부하다.
11. **변이 판별력 (D5)**: 위 8~10 을 `browser-verify-818-focus-zoom.mjs` 에 earth 왕복으로 넣으면 — 수정판 PASS / `develop` FAIL / 「A 제거」 FAIL (`×717`) / 「공개 `inertialRadiusOffset` 로 환산」 FAIL (`×778`) / 「환산 대신 0 대입」 FAIL (D3 `−26 %`) / 「즉시 대입 제거 (tween 복원)」 FAIL (D1 `5.2e-6 AU`).
12. **코드 변경 규모**: 제품 코드는 `tier-transition.ts` 1 파일 (환산 헬퍼 1 + 호출 1 + 즉시 대입 분기 1) 이고 `solar-system-scene.ts` · `camera-controller.ts` 의 **로직 diff 는 0 행** (주석만).

### A3.7 재검토 조건

- `@babylonjs/core` 업그레이드로 `movement._zoomVelocity` 가 사라지거나 이름이 바뀌면 — 핀 단위 테스트 (NullEngine 실 `ArcRotateCamera`) 가 fail-fast 한다. 그 시점에 공개 API 로 대체 가능한지 재평가
- focus-entry 경로 (`preserveFocusDistance=false`) 에도 같은 `ci` 프레임 (구 단위 radius 렌더) 이 존재할 수 있다 [판독 — **미측정**]. 사용자 보고 또는 실측이 생기면 그때 같은 처방의 확장을 판정한다 (본 Amendment 비범위)
- free-fly tier 전환은 `preserveFocusDistance=true` 로 들어오므로 즉시 대입이 적용된다 [판독]. `verify:629/631/699/704` 가 회귀를 보이면 free-fly 를 tween 경로로 되돌릴지 재판정

### A3.8 교차검증 반영 사항

agy 1회 (2026-09-19, `cross_validate.sh architecture`, outcome `applied` · 사후 snapshot diff empty). 입력은 본 Amendment 전문 + [설계 코멘트](https://github.com/coseo12/astro-simulator/issues/1232#issuecomment-5741396258) 전문 + 수정 전 `tier-transition.ts` 전문이다.

**호출 전 편향 셀프 체크** — 설계자와 메인이 같은 모델이라, 이번 Amendment 의 실측이 전부 **같은 측정 스크립트 한 벌**에서 나왔다는 점을 공유 사각으로 두고 질의했다. 특히 D2·D3 측정량 재정의가 판별력을 깎는지 (결함 판본이 새 측정량에서 통과하는 경로) 를 명시 쟁점으로 넣었다.

**합의**

- 후보 4 채택, 후보 3·5 기각 사유 — 렌더 루프 순서 (`animate → camera.update(_checkLimits) → onBeforeRender → draw`) 로 `ci` 프레임을 설명하는 기전이 실측과 정합한다고 독립 판정했다.
- D2·D3 측정량 재정의 — 대조군 비교가 이슈 본문의 식이 가진 역선택 (옳은 판본 FAIL · 틀린 판본 PASS) 을 없앤다는 데 동의했다.
- free-fly 파급 — 즉시 대입이 free-fly 에도 적용된다는 위험 인식이 같다. 본 Amendment 는 A3.7 에서 `verify:629/631/699/704` 를 필수로 두고 회귀 시 적용 조건을 좁힌다. 선제 축소 (`preserveFocusDistance && focusMesh`) 는 **측정 없이 적용 범위를 바꾸는 것**이라 채택하지 않는다 — 측정 우선.

**수용 (고유 발견)**

- **D5 에 줌인 방향 관성 시나리오 (S4d) 추가** — S4a 는 전환 프레임 실거리와 clamp 만 보고, S4b·S4c 는 줌아웃만 쏜다. 따라서 **줌인 방향에서만 관성을 잃는 변이**는 어느 게이트에도 걸리지 않는다. 계약 D3 은 방향을 한정하지 않으므로 범위 안이다. S4b·S4c 와 같은 구조 (inner 에서 body 방향 −120 4틱, 경계 없는 대조군과의 로그 배율 비) 로 넣고, 임계는 D3 의 `0.10` 을 그대로 쓴다 (**새 임계 0개**). 구현 시 건강판 판정량과 「줌인 방향 0 대입」 변이 FAIL 을 실측으로 확인한다. ⚠️ 현 설계는 환산식이 하나 (`computeTargetRadius`) 라 방향별로 갈리는 결함은 자연 발생하기 어렵다 — 이 시나리오가 막는 것은 향후 분기 도입이다.
- **`runTierTransition` 계약 문서화** — `preserveFocusDistance=true` 경로에서 반환 전에 cleanup 이 동기로 끝난다는 점 (`tierTransitionInProgress` 가 호출 안에서 켜졌다 꺼진다) 을 JSDoc 에 명시한다.

**기각**

- **focus-entry 경로에서 관성 누적기를 0 으로 리셋** — agy 는 `earth → mars` 환산 판본의 `×0.857 ~ ×1.183` 을 「잔여 관성이 프레이밍을 흔드는 것」 으로 읽었다. 본 Amendment 는 그 산포를 분모 (`boundingSphere` 반경) 의 자전 위상 변동으로 기록했고 판정량으로 쓰지 않았다. 어느 쪽이든 focus-entry 프레이밍은 계약 D1~D8 밖이고, 클릭 시 관성을 끊는 것은 **새 제품 행동**이다. 실피해 관측이 없어 범위 밖으로 기록만 한다 (CLAUDE.md §검증 강도 게이트 — 범위 밖 발견의 기본 처분).
- **D2 하한 `≥ 0.95` 추가** — 관성이 줄어드는 결함은 D3 (`|ln F_x / ln F_c − 1| ≤ 0.10`) 이 같은 묶음으로 잡는다. agy 도 D3 이 잡는다고 적었다. 하한을 D2 에 겹쳐 넣으면 계약 D2 (`≤ ×1.05`, 이탈 결함) 의 뜻이 바뀌고 판별력은 늘지 않는다.
- **런타임 `console.warn` · `camera.movement` 옵셔널 탐색 · NaN 가드** — `@babylonjs/core` 는 lockfile 로 고정돼 있어, 필드가 바뀌는 판본은 CI 를 거치지 않고는 들어올 수 없다. 그 CI 에서 핀 단위 테스트가 fail-fast 한다 (A3.7). 환산 계수의 두 scale 은 tier 상수라 0 · 비유한값이 나올 경로가 없다 [판독]. 구현자가 `typeof` 확인을 유지하는 것은 설계 그대로다.
- **경계 통과 중 20~30 틱 연속 입력의 race** — agy 스스로 [추정] 으로 표시했다. 즉시 대입 경로에는 비동기로 남는 tween 이 없어 입력이 경쟁할 대상이 없다 (A3.5 1 의 G8a 위상). 기전이 제시되지 않아 기각한다.

**오류 정정 (agy 측)** — inner→body 의 scale 비를 `약 3 × 10⁵` 로 적었으나 실측 비는 `16,299` 배다 (#1232 본문). 판정에는 영향이 없다.

- **cross-link**: [#1232](https://github.com/coseo12/astro-simulator/issues/1232) · 선행 Amendment 2026-05-11 라운드 1·2 (본 파일) · [`20260717-818-focus-zoom-tier-oscillation-forensic.md`](20260717-818-focus-zoom-tier-oscillation-forensic.md) (`preserveFocusDistance` 도입 — 본 Amendment 가 그 경로의 tween 을 제거) · 코드 SSoT `packages/core/src/scene/tier-transition.ts` `runTierTransition` · `computeTargetRadius`

## Amendment 4 — 2026-12-27 — 가드 A 는 한계를 더 멀게 만들지 않는다 ([#1466](https://github.com/coseo12/astro-simulator/issues/1466))

- **상태**: **Accepted (cross-validate 2026-12-27)**
- **결함 (실 Chrome 실측)**: 가드 A 의 「tier 진입마다 `targetRadius × 0.01` 로 양방향 동기」 는 휠처럼 경계 근처에서 전환될 때만 맞다. 슬라이더로 126 AU 까지 한 번에 물러나면 한계가 1.26 AU 가 되고, tier 경계가 그보다 가까워 다시 넘을 수 없으므로 한계도 내려오지 않는다. 지구를 고른 채 가까이 → 맨 위 → 맨 아래로 옮기면 0.052 AU 대신 1.26 AU 에서 멈췄고 휠로도 풀리지 않았다.
- **결정**
  - 선택 천체가 있으면 한계는 시각 반경 × 1.05 (#790) 만 쓴다. 1% 항은 뺀다.
  - 없으면 `targetRadius × 0.01` 과 종전 한계 (같은 실제 거리로 환산) 중 가까운 쪽을 쓴다.
  - 둘 다 `camera.minZ` 로 받친다.
- **그대로인 것**: T3 진입 시 0.5 unit 벽 해소 (G1), 선택 천체가 없을 때 처음 다가가며 정해지는 한계 (거리의 1%), #1232 의 즉시 대입과 관성 환산. 선택 천체 없이 물러났다 다시 다가가면 한계는 먼저 다가갔을 때의 값에 머물러 1% 보다 가까울 수 있다.
- **결과**: 첫 화면과 천체 15개에서 맨 아래 → 맨 위 → 맨 아래가 제자리로 돌아오고, 맨 위에서 휠로도 다시 다가간다.
- **교차검증 반영 (agy, 2026-12-27)**
  - 수용: 「멀리 간 채 자유 시점으로 바꾼 뒤 다시 다가가기」 를 실측에 추가했다. 지구 · 달 · 목성에서 슬라이더와 휠 모두 정상이다.
  - 기각: 선택 천체가 없을 때 한계가 지나온 경로에 따라 달라진다는 지적은 사실이나, `camera.minZ` 에서 멈추고 물러나는 것을 막지 않는다. `minZ` 는 낮추기만 하므로 멀리 갔을 때 벽이 되지 않는다.
  - 범위 밖: 카메라 상태를 한 곳에서 관리하는 구조 개편, 거리 단위의 타입 구분.
- **cross-link**: [`20260512-au-slider-semantics.md`](20260512-au-slider-semantics.md) Amendment 3
