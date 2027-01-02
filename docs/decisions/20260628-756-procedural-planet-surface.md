# ADR 20260628-756 — 절차적 행성 표면 셰이더 (1차: 인프라 + 대표 4개)

- **상태**: Accepted (cross-validate 2026-06-28) — **Amendment 1 (#773/#775): Accepted (cross-validate 2026-06-30)** — **Amendment 2 (#782): Accepted (cross-validate 2026-07-01)** — **Amendment 3 (#783): Accepted (cross-validate 2026-07-04)** — **Amendment 4 (#1119): Accepted (cross-validate agy 2026-08-17 — §A4.8 4축 통합 완료)** — **Amendment 5 (#1130): Accepted (2026-08-18 — 자전 기준면 정정)** — **Amendment 6 (#1157): Accepted (2026-08-27 — 마스크 LOD 반경 회전 불변화. ⚠️ 본 항목은 #1197 에서 backfill 됐다 — Amendment 6 머지 시 상태 라인 갱신이 누락된 선재 drift)** — **Amendment 7 (#1197): Accepted (cross-validate agy 2026-09-05 — §A7.8 4축 통합 완료)** — **Amendment 8 (#1202): Accepted (cross-validate agy 2026-09-07 — §A8.12 4축 통합 완료)** — **Amendment 9 (#1205): Accepted (cross-validate 2026-09-07 — 선행 ADR [20260907-1205](20260907-1205-frame-phase-vs-time-phase.md) §교차검증 반영 사항 4축 통합과 함께 전이)** — **Amendment 10 (#1215): Accepted (cross-validate agy 2026-09-11 — §A10.16 4축 통합 완료)** — **Amendment 11 (#1226): Accepted (cross-validate agy 2026-09-13 — §A11.16 반영 완료) · 개정 1 (§A11.17.9 `V2` 술어 재정의 · §A11.18 MN-5b 예측 반증): Accepted (cross-validate agy 2026-09-18 — §A11.19 4축 반영 완료)** — **Amendment 12 (#1274): Accepted (cross-validate 2026-10-02 — §A12.18 4축 반영 완료) · 개정 1 (§A12.19 PR2 착수 보정 — 하네스 「미등록 선언」 전제 · D6 (i) 양성 대조 분리): Accepted (cross-validate 2026-10-03 — §A12.19.11 4축 반영 완료)** — **Amendment 13 (#1362): Accepted (claude-only analysis 2026-10-18 — cross-validate 응답 없음 #1363, §A13.6)**
- **날짜**: 2026-06-28 (Amendment 1: 2026-06-30, Amendment 2: 2026-07-01, Amendment 3: 2026-07-04, Amendment 4: 2026-08-17)
- **이슈**: [#756](https://github.com/coseo12/astro-simulator/issues/756) / Amendment 1: [#773](https://github.com/coseo12/astro-simulator/issues/773) (광원 일관성 회귀, high) + [#775](https://github.com/coseo12/astro-simulator/issues/775) (지구 대륙 mix, low) / Amendment 2: [#782](https://github.com/coseo12/astro-simulator/issues/782) (self-rotation 자전 + 광원 world normal 옵션 e 전환, medium) / Amendment 3: [#783](https://github.com/coseo12/astro-simulator/issues/783) (지구 디테일 — 극관 + biome 위도 색 변화, medium) / Amendment 4: [#1119](https://github.com/coseo12/astro-simulator/issues/1119) (지구 대륙 윤곽 실제화 — 「에셋 0」 조건부 예외, high)
- **관련**: [#738 절차적 별 배경](20260624-738-procedural-starfield.md) (트랙 A 선행), [`docs/architecture/principles.md` §1 Visual Fidelity](../architecture/principles.md)
- **용어**: [Tier](../glossary.md#tier-t1--t2--t3), [R-Phase](../glossary.md#r-phase-roadmap-v3-phase), [LOD](../glossary.md) (high/mid/low variant)

---

## 배경

현재 모든 천체는 단색 `StandardMaterial.diffuseColor` (`solar-system-scene.ts` `createBodyMesh`/`createBodyMeshMid`/`createBodyBillboard`) 로 렌더된다. 표면 디테일이 0이라 행성이 "공" 처럼 밋밋하다. 방향성 기획 트랙 A (몰입 강화) 의 잔여 항목으로, 별 배경 (#738) 에 이어 행성 표면에 절차적 디테일을 부여해 몰입을 강화한다.

핵심 제약 (이슈 계약):

- **에셋 0** — 외부 텍스처 이미지 도입은 에셋 파이프라인 신설 + 번들 증가 + WebGPU 호환 리스크를 동반한다. 이 코드베이스는 `ring-shader.ts` / `starfield.ts` 모두 절차적 `ShaderMaterial` 로 확립돼 있어, 절차적 셰이더가 구조 정합 + 에셋 0.
  > ⏩ **전방 포인터 (2026-08-17, #1119)**: 본 제약은 **본 문서 하단 §Amendment 4 (2026-08-17, #1119) 에서 조건부 예외가 열렸다** — 저해상도 육지 마스크 **1장**에 한한다. 위 문장은 **소급 수정하지 않으며** (당시 결정의 원문), 현행 정본은 Amendment 4 다. 색·고도·구름·야간불빛 텍스처는 **여전히 비목표**.
- **데이터 SSoT 보존** — 물리 반경/색상 (`solar-system.json`) 불변. 표면 디테일은 rendering 시점 변조만 (Visual Fidelity 원칙).
- **Incremental Body-by-Body / R-Phase 철학** — 1차는 인프라 + 대표 4개 (rocky=지구 / desert=화성 / gas-bands=목성 / cratered=달) 로 좁힌다. 나머지 23개는 단색 유지, 이후 점진 확장.

기존 셰이더 인프라가 본 결정의 직접 선례를 제공한다:

- `ring-shader.ts` — `ShaderMaterial` + GLSL + `Effect.ShadersStore` 1회 등록 + log-depth `gl_FragDepth` 정합 + GLSL↔JS 미러 함수로 단위 테스트 (`computeArcFactor`) + uniform 패킹 헬퍼 + fallback 경로.
- `starfield.ts` — sin-free hash / value noise / fbm 절차 생성 + 미학 상수 SSoT (re-export) + GLSL 미러 (`starColorMirror`) + 디자인 루브릭 anti-pattern (보라/마젠타 금지) 가드.

---

## 후보 비교

### 결정 1 — 셰이더 모듈 구조

| 축            | A. 신규 `procedural-planet-shader.ts` (ring/starfield 답습) | B. `ring-shader.ts` 에 표면 셰이더 합류        | C. body 별 인라인 GLSL (`solar-system-scene.ts` 내) |
| ------------- | ----------------------------------------------------------- | ---------------------------------------------- | --------------------------------------------------- |
| 구조 정합     | ✓ ring/starfield 와 동형 (1 모듈 = 1 셰이더군)              | ✗ ring 과 표면은 책임 다름 (annulus vs sphere) | ✗ scene 파일 비대 (이미 2100+ 줄)                   |
| 단위 테스트   | ✓ GLSL 미러 함수 export 가능                                | △ ring 테스트와 혼재                           | ✗ scene 통합 테스트만                               |
| WebGPU parity | ✓ GLSL→WGSL 자동 변환 (ring/starfield 실증)                 | ✓ 동일                                         | ✓ 동일                                              |
| 격리성        | ✓ `?surface=off` 시 모듈 통째 미사용                        | ✗ ring 과 결합                                 | ✗                                                   |

→ **A 채택**. 신규 `packages/core/src/scene/procedural-planet-shader.ts`. ring-shader 의 모듈 구조 (ShaderMaterial 팩토리 + GLSL 미러 + 상수 SSoT re-export) 를 답습.

**high/mid LOD 공유 머티리얼**: high (segments=32) / mid (segments=12) 는 **동일 ShaderMaterial 팩토리** 를 쓴다 (segments 만 다름). 절차 디테일은 fragment 단계라 vertex 밀도와 무관하므로, mid 에서도 동일 표면이 보인다 (LOD 전환 시 사용자가 표면 변화를 인지하지 않음 — `createBodyMeshMid` 의 "동일 식 비율 보존" 계약 정합). low (billboard) 는 적용 제외 (결정 3).

### 결정 2 — 표면 타입 4종 분기의 데이터 소스

| 축                      | A. `colorHint` 확장 (`colorHint.surfaceType`)    | B. 신규 데이터 필드 (`CelestialBody.surfaceType`)                                  | C. 코드 상수 테이블 (`body.id → surfaceType`)                              |
| ----------------------- | ------------------------------------------------ | ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| 데이터 SSoT 정합        | △ colorHint 는 색상 힌트 — 표면 타입은 의미 다름 | ✗ "표면 타입" 은 물리 데이터 아님 (rendering 분류) — SSoT 에 rendering 관심사 누수 | ✓ rendering-only 관심사를 scene 레이어에 격리 (Visual Fidelity §적용 위치) |
| 신규 데이터 ≠ 신규 코드 | △ 데이터 42 레코드 중 4개 수정                   | △ 데이터 스키마 + 42 레코드                                                        | ✓ 4-entry 상수 테이블 1곳 (이후 확장 = 데이터 추가 아닌 상수 추가)         |
| 미지정 fallback         | colorHint 옵셔널 → undefined 처리                | 옵셔널 필드 → undefined                                                            | 테이블 미등록 → 단색 (명시적)                                              |
| 확장 비용 (R-Phase)     | 데이터 파일 수정                                 | 데이터 파일 수정                                                                   | 상수 테이블 1줄 추가                                                       |

→ **C 채택**. `procedural-planet-shader.ts` 내 `SURFACE_TYPE_BY_BODY: Record<string, SurfaceType>` 상수 테이블. 근거:

- **데이터 SSoT 원칙** (principles.md §적용 위치): "표면 타입" 은 물리 데이터가 아니라 **rendering 분류** 다. `solar-system.json` 은 NASA/JPL 실측 (반경/색상/궤도) 의 SSoT 이므로 rendering 관심사를 누수시키지 않는다. ring-shader 의 `arcs` 데이터도 loader 레벨이지만, 표면 타입은 더 순수한 "시각 표현 선택" 이라 scene 레이어 상수가 정합.
- **"신규 데이터 ≠ 신규 코드"** 의 변형 적용 — 여기선 반대로 "신규 rendering 분류 = 신규 코드 (상수)" 가 올바르다. 데이터 파일을 건드리지 않으므로 physics 적분 / Info 패널 표기 / cross-link 무영향.
- 미등록 body 는 자동으로 단색 (StandardMaterial) — 23개 비-범위 body 무회귀가 **테이블 부재로 자동 보장** (명시적 opt-in).
  > ⏩ **전방 포인터 (2026-12-23, #1445)**: 미등록 body 는 이제 같은 셰이더 모듈의 `Plain` 타입으로 그린다 ([ADR 20261223-1445](20261223-1445-body-tone-mapping.md) §4). `StandardMaterial` 단색은 `?surface=off` 에만 남는다. 원문은 고치지 않는다.

**셰이더 내부 분기**: `uniform int surfaceType` + fragment switch (A) vs 타입별 셰이더 인스턴스 (B).

| 축                  | A. 단일 셰이더 + `uniform int surfaceType`                                      | B. 타입별 4 셰이더 |
| ------------------- | ------------------------------------------------------------------------------- | ------------------ |
| ShadersStore 등록   | 1회 (충돌 0)                                                                    | 4회 (key 관리)     |
| 컴파일 비용         | 1 컴파일 (브랜치 포함)                                                          | 4 컴파일           |
| 단위 테스트 미러    | 1 함수 (surfaceType 인자)                                                       | 4 함수             |
| GPU warp divergence | △ 같은 draw 안에서 같은 body = 같은 surfaceType → divergence 0 (body 단위 draw) | ✓ 없음             |

→ **A 채택**. 단일 셰이더 + `uniform int surfaceType`. body 1개 = draw 1개 = 동일 surfaceType 이므로 warp divergence 0 (starfield 의 `if (bandFactor>0)` 분기 선례 — fragment 분기 자체는 수용 가능). ShadersStore 1회 등록 (ring/starfield 패턴).

### 결정 3 — tier / LOD 차등

| variant                         | 적용                               | 근거                                                                                                                                         |
| ------------------------------- | ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| high (sphere seg=32)            | ✓ 절차 셰이더                      | 표면 디테일 가시 (가까이서 관찰)                                                                                                             |
| mid (sphere seg=12)             | ✓ 동일 셰이더 (결정 1)             | LOD 전환 시 표면 연속성 (사용자 인지 불변)                                                                                                   |
| low (billboard quad)            | ✗ 단색 유지 (현행 alpha-mask quad) | sub-pixel draw call 절감이 책임 (`createBodyBillboard` 의 bodyScale 미적용 책임 분리 정합) — 표면 셰이더는 px<4 에서 무의미 + fill-rate 부담 |
| tier-c (`forceOverride: 'low'`) | ✗ 자동 단색                        | tier-c 는 `TIER_PROFILES.c.lod.forceOverride='low'` 로 전 body low variant 강제 → 표면 셰이더 자동 미진입 (fps 보호 자동 달성)               |

→ **high/mid 적용, low 미적용**. tier-c 는 **별도 코드 없이** `forceOverride:'low'` 가 자동으로 표면 셰이더를 우회 (low variant = 단색). 이는 별 배경 #738 에서 tier-c fill-rate 회귀를 "소프트웨어 렌더 직접 감지" 로 비활성한 교훈 (메모리 2026-06-24) 의 **구조적 사전 회피** — 표면 셰이더는 그보다 부담이 작지만 (전체화면 fill 아님, body 표면만), 동일 원리로 tier-c 진입 자체가 차단된다.

**detailLevel uniform 차등 훅 (선택, YAGNI 경계)**: high/mid 모두 full detail. starfield `gridDensity` override 처럼 tier 별 detail 약화 훅은 **fps 실측이 필요를 증명한 만큼만** 도입 (starfield ADR §교차검증 기각 2 YAGNI 정합). 1차는 detailLevel uniform 을 셰이더 인터페이스에 **예약** (옵션 인자) 하되 호출부는 full 고정 — 후속 fps 측정에서 tier-b 약화가 필요하면 그때 배선.

### 결정 4 — `?surface=off` URL 플래그

| 축             | A. `?marker` 패턴 (scene 생성 옵션, URL-only, UI 토글 없음) | B. `?orbits` 패턴 (command/handler + store + 런타임 토글) |
| -------------- | ----------------------------------------------------------- | --------------------------------------------------------- |
| 이슈 범위 정합 | ✓ 계약은 URL 플래그만 요구 (UI 토글 비목표)                 | ✗ 런타임 토글 버튼은 비목표 (scope creep)                 |
| 코드 표면      | ✓ parse 함수 + scene 옵션 1개 + sim-canvas 1곳              | ✗ + command 타입 + handler + store action + 토글 버튼     |
| OFF 메커니즘   | ✓ 생성 시점 단색 StandardMaterial 선택                      | △ 런타임 머티리얼 교체 (복잡)                             |

→ **A 채택** (`?marker` 패턴). 이슈 계약은 `?surface=off` URL 플래그만 요구하고 런타임 UI 토글은 비목표다. `?marker=off` (glowMarker 비활성) 와 동형:

- 신규 `apps/web/src/core/parse-surface-mode.ts` — `parseSurfaceVisible(urlParam): boolean` (parse-orbits-mode 동형, 기본 true).
- `createSolarSystemScene` 옵션에 `surfaceDetail?: boolean` 추가 (`glowMarker?: boolean` 동형, 기본 true).
- sim-canvas 가 `parseSurfaceVisible(...)` → 옵션 전달.
- **OFF 메커니즘**: `surfaceDetail=false` 면 `createBodyMesh`/`createBodyMeshMid` 가 **기존 StandardMaterial 경로** 를 그대로 탄다 (절차 셰이더 미적용). 즉 OFF = 현행 동작 100% 복귀 (회귀 가드 baseline). 생성 시점 분기라 런타임 머티리얼 교체 불필요.

> **`?orbits` 가 command/handler 인 이유**: orbits 는 런타임 토글 버튼 (focus-quick-buttons) 이 있어 command 경유가 필수다. surface 는 토글 버튼이 비목표이므로 `?marker` 의 생성 옵션 패턴이 최소 정합 표면이다.

> **후속 부기 (#1265, 2026-09-27)** — 원문 무변경. 구름 (§A10.9 결정 8) · 야간 불빛 (§A11.6 결정 4) 은 [ADR 20260927-1265](20260927-1265-runtime-display-toggles.md) 에서 위 **패턴 B** (command/handler + store + 런타임 토글) 를 추가 채택한다. 로드 경로 (`?clouds=off` · `?nightlights=off`) 는 그대로다. **표면 (`?surface=`) 은 패턴 A 유지** — 표면 런타임 토글은 #1265 비목표이며 본 결정 4 의 재개정이 선행 조건이다.

### 결정 5 — 데이터 SSoT: base color uniform 전달

`colorHint.hex` (base 색상) 를 셰이더 `uniform vec3 baseColor` 로 전달하고, 절차적 변조 (명암 / 밴드 / 크레이터 / dust) 는 그 위에 합성한다. 물리 반경/색상 데이터는 불변. 변조 강도 상수는 `procedural-planet-shader.ts` 의 rendering-only 미학 상수 SSoT (starfield 패턴 — re-export + 단위 테스트 가드).

- rocky (지구) — base color 위 대륙/해양 대비 (저주파 noise) + 미세 명암.
- desert (화성) — base 위 dust/협곡 결 (fbm) + 산화철 톤 변조.
- gas-bands (목성) — base 위 위도 밴드 (sin(latitude) 변조) + 난류 결.
- cratered (달) — base 위 크레이터 (cell noise 점 분포 — starfield 별 셀 패턴 재사용) + 명암.

---

## 결정 (요약)

1. **모듈** — 신규 `packages/core/src/scene/procedural-planet-shader.ts` (ring/starfield 답습). high/mid 공유 ShaderMaterial, low 미적용.
2. **표면 타입 소스** — 코드 상수 테이블 `SURFACE_TYPE_BY_BODY` (데이터 SSoT 불변). 셰이더 내부는 단일 셰이더 + `uniform int surfaceType` 분기.
3. **tier/LOD** — high/mid 적용. low + tier-c 는 `forceOverride:'low'` 로 자동 단색 (fps 보호, 별도 코드 0). detailLevel 약화 훅은 예약만 (YAGNI).
4. **`?surface=off`** — `?marker` 패턴 (parse-surface-mode + scene 생성 옵션 `surfaceDetail`, URL-only). OFF = StandardMaterial 현행 복귀.
5. **데이터 SSoT** — `colorHint.hex` → `uniform baseColor`, 절차 변조는 그 위. `solar-system.json` 불변.

---

## Visual Fidelity §의무 체크리스트 4항목 (principles.md §1)

- [x] **데이터 SSoT 보존 확인** — 표면 타입 매핑 (`SURFACE_TYPE_BY_BODY`) + 변조 강도 상수는 `procedural-planet-shader.ts` 의 **rendering-only 상수** 다. `solar-system.json` 의 `radius`/`colorHint.hex`/궤도 요소 **직접 수정 0**. base color 는 기존 `colorHint.hex` 를 read-only 로 uniform 전달.
- [x] **rendering 시점 분리** — physics 엔진 (`packages/core/physics-engine`, Rust+wasm) 은 표면 셰이더에 의존하지 않는다. 적분기는 heliocentric 절대 m 좌표만 사용 — 표면 디테일은 `packages/core/src/scene` 레이어 단독. P11-A 좌표 계약 위반 0.
- [x] **사용자 D-T2 가이드** — 표면 디테일은 순수 시각 표현 (왜곡) 이며, focus 패널 / Info 패널은 여전히 실측값 (반경 km / 색상 출처) 을 표기한다. 절차 변조는 표기 대상 아님 (별 배경 #738 동일 — 미학 표현).
- [x] **점유율 / 사실 비율 baseline 박제** — 표면 셰이더는 mesh 크기/위치를 변경하지 않으므로 (diameter 식 불변) px diameter / 점유율 / mesh-orbit 분리 마진에 **영향 0**. r1-guard baseline 은 표면 픽셀 변경 (색/명암) 으로 재생성되며, 4 target body 의 화면 표면 픽셀 분산 (단색 대비 디테일 존재) 을 qa 가 실 Chrome GUI 로 박제 (DoD).

---

## Concrete Prediction

"신규 데이터 ≠ 신규 코드" + ring/starfield 선례 기반 라인 수 예측 (구현 후 `git diff --stat` 실측 재현):

| 영역                 | 파일                                              | 예측 라인 (신규/변경) | 근거                                                                                                                                                                                     |
| -------------------- | ------------------------------------------------- | --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **core 셰이더 신설** | `procedural-planet-shader.ts` (신규)              | ~280–360 신규         | starfield.ts (403줄) 보다 적음 — 은하수 fbm 미포함. GLSL (vertex+fragment 4타입 분기) + 팩토리 + 상수 SSoT + GLSL 미러 (단위 테스트용)                                                   |
| **core 배선**        | `solar-system-scene.ts`                           | ~25–45 변경           | `createBodyMesh`/`createBodyMeshMid` 에 surfaceDetail 분기 (셰이더 vs StandardMaterial) + 옵션 `surfaceDetail` 수신. ring-shader 배선 (#641) 선례 대비 작음 (mesh 생성 함수 내부 분기만) |
| **core 타입**        | `solar-system-scene.ts` `SolarSystemSceneOptions` | ~3 변경               | `surfaceDetail?: boolean` 옵션 1개 (glowMarker 동형)                                                                                                                                     |
| **web URL 플래그**   | `parse-surface-mode.ts` (신규)                    | ~30 신규              | parse-orbits-mode.ts (33줄) 동형 복제                                                                                                                                                    |
| **web 배선**         | `sim-canvas.tsx`                                  | ~5–8 변경             | `parseSurfaceVisible` → 옵션 전달 (marker 패턴)                                                                                                                                          |
| **데이터**           | `solar-system.json`                               | **0**                 | 표면 타입 = 코드 상수 (결정 2). 데이터 불변                                                                                                                                              |
| **단위 테스트**      | `procedural-planet-shader.test.ts` (신규)         | ~80–140 신규          | GLSL 미러 결정성 / surfaceType enum 완비 / 보라-마젠타 부재 (디자인 루브릭) / 상수 SSoT drift 가드                                                                                       |

**핵심 예측**:

- **데이터 파일 변경 0** — 표면 타입이 코드 상수로 수렴 (결정 2 C). 예측 실패 (데이터 수정 발생) 시 = SSoT 누수 신호.
- **core 배선 ≤ 45 줄** — mesh 생성 함수 내부 분기만 (tier-c 자동 우회로 LOD pass / camera / picking 무변경). 예측 초과 시 = 표면 셰이더가 LOD/tier 레이어를 침범 (재검토).
- **picking / camera / orbit / tier-transition 변경 0** — 표면은 머티리얼만 바꾸고 mesh 기하/메타데이터 불변 (#713 bodyId 역매핑 무영향).

---

## 결과 · 재검토 조건

**기대 결과**:

- 지구/화성/목성/달 4개에 절차 표면 디테일 (실 Chrome GUI 확인).
- 나머지 23 + 태양 + 고리 + 별 배경 무회귀 (단색/기존 유지 — 테이블 미등록 자동 단색).
- high/mid 적용, low/tier-c 자동 단색 (fps 보호).
- `?surface=off` 전체 단색 복귀, 기본 ON.
- fps 회귀 0 (tier-a/b/c fps-baseline-guard PASS, CI swiftshader 포함).

**재검토 조건**:

1. **fps 회귀 발생** (tier-b 에서 표면 셰이더 fragment 비용 초과) — detailLevel uniform 약화 훅을 측정 기반 도입 (Amendment). 1차 예약만 한 인터페이스 활성화.
2. **gas-bands 위도 밴드 부정확** — 자전축 기울기 (axialTiltDeg, ring-shader #647 인프라) 미반영으로 목성 밴드가 공전면 기준일 수 있음. 1차는 mesh local Y 기준 근사 (Visual Fidelity rendering-only) — 사실성 요구 시 후속.
3. **표면 타입 확장 요구** (ice giant / 위성 추가) — `SURFACE_TYPE_BY_BODY` 테이블 + surfaceType enum 추가 (R-Phase). 데이터 변경 0 예측 재현.
   > ⏩ **발동 (2026-10-02, #1274 — Amendment 12, Accepted)**: ice giant 만 (uranus · neptune → 신규 `IceGiant`). 위성 · Cratered 확장은 비-범위 (사용자 Q2). 「테이블 + enum 추가」 외에 **밴드 파라미터의 body 별 테이블** 이 선행된다 — 상수 1줄로는 uranus 와 neptune 의 값을 가를 수 없기 때문이다 (§A12.4). 위 원문은 소급 수정하지 않는다.
   > ⏩ **재발동 (2026-10-30, #1419 — 별도 ADR [20261030-1419](20261030-1419-body-surface-catalog.md), Accepted 2026-10-30)**: 위성 · 암석 행성 (Cratered 파라미터화 · 신규 `Volcanic` · `Icy` · saturn). §A12.16 조건 5 에 따라 표면 타입 카탈로그를 별도 ADR 로 분리했다. 위 원문은 소급 수정하지 않는다.
4. **WebGPU↔WebGL parity 결함** — ring/starfield 가 실증했으나, 표면 셰이더 특정 함수 (cell noise / fbm) 의 백엔드 차이 발견 시 qa 실 Chrome (WebGPU) + CI swiftshader (WebGL) 양 경로 박제.

---

## 교차검증 반영 사항

cross-validate (Antigravity `agy`) 1회 수행 (2026-06-28, outcome=applied, exit 0, plan_bypass=false). 로그: `.claude/logs/cross-validate-architecture-20260628-193425.log`. **호출 전 Claude 편향 셀프 체크**: 4종 (낙관적 일정 / 결합 간과 / 폐기 프레이밍 / 순수주의) 중 결합 간과 (tier-c 우회 단정) + 폐기 프레이밍 (외부 텍스처 폐기) 2축 미통과 의심 → cross-validate 프롬프트에 명시 질문 삽입 (이하 합의 1·2 에서 통과 확인).

### 합의 (현재 PR 즉시 반영 / 통과 확인)

1. **tier-c 우회 + `?surface=off` 100% 회귀 = 엔지니어링 절제** [결합 간과 축 검증 통과] — agy 가 "`forceOverride:'low'` 구조로 별도 코드 없이 tier-c 우회 + `?surface=off` 100% 회귀 baseline 확보 = 오버헤드/리스크 최소화 절제력" 으로 결정 3·4 를 명시 호평. Claude 의 "별도 코드 0 자동 우회" 단정이 외부 모델로 교차 확인됨 (셀프 체크 결합 간과 축 통과). 단 구현 시 developer 가 **실측 의무** (결정 3 의 tier-c low variant = StandardMaterial 경로를 실 진입 확인).
2. **표면 타입 코드 상수 = 데이터 SSoT 부합** — 결정 2 (C) 를 "물리 데이터에 rendering 관심사 미누수, SSoT 원칙 완벽 부합" 으로 합의.
3. **high/mid 공유 머티리얼 = popping 방지** — 결정 1 의 LOD 전환 시 표면 연속성을 호평.
4. **절차 셰이더 = 구조 정합** [폐기 프레이밍 축 검증 통과] — agy 가 절차 셰이더 채택을 "관심사 분리 + 단위 테스트 용이 + 인젝션/누수 리스크 0" 으로 타당 확인. 외부 텍스처 폐기가 패턴 답습 편향이 아니라 구조 정합임이 교차 확인됨 (셀프 체크 폐기 프레이밍 축 통과).

### 이견 수용 (원안 수정)

1. **GLSL 분기 `switch-case` → `if-else`** — 원안은 셰이더 내부 분기 방식을 미명시 (uniform int surfaceType 분기만 언급). agy 가 "Babylon GLSL→WGSL 변환기가 `switch-case` 에서 컴파일 에러/최적화 깨짐 보고 사례" 를 지적. **수용** — 구현은 `if (uSurfaceType==0) ... else if ...` 형태로 보수적 분기 (ring-shader/starfield 모두 `if` 만 사용, `switch` 미사용 — 기존 선례 정합). developer 인수인계에 명시.
2. **surfaceType enum JS↔GLSL int 동기화 가드** — 원안은 GLSL 미러 함수만 언급, surfaceType 정수 매핑의 JS↔GLSL drift 가드를 명시 누락. agy 가 "셰이더 내부 enum 정수 ↔ JS 코드 정수 비동기 정합성 오류" 리스크 지적. **수용** — `procedural-planet-shader.test.ts` 에 surfaceType enum ↔ uniform int 매핑 SSoT 가드 (ring-shader `MAX_ARCS` parity 가드 #728 패턴) 추가. Concrete Prediction 단위 테스트 항목에 흡수.

### Claude 재분석으로 기각한 외부 모델 제안

1. **자전축 기울기 (`axialTiltDeg`) uniform 1차 반영** (agy 누락요소 ①) — **기각 (후속 유지)**. 이미 §재검토 조건 2 에 명시한 후속 항목이다. 1차 비목표 (목성 위도 밴드 사실성 정밀) 와 상충 (CRITICAL #6 비목표 우선). 1차는 mesh local Y 근사 (Visual Fidelity rendering-only — 감상용 밴드면 충분, 사실 자전축 정렬은 후속). agy 도 "향후 확장 대상 (천왕성 등)" 으로 미래 시제로 제안 — 1차 범위 밖 확인. ring-shader 의 `axialTiltRad` 인프라 (#647) 가 이미 존재하므로 후속 배선 비용도 낮음.

### 고유 발견 (범위 판정)

1. **WebGL1 `highp float` 미지원 precision fallback** (agy 보안 ⑤) — **비대상** (후속 분리 불요). 이 프로젝트는 Babylon v9 + WebGPU/WebGL2 + tier 시스템 기반으로 WebGL1 을 지원 대상에서 제외한다 (starfield/ring-shader 도 `precision highp float;` 고정, WebGL1 fallback 없음 — 동일 선례). WebGL1 미지원 기기는 tier 감지 자체가 별도 경로. 범위 밖이며 기존 셰이더 정책과 정합하므로 후속 이슈 불요 (비대상 명시로 맥락 박제).
2. **표면 타입 8종+ 초과 시 타입별 셰이더 인스턴스 전환** (agy 확장성) — **비대상** (1차 4종, 재검토 조건 3 에 흡수). agy 도 "임계치 (8종 이상) 초과 시" 미래 조건부 제안. 1차 단일 셰이더 + if-else 분기는 4종에서 divergence 0. 8종+ 도달 시 팩토리 전환은 재검토 조건 3 (표면 타입 확장) 의 자연 연장.
3. **anti-pattern (보라/마젠타) 출력 색역 어서션** (agy 누락요소 ③) — **수용 (단위 테스트 흡수)**. starfield `starColorMirror` 의 보라/마젠타 부재 가드 패턴을 표면 셰이더 미러에도 적용 (baseColor 위 변조 후 출력 RGB 가 기괴 색역 미진입 어서션). Concrete Prediction 단위 테스트 항목에 이미 "보라-마젠타 부재" 명시 — 강화 확정.

---

## Amendment 1 (2026-06-30) — 광원 일관성 회귀 (#773) + 지구 대륙 mix (#775)

- **상태**: Accepted (cross-validate 2026-06-30 — §A1.7 4축 박제 완료)
- **이슈**: [#773](https://github.com/coseo12/astro-simulator/issues/773) (bug/회귀, high), [#775](https://github.com/coseo12/astro-simulator/issues/775) (type:feat, low)
- **형식**: 본 Amendment 는 #756 셰이더의 **직접 보강 + 회귀 수정** 이라 신규 ADR 이 아닌 Amendment 로 박제 (광원 모델이 §결정 5 의 "간이 명암 shade" 를 대체하는 본문 결정의 갱신). **forensic 변형 채택** — 회귀 사실 확인 + runtime 측정 + DoD PASS 인데 사용자 회귀 + N≥2 옵션 비교 + cross-validate Amendment 라운드 예상 → [Forensic ADR 5조건](../../CLAUDE.md) 5/5 충족 (§Forensic 측정 결과 박제).

### A1.1 배경 — #756 부작용 (광원 회귀)

#756 §결정 5 가 도입한 fragment "간이 명암" 식이 회귀의 근원이다:

```glsl
// procedural-planet-shader.ts:223 (현행)
float shade = 0.85 + 0.15 * clamp(dot(vNormal, normalize(vec3(0.5, 0.7, 0.5))), 0.0, 1.0);
```

- **고정 방향 벡터** `(0.5,0.7,0.5)` — 태양 실제 위치 무관 (공전/회전해도 명암 불변).
- **범위 [0.85, 1.0]** — 밤면조차 0.85 이상 → **밤면 없음 / terminator 없음**.
- 반면 단색 행성 (StandardMaterial + `disableLighting=false`) 은 태양 `PointLight` (원점, intensity 2.5) + `HemisphericLight` (ambient floor) 의 실제 명암을 받는다.

→ 지구/화성/목성/달 (표면 셰이더) 은 균일하게 밝고, 금성/토성/천왕성/해왕성/수성 (단색) 은 낮/밤 terminator 가 뚜렷 → **시각적 이원화 회귀**.

### A1.2 Forensic 측정 결과 (단색 행성 명암 모델 실측)

`scripts/_debug-773-tmp.mjs` (volt #67 패턴, 측정 후 즉시 rm) 로 단색 행성의 Babylon StandardMaterial 라이팅 식을 재현 측정. 태양 방향 = +X 가정, 라이팅 계수 = `PointLight diffuseTerm + HemisphericLight diffuseTerm` (diffuseColor 곱 전).

| 표면점 (world normal) | 단색행성 라이팅계수 (R,G,B) | 휘도 (Rec.709) | 현행 셰이더 shade |
| --------------------- | --------------------------- | -------------- | ----------------- |
| 낮면 중심 (N=+X)      | (2.67, 2.55, 2.18)          | **2.547**      | 0.925             |
| terminator (N=+Z)     | (0.17, 0.17, 0.18)          | 0.173          | 0.925             |
| 극/측면 (N=+Y)        | (0.30, 0.30, 0.30)          | 0.300          | 0.956             |
| 밤면 중심 (N=−X)      | (0.17, 0.17, 0.18)          | **0.173**      | 0.850             |
| 밤면 하단 (N=−Y)      | (0.04, 0.04, 0.05)          | 0.046          | 0.850             |

**핵심 측정**:

1. **단색 행성 낮/밤 대비비 = 14.74x** (낮면 휘도 2.547 / 밤면 휘도 0.173). 현행 셰이더 대비비 ≈ 1.12x ([0.85, 0.956]) → 거의 균일 = "밤면 없음" 정량 확정.
2. **밤면 floor = HemisphericLight ground 단독** — `AMBIENT_INTENSITY(0.3) × groundColor(0.15,0.15,0.18) ≈ (0.045, 0.045, 0.054)` 이 **순수 ground 기여**. 단, HemisphericLight 은 `mix(ground, sky, dot(N,up)*0.5+0.5)` 라 **밤면이 균일하지 않다** — 위쪽 향한 밤면 (+Y, 0.30) vs 아래쪽 밤면 (−Y, 0.046) 이 다르다 (hemispheric 그라데이션).
3. **미묘함 (설계 분기점)** — 단순 스칼라 ambient floor 로는 terminator (N=+Z, 단색 0.173 vs 스칼라 제안 0.046) 와 극지점 (N=+Y, 단색 0.300) 의 hemispheric 그라데이션을 재현 못 함. **단색 행성과 "완전 일치" 하려면 HemisphericLight 식 (`mix(ground, sky, ndl_up)`) 까지 재현해야 한다** → 결정 A1.3-결정 2 에서 비교.

### A1.3 결정

#### 결정 1 — sun direction 갱신 경로 (5 옵션 비교)

표면 셰이더에 **실제 태양 방향**을 전달하는 메커니즘. scene 의 모든 mesh 와 `sunLight` 은 매 프레임 **동일 좌표계** (floating-origin shift + tier scale 적용된 scene-unit world) 로 갱신됨 (`solar-system-scene.ts:1159–1163` mesh, `:1208–1212` sunLight). body mesh 는 **회전 0 (self-rotation 미구현) + uniform scaling** → **world normal == local normal** (정규화 후) — 이 단순화가 설계 핵심.

| 축                 | (a) world position uniform + fragment에서 `sunPos - fragWorldPos` | (b) CPU에서 sunDir(local) 계산 → uniform | (c) `material.onBindObservable` 에서 mesh별 sunDir uniform | (d) scene render loop 에서 material 추적 + uniform | (e) `world` matrix uniform + fragment world normal |
| ------------------ | ----------------------------------------------------------------- | ---------------------------------------- | ---------------------------------------------------------- | -------------------------------------------------- | -------------------------------------------------- |
| world normal 처리  | fragment world position 필요 (vertex 추가 전달)                   | **불필요** (local==world, 회전 0)        | **불필요** (local==world)                                  | **불필요**                                         | normalMatrix 필요 (회전 0 이라 과잉)               |
| sunDir 전달        | uniform vec3 (scene-unit)                                         | uniform vec3 (local)                     | uniform vec3 (mesh별)                                      | uniform vec3 (mesh별)                              | —                                                  |
| material 핸들 추적 | scene가 추적 필요                                                 | scene가 추적 필요                        | **불요** (onBind 자체 콜백)                                | **필요** (Map 보관)                                | scene가 추적 필요                                  |
| sun position 주입  | scene→material provider                                           | scene→material provider                  | scene→material provider                                    | scene loop 직접                                    | scene→material provider                            |
| 코드 표면          | 중 (vertex+fragment)                                              | 소                                       | **소 (onBind 1 클로저)**                                   | 중 (Map + loop)                                    | 중                                                 |
| 정합성             | floating-origin 좌표 직접                                         | local 변환 1회                           | local 변환 1회                                             | local 변환 1회                                     | 과잉                                               |

→ **(c) `onBindObservable` 채택 (보조: provider 콜백)**. 근거:

- ShaderMaterial 의 `onBindObservable.add((mesh) => {...})` 는 **각 draw 직전** mesh 핸들과 함께 호출됨 → scene 이 material 핸들을 별도 Map 으로 추적할 필요 없음 (옵션 d 대비 우월). high/mid 각 variant 의 material 이 자기 onBind 에서 자기 sunDir 을 설정.
- body mesh 회전 0 + uniform scaling → `world normal == local normal` → **normalMatrix / world matrix uniform 불필요** (옵션 e 과잉 회피). `vNormal` (local) 을 그대로 dot 에 사용 가능.
- sunDir = `normalize(sunPos_sceneUnit − meshPos_sceneUnit)` 을 CPU(JS)에서 계산 → `uniform vec3 uSunDirection` (mesh local 기준이지만 회전 0 이라 world 와 동일). 부동소수점/픽셀 비용 0 (per-mesh 벡터 1개).
- **sun position 주입**: `createProceduralPlanetMaterial` 이 sun position provider 콜백 `() => Vector3` 을 인자로 받아 onBind 에서 호출 (scene 이 `sunLight.position` 또는 worldPositions 변환값을 넘김). scene→core 단방향 의존 유지 (core 가 web 미참조).
- **satellite (달) 정합**: 달 mesh 는 parent(지구) 에 붙어 transform 상속하나 parent 도 회전 0 → `달 absolutePosition` 기준으로 sunDir 계산하면 동일. onBind 의 mesh 는 실제 그려지는 mesh 라 `mesh.getAbsolutePosition()` 이 정확.

> **회전 미구현 전제의 명시적 박제 (drift 가드)**: 본 결정은 "body mesh 회전 0" 에 의존한다. 후속에 self-rotation / axialTilt 가 도입되면 `vNormal` 을 world matrix 로 변환해야 한다 (옵션 e 로 전환). 셰이더 주석 + 단위 테스트에 "회전 도입 시 normalMatrix 필요" 계약 박제 의무 (§A1.5 DoD).

#### 결정 2 — ambient(밤면) 모델: 스칼라 floor vs HemisphericLight 재현 (3 옵션)

| 축                 | (A) 스칼라 ambient floor (`shade = floor + sun·ndl`)        | (B) HemisphericLight 식 완전 재현 (`mix(ground,sky,ndl_up)`) | (C) 단색 행성도 셰이더로 전환 (통합) |
| ------------------ | ----------------------------------------------------------- | ------------------------------------------------------------ | ------------------------------------ |
| 단색 행성과 일치도 | △ 밤면 균일 (terminator/극 그라데이션 미재현, 측정 §A1.2-3) | ✓ **완전 일치** (ground/sky/up uniform 재현)                 | ✓ (정의상 동일)                      |
| 셰이더 복잡도      | 소 (스칼라 1개)                                             | 중 (mix + up dir + ground/sky uniform 3개)                   | 대 (범위 폭증)                       |
| 상수 SSoT          | `AMBIENT_INTENSITY`/`SUN_INTENSITY` 재사용                  | + `AMBIENT_GROUND_COLOR_RGB`/sky/up 재사용                   | 전체 재구조화                        |
| 회귀 위험          | 밤면 톤 미세 차이 (사용자 인지 가능?)                       | 0 (식 동일)                                                  | 23개 단색 body 회귀 위험 (비범위)    |
| 범위 정합          | ✓                                                           | ✓                                                            | ✗ (#773 비목표 — 단색 유지)          |

→ **(B) HemisphericLight 식 재현 채택**. 근거:

- #773 의 본질은 "단색 행성과 **일관**" 이다. 측정 §A1.2-3 이 보인 hemispheric 그라데이션 (terminator 0.173, 극 0.300, 밤면하단 0.046) 차이는 스칼라 floor (A) 로는 재현 불가 → terminator 부근에서 단색 행성과 톤이 어긋나 **부분적 회귀 잔존** 위험. (B) 는 `mix(ground, sky, dot(N,up)*0.5+0.5)` 를 그대로 재현해 완전 일치.
- 상수 SSoT 재사용: `SUN_INTENSITY(2.5)`, `SUN_DIFFUSE(1,0.95,0.8)`, `AMBIENT_INTENSITY(0.3)`, `AMBIENT_GROUND_COLOR_RGB(0.15,0.15,0.18)`, sky(흰색), up `(0,1,0)` 을 scene 상수에서 uniform 으로 전달 (rendering-only, 데이터 SSoT 무관). **셰이더가 독립 상수를 재선언하면 drift** (volt #69) → scene 상수 SSoT 를 uniform 으로만 주입. **단, sunLight intensity 등 일부는 현재 scene 내 로컬 상수 (`sunLight.intensity = 2.5`) 라, 셰이더 일관성을 위해 이들을 export 상수로 승격 후 SSoT 재사용** (developer 인수인계 — 마법 숫자 중복 금지).
  > ⏩ **전방 포인터 (2026-12-23, #1445)**: 태양광 세기는 `1.0`, 색은 흰빛으로 바뀌었고 낮 면에 색조 보존 곡선이 붙었다 ([ADR 20261223-1445](20261223-1445-body-tone-mapping.md) §4). 환경광은 그대로다. 원문은 고치지 않는다.
- (C) 는 #773 비목표 (단색 행성 23개는 현행 StandardMaterial 유지). 통합은 scope creep — 기각.
  > ⏩ **결과 (2026-12-23, #1445 — [ADR 20261223-1445](20261223-1445-body-tone-mapping.md), Accepted)**: 단색 천체도 셰이더로 통합했다 (Q4). 광원식과 곡선을 한 벌로 두기 위해서다.

> **단순화 여지 (developer 실측 판단 위임)**: (B) 가 이론적 완전 일치이나, 실 Chrome GUI 에서 (A) 스칼라 floor 로도 사용자가 "일치" 로 인지하면 (B)의 up/sky uniform 2개는 과잉일 수 있다. **developer 는 (B) 를 1차 구현하되, qa 실 GUI 비교에서 (A) 대비 (B) 의 시각 이득이 인지 불가하면 (A) 로 단순화 가능** (measurement-first — ADR Amendment 박제). 단 §A1.2-3 측정상 terminator 차이 (0.173 vs 0.046, 3.7배) 는 인지 가능 영역이라 (B) 우선.

#### 결정 3 — 절차 변조 합성 순서 (회귀 0)

현행 fragment 는 `col = baseColor 변조` → `col *= shade` (line 268). 광원 모델 교체 후에도 **합성 순서 유지**:

1. baseColor 위 절차 변조 (대륙/밴드/크레이터/대륙mix) → `col`
2. `col *= shade_new(N, uSunDirection)` — 광원 명암을 변조 결과 위에 곱셈

→ 절차 디테일 (#756 고주파 엔트로피) 은 변조 단계에서 생성되고, 광원은 그 위에 곱해지므로 **디테일 무회귀** (밤면에서도 대륙/밴드 패턴은 존재하되 어두움). #756 DoD 고주파 엔트로피 가드 유지 (단, ON/OFF 측정 시 밤면이 어두워져 절대 엔트로피가 낮아질 수 있음 — qa 는 **낮면(태양 정면) 기준 측정** 으로 #756 가드 재현).

#### 결정 4 — #775 지구 대륙 색 mix + 육지색 SSoT

rocky 셰이더 (uSurfaceType==0) 의 현행 `col = baseColor * (1.0 + mod_)` (밝기 변조만) 를 **ocean ↔ land 색 mix** 로 교체:

```glsl
float continents = fbm(p * 2.4);
float landMask = smoothstep(LAND_THRESHOLD_LO, LAND_THRESHOLD_HI, continents);
col = mix(oceanColor, landColor, landMask);
// (선택, 후속 가능) 해안선 대비 / 극관 — 1차 비목표
```

**육지색 SSoT 결정 — 코드 상수 채택** (`colorHint` 데이터 확장 기각):

| 축               | (A) 코드 상수 (`procedural-planet-shader.ts` 미학 상수)         | (B) 데이터 `colorHint` 확장 (2색)                          |
| ---------------- | --------------------------------------------------------------- | ---------------------------------------------------------- |
| 데이터 SSoT 정합 | ✓ rocky 변조용 land 색 = rendering-only 미학 (§Visual Fidelity) | ✗ colorHint 는 단색 1개 SSoT — 2색은 rendering 관심사 누수 |
| #756 패턴 정합   | ✓ `ROCKY_CONTRAST` 등 변조 상수와 동일 레이어                   | △ 데이터 스키마 변경 (#756 §결정 2 C 와 상충)              |
| 확장 비용        | 상수 1줄                                                        | 데이터 파일 + 스키마                                       |

→ **(A) 코드 상수**. `LAND_COLOR_RGB` (갈색/녹색 — 예: 자연색 `(0.40, 0.45, 0.28)` 류 올리브-브라운, 실측 자연색 R/G 우세) + `LAND_THRESHOLD_LO/HI` 를 `procedural-planet-shader.ts` 미학 상수 SSoT 에 추가. ocean 색 = 기존 `baseColor` (colorHint.hex, 데이터 SSoT read-only) 유지. #756 §결정 2 (C) "표면 분류 = 코드 상수" 의 자연 연장 — 데이터 변경 0.

- **보라/마젠타 anti-pattern 가드 유지**: land 색은 R/G 우세 자연 톤 (B 결핍) → `surfaceColorMirror` 의 보라/마젠타 부재 어서션 자동 충족. 단위 테스트가 mix 출력 색역도 검증 (landMask 0/0.5/1 샘플).
- mix 는 색조(hue) 분리이므로 land/ocean 휘도 차이 + 색조 차이 둘 다 발생 → "바다만" 회귀 해소.

### A1.4 Concrete Prediction (구현 후 `git diff --stat` 실측 재현)

| 영역                      | 파일                                                           | 예측 라인        | 근거                                                                                                                                                                                                                                                             |
| ------------------------- | -------------------------------------------------------------- | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **셰이더 광원식**         | `procedural-planet-shader.ts` (FRAGMENT_SHADER)                | ~15–30 변경      | `shade` 식 교체 (uSunDirection + ambient hemi mix + smoothstep soft terminator) + uniform 선언 (uSunDirection, ambientGround, ambientSky, ambientUp, sunIntensity, sunDiffuse) + `SOFT_TERMINATOR_WIDTH` 미학 상수                                               |
| **셰이더 대륙 mix**       | `procedural-planet-shader.ts` (rocky 분기 + 상수)              | ~10–18 변경/신규 | rocky 분기 mix 교체 + `LAND_COLOR_RGB`/`LAND_THRESHOLD_*` 상수 + uniform                                                                                                                                                                                         |
| **onBind sunDir 배선**    | `procedural-planet-shader.ts` (createProceduralPlanetMaterial) | ~18–30 변경      | sun position provider 인자 + onBindObservable 클로저 (sunDir 계산 + setVector3, **tmpVector 재사용 = alloc 0** cross-validate 이견 2) + ambient/sun 상수 uniform 전달 + **dev-only 회전 어서션** (mesh rotation non-zero 시 console.warn, cross-validate 이견 3) |
| **JS 미러 갱신**          | `procedural-planet-shader.ts` (surfaceColorMirror)             | ~15–25 변경      | rocky mix 미러 + 광원식 미러 (shade_new) — 단위 테스트 SSoT                                                                                                                                                                                                      |
| **scene sun 상수 export** | `solar-system-scene.ts`                                        | ~5–12 변경       | `sunLight.intensity/diffuse` 를 export 상수 승격 + provider 콜백 전달 (createProceduralPlanetMaterial 호출 2곳: createBodyMesh/createBodyMeshMid)                                                                                                                |
| **단위 테스트**           | `procedural-planet-shader.test.ts`                             | ~40–80 신규      | 광원식 미러 (밤면<낮면 단조) / 대륙 mix (landMask 0/1 색 분리) / 보라-마젠타 부재 / 상수 SSoT drift / 회전 도입 시 normalMatrix 계약                                                                                                                             |
| **데이터**                | `solar-system.json`                                            | **0**            | 육지색 = 코드 상수 (결정 4 A). 데이터 불변                                                                                                                                                                                                                       |

**핵심 예측**:

- **데이터 파일 변경 0** — 육지색 코드 상수 수렴. 실패 (데이터 수정) 시 = SSoT 누수 신호.
- **picking / camera / orbit / tier / LOD 변경 0** — 광원/색은 fragment uniform 만, mesh 기하/metadata/위치 불변. `mesh.position` 루프 (line 1159) / sunLight 갱신 (line 1208) 은 **기존 코드 그대로 재사용** (sunDir provider 가 그 값을 읽기만).
- **scene 배선 ≤ 12줄** — sun 상수 export + provider 콜백 2곳 전달. 초과 시 = 광원 모델이 scene 레이어를 침범 (재검토).

### A1.5 DoD (측정 가능 — 실 Chrome GUI 필수, CRITICAL #3 + #756 헤드리스 false positive 교훈)

1. **밤면/terminator 일관성** — 지구/화성/목성/달이 단색 행성 (금성/토성 등) 과 **동일하게 밤면 어두움 + terminator** 표시 (실 Chrome GUI 스크린샷). 낮/밤 휘도 대비비 ≥ 5x (단색 행성 14.74x 의 보수적 하한 — 변조 디테일이 밤면 휘도를 살짝 올릴 수 있어 완화).
2. **태양 추종 명암 + soft terminator** — 시간 진행 (공전) 또는 카메라 회전 시 명암 경계 (terminator) 가 **태양 위치를 따라 이동** (고정 방향 아님). focus=earth 에서 시간 가속 후 terminator 이동 관찰. 광원식은 `shade = ambient_hemi(N) + sun * smoothstep(0.0, SOFT_TERMINATOR_WIDTH, dot(N, uSunDirection))` (cross-validate 이견 수용 1 — segments 12/32 의 terminator 톱니 aliasing 완화). terminator 경계가 각지지 않고 부드럽게 전이.
3. **단색 행성 톤 일치** — terminator 부근에서 표면 셰이더 행성과 인접 단색 행성의 밤면/낮면 톤이 시각적으로 이질감 없음 (결정 2 B 검증 — qa 가 (A) 스칼라 대비 (B) 이득 인지 여부 측정 후 단순화 가능 판정).
4. **지구 대륙 시각 구분** — 지구에 갈색/녹색 대륙 + 파란 바다 명확 구분 (실 Chrome GUI). land/ocean 색조(hue) 차이 측정 가능.
5. **절차 표면 무회귀** — #756 고주파 엔트로피 가드 PASS (**낮면 기준 측정** — 밤면은 광원으로 어두워져 절대 엔트로피 하락 정상). 지구/화성/목성/달 ON > OFF 유지.
6. **보라/마젠타 0** — 출력 색역 anti-pattern 0 (단위 테스트 + 실 GUI). land 색 R/G 우세.
7. **fps 회귀 0** — tier-a/b/c (CI swiftshader 포함) fps-baseline-guard PASS. 광원식은 fragment 추가 dot/mix 수 개 (per-pixel 경량) — tier-c 는 #756 §결정 3 대로 `forceOverride:'low'` 자동 단색 우회 (표면 셰이더 미진입).
8. **회전 계약 박제** — 셰이더 주석 + 단위 테스트에 "world normal == local normal 은 회전 0 전제, self-rotation 도입 시 normalMatrix 필요" 계약 명시 (drift 가드).

### A1.6 §Visual Fidelity 의무 체크리스트 (회귀 수정이라 왜곡 도입 아님 — 일치 확인)

- [x] **데이터 SSoT 보존** — 광원 상수 (sun intensity/diffuse, ambient ground/sky/up) + 육지색 (`LAND_COLOR_RGB`) 은 **rendering-only 상수** (scene/셰이더 레이어). `solar-system.json` 의 radius/colorHint.hex/궤도 직접 수정 0. ocean 색 = colorHint.hex read-only.
- [x] **rendering 시점 분리** — 광원/색은 fragment 단계, physics 엔진 (Rust+wasm) 무의존. P11-A 좌표 계약 위반 0.
- [x] **사용자 D-T2 가이드** — 광원 명암/대륙 색은 순수 시각 표현. focus/Info 패널은 실측값 (반경 km / 색상 출처) 유지. 절차 변조/명암은 표기 대상 아님 (#756 동일).
- [x] **점유율 / 사실 비율 baseline** — 광원/색은 mesh 크기/위치 불변 (diameter 식 무변경) → px diameter / 점유율 / 분리 마진 영향 0. r1-guard baseline 은 표면 픽셀 명암 변경 (밤면 추가) 으로 재생성 — qa 가 실 Chrome GUI 로 박제.

### A1.7 교차검증 반영 사항

cross-validate (Antigravity `agy`) 1회 수행 (2026-06-30, outcome=applied, exit 0, plan_bypass=false, rollback_failed=false). 로그: `.claude/logs/cross-validate-architecture-20260630-233707.log`.

**호출 전 Claude 편향 셀프 체크** (4종): 낙관적 일정 (onBind 배선 ~12줄 과소평가 의심) / 결합 간과 ("회전 0 → world==local normal" 단정 + satellite/uniform scaling 의존) / 폐기 프레이밍 (기존 간이 shade 를 "회귀" 로 폐기 — 사용자 실측 회귀라 통과) / 순수주의 (결정 2 B HemisphericLight 완전 재현 선호가 과잉설계인가). **미통과 의심 3축 (결합 간과 / 순수주의 / 낙관적 일정) 을 cross-validate 프롬프트에 명시 질문으로 삽입** → 이하 합의/이견에서 검증.

#### 합의 (현재 PR 즉시 반영 / 셀프 체크 통과 확인)

1. **onBindObservable + provider 콜백 = 결합도 낮춤** [결정 1] — agy 가 "Scene 레이어가 셰이더 내부 uniform 을 직접 추적하지 않으면서 렌더 직전 데이터 주입 = 결합도 낮추는 훌륭한 패턴" 으로 호평. 옵션 (d) Map 추적 대비 우월성 교차 확인.
2. **HemisphericLight 완전 재현 = 시각 이질감 차단** [결정 2 B, 순수주의 축 통과] — agy 가 "단순 스칼라 floor 대신 hemispheric 공식 재현 = 낮/밤 경계 및 극지점 점진 톤 그라데이션 차이로 발생할 이질감을 완벽 차단하는 타당한 결정" 으로 (B) 를 명시 지지. **순수주의 의심 해소** — terminator/극 톤 차이 (측정 §A1.2-3, 0.173 vs 0.046) 가 인지 가능 영역이라 (B) 가 과잉설계 아님이 외부 모델로 교차 확인됨. 단 §A1.8 재검토 조건 1 (qa 실 GUI 단순화 판정) 은 유지.
3. **데이터 SSoT 코드 상수 격리** [결정 4] — 표면/육지색 코드 상수 격리를 "물리 시뮬레이션 순수성 보존" 으로 합의.
4. **tier-c forceOverride 자동 우회 + `?surface=off` 회귀 baseline** — fps 보호 + 복구 baseline 인터페이스 호평.
5. **회전 0 전제 + normalMatrix 후속 계약** [결합 간과 축 부분 통과] — agy 가 "world normal == local normal 은 회전 0 절대 의존, 자전/axialTilt 도입 시 normalMatrix 필수" 를 Claude 와 동일 인지. 단 **방어적 어서션 추가 권고** (이견 3 으로 격상).

#### 이견 수용 (원안 수정)

1. **Soft Terminator (smoothstep 경계 완화) 1차 선반영** — Claude 원안은 terminator aliasing 을 §재검토 조건 3 (후속) 으로 분류. agy 가 "segments mid(12)/high(32) 의 곡면 법선 변화가 조밀하지 못해 `clamp(dot(N,L),0,1)` 단순 적용 시 경계가 톱니처럼 각짐 → `smoothstep(0.0, 0.1, dot(N,L))` Soft Terminator 를 설계에 포함" 권고. **수용 (격상)** — 추가 비용이 `clamp → smoothstep` 1줄이라 후속 분리보다 선반영이 효율적. **결정 2 의 광원식을 `shade = ambient_hemi + sun * smoothstep(0.0, SOFT_TERMINATOR_WIDTH, dot(N,L))` 로 확정** (DoD 2 에 흡수). `SOFT_TERMINATOR_WIDTH` 미학 상수 SSoT 추가.
2. **onBind Vector3 GC 회피 (tmpVector 재사용)** — Claude 원안 미명시. agy 가 "onBind 가 매 프레임×mesh 호출이라 sunDir 계산에서 매번 `new Vector3` alloc 시 GC 병목 → 팩토리 스코프 사전 할당 tmpVector 갱신·정규화 전달" 권고. **수용** — developer 인수인계 + Concrete Prediction (onBind 배선) 에 "tmpVector 재사용 (alloc 0)" 계약 명시.
3. **방어적 회전 어서션 (dev only)** — Claude 원안은 회전 0 전제를 주석 + 단위 테스트 계약으로만 박제. agy 가 "런타임에 mesh rotation/quaternion 적용 여부 체크 후 경고 throw 하는 방어적 어서션 추가" 권고. **수용 (dev-only)** — onBind 에서 `mesh.rotationQuaternion` 또는 `rotation` non-zero 감지 시 dev 빌드 `console.warn` (floating-origin assert 패턴 — `process.env.NODE_ENV` DCE). 단위 테스트 계약과 직교하는 런타임 가드.

#### Claude 재분석으로 기각한 외부 모델 제안

1. **noise 입력 좌표 modulo 클램핑 (정밀도 손실 방지)** (agy 보안 ⑤) — **기각**. 본 셰이더의 noise 입력은 `p = normalize(vLocalPos)` 단위 벡터 (|p| ≤ 1) 기반이다 (FRAGMENT_SHADER line 221). fbm/cell noise 입력 최대 스케일은 `p * craterDensity(14)` = 최대 |14| 로 부동소수점 정밀도 손실 영역 (≥ 1e5 류) 과 무관. starfield/ring-shader 도 동일 단위 벡터 패턴으로 무문제 실증. 좌표 bounding 은 이미 normalize 로 구조 보장 — 추가 modulo 불요. (agy 가 "입력 좌표가 커질수록" 조건부 제안 — 본 셰이더는 그 조건 미해당.)
2. **씬 dispose/재생성 (URL 플래그 런타임 변경 정합성)** (agy 구조 ①) — **비대상**. `?surface=off` 는 #756 §결정 4 (A) 대로 **생성 시점 분기 (URL-only, 런타임 토글 비목표)**. URL 변경 → 런타임 머티리얼 교체 시나리오 자체가 존재하지 않으므로 dispose/재생성 정합성 검토 불요. 광원 모델은 surface ON 경로에만 적용 — 무관.
3. **specular(0.05) 재현** (추가 검토 질문) — **기각 (무시)**. 단색 행성 specular (0.05,0.05,0.05) 는 미미한 하이라이트로 시각 인지 거의 0. #773 핵심은 diffuse 명암 (낮/밤/terminator) 일치이며, specular 재현은 과잉 (셰이더 복잡도 ↑, 시각 이득 ≈ 0). DoD 는 "diffuse 명암 일치" 로 충분.

#### 고유 발견 (범위 판정 — 후속 분리 후보)

1. **대기/구름 레이어 블렌딩 순서 + depth 우선순위** (agy 누락 ⑥-2) — **후속 분리 후보 (현재 비대상)**. agy 가 "지구 표면 위 투명 대기/구름 셰이더 mesh 겹침 시 알파 블렌딩/depth 우선순위 미정리하면 렌더 순서 오류" 지적. **현재 프로젝트에 대기/구름 mesh 가 미구현** 이므로 본 Amendment 범위 밖 (비목표와 직교 — #775 본문도 "구름 레이어 = 선택/후속"). 대기/구름 도입 시점에 별도 이슈로 분리 (그때 표면 셰이더의 log-depth 기록 § 핵심 위험 1 과의 정합 검토). 현재는 ADR §재검토 조건 5 로 맥락 박제 (즉시 이슈 생성은 mesh 부재로 맥락 빈약 → 도입 시 분리). 메인이 즉시 분리 vs 기록 최종 판단.

### A1.8 결과 · 재검토 조건

**기대 결과**:

- 지구/화성/목성/달 밤면 + terminator (단색 행성 일관), 태양 추종 명암.
- 지구 갈색/녹색 대륙 + 파란 바다 구분.
- 단색 23 body + 절차 디테일 무회귀, fps 회귀 0.

**재검토 조건**:

1. **(A) 스칼라 floor 로 충분** (qa 실 GUI 에서 (B) hemispheric 재현 이득 인지 불가) — (A) 로 단순화 (Amendment 2, up/sky uniform 제거).
2. **self-rotation / axialTilt 도입** — `vNormal` world matrix 변환 (normalMatrix uniform) 필요 → 옵션 (e) 전환 (셰이더 주석 계약 발동).
3. **terminator aliasing 잔존** — soft terminator (smoothstep, cross-validate 이견 1) 로 1차 완화했으나 segments=12 (mid) 에서 여전히 각지면 `SOFT_TERMINATOR_WIDTH` 확대 또는 per-pixel normal 보간 검토 (Amendment 2).
4. **다른 rocky body 추가** — 화성도 미래에 land mix 요구 시 rocky 분기 land 색을 body별 상수로 확장 (현재 earth 만 Rocky).
5. **대기/구름 레이어 도입** (cross-validate 고유 발견 1) — 지구 표면 위 투명 대기/구름 셰이더 mesh 도입 시 알파 블렌딩 + depth 우선순위 (표면 셰이더 log-depth § 핵심 위험 1 과의 정합) 검토 필요. **현재 대기/구름 mesh 미구현이라 본 Amendment 범위 밖** — 도입 시점에 별도 이슈로 분리 (맥락 박제용 기록).
   > ⏩ **결과 (2026-09-11, #1215 — Amendment 10, Accepted)**: **발동·처리.** 알파 = ALPHABLEND, log-depth 기록 필수, `disableDepthWrite` 는 블렌드 draw 에서 무효라 `true` 명시, LOD fade 창의 정렬 동률 결함은 정렬 키 치환으로 해소 — §A10.13. 위 원문은 소급 수정하지 않는다.

---

## Amendment 2 (2026-07-01) — 행성 self-rotation (자전) + 광원 world normal 옵션 e 전환 (#782)

- **상태**: Accepted (cross-validate 2026-07-01 — §A2.8 4축 박제 완료). 광원 모델 변경 + 프로젝트 시각 원칙 확장이라 §교차검증 박제 직후 1회 루틴 대상이었으며, cross-validate §A2.8 통합 후 Accepted 전이.
- **이슈**: [#782](https://github.com/coseo12/astro-simulator/issues/782) (type:feat, medium, group:B-render, 트랙 A 몰입)
- **형식**: Amendment 1 이 §A1.3 결정 1 에서 **"회전 0 전제 → self-rotation 도입 시 옵션 e 전환"** 을 명시 예비했다 (§A1.5 DoD 8 회전 계약, §A1.8 재검토 조건 2). 본 Amendment 2 는 그 예비된 전환의 실현이다. **일반 ADR Amendment** 로 시작하되, 광원 모델 (world normal) 변경 + snapshot 가드 대응이 다중 옵션 비교를 요구하므로 축별 비교 구조를 채택한다. (Forensic 5조건 중 runtime 측정 필수/DoD PASS 인데 회귀 2조건 미해당 — 회귀 수정이 아닌 신규 기능이라 일반 Amendment.)

### A2.1 배경 — Amendment 1 이 남긴 예비 전환점

Amendment 1 §A1.3 결정 1 은 광원 모델을 **"body mesh 회전 0 + uniform scaling → world normal == local normal"** 단순화 위에 세웠다. `vNormal`(local) 을 `normalMatrix` 변환 없이 광원 dot 에 직접 사용 (옵션 e 회피). 이 단순화는 3중 가드로 박제됐다:

1. 셰이더 주석 (`procedural-planet-shader.ts:30-32, 296-298`) — "회전 0 전제, 도입 시 옵션 e".
2. onBind dev-only 회전 어서션 (`:559-578`) — mesh rotation non-zero 시 `console.warn` (cross-validate 이견 3 수용).
3. 단위 테스트 계약 (`procedural-planet-shader.test.ts:426-443`) — `normalMatrix` 부재 + `vNormal` 직접 사용 + 주석 계약 존재 검증.

self-rotation 도입은 이 3중 가드를 **의도적으로 발동**시킨다 — 즉 본 Amendment 는 가드가 "감지하려고 설계된 바로 그 변경"이다. 광원 모델을 옵션 e (world normal) 로 전환해야 어서션이 해소되고 명암이 자전과 무관하게 태양을 정확히 추종한다.

**self-rotation 미구현의 현 상태** (이슈 실측 확인):

| 요소                     | 현재                                                                                                                                                                                      |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `rotationPeriod` 데이터  | **없음** (`solar-system.json` 에 orbit 공전 요소만)                                                                                                                                       |
| 자전 애니메이션 코드     | **없음** (`updateAt` mesh 루프는 `mesh.position` 만 갱신, `:1213`)                                                                                                                        |
| `axialTiltDeg` body 적용 | **없음** — ring tilt 전용 (`disc.rotation.x = π/2 + tiltRad`, uranus/saturn/neptune 3개만). 데이터 코멘트가 "본체 자전/텍스처 미구현이라 host 통합 불필요" 명시 (`solar-system.json:357`) |

### A2.2 코드베이스 실측 (설계 결정의 근거)

Grep/Read 로 확인한 구조적 사실 (재조사 불필요, 검증 완료):

1. **mesh 추적**: `meshes: Map<string, Mesh>` 가 high variant 의 유일 owner (`:561`). mid variant = `parent = highMesh` + `position.set(0,0,0)` (`:1986-1988`). low variant = `parent = highMesh` + `billboardMode = 7` (`:2194-2196`). **→ high mesh 에 rotation 적용 시 mid 는 parent transform 상속으로 자동 동기 회전** (LOD 동기 문제 자동 해소). low(billboard) 는 BILLBOARDMODE_ALL 이 orientation 을 카메라로 override 하므로 자전이 시각 무효 (표면 없는 quad — 회전 무의미, 무회귀).
2. **position vs rotation 독립성**: `updateAt` mesh 루프 (`:1208-1218`) 는 `mesh.position` 만 매 프레임 재기록 (floating-origin `toLocal` + tier scale). **rotation 은 이 루프가 절대 건드리지 않는다** → 자전 회전을 별도로 설정해도 position 갱신과 충돌 0. `mesh.scaling` 도 tier 전환에서만 조작 (`:930`), rotation 과 직교.
3. **satellite (달)**: worldPositions 가 sun-중심 절대 좌표라 달 mesh 는 **parent 상속이 아닌 독립 position** (`meshes.get('moon')` 도 worldPositions 루프에서 직접 갱신). 자전은 각 body 독립 — 달도 자기 mesh 에 독립 회전.
4. **time SSoT**: scene 은 `updateAt(jd)` 로 구동 (`instance.on('timeChanged', ({julianDate}) => solar.updateAt(julianDate))`, sim-canvas). `jd` (julianDate) 가 유일 시간 진실원 — `currentJd = jd` (`:1148`). timeScale 은 core `TimeController.tick(dt)` 이 흡수해 jd 증분에 반영됨 (`simulation-core.ts:315`). **→ 자전각을 `jd` 의 순수 함수로 계산하면 timeScale 자동 연동 + frame-rate 독립 + 결정적** (accumulate 불필요).
5. **⚠️ ring 자식 결합 (핵심 위험)**: ring disc 는 `disc.parent = host` (`ring-placeholder.ts:112`, `ring-shader.ts:658/702`). tier scale 전파 목적의 의도된 결합. **body mesh 에 직접 self-rotation 을 걸면 ring disc 가 body 자전과 함께 스핀** → ring axialTilt 가 매 프레임 회전축 주위로 wobble (R8 세로 고리 showcase 붕괴). jupiter (GasBands 표면 + rings) / saturn·uranus·neptune (단색 + rings) 전부 해당.

### A2.3 결정

#### 결정 1 — 회전 적용 구조 (mesh.rotation 직접 vs pivot node vs quaternion 합성, ring 결합 대응 포함)

axialTilt 로 기운 축 주위로 spin 해야 한다 (tilt ∘ spin 합성). 그리고 §A2.2-5 의 ring wobble 을 차단해야 한다.

| 축                | (a) host mesh 에 `rotation.y += ω·Δ` 직접 | (b) host mesh `rotationQuaternion = tilt ∘ spin` 직접 | (c) **spin 전용 자식 pivot node** (surface mesh 를 pivot 자식으로, ring 은 host 직속 유지) | (d) 부모 tilt pivot + 자식 spin                           |
| ----------------- | ----------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------ | --------------------------------------------------------- |
| axialTilt 합성    | ✗ y축만 (tilt 무시)                       | ✓ quaternion 합성                                     | ✓ pivot 이 tilt·spin quaternion 보유                                                       | ✓ 계층 분리                                               |
| ring wobble 차단  | ✗ ring 이 host 자식이라 함께 스핀         | ✗ 동일 문제                                           | ✓ **ring 은 host 직속 (spin pivot 밖) → tilt 유지·spin 미전파**                            | ✓ ring 을 tilt pivot 밑에 두면 tilt 추종 spin 회피 (복잡) |
| tier scale 독립   | ✓ (scaling 별개)                          | ✓                                                     | ✓ (pivot scaling=1, host.scaling 이 tier)                                                  | △ 2단                                                     |
| origin shift 독립 | ✓ (position 별개)                         | ✓                                                     | ✓ (pivot position=0, host.position 이 origin)                                              | ✓                                                         |
| mid variant 동기  | ✓ parent 상속                             | ✓                                                     | △ **mid 도 pivot 자식이어야 동기** (parent 재배선)                                         | △                                                         |
| 코드 표면         | 소                                        | 소                                                    | 중 (pivot node 신설 + surface/mid 재parent)                                                | 대                                                        |
| picking 무영향    | ✓                                         | ✓                                                     | △ pivot 이 picking 계층에 추가 (metadata bodyId 재확인)                                    | ✗                                                         |

→ **(b) `rotationQuaternion = tilt ∘ spin` 직접 채택 + ring 결합은 (c)-부분 (ring 을 spin 에서 격리) 로 대응**. 근거:

- **회전 합성은 (b) quaternion 이 최소**. `q = Quaternion.RotationAxis(tiltAxis, tiltRad) × Quaternion.RotationAxis(localSpinAxis, spinAngle(jd))` — axialTilt 로 pole 을 기울인 뒤 그 (기운) 축 주위로 spin. mesh.rotation.y 직접 (a) 는 tilt 를 표현 못 하고, pivot node (c/d) 는 picking 계층·mid 재parent 비용이 크다.
- **ring wobble 차단 = ring disc 를 spin 에서 격리**. 두 하위 옵션 비교 (§A2.3 결정 1-b 로 분리):

  | 하위 축        | (b-i) ring 을 host **비회전 wrapper** 밑으로 (host 는 spin 안 함, surface mesh 만 spin) | (b-ii) ring disc 에 **역회전 보정** (host spin 의 inverse 를 ring 에 매 프레임) | (b-iii) ring disc 를 host 자식에서 **분리** (독립 position 동기, satellite orbit line 패턴)    |
  | -------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
  | 구현           | host=위치+tilt wrapper, 표면 sphere=spin 자식 (구조 재편)                               | ring 매 프레임 `-spinAngle` (연산·drift 위험)                                   | ring 을 `updateAt` 에서 host scene 좌표로 position 동기 (기존 satelliteOrbitLines 패턴 재사용) |
  | ring tilt 보존 | ✓ (spin 밖)                                                                             | △ (역회전 float drift 잔존)                                                     | ✓ (host tilt 를 ring 생성 시 1회 반영)                                                         |
  | tier scale     | host.scaling 전파 유지                                                                  | 유지                                                                            | ✗ **ring 이 host.scaling 밖 → tier 전파 끊김** (재배선 필요)                                   |
  | 코드 표면      | 중 (surface mesh 를 host 자식 sphere 로 분리 = 대공사)                                  | 소 (but drift 위험)                                                             | 대 (ring tier scale 재설계)                                                                    |

  → **cross-validate 확정 (§A2.8 이견 수용 1)**: **(b-i) 계층 재편은 과설계, (b-ii) 역회전은 매 프레임 inverse 곱 + wobble 잔존 위험, (b-iii) 는 tier scale 끊김**. agy 권고 수용 — **scene graph 계층 노드 분리** 로 wobble 을 **구조적으로 0** (역회전 계산 자체 불필요). **최종 확정 구조**:
  - **ring 없는 body (대다수)**: `host` mesh 자체에 `rotationQuaternion = tilt ∘ spin` 직접 적용 (저비용, mid variant parent 상속 자동 동기).
  - **ring 있는 body (jupiter/saturn/uranus/neptune)**: `host` mesh (position/scale/origin owner) 아래에 2개 자식 노드 명시 분리:
    - **spin pivot** (`${id}-spin-pivot`) — 표면 sphere(high) + mid variant 를 자식으로 두고 `rotationQuaternion = tilt ∘ spin` 보유. body 자전.
    - **ring anchor** (`${id}-ring-anchor`, 비회전 TransformNode) — ring disc 를 자식으로 두어 tilt 만 반영 (`disc.rotation.x = π/2 + tiltRad` 기존 유지), spin 미상속 → **wobble 0**.

  Babylon TRS 상속이 spin 을 spin-pivot 자식(표면)에만 전파하고 ring-anchor(비회전)에는 전파하지 않아, 역회전 보정 없이 ring tilt 가 구조적으로 고정된다. **비용**: ring host 4개 한정 mid variant 재parent (spin pivot 자식) + picking metadata bodyId 재확인 (Concrete Prediction §A2.4 scene 배선 ~35–55 로 상향, ring host 만). §A2.7 재검토 조건 1 은 이 계층 비용이 실측 초과할 경우로 축소.

  > **구현 정정 (Amendment 2-i, #782 PR — 계층 위상 조정, 동일 보장 유지)**: 위 확정 구조는 host 를 **비회전 owner** 로 두고 표면(high)을 spin-pivot 자식으로 **재parent** 하는 위상을 명세했다. 그러나 실측 결과 high mesh 는 `meshes` Map 의 유일 owner 이자 position/scale/surface/picking/LOD-parent 역할을 동시에 지므로, 표면을 spin-pivot 자식으로 내리면 **tier scaling (`:930` `mesh.scaling.setAll`) / LOD parent (`:1425`) / picking metadata / position 루프 (`:1213`) 전반에 재배선 파급** → Concrete Prediction "picking/camera/orbit/tier/LOD 변경 0" 위배. **채택 위상 (동일 보장, 최소 파급)**: high mesh = position/scale/surface/**spin** owner 유지 (ring 없는 body 와 동일 경로 — host 직접 spin). ring disc 는 host 자식이 아닌 **ring-anchor (비회전 top-level TransformNode) 자식**으로 재parent 하고, updateAt 이 anchor 의 `position`/`scaling` 을 host 값으로 매 프레임 동기 (rotation 제외). ring 은 host 자전을 **애초에 상속하지 않으므로** (자식이 아님) wobble 이 구조적으로 0 — cross-validate 이 기각한 b-ii (역회전 매 프레임 곱) 는 사용 안 함, agy 가 우려한 b-iii "tier scale 끊김" 은 updateAt 2줄 (`anchor.scaling.copyFrom(host.scaling)` + position) 로 해소 (재설계 아님). **결과**: 확정 구조의 핵심 보장 (구조적 wobble 0 + 역회전 없음) 을 그대로 달성하면서 tier/LOD/picking 파급 0 (Concrete Prediction 정합). verify 실측 ring normal Δ: jupiter 1.2e-6°, saturn/uranus/neptune 정확히 0° (body spin π/2 진행 중). 재검토 조건 1 은 이 anchor 동기 2줄 비용이 실측 문제될 경우로 재정의.

- **tier scale / origin shift 독립성**: rotationQuaternion 은 `mesh.scaling` (tier), `mesh.position` (origin shift) 과 Babylon 변환 행렬에서 독립 성분 (TRS 분해). §A2.2-2 실측대로 position 루프가 rotation 을 건드리지 않으므로 충돌 0.

#### 결정 2 — 광원 옵션 e (world normal) 전환

Amendment 1 옵션 e (§A1.3 결정 1 표) 를 활성화. 회전이 생기면 `vNormal`(local) ≠ world normal 이므로 광원 dot 이 표면과 함께 회전해 명암이 자전을 따라 돌아버린다 (밤면이 태양을 안 따름). world normal 로 변환해야 명암이 태양 방향에 고정된다.

| 축                | (A) `uniform mat4 world` → `vNormal = (world × vec4(normal,0)).xyz`                                                              | (B) `uniform mat3 normalMatrix` (inverse-transpose) → `vNormal = normalMatrix × normal` |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| 정확성            | ✓ **uniform scaling + rotation (shear 없음)** 이면 world×normal 정규화로 충분 (§A2.2-2 tier scaling 은 uniform `scaling.setAll`) | ✓ 일반 (비균일 scale 포함) 정확 — 과잉                                                  |
| Babylon auto-bind | ✓ `world` 는 Babylon ShaderMaterial 표준 auto-bind uniform (worldViewProjection 과 동형)                                         | △ `world` 로부터 CPU 계산 or auto-bind 확인 필요                                        |
| 코드 표면         | 소 (uniform 1개 + vertex 1줄 + fragment normalize)                                                                               | 중 (normalMatrix 계산·전달)                                                             |
| vLocalPos 처리    | **local 유지** (절차 패턴이 mesh 와 함께 회전 = painted-on 표면)                                                                 | 동일                                                                                    |

→ **(A) `uniform mat4 world` 채택**. 근거:

- **uniform scaling 실측**: tier scale 은 `mesh.scaling.setAll(absoluteScaling)` (`:930`) 로 **등방(uniform)** — shear 없음. self-rotation 은 순수 회전 (scale 무관). uniform scale + rotation 조합에서 `normalize((world × vec4(normal,0)).xyz)` 는 normalMatrix (inverse-transpose) 와 동일 결과 (등방 scale 은 inverse-transpose 가 자기 자신의 상수배). **normalMatrix (B) 는 비균일 scale 대비용이라 과잉** — Amendment 1 표에서 옵션 e 를 "normalMatrix 필요 (회전 0 이라 과잉)" 로 기술했으나, 회전 도입 후에도 **uniform scale 이면 world matrix 로 충분** (normalMatrix 불요) — 이 정정을 Amendment 2 가 박제.
- `world` 는 Babylon `ShaderMaterial` 이 `worldViewProjection` 과 함께 표준 제공하는 auto-bind uniform (uniforms 배열에 `'world'` 추가 시 자동 주입).
- **vLocalPos 는 local 유지**: 절차 노이즈 (대륙/밴드/크레이터) 입력은 `normalize(vLocalPos)` (local) — 표면 패턴이 mesh 와 함께 회전해야 "표면에 그려진(painted-on)" 것으로 보인다. world 로 바꾸면 패턴이 공간 고정되어 mesh 가 패턴 속을 미끄러지는 오류. **vNormal 만 world 로, vLocalPos 는 local** — 이 분리가 핵심.
- **onBind sunDir 정합**: sunDir 은 이미 `normalize(sunPos_world − meshPos_world)` (world, §A1.3 결정 1 c). world normal 과 동일 좌표계라 dot 정합 — onBind 로직 무변경 (sunDir 계산부 그대로).

#### 결정 3 — `axialTiltDeg` body 자전축 적용 + 데이터 SSoT 재사용

기존 `axialTiltDeg` (ring 전용, 3개 body) 를 **body 자전축에도 적용**. ring host 와 body 가 **동일 값** 사용 (정합 — obliquity 는 물리적으로 하나).

- ring 은 `disc.rotation.x = π/2 + tiltRad` 로 이미 사용 → body spin 축도 동일 `axialTiltDeg` 로 tilt. **데이터 SSoT 1값이 ring + body 양쪽 구동** (drift 0).
- 신규 body 값 추가 필요 (자전하는 모든 표면/단색 body): earth 23.44°, mars 25.19°, jupiter 3.13°, moon 6.68° (궤도면 기준) 등. **축 방위각 (azimuth)** 은 uranus 코멘트 (`:527`) 대로 **world X 고정 근사** (pole RA/Dec 미사용) — ring 이 이미 쓰는 근사 답습 (Visual Fidelity rendering-only, 사실 pole 정렬은 후속).

#### 결정 4 — `rotationPeriod` 데이터 (단위·부호·범위)

| 축              | (A) 시간 단위 (hours)                               | (B) 일 단위 (days)         | (C) 초 단위 (seconds) |
| --------------- | --------------------------------------------------- | -------------------------- | --------------------- |
| NASA/JPL 직접성 | ✓ sidereal rotation period 흔히 hours (지구 23.93h) | △ 금성 243일 등은 day 자연 | ✗ 큰 수               |
| 역행 부호       | 음수 (금성 −5832.5h, 천왕성 −17.24h)                | 음수 (금성 −243d)          | 음수                  |
| jd 연동         | `ω = 2π / (period_h / 24) [rad/day]`                | `ω = 2π / period_d`        | 변환                  |

→ **(A) 시간(hours) 단위 채택** — `rotationPeriodHours`. NASA sidereal rotation period 직접 표기 (지구 23.9345h). `ω[rad/day] = 2π × 24 / rotationPeriodHours`. 스키마: `rotationPeriodHours: z.number().refine(v => v !== 0).optional()` (0 금지 — division-by-zero 차단. 미지정 body 는 자전 없음 = 현행 정지 유지, 하위 호환).

> **각주 (구현 시 정정, #782 PR — 규약 i 채택)**: 본 초안은 "역행 자전 = 음수 period" 를 명시했으나, **기존 데이터와 충돌**한다. `axialTiltDeg` 는 이미 **IAU obliquity 규약 (0~180)** 을 쓴다 (uranus 97.77° = 90° 초과 = 역행이 tilt 에 내재, venus 177.36°, saturn 26.73° — R8 ring tilt 데이터). 여기에 period 부호까지 음수로 주면 **방향 이중 적용** (uranus 가 오히려 prograde 로 뒤집힘). 따라서 **규약 (i) 채택**: `axialTiltDeg` = 물리 obliquity (0~180, 기존 데이터 일관), `rotationPeriodHours` = **양수 magnitude** (부호 없음). 자전 방향(역행)은 tilt (obliquity>90) 에서 창발한다 — pole 이 뒤집혀 양수 spin 이 역행으로 보인다. 이중 계산 없음 + 기존 uranus/venus/saturn/neptune obliquity·ring tilt 데이터 무수정. loader 스키마는 `.positive()`/`.nonnegative()` 대신 `.refine(v => v !== 0)` 만 (음수 허용 — 미래 규약 (ii) 전환 여지, cross-validate 고유 발견 3). **DoD #3 (금성/천왕성 CW) 을 verify 로 실증** (browser-verify-782-rotation.mjs — 전 9 body PASS: venus/uranus CW, 나머지 CCW, measured tilt = obliquity 정확 일치, deltaErrPct 0%). 초안의 음수 period 표기는 폐기.

- **데이터 대상**: 표면 4개 (earth/mars/jupiter/moon) + major body 전체 (mercury/venus/saturn/uranus/neptune) + moon = 9개. 위성·왜소행성·혜성은 부재 시 자전 안 함 (점진 확장, R-Phase).

#### 결정 5 — 자전각 = jd 순수 함수 (accumulate 금지)

`spinAngle(jd) = ((jd − epoch) × ω) mod 2π` (§A2.2-4). **매 프레임 누적(`angle += ω·Δ`) 금지** — 누적은 (1) frame-rate 의존 (2) float drift 누적 (3) timeScale 변경 시 불연속. jd 순수 함수는 결정적 + timeScale 자동 연동 + `?t=<jd>&speed=0` 로 **완전 재현 가능** (snapshot 가드 대응 결정 7 의 기반).

#### 결정 6 — onBind 회전 어서션 처리 + reviewer once-guard (#776)

self-rotation 도입 후 회전 non-zero 가 **정상**이 되므로 Amendment 1 의 "회전 감지 → warn" 어서션은 목적이 뒤집힌다.

| 축                | (A) 어서션 제거 | (B) **의미 전환**: "world uniform 배선 누락 감지" | (C) 유지 (회전 정상이므로 매 프레임 발화 — 금지) |
| ----------------- | --------------- | ------------------------------------------------- | ------------------------------------------------ |
| 목적              | 가드 소멸       | 새 회귀 (world normal 미배선) 감지                | 잘못 (spam)                                      |
| once-guard (#776) | N/A             | ✓ 프레임당 누적 방지 (once)                       | ✗                                                |

→ **(B) 의미 전환 + reviewer once-guard 채택**. 어서션을 "**world uniform 미배선 or vLocalPos==vNormal 오용 감지**" 로 전환 — 옵션 e 배선이 빠지면 (셰이더가 여전히 local normal 사용) 회전 시 명암이 돌아버리는 회귀를 dev 빌드에서 조기 감지. **reviewer #776 once-guard**: `let warned = false` 플래그로 최초 1회만 `console.warn` (프레임당 mesh당 누적 spam 차단). dev-only (`NODE_ENV !== 'production'` DCE).

#### 결정 7 — snapshot 가드 (r1-guard / verify:\*) 대응

자전은 매 프레임 canvas 픽셀을 바꾼다 → 픽셀 baseline flaky 위험. **실측 결과 위험 낮음**:

- **r1-guard 는 canvas 미측정**: `r1-ui-regions.mjs` 는 `[data-r1-region]` UI 영역 (top-nav/shortcut-bar/hud-\*) 만 clip 캡처 (`r1-ui-regression-guard.mjs:375`). 천체 canvas 픽셀은 baseline 대상 아님 → 자전 직접 영향 0. (반투명 HUD 가 canvas 위 합성되나 hud chip 은 `bg-void@α0.85` backing 으로 canvas 휘도 무관 — #749 fix.)
- **결정적 재현 수단 존재**: `?t=<jd>&speed=0` 로 julianDate 고정 (결정 5 순수 함수) → 자전각 결정적. 임의 snapshot 을 프레임 독립으로 캡처 가능.

| 축               | (A) `?rotate=off` URL flag (surface=off 패턴)          | (B) `?t=<jd>&speed=0` 로 프레임 고정 (기존 param) | (C) 자전 결정적 시드 (jd 순수 함수 — 이미 결정 5) |
| ---------------- | ------------------------------------------------------ | ------------------------------------------------- | ------------------------------------------------- |
| 신규 코드        | parse-rotate-mode.ts + scene 옵션 (surface 동형 ~35줄) | 0 (기존 t/speed param)                            | 0 (결정 5 내재)                                   |
| verify 무회귀    | 자전 완전 정지 (기존 정지 baseline 재사용)             | jd 고정 → 자전각 고정 (정지 아님, 특정 각)        | 동일                                              |
| 표면/광원 verify | 무영향 (surface 별개)                                  | 무영향                                            | 무영향                                            |

→ **(A) `?rotate=off` + (C) 결정적 시드 병행 채택**. 근거:

- **(C) 는 자동 (결정 5 순수 함수)** — 추가 비용 0. jd 고정 시 자전각 결정적.
- **(A) `?rotate=off`** 는 저비용 (surface=off 패턴 복제 ~35줄) 로 **완전 정지 baseline** 제공 — 자전 도입 전 픽셀과 동일 (회귀 격리). 신규 verify (browser-verify-782-rotation) 는 rotate ON 에서 자전각 이동을 측정하고, 기존 픽셀 민감 가드는 `?rotate=off` 로 자전 격리 가능. **`?rotate=off` = 자전 도입 전 100% 복귀** (Amendment 1 `?surface=off` 철학 답습).
- **r1-guard baseline 재생성 불요** (canvas 미측정) — 단 자전으로 반투명 HUD 뒤 canvas 휘도가 미세 변동할 수 있어 qa 가 r1-guard PASS 실측 확인 (backing α0.85 로 무영향 예상, #749 정합).

### A2.4 Concrete Prediction (구현 후 `git diff --stat` 실측 재현)

| 영역                    | 파일                                                               | 예측 라인          | 근거                                                                                                                                                                                                                                                                                                                                                                      |
| ----------------------- | ------------------------------------------------------------------ | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **데이터**              | `packages/shared/data/solar-system.json`                           | ~8–20 신규 값      | `rotationPeriodHours` 최소 4 (earth/mars/jupiter/moon) ~ 권장 major 전체 (+mercury/venus/saturn/uranus/neptune ≈ 9). `axialTiltDeg` 신규 값 (earth 23.44/mars 25.19/jupiter 3.13/moon 6.68 등 — 기존 3개 재사용)                                                                                                                                                          |
| **loader 스키마·타입**  | `solar-system-loader.ts`                                           | ~8–14 변경         | `rotationPeriodHours: z.number().refine(≠0).optional()` + `LoadedCelestialBody.rotationPeriodHours?` + map 전달 (axialTiltDeg 동형 3줄 패턴)                                                                                                                                                                                                                              |
| **scene 자전 배선**     | `solar-system-scene.ts` (`updateAt`)                               | ~35–55 변경        | mesh 루프 (`:1213`) 인접에 spinAngle(jd) → `rotationQuaternion = tilt ∘ spin` 설정 (표면 body + 자전값 있는 body). **ring host 4개는 spin pivot + ring anchor 계층 노드 분리** (cross-validate 이견 수용 1 — inverse 보정 아님). `tmpSpinQuat`/`tmpTiltQuat` 팩토리 스코프 재사용 (alloc 0, cross-validate 고유 발견 1). epoch 기준 각 (CPU float64 — 셰이더에 jd 미전달) |
| **셰이더 옵션 e**       | `procedural-planet-shader.ts` (VERTEX + uniforms)                  | ~6–12 변경         | `uniform mat4 world` + `vNormal = normalize((world × vec4(normal,0)).xyz)` (VERTEX). uniforms 배열 `'world'` 추가. vLocalPos 는 local 유지. **jd/큰 수 uniform 미전달 계약 주석** (cross-validate Q3 회귀 가드 — 미래 시간 기반 셰이더 효과 추가 시 float32 정밀도 손실 차단)                                                                                             |
| **onBind 어서션 전환**  | `procedural-planet-shader.ts` (createProceduralPlanetMaterial)     | ~10–20 변경        | 회전 감지 → world 배선 감지 의미 전환 + once-guard (reviewer #776)                                                                                                                                                                                                                                                                                                        |
| **JS 미러 계약 갱신**   | `procedural-planet-shader.ts` (lightingShadeMirror 주석)           | ~4–8 변경          | 미러 식 자체 불변 (N 을 인자로 받음) — "N 이 world normal" 계약 주석 갱신. Rocky/desert 미러 무변경                                                                                                                                                                                                                                                                       |
| **`?rotate=off` flag**  | `apps/web/src/core/parse-rotate-mode.ts` (신규) + `sim-canvas.tsx` | ~35 신규 + ~5 변경 | parse-surface-mode.ts 동형 복제 + scene 옵션 `selfRotation?: boolean`                                                                                                                                                                                                                                                                                                     |
| **scene 옵션 타입**     | `solar-system-scene.ts` (`SolarSystemSceneOptions`)                | ~2 변경            | `selfRotation?: boolean` (surfaceDetail 동형)                                                                                                                                                                                                                                                                                                                             |
| **단위 테스트**         | `procedural-planet-shader.test.ts`                                 | ~30–60 변경        | 회전 0 계약 테스트 (`:426-443`) → **옵션 e 계약으로 반전** (`world` uniform 존재 + `vNormal` world 변환). 광원 미러 world normal 계약 주석                                                                                                                                                                                                                                |
| **신규 browser verify** | `apps/web/scripts/browser-verify-782-rotation.mjs` (신규)          | ~120–180 신규      | 자전각 측정 (t 두 시점 mesh.rotationQuaternion Δ) + axialTilt 확인 + 역행 부호 + ring wobble 0                                                                                                                                                                                                                                                                            |

**핵심 예측**:

- **`updateAt` mesh position 루프 (`:1213`) 무변경** — 자전은 인접에 rotation 설정 추가, position 식 자체 불변 (floating-origin 계약 §3 위반 0). 초과 시 = 자전이 position 좌표 파이프 침범 (재검토).
- **picking / camera / orbit / tier / LOD 변경 0** — 자전은 rotation 성분만, mesh 기하/metadata/position/scaling 불변 (#713 bodyId 역매핑 무영향). mid variant 는 parent 상속으로 자동 동기 (재parent 0).
- **광원 uniform +1 (`world`)** — normalMatrix 불요 (uniform scale 실측, 결정 2). uniform 2개+ 추가 시 = 과설계 신호.

### A2.5 DoD (측정 가능 — 실 Chrome GUI 필수, CRITICAL #3 + 헤드리스 false positive 교훈) — §최종 메시지 표 참조

측정 가능 DoD 는 스프린트 계약용으로 별도 표 (developer 인수인계 + 최종 메시지) 에 박제. 각 기준에 측정 방법 부착. 요지:

1. 자전각 = jd 순수 함수 (실측 ω ±5%) 2. axialTilt body 적용 (23.4° 등) 3. 역행 부호 (금성/천왕성) 4. #773 무회귀 (world normal 후 밤면<낮면 단조, terminator 태양 추종) 5. onBind 어서션 해소 (warn 0) 6. ring wobble 0 7. fps 회귀 0 (tier-c) 8. #756 표면 무회귀 9. snapshot 가드 대응 (`?rotate=off` + r1-guard PASS).

### A2.6 §Visual Fidelity 의무 체크리스트 4항목 (principles.md §1)

- [x] **데이터 SSoT 보존** — `rotationPeriodHours`/`axialTiltDeg` 는 **물리 실측 데이터** (NASA/JPL sidereal period + obliquity) 라 `solar-system.json` 데이터 SSoT 에 정당 추가 (rendering-only 아님 — 표면 타입/육지색과 달리 실측 물리량). 자전각 계산은 rendering-only (mesh rotation). 축 방위각은 world X 근사 (ring 답습, rendering 왜곡 허용).
- [x] **rendering 시점 분리** — 자전은 `mesh.rotationQuaternion` (scene 레이어) 단독. physics 엔진 (Rust+wasm) 은 heliocentric 절대 position 만 산출 — body 자전은 적분 무관 (자전은 공전 궤도에 영향 0, Newtonian point-mass). P11-A 좌표 계약 위반 0.
- [x] **사용자 D-T2 가이드** — 자전 주기/축은 실측값 (Info 패널 표기 가능 대상). 자전 애니메이션은 시각 표현 — focus/Info 패널은 실측 rotationPeriod/obliquity 표기 (표면 디테일과 달리 실측이라 표기 정당, 후속 UI 여지).
- [x] **점유율 / 사실 비율 baseline** — 자전은 rotation 성분만 → mesh 크기/위치/scaling 불변 (diameter 식 무변경). px diameter / 점유율 / 분리 마진 영향 0. r1-guard baseline 은 canvas 미측정이라 재생성 불요 (결정 7).

### A2.7 결과 · 재검토 조건

**기대 결과**: 지구 등 표면 4개 + major body 가 자전축 기울어진 채 자전 (실 Chrome GUI). 금성/천왕성 역행. #773 광원 밤면/terminator 가 자전 중에도 태양 정확 추종 (옵션 e). ring wobble 0. fps 회귀 0. #756 표면 무회귀.

**재검토 조건**:

1. **ring wobble 잔존** (결정 1 ring 격리 방식이 불충분) — cross-validate 질문 결과 + qa 실측으로 격리 구조 재선택 (Amendment 3).
2. **비균일 scale 도입** (미래 tier 가 비등방 scale) — 옵션 e 를 normalMatrix (B) 로 승격 (결정 2 uniform 전제 발동).
3. **축 방위각 사실성 요구** — 현재 world X 근사 (ring 답습). pole RA/Dec 정렬 요구 시 후속 (uranus §위험 #6 주석 계약 연장).
4. **자전 속도 체감 부적절** — 실제 자전 주기는 timeScale 기본(86400=1일/초) 에서 지구 1회전/23.9초 = 빠름. 시각 체감 조정 (rendering-only spin scale) 요구 시 Amendment (데이터 SSoT 불변, rendering 배수만).

### A2.8 교차검증 반영 사항 (cross-validate 대기 — Provisional)

**호출 전 Claude 편향 셀프 체크** (4종):

- **낙관적 일정** (ring wobble 차단 구조를 "저비용 inverse 보정" 으로 과소평가 의심 — 결정 1 이 미결정 개방 상태) — **미통과 의심** → cross-validate 명시 질문 삽입.
- **결합 간과** (self-rotation ↔ ring 자식 결합 ↔ 광원 world normal ↔ tier uniform scale 4중 결합. §A2.2 에서 실측했으나 ring 격리는 미결정) — **미통과 의심** → 명시 질문.
- **폐기 프레이밍** (Amendment 1 "회전 0 전제" 를 폐기 — 예비된 전환이라 정당, 통과 예상).
- **순수주의** (jd 순수 함수 자전각 = frame-rate 독립 결정성 선호가 과잉인가 — accumulate 대비 명백 우월, 통과 예상).

**cross-validate 명시 질문** (미통과 의심 2축):

1. (결합 간과) self-rotation body 의 ring disc wobble 을 **최소 비용/최소 위험**으로 차단하는 구조는? (b-i 계층재편 / b-ii ring inverse spin / b-iii ring 분리 / anchor TransformNode 중)
2. (낙관적 일정) 옵션 e 에서 `uniform mat4 world` 로 충분한가, 아니면 uniform scale 임에도 `normalMatrix` 가 안전한가? (등방 scale + 순수 회전 전제 검증)
3. jd 순수 함수 자전각 (`spinAngle = (jd−epoch)×ω mod 2π`) 의 float 정밀도 — jd 가 큰 수 (2.4e6+) 라 `(jd−epoch)` 뺄셈 후 mod 가 정밀도 손실 없는지?

#### 교차검증 수행 결과 (Antigravity `agy`, 2026-07-01, outcome=applied, exit 0, plan_bypass=false, rollback_failed=false)

로그: `.claude/logs/cross-validate-architecture-20260701-173125.log`.

##### 합의 (셀프 체크 통과 확인 / 현재 설계 유지)

1. **Q2 — `uniform mat4 world` 로 충분 (normalMatrix 불요)** [결정 2, 낙관적 일정 축 통과] — agy: "자전/궤도 변환에 비등방 변형(shear/non-uniform scale)이 없고 구형 대칭만 유지되므로, 고비용 `inverse-transpose(normalMatrix)` 대신 가벼운 `world` 행렬 곱 후 `normalize` 채택은 최적화". Claude 의 "등방 scale + 순수 회전 → world matrix 로 충분" 판단이 외부 모델로 교차 확인됨.
2. **jd 순수 함수 자전각 = 결정성** [결정 5, 순수주의 축 통과] — agy: "매 프레임 `angle += ω·dt` 누적은 frame drop / float drift / timeScale 변경 시 렌더 깨짐 발생. jd 순수 함수 채택은 훌륭한 시간 결정성(deterministic replay)". accumulate 금지 결정 지지.
3. **데이터 SSoT 격리** — 물리 실측(rotationPeriod/obliquity)과 rendering-only(surfaceType/land color) 분리를 "물리·그래픽 엔진 완전 디커플링" 으로 합의.

##### 이견 수용 (원안 수정)

1. **Q1 — ring wobble 차단: b-ii(ring inverse spin) 지양 → `Spin Pivot Node + Ring Anchor Node` 명시 계층 분리 채택** [결합 간과 축] — Claude 원안은 "1차 최저 위험 = b-ii (ring disc 에 host spin inverse quaternion 매 프레임 곱)" 로 기울었다. agy 는 "b-ii 역회전 보정 / anchor 분리는 시각적 정상 작동 가능하나 **scene 그래프 상 명확한 anchor 계층 정의가 누락**. `Host Node(translation/scale/tilt)` 하위에 `Spin Pivot Node(자전용)` + `Ring Anchor Node(비자전용)` 명시 분리가 **장기 유지보수 + scene graph 순수성** 관점에서 훨씬 안전 — 셰이더 단 복잡한 역회전 행렬 연산 배제" 로 권고. **수용 (결정 1 확정)** — b-ii 역회전은 "셰이더/CPU 매 프레임 inverse 곱 + wobble 잔존 위험" 이 있고, 계층 노드 분리는 Babylon scene graph 의 자연스러운 TRS 상속으로 wobble 을 **구조적으로 0** 으로 만든다 (역회전 계산 자체가 불필요). **결정 1 을 다음으로 확정**: ring 을 가진 body (jupiter/saturn/uranus/neptune) 는 `host` mesh (position/scale owner) 아래에 (a) **spin pivot** — 표면 sphere(high) + mid variant 를 자식으로 두고 tilt∘spin quaternion 보유, (b) **ring anchor** — 비회전 TransformNode, ring disc 를 자식으로 두어 tilt 만 반영·spin 미상속. ring 없는 body 는 host mesh 직접 spin (pivot 불요 — 저비용 유지). **개방 결정 → 확정 결정으로 전이** (Amendment 2 §A2.7 재검토 조건 1 은 이 계층 구조가 mid variant 재parent / picking metadata 재확인 비용을 실측 초과할 경우로 축소).
   - **비용 재평가 (낙관적 일정 축 정정)**: 계층 노드 분리는 mid variant 를 spin pivot 자식으로 재parent + picking metadata bodyId 재확인이 필요 (Concrete Prediction §A2.4 scene 배선 예측을 ~20–40 → **~35–55 로 상향**, ring host 4개 한정). developer 는 ring 없는 body (대다수) 는 host 직접 spin (저비용), ring host 만 pivot 계층 (구조 격리) 의 **2-경로** 구현.

##### Claude 재분석으로 정정한 외부 모델 제안

1. **Q3 — "절대 jd 를 셰이더 내부로 전달 말라" (🔴 중요 위험 지적)** — **부분 기각 (전제 정정) + 가드 수용**. agy: "jd ~2.4e6 를 GLSL 단정밀도(float32, 유효 7자리)로 넘겨 `jd-epoch` 연산 시 하위 비트 손실 → jittering 100% 발생. CPU(float64)에서 `spinAngle mod 2π` 완료 후 `uSpinAngle` 스칼라/quaternion 만 uniform 전달". **정정**: 본 설계(§A2.2-4, 결정 5)는 **이미 자전각을 JS(CPU float64)에서 계산해 `mesh.rotationQuaternion`(CPU) 으로 적용** — 셰이더는 jd 를 애초에 받지 않는다 (옵션 e 는 mesh rotation 을 `world` matrix 로 반영, jd 무관). agy 의 경고는 "셰이더에서 jd 연산" 이라는 **미해당 전제(strawman)** 에 대한 것. **실측 검증** (`_debug-782-jd-precision-tmp.mjs`, volt #66 sanity check, 측정 후 rm): JS float64 에서 jd=2.46e6(2026년)~3.0e6(먼 미래) 전 구간 프레임당 Δ각도 오차 **≤ 3.1e-8°**, jd float64 ULP→자전각 **≈1.7e-7°** (육안 임계 ~0.1° 대비 **6자릿수 여유**). jitter 없음 확정. **단 가드는 수용** — agy 지적의 정당한 핵심("jd 를 float32 로 넘기면 위험")을 **회귀 방어로 박제**: 셰이더에 jd/큰 수 uniform 을 넘기지 않는다는 계약을 셰이더 주석 + 단위 테스트에 명시 (미래 개발자가 시간 기반 셰이더 효과 추가 시 jd 직접 전달 회귀 차단). Concrete Prediction 셰이더 옵션 e 항목에 흡수.

##### 고유 발견 (범위 판정)

1. **onBind GC 회피 — `tmpQuaternion` 도 팩토리 스코프 정적 바인딩** — **수용 (계약 강화)**. agy: "onBind 는 매 프레임×mesh 실행이라 내부 `Vector3`/`Matrix`/`Quaternion` 동적 alloc 시 GC 병목. `tmpVector` 재사용 언급됐으나 **인터페이스 계약 수준에서 정적/렉시컬 스코프 격리 명시** 필요". Amendment 1 이 `tmpSunDir` 재사용(alloc 0)을 이미 박제했고, Amendment 2 의 spin quaternion 계산도 동일하게 팩토리 스코프 `tmpSpinQuat`/`tmpTiltQuat` 재사용 (매 프레임 alloc 0). developer 인수인계 + Concrete Prediction scene 배선 항목에 명시.
2. **대기/구름 레이어 renderingGroupId/alphaMode 주입 훅** — **비대상 (기존 §A1.8 재검토 조건 5 재확인)**. agy: "후속 반투명 대기/구름 mesh 중첩 시 표면 셰이더 log-depth + 알파 블렌딩 렌더 큐 우선순위 충돌 가능 — 머티리얼 팩토리에 `renderingGroupId`/`alphaMode` 주입 여지 확보". **Amendment 1 §A1.8 재검토 조건 5 + §고유 발견 1 에서 이미 "대기/구름 mesh 미구현이라 범위 밖, 도입 시 분리" 로 박제** — Amendment 2 도 동일 (self-rotation 은 대기 레이어 무관). 현재 mesh 부재라 즉시 이슈 생성은 맥락 빈약 → §A2.7 재검토 조건에 유지. 자전 자체는 renderingGroupId 무관 (rotation 성분만).
3. **역행 자전 스키마 음수 명문화** — **수용 (결정 4 명시 강화)**. agy: "`rotationPeriodHours` 음수(금성 -5832.5h) 표기 시 zod 에 `.positive()` 같은 제약이 남아 오류 안 나도록 사전 체크". 결정 4 는 이미 `.refine(v => v !== 0)` (0 만 금지, 음수 허용) 명시 — agy 지적은 "`.positive()` 실수 방지" 로, developer 인수인계에 "**음수 허용 (역행), 0 만 금지** — `.positive()`/`.nonnegative()` 사용 금지" 명문화.

**호출 전 Claude 편향 셀프 체크 통과 여부** (1줄): 낙관적 일정 축은 **미통과** (Q1 ring 계층 비용을 b-ii 저비용으로 과소평가 → agy 이견 수용으로 pivot 계층 + 비용 상향 정정). 결합 간과 축은 **부분 통과** (ring 결합 실측했으나 격리 구조는 agy 권고로 확정). 순수주의/폐기 프레이밍 축 통과.

**→ 상태 전이: Provisional → Accepted (cross-validate 2026-07-01)**. §A2.3 결정 1 을 pivot 계층 확정으로 갱신 (위 이견 수용 1).

---

## Amendment 3 (2026-07-04) — 지구 디테일: 극관 + biome 위도 색 변화 (#783)

- **상태**: Accepted (cross-validate 2026-07-04 — §A3.8 통합 완료)
- **이슈**: [#783](https://github.com/coseo12/astro-simulator/issues/783) (type:feat, medium, group:B-render, #775 후속 — 사용자 관찰 2026-07-01 "지구가 지구 같지 않음")
- **형식**: **Amendment** (신규 ADR 기각) — 판단 근거는 §A3.3 결정 1. 일반 Amendment (forensic 비대상 — 회귀가 아닌 신규 시각 기능, runtime 측정으로 결정이 갈리는 가설 경합 없음).

### A3.1 배경 — #775 가 남긴 "1차 비목표" 의 실현

Amendment 1 §A1.3 결정 4 의 rocky 분기 (`col = mix(baseColor, landColor, landMask)`) 는 ocean↔land **2색뿐** 이며, 결정 4 GLSL 스케치에 `// (선택, 후속 가능) 해안선 대비 / 극관 — 1차 비목표` 로 극관을 명시 예비했다. 본 Amendment 3 은 그 예비된 후속의 실현이다 (Amendment 2 가 A1 의 "옵션 e 전환" 예비를 실현한 것과 동형 관계).

사용자 관찰 (#783): 실제 지구의 시각 상징 (흰 극관 / 다양한 대륙색) 부재로 사실감 부족. 제약 (이슈 계약): 단일 ShaderMaterial high/mid 공유 / 에셋 0 절차적 / if-else / 데이터 SSoT 보존 (rendering-only 코드 상수) / 보라·마젠타 anti-pattern 회피 / #773 광원 shade 최종 곱 유지.

### A3.2 코드베이스 실측 (설계 결정의 근거 — 재조사 불필요)

1. **`p.y` = sin(위도) — "정규화된 위도" 가 아니다 (이슈 판단 요청 4-c 실측)**. body sphere 는 `MeshBuilder.CreateSphere` (`solar-system-scene.ts:2116/:2169`) — Babylon 구는 pole 이 **local ±Y**. fragment 의 `p = normalize(vLocalPos)` 는 단위 구면 좌표이므로 `p.y ∈ [−1,1] = sin(latitude)` (선형 위도 아님 — 60° 에서 0.866, 75° 에서 0.966). **위도 임계 상수는 전부 sin-space 로 박제** 하며 상수 주석에 대응 각도를 병기한다. gas-bands 분기가 이미 `float latitude = p.y` 로 동일 좌표를 사용 (#782 Amendment 2 에서 "local Y = 실제 자전축(pole) 정렬" 확정 — 선례).
2. **자전 불변 (#782 정합)**: spin quaternion 은 local Y 축 회전 → local 정점 좌표 `vLocalPos` 는 불변이고 패턴이 mesh 와 함께 돈다 (painted-on). `abs(p.y)` 위도 밴드/극관은 **자전축 대칭이라 자전해도 위도가 변하지 않는다** — 극관이 흔들리거나 미끄러질 구조 자체가 없음. tilt 도 mesh rotation 이라 local 불변.
3. **rocky 분기는 earth 전용** (현재 `SURFACE_TYPE_BY_BODY` 에서 Rocky = earth 1개) — rocky 분기 수정은 mars(desert)/jupiter(gas-bands)/moon(cratered) 분기 식에 영향 0 (같은 fragment 소스가 재컴파일되지만 타 분기 식 불변 → 픽셀 불변).
4. **`continents = fbm(p * 2.4)` 가 rocky 분기에서 이미 계산됨** — biome 경계 jitter 소스로 재사용 가능 (추가 noise 샘플 0, §A3.3 결정 3).
5. **결정적 측정 수단 존재**: `?rotate=off` (parse-rotate-mode.ts, #782) 로 selfRotation=false → rotationStates 빈 Map → mesh rotation identity → **local Y = world Y = 화면 세로축** (tilt 23.44° 오염 제거) + `&speed=0&t=<jd>` 프레임 고정. 극관/biome 밴드가 disk 세로축을 따라 결정적으로 샘플링 가능.

### A3.3 결정

#### 결정 1 — 형식: #756 Amendment 3 (신규 ADR 기각)

| 축               | (A) 본 ADR Amendment 3                                                                                                    | (B) 신규 ADR (`20260704-783-earth-detail.md`)                                             |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| 선례 정합        | ✓ #775 (rocky 분기 확장) 가 Amendment 1 로 처리된 직접 선례. A1 결정 4 가 "극관 — 1차 비목표" 로 본 건을 예비             | ✗ #774 가 신규 ADR 인 이유 (신규 모듈 `sun-shader.ts` + 광원 모델 정반대) 가 본 건에 부재 |
| 모듈/아키텍처    | ✓ 신규 모듈 0 — 기존 rocky 분기 내부 식 + rendering-only 미학 상수 확장 (아키텍처 결정 없음)                              | △ 결정 대상이 색 체계 상수 설계라 ADR 4섹션 (배경/후보/결정/재검토) 독립 파일 밀도 미달   |
| 결정 이력 연속성 | ✓ rocky 분기의 전 결정 이력 (§결정 5 → A1 결정 4 → A3) 이 한 파일에 수렴 — 미래 rocky 수정자가 단일 문서로 전체 맥락 회수 | ✗ rocky 분기 이력이 2 파일로 분산                                                         |
| 파일 비대        | △ 632 → ~800 줄 (수용 가능 — 셰이더 .ts 자체가 824줄)                                                                     | ✓ 분리                                                                                    |

→ **(A) Amendment 3 채택**. "범위/색 체계 결정이 크다" (이슈 판단 요청 1) 는 신규 ADR 근거로 불충분 — 크기가 아니라 **결정의 종류** (신규 모듈/광원 모델 = 신규 ADR, 기존 분기 확장 = Amendment) 가 분기 기준이다 (#774 vs #775 선례 대조).

#### 결정 2 — 범위: Tier 1 한정 (극관 + biome), Tier 2 후속

| 항목                                 | 포함        | 근거                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------------------------------ | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Tier 1-1 극관 (polar ice caps)       | ✓           | 이슈 핵심. `smoothstep` mask 1개 + 색 상수 1개 — 저비용                                                                                                                                                                                                                                                                                                                                    |
| Tier 1-2 biome 위도 색 (3밴드)       | ✓           | 이슈 핵심. 기존 continents fbm 재사용으로 noise 샘플 +0 (결정 3)                                                                                                                                                                                                                                                                                                                           |
| Tier 2-3 바다 깊이 색 (deep/shallow) | ✗ 후속      | 저비용임은 인정 (§A3.7 재검토 조건 1 에 설계 스케치 박제 — continents 값 재활용). 단 (i) DoD 측정 축 +1 (deep/shallow 픽셀 판별 방법 별도 설계 필요), (ii) ocean = baseColor (데이터 SSoT read-only) 규약에 shallow 신규 상수가 얹히는 색 체계 논의 확장, (iii) Tier 1 만으로 "지구가 지구처럼 보인다" 완결 Behavior Change 집합 성립. scope 절제 우선 (CRITICAL #6)                       |


> ⚠️ 부기 (#1197, 2026-09-05): 본 행의 「✗ 후속」은 **Amendment 7 에서 해소**됐다. 위 (i)(ii) 우려는 각각 신규 DoD 축(MODE=ocean 픽셀 가드)과 (B′) baseColor 파생으로 닫혔다. 원문은 당시 결정의 기록으로 보존한다.
| Tier 2-4 대기 fresnel rim            | ✗ 후속      | #774 가 `cameraPosition` auto-bind 를 실증해 viewDir 비용은 하락 (이슈 판단 요청 2 의 재평가 반영). 그러나 (i) 4 타입 공유 셰이더에 rocky 전용 varying (vWorldPos) 혼입 — #774 결정 1 이 "무의미한 uniform 동거" 를 분리 근거로 쓴 논리의 역방향 침범, (ii) 대기 표현은 구름 (Tier 3) 과 묶어 별도 레이어로 설계하는 것이 자연 (§A1.8 재검토 조건 5 대기/구름 mesh 박제와 합류). 후속 유지 |


> ⚠️ 부기 (#1202, 2026-09-07): 본 표의 **「Tier 2-4 대기 fresnel rim」 행**의 「✗ 후속」은 **Amendment 8 에서 해소**됐다. (i) 은 Amendment 7 시점 `uniforms` 39개 중 18개(46.2%)가 이미 rocky 전용이라는 실측으로, (ii) 는 알파 블렌딩·log-depth 정합·셰이더 복제의 **비용 대 효용** 판정으로 각각 닫혔다 (§A8.1). 원문은 당시 결정의 기록으로 보존한다.

| Tier 3 구름 / 야간 불빛              | ✗ 별도 트랙 | 별도 mesh/레이어 — §A1.8 재검토 조건 5 그대로                                                                                                                                                                                                                                                                                                                                              |

> ⚠️ 부기 (#1226, 2026-09-13): 본 표의 **「Tier 3 구름 / 야간 불빛」 행** 의 「별도 mesh/레이어」 는 **구름에 대해서만** 그대로 실현됐다 (Amendment 10 — host 자식 shell). **야간 불빛은 Amendment 11 (Accepted) 에서 표면 셰이더 혼입으로 결정돼 원문과 다르다** — 구름 차폐 순서 · LOD low 소멸이 구조적으로 성립하고, 신규 mesh · 투명 큐 · noise 함수 사본 증가가 `0` 이다 (§A11.1). 원문은 당시 결정의 기록으로 보존한다.

#### 결정 3 — biome 색 구조: 3밴드 연쇄 mix + continents 재사용 jitter

**위도 파라미터** (sin-space, §A3.2-1):

```glsl
// rocky 분기 (uSurfaceType == 0) — 기존 continents/landMask 계산 직후
float latRaw = abs(p.y);                                        // |sin(위도)| — 남북 대칭
float latJ = latRaw + (continents - 0.5) * biomeLatJitter;      // 경계 자연화 — 기존 fbm 재사용 (추가 noise 0)
// 대륙색: 적도 녹색 → 중위도 황토·갈색 → 고위도 툰드라 회백 (2 smoothstep 연쇄 mix)
vec3 landCol = mix(biomeTropicalColor, landColor, smoothstep(biomeTemperateLo, biomeTemperateHi, latJ));
landCol = mix(landCol, biomeTundraColor, smoothstep(biomeTundraLo, biomeTundraHi, latJ));
col = mix(baseColor, landCol, landMask);                        // #775 해안선 전이 유지 (ocean = baseColor 불변)
// 극관 — continents 무관 (결정 4), ocean/land 공통 최종 mix
float iceMask = smoothstep(iceLatLo, iceLatHi, latJ);
col = mix(col, iceColor, iceMask);
```

**하위 결정 3-a — 밴드 수 = 3 (+ 극관)**: 이슈 명세 그대로 (적도 열대 / 중위도 사막·평원 / 고위도 툰드라). 밴드 4+ (예: 아열대 분리) 는 smoothstep/상수 표면만 늘리고 px 단위 시각 구분 불가 (earth disk 는 focus 시에도 수백 px — 밴드당 수십 px). 밴드 2 는 "다양한 대륙색" 요구 미달.

**하위 결정 3-b — 색 상수 (신규 3 + 기존 1 재사용)**: 전부 `procedural-planet-shader.ts` rendering-only 미학 상수 SSoT (starfield/#775 패턴 — export + 단위 테스트 가드). 출발값은 물리/자연색 근사, **최종값은 developer measurement-first 시각 튜닝 재량** (#774 결정 8 동형):

| 상수                           | 출발값                                                                     | 근거·제약                                                                                                                                                                    |
| ------------------------------ | -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `BIOME_TROPICAL_RGB` (신규)    | `(0.20, 0.38, 0.16)`                                                       | 열대 녹 — G 우세. **제약: G-share (G/(R+G+B)) 가 temperate 보다 커야 함** (DoD 2 밴드 구분 측정 가능성)                                                                      |
| `LAND_COLOR_RGB` (기존 재사용) | 현행 `(0.34, 0.40, 0.24)` → 황토 방향 튜닝 재량 (예: `(0.44, 0.38, 0.23)`) | **중위도 temperate 밴드 색으로 의미 재문서화** — #775 상수/uniform (`landColor`) 배선 그대로 유지 (drift 0). 값 갱신 시 기존 박제값 테스트 동반 갱신 (SSoT 갱신 — 정상 경로) |
| `BIOME_TUNDRA_RGB` (신규)      | `(0.55, 0.56, 0.52)`                                                       | 고위도 툰드라 회백 — 극관과의 연속 전이 (이슈 "툰드라→극관 연결")                                                                                                            |
| `ICE_COLOR_RGB` (신규)         | `(0.93, 0.95, 0.96)`                                                       | 근중성 백 — G ≥ min(R,B) 유지 (anti-pattern 가드 자동 충족, B 단독 우세 아님)                                                                                                |

| 위도 임계 (신규, sin-space) | 출발값      | 대응 위도                                                     |
| --------------------------- | ----------- | ------------------------------------------------------------- |
| `BIOME_TEMPERATE_LO/HI`     | 0.30 / 0.55 | ~17°–33° (열대→온대 전이)                                     |
| `BIOME_TUNDRA_LO/HI`        | 0.72 / 0.88 | ~46°–62° (온대→툰드라 전이)                                   |
| `ICE_LAT_LO/HI`             | 0.88 / 0.96 | ~62°–74° (극관 전이 — 실제 빙권 위도대 근사)                  |
| `BIOME_LAT_JITTER`          | 0.12        | 경계 요동 진폭 (continents fbm ±0.5 × 0.12 = 위도 ±0.06 요동) |

**하위 결정 3-c — 경계 자연화 = 기존 `continents` fbm 재사용 (독립 noise 샘플 기각)**:

| 축            | (A) `continents` 값 재사용 jitter                                                                | (B) 독립 `fbm(p * K)` 신규 샘플                       |
| ------------- | ------------------------------------------------------------------------------------------------ | ----------------------------------------------------- |
| fragment 비용 | ✓ **noise +0** (smoothstep 3 + mix 4 만 추가 — value noise 8 hash × 3 옥타브 회피)               | ✗ fbm 1회 = hash 24회 추가 (fill-rate, tier-b 실 GPU) |
| 시각 유기성   | ✓ biome 경계가 대륙 패턴과 동일 저주파 장(場)을 따라 요동 — 지형 연동처럼 보임                   | △ 독립 요동 (지형 무관)                               |
| 결합 리스크   | △ landMask 임계 (0.48–0.62) 와 jitter 소스가 동일 값 — 상관 자체는 의도, 아티팩트 여부는 qa 실측 | ✓ 독립                                                |

→ **(A) 채택**. 비용 우위 (표면 셰이더는 earth focus 대면적 fill — #756 결정 6 fill-rate 철학) + 유기성. 상관 아티팩트 (예: 해안선 부근 biome 경계 쏠림) 가 qa 실측에서 부자연하면 (B) 승격 (§A3.7 재검토 조건 4) — cross-validate 명시 질문 1 대상.

**uniform 배선**: 신규 색 3 (vec3) + 위도 임계 6 + jitter 1 = **uniform +10 (전부 rocky 전용)** — 기존 landColor/landThreshold 패턴 그대로 (uniforms 배열 + setColor3/setFloat + GLSL 선언 + JS 미러 동기 4중 SSoT).

#### 결정 4 — 극관 mask: continents 무관 + ocean/land 공통 최종 mix

| 축        | (A) 극관 = land 위에만 (`landMask` 곱)                                | (B) **continents 무관 — ocean/land 공통 최종 mix**                                 |
| --------- | --------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| 물리 정합 | ✗ 북극은 해빙 (ocean 위 얼음) — land 한정이면 북극이 파란 바다로 남음 | ✓ 북극 해빙 + 남극 대륙 빙상 — 둘 다 흰색 (이슈 판단 요청 4-b 의 물리 근거 그대로) |
| 시각 상징 | ✗ 극이 얼룩덜룩 (대륙 패턴 노출)                                      | ✓ 흰 극관 — 지구 시각 상징                                                         |
| 식 비용   | 동일                                                                  | 동일 (mix 1)                                                                       |

→ **(B) 채택**. `iceMask` 는 ocean↔land mix **이후 최종 mix** 로 적용 — 극관이 해안선 전이 위를 덮는 것은 고위도 (sin-lat ≥ 0.88) 한정이라 #775 의 중·저위도 해안선 전이는 불변 (규약 (b) 정합). 극관도 albedo 단계 (`col`) 에서 결정되고 `col *= shade` 최종 곱은 무변경 — 밤면 극관은 어둡다 (#773 규약 (a) 정합, 낮/밤 대비 유지).

### A3.4 Concrete Prediction (구현 후 `git diff --stat` 실측 재현)

| 영역                     | 파일                                                                         | 예측 라인         | 근거                                                                                                                                                                   |
| ------------------------ | ---------------------------------------------------------------------------- | ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **셰이더 rocky 확장**    | `procedural-planet-shader.ts`                                                | ~90–150 변경/신규 | GLSL rocky 분기 +8–14 줄 + 상수 4 색 + 7 float (주석 포함) + uniforms 배열 +10 + setColor3/setFloat +10 + JS 미러 rocky +20–35 + 헤더 주석 갱신                        |
| **단위 테스트**          | `procedural-planet-shader.test.ts`                                           | ~70–130 신규/변경 | 극 위도 → ice 수렴 (landMask 양극단 모두) / 적도 vs 중위도 G-share 순서 / 신규 색 anti-pattern / 상수 SSoT drift (uniform 선언 + 배선) / 기존 rocky 박제값 테스트 갱신 |
| **browser verify**       | `apps/web/scripts/browser-verify-783-earth-detail.mjs` (신규)                | ~130–190 신규     | `?focus=earth&rotate=off&speed=0` 결정적 프레임 — 극관 whiteness / 밴드 G-share / 마젠타 0 픽셀 측정                                                                   |
| **scene / web / 데이터** | `solar-system-scene.ts` / `sim-canvas.tsx` / `parse-*` / `solar-system.json` | **0**             | 미학 상수는 셰이더 모듈 내부 SSoT (scene 주입 불필요 — #775 landColor 동형). 데이터 0 (rendering-only)                                                                 |
| **타 셰이더**            | `sun-shader.ts` / `ring-shader.ts` / `starfield.ts`                          | **0**             | 무관 모듈                                                                                                                                                              |

**핵심 예측** (reviewer/qa 실측 대상):

- **rocky 외 3종 (mars/jupiter/moon) 픽셀 불변** — rocky 분기 식만 수정, desert/gas-bands/cratered 분기 무변경 (공유 소스 재컴파일되나 식 불변). 스크린샷 diff ≈ 0 예측. 실패 시 = 분기 격리 위반 신호.
- **noise 샘플 +0** — fbm 호출 수 불변 (continents 재사용). fbm 신규 호출 발견 시 = 결정 3-c 위반.
- **picking / camera / orbit / tier / LOD / r1-guard 변경 0** — fragment albedo 식 + uniform 만. mesh 기하/metadata/rotation 불변. r1-guard 는 canvas 미측정 (A2 결정 7) 이라 baseline 재생성 불요 예상 (qa 실측 확인).

### A3.5 DoD (측정 가능 — 실 Chrome GUI 필수, CRITICAL #3 + WebGPU readback 금지 #756/#728)

| #   | 기준                                                                                                                                                                                   | 측정 방법                                                                                                                                        |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | **극관 실재**: earth disk 세로 양극단 12% 영역 (낮면 측, 남북 모두) 의 near-white 픽셀 (min(R,G,B) ≥ 140/255 && max−min 채널 ≤ 40/255) 비율 ≥ 50%, OFF (`&surface=off`) 대비 유의 증가 | `?focus=earth&rotate=off&speed=0` (identity rotation → local Y = 화면 세로, §A3.2-5) — Playwright composited screenshot + pngjs (#756 qa 방법론) |
| 2   | **biome 위도 색 변화**: 적도 밴드 (disk 중심 ±0.15R) land 픽셀 평균 G-share > 중위도 밴드 (0.4–0.65R) land 픽셀 평균 G-share (낮면 측 통계)                                            | 동일 스크린샷 위도 밴드별 샘플링 (browser-verify-783)                                                                                            |
| 3   | **보라/마젠타 0**: 미러 전 샘플 G ≥ min(R,B) 위배 0 (단위 테스트) + GUI earth disk 에 R>G+τ && B>G+τ 픽셀 0 (τ=15/255)                                                                 | `procedural-planet-shader.test.ts` + verify 스크립트                                                                                             |
| 4   | **#773 광원 무회귀**: 낮/밤 휘도 대비비 ≥ 5x 유지 (A1.5 DoD 1 재현) + terminator 태양 추종 + 밤면 극관도 어두움 (밤면 극 휘도 < 낮면 극 휘도 × 1/3)                                    | 기존 browser-verify-773 + 신규 극 휘도 비교                                                                                                      |
| 5   | **#775 무회귀**: 중·저위도 land/ocean 색조 구분 유지 (해안선 전이 불변)                                                                                                                | 기존 #775 검증 축 재현                                                                                                                           |
| 6   | **#756 무회귀**: earth 라플라시안 고주파 엔트로피 ON > OFF 유지 + **mars/jupiter/moon 스크린샷 diff ≈ 0** (분기 격리)                                                                  | browser-verify-756 + 3종 diff                                                                                                                    |
| 7   | **fps 회귀 0**: fps-baseline-guard PASS (CI swiftshader tier-c 포함 — tier-c 는 forceOverride 자동 우회, noise +0 이라 tier-a/b 예산 내)                                               | CI workflow                                                                                                                                      |
| 8   | **데이터 0**: `git diff --stat` 에 `solar-system.json` 부재                                                                                                                            | reviewer 실측                                                                                                                                    |
| 9   | **core typecheck 0** (#719 — dev/메인/reviewer 3중) + 기존 procedural-planet 테스트 전체 PASS                                                                                          | `pnpm --filter core typecheck` + vitest                                                                                                          |

⚠️ **부기 (#1201, 2026-09-08) — 위 1~4 행에 콘솔 에러 축이 더해졌다.** 원문 행은 당시 결정의 기록이므로 손대지 않는다. 실제 구현(`browser-verify-783-earth-detail.mjs MODE=dod`)은 각 DoD 에 `hasSimErrors(consoleErrors) === false` 를 추가 conjunct 로 요구한다 — ON 프레임은 DoD 1~4 전부, OFF(`&surface=off`) 프레임은 **DoD 1** 에 (그 프레임을 소비하는 유일한 술어이므로). 이 축은 §A7.5 D5/D6/D6-b 와 **같은 함수**(`scripts/browser-verify-utils.mjs` `hasSimErrors`, 1차 엄격)를 쓴다. 그전까지 두 프레임은 `consoleErrors` 를 **수집·인쇄만 하고 판정하지 않았다**. OFF 프레임을 DoD 1 에 거는 것이 특히 필요한 이유는 `capPass` 의 비교항이 `off[side].whiteDayPct === null ||` 로 시작해 **OFF 측정이 무너지면 비교가 스스로 참이 되어 사라지기** 때문이다 — 측정 실패가 완화로 둔갑하는 경로다.

[실측] 2026-09-08 로컬 `HEADFUL=0`(headless chromium, swiftshader 미지정) + `next dev :3001`, 프레임 하나에 `console.error` 1건 주입 — 결함 보유판(`6ea56c5`) **ON 주입 `exit 0` / OFF 주입 `exit 0`** (양쪽 다 DoD 1~4 전건 PASS · `↳ console errors: 1` 이 찍힌 채로) / 본 판 **ON 주입 `exit 1` DoD 1~4 전건 FAIL** / **OFF 주입 `exit 1` DoD 1 단독 FAIL** (DoD 2·3·4 PASS) / 무변이 `exit 0`. 다섯 실행 전건에서 픽셀 수치가 **완전히 동일**했다 (N `70.3%` / S `55.7%` / 적도 G-share `0.5186` n=1550 > 중위도 `0.4029` n=883 / 마젠타 `0` px / 밤면 `52.7` < 낮면 `212.3`) — **콘솔 축 단독 발화**이며, 두 프레임이 각기 별도 context/page 라 **주입한 프레임의 술어만** 붉어진다.

### A3.6 §Visual Fidelity 의무 체크리스트 4항목 (principles.md §1)

- [x] **데이터 SSoT 보존** — biome/극관 색·위도 임계는 전부 `procedural-planet-shader.ts` rendering-only 미학 상수. `solar-system.json` 직접 수정 0 (DoD 8). ocean = `colorHint.hex` read-only 유지.
- [x] **rendering 시점 분리** — fragment albedo 식 단독. physics 엔진 (Rust+wasm) 무의존, P11-A 좌표 계약 위반 0.
- [x] **사용자 D-T2 가이드** — 극관/biome 은 순수 시각 표현 (위도 밴드는 실제 기후대의 근사 왜곡). Info/focus 패널 실측값 표기 불변.
- [x] **점유율 / 사실 비율 baseline** — mesh 크기/위치/rotation 불변 (albedo 만) → px diameter / 점유율 / 분리 마진 / #762 단조성 영향 0. r1-guard canvas 미측정 (재생성 불요 예상 — qa 실측 판정).

### A3.7 결과 · 재검토 조건

**기대 결과**: `?focus=earth` 에서 흰 극관 (남북) + 적도 녹 → 중위도 황토 → 고위도 회백 대륙색 + 파란 바다 (실 Chrome GUI). 자전 시 극관/밴드가 표면과 함께 회전 (painted-on, 위도 불변). mars/jupiter/moon + 단색 22 + sun 무회귀. `?surface=off` 100% 복귀.

**재검토 조건**:

1. **바다 깊이 색 (Tier 2-3) 요구** — 설계 스케치: `float depth = smoothstep(landThresholdLo, 0.0, continents)` (continents 재활용 — landMask 하위 구간을 깊이로 역해석, noise +0) + `DEEP_OCEAN_RGB` 상수 1개, `oceanCol = mix(baseColor, deepOcean, depth)` 를 첫 mix 의 baseColor 자리에 대입. ocean = colorHint read-only 규약과의 관계 (deep 색이 baseColor 변조인지 독립 상수인지) 재론 필요.

> ⚠️ 부기 (#1197, 2026-09-05): 본 스케치는 **Amendment 3 시점 문면**이며 두 가지가 stale 하다 — (i) Amendment 4 (#1119) 가 대륙 형상을 마스크로 이관해 `landThresholdLo` 앵커가 실제 바다의 60%를 depth 0 으로 누른다 (실측: ocean 한정 continents 의 59.78% 가 LO 이상, 평균 depth 0.0441), (ii) `smoothstep(landThresholdLo, 0.0, …)` 는 edge0 >= edge1 이라 GLSL 명세상 undefined 다. 현행 정본은 Amendment 7 §결정 1·2 이며 원문은 소급 수정하지 않는다.
2. **대기 fresnel rim (Tier 2-4) 요구** — #774 cameraPosition auto-bind 실증으로 uniform 비용 하락. 단 공유 셰이더 varying 혼입 vs 별도 대기 레이어 (§A1.8 재검토 조건 5) 비교 선행 — 구름 도입 시점과 합류 권장.
3. **구름 / 야간 도시 불빛 (Tier 3)** — 별도 mesh/레이어 트랙 (§A1.8 재검토 조건 5 그대로). 구름은 #782 자전과 차등 offset 필요.
   > ⏩ **결과 (2026-09-11, #1215 — Amendment 10, Accepted)**: **구름 = 발동·처리** — host 자식 shell 의 local 상대 자전, jd 순수 함수, `?rotate=off` 구조적 상속 (§A10.8). **야간 도시 불빛 = 미발동** (#1215 비-범위) — §A10.13.
   > ⏩ **결과 (2026-09-13, #1226 — Amendment 11, Accepted)**: **야간 도시 불빛 = 발동** — 별도 mesh/레이어가 아니라 **표면 셰이더 혼입**으로 결정했다 (원문과 다름 — §A3.3 Tier 표 685행 부기). 차등 offset 은 불요: 분포 입력을 표면 local 좌표 (`vLocalPos`) 파생으로 제한해 표면과 함께 돈다 — §A11.1 · §A11.3.
4. **biome 경계 상관 아티팩트** — continents 재사용 jitter (결정 3-c) 가 해안선-biome 경계 쏠림 (contour-following) 등 부자연 발견 시 **좌표 스위즐링 fbm (`fbm(p.zyx * 2.4)`)** 으로 승격 (cross-validate 고유 발견 — landMask 와의 상관을 완전 해제하면서 신규 noise 함수 불요. 단 agy 의 "비용 0" 주장은 오류 — 이미 계산된 값 재사용이 아니라 fbm 신규 호출 = hash 24회 추가로 독립 샘플 (B) 와 동일 비용. 가치는 탈상관이지 무비용이 아님).
5. **다른 rocky body 확장** — mars 등 을 Rocky 로 재분류하거나 위성 rocky 추가 시 biome 파라미터가 earth 전용 상수라 body 별 파라미터화 필요 (§A1.8 재검토 조건 4 연장).
6. **극관 land/ocean 차등 디테일** (cross-validate 고유 발견) — 현재 iceMask 는 latJ (continents jitter 포함) 기반이라 경계가 지형 장을 따라 요동하지만, land 빙상 vs ocean 해빙의 분포 차이 (열용량) 는 미표현. qa 실측에서 "위도로만 잘린 흰 모자" 로 부자연하면 iceMask 에 landMask 미세 가중 검토.

### A3.8 교차검증 반영 사항 (agy 2026-07-04 — 통합 완료)

**호출 전 Claude 편향 셀프 체크** (4종):

- **낙관적 일정** (셰이더 +10 uniform 4중 SSoT 배선 비용 — Concrete Prediction 을 미러/테스트 포함 폭넓게 잡아 통과 예상).
- **결합 간과** (continents fbm 을 landMask 임계와 biome jitter 양쪽에 재사용 — 동일 noise 장 상관이 의도된 유기성인지 아티팩트원인지 단정 못 함) — **미통과 의심** → 명시 질문 1.
- **폐기 프레이밍** (단일 land 색을 "단조" 로 폐기 — 사용자 관찰 #783 실측 근거라 통과).
- **순수주의** (sin-space 임계 직접 박제가 도 단위 대비 가독성 손해 — 상수 주석에 대응 각도 병기로 완화, fragment 비용 0 이 우선. 통과 예상).

**cross-validate 명시 질문** (메인 수행 시 프롬프트 삽입):

1. (결합 간과) biome 경계 jitter 소스로 기존 `continents` fbm 을 재사용 (noise +0) 하는 것 vs 독립 fbm 샘플 — 동일 noise 장 상관의 시각 아티팩트 리스크 평가.
2. 극관을 ocean/land mix **이후 최종 mix** 로 얹는 순서 (결정 4 B) 가 툰드라→극관 연속성 / #775 해안선 전이와 충돌하지 않는가.
3. `LAND_COLOR_RGB` 재사용 (temperate 의미 재문서화 + 값 튜닝) vs biome 3색 전부 신규 상수 — 기존 #775 상수/uniform/테스트 계약과의 drift 리스크 비교.

**수행 결과 (agy, 2026-07-04 — 로그 `.claude/logs/cross-validate-architecture-783.log`, 최종 판정 "Accepted 권장")**:

**합의 (설계 유지)**:

1. **Q2 극관 최종 mix 순서** — 충돌 없음 확인. 툰드라 (0.72–0.88) → 극관 (0.88–0.96) 순차 임계로 연속 전이, 중·저위도 iceMask=0 이라 #775 해안선 전이 100% 보존, 고위도에서 빙권이 해안선을 덮는 것은 실제 물리 정합 ("의도적이고 올바른 시각적 수렴"). 결정 4 유지.
2. **Q3 `LAND_COLOR_RGB` 재사용 (A)** — 신규 3색 전면 교체 (B) 는 #775 uniform 배선/테스트 계약 파괴로 drift 리스크 큼. (A) 채택 유지 + **의미 재문서화 주석 가드 상세화** (temperate 밴드 색으로 동적 사용됨을 상수 선언부와 바인딩 계층 양쪽에 명시) 를 developer 지시에 반영.
3. **Q1 continents 재사용 우선 채택 타당** — 성능 우위 압도적. 단 상관 아티팩트 리스크 High 평가 (해안선 굴곡과 biome 경계 평행 동조 가능) → qa DoD 실측 관찰 항목 유지.

**고유 발견 (수용 — 사실 정정 포함)**:

4. **스위즐링 백업 플랜** — 아티팩트 발현 시 독립 fbm 대신 `fbm(p.zyx * 2.4)` 좌표 스위즐링으로 탈상관 → §A3.7 재검토 조건 4 에 구체화 박제. **단 "추가 연산 비용 0" 주장은 사실 오류로 정정** — 스위즐링도 fbm 신규 호출 (hash 24회) 로 독립 샘플과 동일 비용. 채택 근거는 탈상관 + 신규 noise 함수 불요.
5. **극관 land/ocean 차등 부재** — 실제 극빙은 지형별 분포가 다름 ("위도로만 잘린 흰 원형 모자" 우려). iceMask 가 latJ (jitter 포함) 기반이라 경계 요동은 이미 있음 — 1차 수용 범위 밖, qa 실측 관찰 + §A3.7 재검토 조건 6 신설.

**부분 수용**:

6. **uniform +10 인터페이스 복잡도** — struct 바인딩은 Babylon ShaderMaterial 개별 uniform 패턴 (기존 4중 SSoT) 과 이질적이라 기각, **바인딩 계층 그룹화 주석** (biome 상수 블록 명시) 으로 절충 — developer 지시 반영.
7. **body 별 파라미터화 탈출구** — §A3.7 재검토 조건 5 에 이미 박제됨 (합의 재확인).

**Claude 편향 셀프 체크 결과**: 결합 간과 (미통과 의심 축이었던 continents 이중 재사용) — agy 도 리스크 High 로 동의하나 채택 자체는 타당 판정. jitter 진폭이 작고 (위도 ±0.06) 백업 플랜이 구체화되어 실측 판정 (DoD) 으로 이관. 나머지 3종 통과 유지.

---

## Amendment 4 (2026-08-17) — 지구 대륙 윤곽 실제화: 「에셋 0」의 조건부 예외 (#1119)

- **상태**: **Accepted** (cross-validate agy 2026-08-17 — §A4.8 4축 통합 완료). 원 박제: `Provisional`
  - **전이 주체·시점**: 메인 오케스트레이터가 PR [#1120](https://github.com/coseo12/astro-simulator/pull/1120) 머지 직전 수행 ([#479](https://github.com/coseo12/astro-simulator/issues/479) — sub-agent 직접 호출 금지). outcome `applied`. ⚠️ **cross-validate 1회 + reviewer 2 라운드를 거친 뒤 전이**한다 — cross-validate 만으로 전이했다면 **차단 2건이 그대로 착지**했을 것이다 (§A4.8 ④).
- **이슈**: [#1119](https://github.com/coseo12/astro-simulator/issues/1119) (type:feat, priority:high, group:C-solar-system)
- **형식**: **Amendment** (신규 ADR 기각). §A3.3 결정 1 과 **동일 기준** — 신규 모듈 0, 기존 rocky 분기 확장이면 Amendment. 다만 본 건은 §배경 의 **핵심 제약 「에셋 0」 자체를 조건부로 개정**하므로 본문 결정의 갱신이고, 그래서 더욱 별도 파일이 아니라 같은 문서에 부기해야 한다 (rocky 분기 이력 §결정 5 → A1 결정 4 → A3 → A4 가 한 파일에 수렴). **원문 소급 치환 0 — 부기만.**
- **범위**: 본 PR 은 **설계·ADR 만**. 구현·에셋 취득은 후속 dev.

### A4.1 배경 — #783 이 닫지 못한 축

#775 (ocean↔land 2색) → #783 (극관 + biome 3밴드) 는 **모두 색·밴드 축**이었고, 대륙 **모양**은 여전히 `fbm(p * 2.4)` 다. #783 이 이미 "지구가 지구 같지 않다" 는 같은 사용자 관찰에서 나왔으므로 (§A3.1), **같은 축의 3회차 정밀화는 해답이 아니다** — 아프리카도 아메리카도 없는 한 색을 아무리 맞춰도 실제 지구가 되지 않는다.

「에셋 0」 (§배경) 의 실질 근거는 세 개다: **(i) 에셋 파이프라인 신설 (ii) 번들 증가 (iii) WebGPU 호환 리스크**. 본 Amendment 는 그 셋을 각각 **실측·판정**하고, 셋을 최소화하는 **저해상도 육지 마스크 1장** 에 한해 예외를 연다. 「에셋 0」 원칙 자체는 폐기되지 않는다 — 색/고도/구름/야간불빛 텍스처는 여전히 비목표다 (§A4.7).

### A4.2 코드베이스 실측 (설계 결정의 근거 — 재조사 불필요)

1. **에셋 파이프라인 부재 실측** — `public/` 디렉토리 **0개** (저장소 전체), 커밋된 텍스처 바이너리 **0건** (`git ls-files` 로 `*.png` **87** · `*.jpg`/`*.jpeg`/`*.webp`/`*.ktx2`/`*.basis`/`*.dds` **각 0**. 87 PNG 는 **전부** 검증 baseline·스크린샷·포렌식 리포트이고 런타임 미참조 — 디렉토리별 계수 `docs/reports/379-forensic` 40 / `apps/web/scripts/__baselines__` 9 / `docs/reports` 6 / `docs/reports/397-residual` 6 / `__baselines__/r1/{1280x720,1920x1080,375x667}` 각 4 / `docs/screenshots` 4 / `docs/reports/546-forensic` 3 / `docs/reports/762-monotonic` 3 / `docs/baselines` 2 / `docs/reports/818-focus-zoom` 2 = **합계 87 검산 일치**. ⚠️ **초판 정정 (reviewer 권고 수용)**: 초판은 `91` 장이라 적었고 이는 **재현되지 않는다** (rev 3종 전부 87). 열거 합계도 초판은 `21+60+4=85` 로 자기 합계와 어긋났다 (`docs/baselines/` 2장 누락) — 그래서 이번엔 **디렉토리 전건 열거 + 합계 검산**을 같은 실행에 넣었다), `new Texture(url)` / `SceneLoader` / `AssetsManager` / `assetsInlineLimit` **각 0건**. 유일한 런타임 이미지는 `apps/web/app/icon.svg` (335 B, favicon). → **"파이프라인 신설" 은 과장이 아니라 사실이다.** 다만 신설 실체는 `apps/web/public/` 디렉토리 1개 + URL 문자열이다 (Next.js 정적 서빙).
2. **유일한 텍스처 선례** = `packages/core/src/scene/billboard-alpha-mask.ts` 의 `getOrCreateBillboardAlphaMask(scene)` — 64×64 `DynamicTexture` 를 **per-scene 캐시**로 1회 생성. URL 로드가 아니라 절차 생성이지만, **텍스처 수명·공유 패턴의 선례**는 존재한다 (§A4.3 결정 6 이 답습).
3. **셰이더 sampler uniform 0개** — `attributes: ['position', 'normal']`, `samplers` 옵션 **미지정**, `shaderLanguage` **미지정**(GLSL 기본) → WebGPU 는 Babylon 의 GLSL→WGSL 자동 변환에 전적으로 의존한다. GLSL 소스에 `sampler2D` / `texture2D` **0건**.
4. ⚠️ **저장소에서 sampler 를 쓰는 유일 셰이더가 WGSL 을 손으로 따로 쓴다** — `gravitational-lensing.ts` 의 `createGravitationalLensing()` 은 `const isWebGpu = (scene.getEngine() as { isWebGPU?: boolean }).isWebGPU === true;` 로 `ShaderStore.ShadersStoreWGSL` ↔ `Effect.ShadersStore` 를 **런타임 분기**한다. 단 이는 **PostProcess** 경로이고, 그 이유는 Babylon 이 자동 제공하는 샘플러 이름이 백엔드마다 다르기 때문 (`textureSampler` / `textureSamplerSampler`) 이다. **`ShaderMaterial` + 개발자가 명시 선언한 `sampler2D` 경로와 동일 클래스라고 단정할 수 없다.** → 단정 대신 §A4.3 **결정 0 게이트**.
5. **UV attribute 미바인딩** — `procedural-planet-shader.ts` 의 `FRAGMENT_SHADER` 가 `vec3 p = normalize(vLocalPos);` 로 구면좌표를 직접 만든다 (`ShaderMaterial` 생성 시 `attributes: ['position', 'normal']` — `'uv'` 없음). 위도는 `p.y` (sin-space), 경도는 **아예 계산하지 않는다**. → 마스크 UV 도 `p` 에서 파생하면 `attributes` 배열 무변경.
6. **자전·tilt 는 `mesh.rotationQuaternion` → `world` matrix → `vNormal` 만** 영향한다 (§A2.3 결정 2). `vLocalPos` 는 local 유지 (painted-on 계약). → **마스크는 추가 배선 0 으로 자전(#782)·`axialTiltDeg` 23.44° 를 자동 상속**한다. 이것이 판정 3 (좌표계 정합) 의 구조적 답이다.
7. **회귀 가드 지형** — 지구 canvas 픽셀을 담는 **PNG baseline 은 `apps/web/scripts/__baselines__/lod-body-{high,mid,low}.png` 3장뿐** (`browser-verify-lod.mjs` 의 `TIER_FOCUS_BODY.body = 'earth'`, 판정 max pixel diff < 15%). `lod-inner-*` 는 화성 / `lod-solar-*` 는 태양 focus. r1-guard 12장은 UI 영역만 clip 하므로 canvas 미포함. 셰이더 회귀는 baseline 이 아니라 `verify:783-earth-detail` 의 ON/OFF **상대 성질** 판정이 담당한다 (절대 임계 금지 — `shader-pixel-guard.yml`).

### A4.3 결정

#### 결정 0 — Phase 0 측정 게이트 (다른 모든 구현 이전, 차단 조건)

**`sampler2D` 가 이 공유 GLSL `ShaderMaterial` 에서 WebGPU / WebGL2 양쪽에 동작하는가**를 최우선 실측한다. 게이트는 **2 Step 이며 두 Step 모두 두 백엔드에서 PASS 해야 한다.**

**Step 1 — 컴파일·바인딩**: rocky 분기에 1×1 흰색 `RawTexture` 를 바인딩하고 `texture2D(uSurfaceMask, vec2(0.5)).r` 을 곱한 뒤,

- (a) **실 Chrome (WebGPU)** — earth disk 렌더 + console error 0
- (b) **headless chromium `--use-angle=swiftshader` (WebGL2, CI 재현)** — 동일

**Step 2 — 샘플링·좌표계 동일성** *(cross-validate 권고 1 수용, 2026-08-17 — §A4.8)*: **4분면 색이 서로 다른 `2×2` `RawTexture`** 를 바인딩하고 `u ∈ {0.25, 0.75}` × `v ∈ {0.25, 0.75}` 4점을 샘플해, **두 백엔드가 같은 (u,v) 에서 같은 색상값**을 내는지 **기계적 assertion** 한다 (사람 눈 판정 금지 — 픽셀값 비교).

- 판정식: 4점 × 2 백엔드 = **8 셀**, WebGPU 값과 WebGL2 값이 채널별 **완전 일치** (압축 없는 `RawTexture` + `NEAREST` 샘플링이라 허용 오차 0).
- 양성 대조군: 4분면 색이 **서로 달라야** 한다 (전부 같은 색이면 UV 뒤집힘을 통과시킨다 — 이 대조군이 없으면 Step 2 자체가 무의미).

**Step 1 만으로는 부족하다** — Step 1 은 *"바인딩이 되는가"* 만 재고 *"좌표계가 두 백엔드에서 같은가"* 는 재지 않는다. **컴파일은 되는데 `v` 축이 뒤집힌** 경우가 Step 1 을 통과한다. 그것이 이 저장소가 반복해 온 **「가드가 초록인데 결함이 남는」** 클래스이며, 초판 게이트가 정확히 그 함정을 갖고 있었다 (§A4.8 사후 결과 1).

**어느 Step 이든 FAIL → 구현 중단 + architect 재개봉** (§A4.7 재검토 조건 1). 4타입 공유 셰이더를 WGSL 이중 소스화하는 것은 비용 계급이 달라 C안의 채택 근거 자체가 무너진다.

> 근거: #820 의 **measurement-first Phase 0 게이트** 선례 (로컬 무재현 전제를 구현 전에 판별). §A4.2-4 는 리스크의 **존재**를 보이지만 **동일 클래스임을 증명하지 않는다** — 그래서 "위험하다" 도 "안전하다" 도 선언하지 않고 게이트로 넘긴다. 단 **게이트가 그 미지를 실제로 좁히지 못하면 "모른다" 를 유예로 바꾼 것에 불과하다** — Step 2 가 그 간극을 닫는다.

#### 결정 1 — 출처·라이선스 (실측 박제, 취득은 dev)

| 항목            | 값                                                                              |
| --------------- | ------------------------------------------------------------------------------- |
| 데이터셋        | **Natural Earth 1:50m Physical Vectors — Land** (`ne_50m_land`), VERSION `4.1.0` |
| 공식 취득 URL   | `https://naciscdn.org/naturalearth/50m/physical/ne_50m_land.zip`                |
| 취득일          | **2026-08-17**                                                                  |
| zip SHA256      | `0b8e670cf80dce9cbebe2a193bc44ba5602758c22e1fa603980553646d7ff162`              |
| 좌표계 (`.prj`) | `GEOGCS["GCS_WGS_1984"] … PRIMEM["Greenwich", 0]` — WGS84 경위도, 본초자오선 Greenwich |

**미러 동일성 실측**: `https://naturalearth.s3.amazonaws.com/50m_physical/ne_50m_land.zip` 이 위 공식 CDN 파일과 **SHA256 동일** (2026-08-17 양쪽 다운로드 후 대조). 미러를 써도 출처가 흐려지지 않는다.

**라이선스** — `https://www.naturalearthdata.com/about/terms-of-use/` (2026-08-17 취득):

> ⚠️ **취득 경로 서술 정정 (reviewer 권고 수용, 2026-08-17)**: 초판은 _"직접 GET 은 mod_security `406` 이라 archive 미러로 확인"_ 이라 적었는데, **`406` 은 원문 접근 불가가 아니라 User-Agent 의존**이다. 같은 URL 을 3가지 UA 로 실측하면 — **UA 미지정 `200`** / `curl/8.7.1` **`200`** / `Mozilla/5.0` **`406`**. 초판이 `-A "Mozilla/5.0"` 를 붙였기 때문에 차단된 것이고, **UA 를 빼면 원문이 그대로 온다**. 아래 인용은 원문·archive 양쪽에서 동일 확인됐다. (교훈: _"접근이 막혔다"_ 는 결론은 **내 요청 파라미터를 먼저 의심**한 뒤에 내려야 한다.)

> "All versions of Natural Earth raster + vector map data found on this website are in the public domain."
> "No permission is needed to use Natural Earth."
> "Crediting the authors is unnecessary."

권장 인용문 (의무 아님): `Made with Natural Earth.`

⚠️ **제3자 라이선스 조항 (reviewer 지적 → 메인 원문 확인, 2026-08-17)** — terms-of-use 본문에는 WaPo / EC JRC / XNR / IMA 등 제공자 관련 조항이 있고, 그 형태는 전부 **`Natural Earth is hereby granted a non-exclusive license…`** 다. 즉 **상류(제공자 → Natural Earth) 허가**이지 **하류(Natural Earth → 사용자) 제약이 아니다.** 페이지 헤드라인의 public domain 선언이 *"All versions of … map data found on this website"* 로 무조건적이므로 하류 사용은 그 선언이 지배한다.
> ⚠️ **한정**: 본 판정은 **조항의 방향(상류/하류)** 에 대한 것이며, **`ne_50m_land` 레이어가 그 제공자들에서 파생됐는지까지는 확정하지 않는다.** 파생 여부를 확인하지 않고도 결론이 서는 이유는 방향이 상류이기 때문이지, 파생이 없음을 확인해서가 아니다 — **전칭으로 읽지 말 것.**

⚠️ **모순 표기를 알고도 채택했음을 박제한다** — 다운로드 페이지 푸터는 `© 2009 - 2026. Natural Earth. All rights reserved.` 다. 이는 **사이트 전반 boilerplate** 이고 terms-of-use 는 범위를 **"map data"** 로 명시해 public domain 을 선언한다. 본 결정은 후자를 근거로 한다. 미래 관찰자가 "확인하지 않았다" 로 오인하지 않도록 불일치를 남긴다.

**NASA Blue Marble watermask 는 후보에서 탈락** — 2026-08-17 시점 시도한 `eoimages.gsfc.nasa.gov/images/imagerecords/76000/76487/world.watermask.21600x10800.png` 이 `404` 였고 대체 URL 을 확정하지 못했다. Natural Earth 는 (i) 라이선스 문구가 public domain 을 **명시**하고 (ii) **벡터**라 임의 해상도 재래스터화가 가능해 재현성이 높다 (§A4.3 결정 8).

#### 결정 2 — 마스크 해상도·형식 (번들 실측 근거)

**(2-a) 먼저 화면 각도해상도를 실측한다** — 해상도 요구는 "크면 좋다" 가 아니라 화면 픽셀 밀도가 정한다. dev server + Playwright, `?gpu=a&focus=earth&lod=auto&rotate=off&orbits=off` + jd 고정, disk 반경은 기존 `browser-verify-783` 과 **동일 산식** (`boundingSphere.radiusWorld / √3` 의 카메라 right 방향 edge 투영):

| 조건                    | 기본 focus R (px) | 정합 마스크 폭 `2πR` | 최대 줌인 R (px) | 최대 줌 각도해상도 |
| ----------------------- | ----------------: | -------------------: | ---------------: | -----------------: |
| 1280×720 dsf1           |          **98.3** |                  618 |            810.9 |       0.0707 °/px |
| 1920×1080 dsf1          |         **147.5** |                  927 |           1216.4 |       0.0471 °/px |
| 1920×1080 dsf2 (retina) |         **295.0** |                 1854 |           2432.8 |       0.0236 °/px |

→ **기본 focus 정합 폭 구간 = [618, 1854].**

**(2-b) 인코딩 바이트 실측** — Natural Earth 50m → 8192×4096 이진 래스터 1회 → 각 후보로 면적평균 다운샘플. `aa` = 면적 사전필터(8bit 계조), `binary` = 임계 128 이진화.

> ⚠️ **정정 (reviewer 차단 1 수용, 2026-08-17)**: 초판의 아래 표는 **`sharp` 로 인코딩**한 값이고, `PNG gray8` 열의 라벨이 **틀렸다** — IHDR 바이트를 직접 읽으면 `colorType=3` (**PALETTE**) 이다. 그리고 `sharp` 는 §결정 8 이 계약한 툴체인이 **아니다** (`next` 경유 전이 의존이라 §결정 2 가 명시 기각). **계약 툴체인(`pngjs`)으로 재측정한 (2-b′) 가 정본이며, 아래 표는 기각된 도구의 참고 수치로만 남긴다.**

| 해상도 (`sharp`, 참고) | variant | PNG (실제 PALETTE) | WebP lossless |
| ---------------------- | ------- | -----------------: | ------------: |
| 512×256                | aa      |             15,848 |        13,774 |
| 512×256                | binary  |              3,404 |         2,428 |
| 1024×512               | aa      |             30,135 |        26,112 |
| 1024×512               | binary  |              8,034 |         6,046 |
| 2048×1024              | aa      |             54,071 |        44,532 |
| 2048×1024              | binary  |             21,589 |        15,344 |

**(2-b′) 계약 툴체인 실측 — `pngjs` 전수 sweep (정본)**: 1024×512 AA 마스크는 8192 래스터를 8×8 면적평균한 값이라 **고유 값이 정확히 65개** (`round(255·k/64)`, `k = 0…64`) 다 — 이 저엔트로피가 압축률을 지배한다. `filterType` 6종 × `deflateStrategy` 5종 = **30조합** 전수 (`deflateLevel: 9` 고정):

| `pngjs` 설정                                       |       바이트 | colorType (IHDR 실측) |
| -------------------------------------------------- | -----------: | --------------------- |
| **`colorType:0` + `filterType:0` + `strategy:3`**   |   **27,295** | **0 = GRAYSCALE**     |
| `colorType:0` + `filterType:0` + `strategy:0`       |       29,665 | 0                     |
| `colorType:0` 만 지정 (필터·전략 기본)             |       37,234 | 0                     |
| 전 옵션 기본 (`colorType` 미지정)                   |      101,045 | **6 = RGBA**          |
| 30조합 최대                                         |      100,351 | 0                     |

→ **채택: 1024×512 · PNG `colorType=0` (GRAYSCALE, bitDepth 8) · 면적 사전필터(AA) · `filterType=0` + `deflateStrategy=3` + `deflateLevel=9` = `27,295` B.**

- **round-trip 무결성 실측**: 재디코드 후 원본 대비 픽셀 불일치 **`0`**.
- 이 조합은 기각된 `sharp` 의 어떤 산출물보다도 **작다** (`sharp` PALETTE `30,135` / `sharp` 진짜 gray8 `29,519`). 즉 계약 툴체인으로의 정정이 **크기 타협이 아니다** — 오히려 `2,840` B 개선이다.
- ⚠️ **파라미터를 명시하지 않으면 재현되지 않는다** — 같은 `pngjs` 로도 옵션에 따라 `27,295` ~ `101,045` B (**3.7배**) 로 갈린다. §결정 8 의 생성 스크립트는 위 4개 옵션을 **상수로 박제**해야 한다.

**(2-c) 형상 충실도 IoU** — 후보는 기준 격자에서 **bilinear 재구성 후 0.5 임계** (GPU 샘플링 규약과 동일). ⚠️ **기준 격자가 둘이라 두 열을 분리 표기한다** (초판이 이 둘을 섞어 인용해 문서 내부 모순을 만들었다 — reviewer 권고 수용):

| 해상도    | variant | IoU% (기준 **4096×2048**) | IoU% (기준 **2048×1024**) |
| --------- | ------- | ------------------------: | ------------------------: |
| 256×128   | aa      |                     95.45 |                         — |
| 512×256   | aa      |                     97.31 |                     97.45 |
| 1024×512  | binary  |                     97.70 |                     97.74 |
| 1024×512  | aa      |                 **98.48** |                     98.61 |
| 2048×1024 | binary  |                     98.66 |                         — |
| 2048×1024 | aa      |                     99.14 |            (기준 자신)    |

**해상도 판정에는 4096 기준 열만 인용한다** (후보 최고 해상도의 2배 = 자기참조 회피). 2048 기준 열은 §데이터셋 비교 전용이다.

판별력 대조군: 위도 부호를 반전시킨 **오규약**으로 같은 측정을 돌리면 IoU **11.82%** (정상 98.48%) — 이 지표가 실제로 형상을 재고 있음을 같은 실행에서 확인. **본 ADR 의 대조군 중 판별력이 가장 강한 것이 이 IoU 축이다** (§결정 3-a 의 14점 대조군은 잔존율이 높아 약하다 — 그 절의 한정 참조).

→ **채택: 1024×512 · PNG `colorType=0` GRAYSCALE · 면적 사전필터(AA) = `27,295` B** (2-b′).

근거:

- **해상도** — 1024 는 정합 폭 구간 [618, 1854] 를 **[0.55×, 1.66×]** 로 덮는다. 2048 은 전 구간 **[1.10×, 3.32×] over-resolution** 이라 결정 4 의 `noMipmap` 전제에서 축소 shimmer 를 **상시** 유발한다. 512 는 retina 기본 focus 에서 3.6× under (뭉개짐).
- **AA 채택 근거는 IoU 가 아니라 사전필터다** — `noMipmap` 하에서 mip 을 대신한다 (결정 4). 다만 1024 에서는 IoU 도 AA 우세 (98.48 vs 97.70) 라 두 축이 충돌하지 않는다.
- ⚠️ **지표 한계 명시 (채택 포맷 단위로 재서술 — reviewer 권고 수용)** — **해상도를 가로지르면** binary 가 bytes/IoU 로 우월하고, 그 우월은 **기각된 WebP 가 아니라 채택 포맷(PNG)에서 더 강하다**: `sharp` PNG 기준 2048 binary `98.66%` @ `21,589` B 가 1024 aa `98.48%` @ `30,135` B 를 **더 적은 바이트로** 이긴다 (WebP 단위로 쓰면 `15,344` vs `26,112` 로 비율이 달라 비교가 흐려진다). 그러나 **IoU 는 정의상 sub-texel 가장자리 정보를 임계로 버리므로 AA 의 가치(사전필터)를 측정하지 못한다.** 해상도가 결정 4 의 제약으로 먼저 고정되므로 이 우월은 본 결정의 반례가 아니다. (이 문단은 "AA 가 언제나 낫다" 는 **전칭 단정을 스스로 반증**해 두는 것이다.)
- **PNG 채택** — (i) `pngjs` 가 **이미 루트 devDependency** 라 생성 스크립트를 **신규 의존 0** 으로 커밋할 수 있다 (`sharp` 는 직접 의존이 아니라 `next` 경유 전이 의존이므로 근거로 쓸 수 없다 — **이 근거를 지키려면 헤드라인 수치도 `pngjs` 로 내야 한다**는 것이 차단 1 의 요지였다). (ii) 커밋 바이너리는 PNG **87장** / WebP **0장** — 신규 포맷 클래스를 만들지 않는다. (iii) `pngjs` 채택 결과 WebP(`26,112` B, 기각) 보다도 **작다** (`27,295` 는 `sharp` WebP 와 `+1,183` B 차이이나, WebP 는 애초에 `pngjs` 로 생성 불가라 계약 툴체인 안에서는 비교 대상이 아니다).
- **데이터셋 50m 채택** (110m 대비 `+7,292` B, `sharp` 기준) — 110m 은 1024 로 해상도를 올려도 IoU 가 **96.95% 에서 포화**해 **50m@512 (2048 기준 `97.45%`) 보다 낮다.** 래스터 해상도로 원천 일반화를 복구할 수 없다. ⚠️ 자기참조 주의: 기준 격자가 50m 유래이므로 이 수치는 **"110m 이 50m 대비 얼마나 일반화됐는가"** 를 재는 것이고 절대 정확도가 아니다.

**(2-d) 번들 증가 실측** (`pnpm install --frozen-lockfile` + `pnpm build`, develop tip `37c0a49`):

| 축                                                      |         값 |
| ------------------------------------------------------- | ---------: |
| `apps/web/.next/static` 총 바이트 (95 파일)             | 10,933,577 |
| 그중 JS (82 파일)                                       |  8,652,828 |
| 그중 단일 폰트 `PretendardVariable….woff2`              |  2,057,688 |
| **마스크 1장** (2-b′ 계약 툴체인)                       | **27,295** |
| static 산출물 증가율                                    | **+0.2496%** |
| 마스크 반영 후 static 총계 (DoD 9 절대 임계 산출 근거)  | 10,960,872 |
| **JS 번들 증가**                                        |  **0 B** — `import` 가 아니라 URL 문자열 |
| 초기 페이지 전송 증가                                   |  **0 B** — 씬 생성 시점 fetch, `?surface=off` 면 fetch 자체 없음 |

즉 마스크는 **이미 커밋된 폰트 파일 하나의 1.326%** 다. 「번들 증가」 라는 「에셋 0」 의 근거 (ii) 는 이 규모에서 성립하지 않는다.

> ⚠️ **위 표의 `마스크 반영 후 static 총계 10,960,872` 행은 무효다** (구현 PR [#1121](https://github.com/coseo12/astro-simulator/pull/1121) 실측, 2026-08-17). Next.js 는 `public/` 을 정적 서빙하며 `.next/static` 으로 **복사하지 않는다** — 실측 `.next/` 하위 `*.png` **`0`건**. 따라서 `baseline + 27,295` 이라는 덧셈 자체가 성립하지 않고, 실제 `.next/static` 증가는 마스크가 아니라 **셰이더·로더 JS** 때문이다. 나머지 행 (`+0.2496%` / 폰트 대비 `1.326%` / JS 증가 `0` / 초기 전송 `0`) 은 **마스크를 분자로 하는 비율**이라 유효하며, 이 무효 행에서 유도됐던 §A4.5 DoD 9 ②③ 은 **§A4.5-9 에서 재유도**됐다.

> ⚠️ **초판 정정 이력 (reviewer 차단 1)**: 초판은 `30,135` B / `+0.276%` / 폰트 대비 `1.46%` 로 적었고 그 값은 **기각된 `sharp` 로만 재현**됐다. 계약 툴체인 `pngjs` 로 다시 내면 **`27,295` B / `+0.2496%` / `1.326%`** 다. **결론(「이 규모에서 번들 근거는 성립하지 않는다」)은 방향이 같지만 근거 수치가 통째로 바뀌었으므로, 「0.3% 미만」 같은 프레이밍은 반드시 `pngjs` 정본으로만 인용한다.**

#### 결정 3 — 좌표계 정합 (실측 확정, 추측 0)

셰이더는 mesh UV attribute 를 바인딩하지 않는다 (§A4.2-5). 마스크 UV 도 **동일한 `p = normalize(vLocalPos)`** 에서 파생한다 — `attributes` 배열 무변경.

```glsl
// equirectangular UV — p 는 이미 rocky 분기 진입부에 존재 (추가 varying 0)
float u = atan(p.z, p.x) * INV_TWO_PI + 0.5;      // local +X = 경도 0° (본초자오선)
float v = acos(clamp(p.y, -1.0, 1.0)) * INV_PI;   // local +Y = 북극(위도 +90°) → v = 0
```

마스크 파일 규약: `x=0 ↔ 경도 −180°`, `x=W/2 ↔ 경도 0°`, `y=0 ↔ 위도 +90°`, 픽셀 중심 샘플링.

**실측 근거** (전부 같은 실행 안에 양성·음성 대조군 포함):

- **(a) 마스크 규약 검증 — 확정 점 집합 (reviewer 차단 2 수용, 2026-08-17)**. 초판은 세 가지가 어긋나 있었다: 「14개」와 「해안 8 + 내륙 4 + 대양 4 = 16」이 **다른 집합인데 한 문단에 섞였고**, 좌표가 **박제되지 않아 §결정 8 단위 테스트를 작성할 수 없었으며**, `13/14` 가 **`NEAREST` 에서만** 성립하는데 결정 4 는 `BILINEAR` 를 채택했다. 아래가 정본이다.

  **A-집합 (규약 검증 · §결정 8 단위 테스트 정본, 14점 = 양성 8 / 음성 6)** — 판정은 **채택 샘플링 `BILINEAR` + 임계 `≥ 128`**:

  | 지점                  |     위도 |      경도 | 기대  | BILINEAR 값 | NEAREST 값 |
  | --------------------- | -------: | --------: | ----- | ----------: | ---------: |
  | Greenwich Observatory |  51.4779 |   −0.0015 | land  |       255.0 |        255 |
  | Tokyo                 |  35.6812 |  139.7671 | land  |       213.9 |        215 |
  | Sydney                | −33.8688 |  151.2093 | land  |   **143.2** |     **60** |
  | Mexico City           |  19.4326 |  −99.1332 | land  |       255.0 |        255 |
  | Nairobi               |  −1.2921 |   36.8219 | land  |       255.0 |        255 |
  | Sao Paulo             | −23.5505 |  −46.6333 | land  |       255.0 |        255 |
  | Antarctica interior   |  −89.000 |    0.0000 | land  |       255.0 |        255 |
  | Novosibirsk           |  55.0084 |   82.9357 | land  |       255.0 |        255 |
  | Gulf of Guinea        |    0.000 |    0.0000 | ocean |         0.0 |          0 |
  | Mid-Atlantic          |   30.000 |  −40.0000 | ocean |         0.0 |          0 |
  | Central Pacific       |    0.000 | −160.0000 | ocean |         0.0 |          0 |
  | Arctic Ocean          |   89.500 |    0.0000 | ocean |         0.0 |          0 |
  | Indian Ocean          |  −20.000 |   80.0000 | ocean |         0.0 |          0 |
  | South Atlantic        |  −40.000 |  −20.0000 | ocean |         0.0 |          0 |

  → **`BILINEAR` 14/14 PASS** · `NEAREST` 13/14 (Sydney `60` FAIL). **채택 샘플링으로 맞추면 결과가 개선된다** — 초판의 `13/14` 는 틀린 값이 아니라 **채택하지 않은 샘플링으로 잰 값**이었고, 계약을 `BILINEAR` 로 정렬하니 예외가 사라진다. Sydney 는 여전히 경계값(`143.2`, 임계 `128` 대비 여유 `15.2`) 이므로 **해안 도시가 sub-texel 혼합이라는 관찰 자체는 유효**하다.

  ⚠️ **이 14점 대조군의 판별력은 약하다 — 단독으로 규약을 증명하지 못한다.** 같은 `BILINEAR` 로 오규약을 재면 **경도 180° 시프트 `9/14` (잔존 64.3%)** · **위도 부호 반전 `6/14` (잔존 42.9%)** 다. 즉 규약이 틀려도 절반 이상이 우연히 통과한다 (음성 6점이 대양이라 어느 규약에서도 대개 바다다). **규약의 강한 증거는 (2-c) 의 IoU 축** (위도 반전 시 `98.48% → 11.82%`) 이며, A-집합은 **단위 테스트로 기계화 가능한 저비용 회귀 가드**가 그 역할이다. 두 축을 동급으로 병렬 제시하지 않는다.

  **B-집합 (해상도 민감도 측정 전용, 16점 = 해안 8 / 내륙 4 / 대양 4)** — A-집합과 **다른 목적·다른 점 집합**이다. 해안 도시 판별이 해상도에 어떻게 반응하는지만 본다: 1024 aa `6/8` → 2048 aa `7/8` (내륙 `4/4` · 대양 `4/4` 는 전 해상도 불변). **§결정 8 단위 테스트 대상이 아니다** — 해안점은 임계 근처라 판별력이 없다.

- **(b) 지리 sanity** — 면적(`cos φ`) 가중 육지 비율 **28.75%** (실제 지구 29.2%, 남극 포함). equirect 단순 픽셀 비율은 **33.05%** 로 고위도 과대표현 때문에 다르다. 판별력 대조군: **동일 픽셀 비율(33.05%) 의 무작위 마스크**는 면적가중 **33.242% ± 0.073** (`crypto.randomBytes`, 12회 반복, min 33.14 / max 33.32) → 실제와 **4.49 pp** 차이. 무작위는 위도 상관이 0 이라 면적가중이 픽셀비율과 거의 같아지는 것이 정상이고, 실제 마스크만 그보다 낮다 (육지가 저위도에 편중). 이 지표가 실제로 지리를 담고 있음이 확인된다 (마스크가 뒤집히거나 손상되면 값이 무너진다 → 결정 8 회귀 가드의 근거).
  - ⚠️ **초판 정정 (reviewer 권고 수용)**: 초판의 무작위 대조군 `33.82%` 는 **재현되지 않는다.** 원인은 자작 LCG (`seed*1103515245+12345 & 0x7fffffff`) 의 하위 비트 편향이며, `crypto` 난수로 다시 재면 `33.242% ± 0.073` 이다. 대조군의 **역할**(무작위와 실제가 다르다)은 유지되나 **수치는 위 값이 정본**이다.
- **(c) local frame ↔ 화면 실측** (`rotate=off`, `beta=π/2`, 1280×720, identity rotation): local **+X → 화면 오른쪽** (`Δx = +98.3`), local **+Y → 화면 위** (`Δy = −98.3`, canvas y 하향), local **+Z → 카메라 반대쪽**. 즉 근측 중심 = **−Z**.
- **(d) 자전 방향 실측** (rotate ON, 1/8 항성일 간격 4표본): local +X 지점의 화면 x 가 `−100.7 → −73.8 → −5.6 → +75.7`, 즉 **좌 → 우**. 북극이 위인 실제 지구 관측 (근측 표면이 동쪽 = 오른쪽으로 이동) 과 일치 — #782 의 자전 방향 결정과 정합한다.

(c)(d) 로부터 근측 중심(`−Z`) 에서 동쪽은 `+X` 방향이므로, 적도 `p(φ) = (sin φ, 0, −cos φ)` 에서 `u` 가 `φ` 와 함께 증가한다 (`φ=0 → u=0.25 → 경도 −90°`, `φ=90° → u=0.5 → 경도 0°`). → **거울상 아님** 이 계산이 아니라 실측 프레임으로 확정된다.

⚠️ **명시 한계 — 새 불일치를 도입하지 않는다**: 위 규약은 본초자오선을 local `+X` 에 놓는데, `self-rotation.ts` 의 상수 `ROT_TILT_AXIS` 도 world `X` 다 (`const ROT_TILT_AXIS = new Vector3(1, 0, 0);`). 따라서 `jd = epoch` 에서 본초자오선이 obliquity 절선과 겹친다. 이는 **Amendment 2 §결정 3 이 이미 채택한 "축 방위각 world X 고정 근사 (pole RA/Dec 미사용)" 의 직접 귀결**이며 본 Amendment 가 새로 만드는 오차가 아니다. **특정 jd 의 sub-solar 경도는 천문 정확하지 않다** — Info/focus 패널은 그것을 주장하지 않으므로 D-T2 표기 불변 (§A4.6).

#### 결정 4 — mip / seam 처리

`noMipmap: true` + U `WRAP_ADDRESSMODE` / V `CLAMP_ADDRESSMODE` + `BILINEAR_SAMPLINGMODE`.

| 축                | (A) mipmap ON                                                                                   | (B) `noMipmap` (채택)                                          |
| ----------------- | ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| ±180° 자오선 seam | ✗ `atan` 불연속 → 인접 fragment `du/dx` 폭증 → mip level 폭주 → **seam 선**                     | ✓ wrap 주소 모드가 경계를 정상 보간 — **구조적으로 seam 없음** |
| 축소 앨리어싱     | ✓ mip 이 흡수                                                                                   | △ 사전필터(AA, 결정 2) + 해상도 정합으로 흡수                  |
| 신규 GLSL 기능    | `textureGrad` / `dFdx` 필요 (Babylon GLSL→WGSL 변환 가능 여부 **미실측**)                        | 불요                                                            |

→ **(B)**. 결정 2 의 "최대가 아니라 정합 해상도" 선택이 여기서 나온다 — 두 결정은 **커플링돼 있다** (over-resolution × noMipmap = shimmer).

- **극 특이점** (`acos` pinch): `|sin φ| ≥ 0.84` 는 `iceMask` 가 덮으므로 (§A3.3 결정 4) 마스크 pinch 가 시각 노출되지 않는다.
  - ⚠️ **한정 (cross-validate 정밀화 수용, 2026-08-17 — §A4.8 부수 1)**: `|sin φ| ≥ 0.84` 는 위도 **`±57.14°`** 다. 남반구는 남극·남빙양이라 위 논거가 그대로 성립하지만, **북반구 `57°` 이상에는 스칸디나비아 · 알래스카 · 시베리아 · 그린란드가 실재한다** — 즉 "고위도는 전부 얼음이라 마스크가 안 보인다" 는 **전칭으로 읽으면 거짓**이다. 결론(1차에서 pinch 를 별도 처리하지 않음)은 유지하는데, 근거가 "육지가 없다" 가 아니라 **"pinch 왜곡이 급격해지는 대역은 `±80°` 이상이라 `57°` 수준에서 실해가 작다"** 이기 때문이다. `±80°` 이상은 그린란드 최북단·남극 내륙뿐이고 그 대역은 `iceMask` 가 실제로 포화한다.
- **원거리 축소 LOD 규칙 (cross-validate 권고 2 수용, 2026-08-17)**: `noMipmap` 전제에서 disk 가 아주 작아지는 뷰 (전체 태양계 조감, **R < 16 px** 수준) 는 마스크가 과도하게 축소돼 shimmer 가 난다. 이 대역에서는 **`uMaskEnabled` 를 `0` 으로 전환** (= 현행 절차 경로. 결정 7 의 미도착 경로와 **같은 분기를 재사용**하므로 신규 코드 표면 0).
  - **이것은 새 제약이 아니라 결정 2 논거의 반대편 끝이다.** 결정 2 는 정합 폭 `2πR` 구간 **[618, 1854]** 의 **상한**(R 이 크면 마스크가 모자란다)으로 1024 를 정당화했다. 같은 식의 **하한**이 곧 **R 이 작으면 마스크가 과하다**는 뜻이다 — `R = 16 px` 의 정합 폭은 `2π × 16 ≈ 100` 이라 1024 마스크가 **10.2× over-resolution** 이다. 두 결정(2·4)이 **하나의 근거를 공유**한다.
  - 임계 `R < 16 px` 자체는 **1차 출발값이며 dev measurement-first 조정 대상** (#774 결정 8 동형). low variant(billboard) 는 애초에 셰이더 미진입이라 (§결정 3) 이 규칙이 실제로 걸리는 구간은 **mid variant 의 원거리 끝**이다.
- **재검토**: qa 가 기본 focus 회전 중 해안선 shimmer 를 **인지**하면 `textureGrad` + seam 미분 wrap 보정으로 승격 (§A4.7 재검토 조건 2). 단 `textureGrad`/`dFdx` 의 WGSL 변환 가능 여부를 **먼저 실측** — 결정 0 스파이크에 합류 가능.

#### 결정 5 — `continents` fbm 의 처분: **유지 + 역할 전환** (폐기 기각)

| 축                             | (A) fbm 폐기 (마스크 단독)                                                | (B) 유지 + 역할 전환 (채택)                     |
| ------------------------------ | ------------------------------------------------------------------------- | ----------------------------------------------- |
| landMask 소스                  | 마스크                                                                    | 마스크 (동일)                                   |
| 해안선 고주파                  | ✗ 텍셀 계단 노출 — 최대 줌 0.0236 °/px 에서 texel 당 **14.9 px** (1024)   | ✓ fbm 도메인 워프로 텍셀 이하 불규칙            |
| biome 경계 jitter (A3 결정3-c) | ✗ **소실** → 위도 밴드가 딱딱한 가로선으로 회귀                           | ✓ `latJ` 그대로 유지                            |
| noise 샘플 수                  | −1                                                                        | **±0** (기존 1회 재사용)                        |
| 회귀 표면                      | biome·극관 식 재설계                                                      | rocky 분기 `landMask` 줄만                      |

→ **(B) 채택**. `continents` 를 (i) **마스크 샘플 좌표의 도메인 워프**, (ii) **`latJ` biome jitter** 두 곳에 재사용. **fbm 호출 수 불변** — §A3.3 결정 3-c 의 "noise 샘플 +0" 불변식이 보존된다. 워프 진폭 상수 `MASK_WARP_AMP` 만 신규 (rendering-only 미학 상수 SSoT).

> **(B) 는 성능 절약이 아니라 품질 요건이다.** 최대 줌인 각도해상도 0.0236 °/px 는 **어떤 실용 마스크 해상도로도 못 덮는다** (2048 에서도 texel 당 7.5 px). 고주파는 마스크가 아니라 fbm 이 담당해야 한다. 마스크는 **저주파 형상**, fbm 은 **고주파 디테일** — 역할 분리가 본 설계의 핵심이다.

**구현 가이드 — 워프는 `v` 극점에서 clamp 한다** *(cross-validate 권고 3 수용, 2026-08-17)*:

```glsl
v = clamp(v + warp.y, 0.001, 0.999);
```

`v` 는 `acos(p.y)/π` 라 `0.0` / `1.0` 이 정확히 **극점**이다. 워프가 그 값을 넘기면 극에서 역투영 특이점이 생기고, `CLAMP_ADDRESSMODE` 는 좌표를 잘라줄 뿐 **극에서 경도가 정의되지 않는 문제**를 막지 못한다. `u` 는 `WRAP_ADDRESSMODE` 라 clamp 불요 (넘어가면 정상 순환) — **두 축의 처리가 다르다는 점이 요지**다.

#### 결정 6 — 다른 body 무영향 + 확장 경로

`solar-system.json` 에 `surfaceMask` 필드 추가 **기각**. §결정 2 (C) 의 직접 연장 — 마스크는 물리 데이터가 아니라 **rendering 에셋 참조**다 (IAU/NASA 관측값 SSoT 에 누수 금지).

→ **코드 상수 테이블** `SURFACE_MASK_BY_BODY: Readonly<Record<string, string>> = { earth: 'earth-land-mask.png' }` — `SURFACE_TYPE_BY_BODY` 동형. **파일명만** 보유하고 base URL 은 `createSolarSystemScene` 옵션으로 주입 (core 가 web 라우팅을 몰라야 함 — 기존 단방향 의존 유지).

- 미등록 body → `uMaskEnabled = 0` → 현행 절차 경로 **바이트 동일**. 23개 단색 body 는 애초에 셰이더 미진입 (테이블 부재 = 명시적 opt-in, §결정 2 C).
- **마스크 소비는 rocky 분기 내부에서만.** desert / gas-bands / cratered 식 무변경 → mars·jupiter·moon 픽셀 불변 (§A3.4 핵심 예측 재현 대상).
- 확장(화성 등) = **테이블 1줄 + 에셋 1장, 데이터 0**.
- **텍스처 인스턴스는 per-scene 캐시** — `getOrCreateBillboardAlphaMask(scene)` 패턴 답습 (§A4.2-2). high/mid 두 머티리얼이 같은 `Texture` 를 공유해 VRAM 2배를 막는다. **신규 함수 ≠ 신규 구현** (CLAUDE.md).

#### 결정 7 — 로드 실패·미도착 처리: graceful degradation **채택** (「fallback 분기 금지」 비적용 판정)

`uniform float uMaskEnabled` (0/1) 로 현행 절차 경로와 마스크 경로를 `mix`. 텍스처 미도착·실패 시 `0` → **`?surface=off` 가 아니라 「오늘의 지구」** 로 렌더 (Amendment 3 시점 동작 100%).

- **왜 §가드 설계 원칙 「drift 가드는 fail-fast 만 — fallback 분기 절대 금지」 에 저촉되지 않는가**: 그 규약의 대상은 **가드** — 불변식을 *주장하는* 검증 코드다. 가드가 fallback 을 가지면 "PASS" 가 "검사됨" 을 뜻하지 않게 되어 **자기모순**이 된다. 본 분기는 가드가 아니라 **렌더 경로의 점진적 향상**이며 **아무것도 주장하지 않는다** — 실패해도 거짓 PASS 가 생기지 않는다. 두 축은 직교하므로 규약을 기계적으로 확대 적용하지 않는다.
- **단, 침묵은 금지한다** — 제품은 degrade 하되 **검증은 fail-fast**:
  - 로드 실패 시 dev 빌드에서 **once-guard `console.warn`** (reviewer #776 패턴, 프레임당 spam 차단, `NODE_ENV !== 'production'` DCE).
  - `?surface=on` (기본) 상태에서 마스크가 적용되지 않으면 신규 verify 스크립트가 **FAIL** (§A4.5 DoD 1). 즉 "조용히 예전 지구로 돌아가 있는" 상태가 CI 를 통과할 수 없다.
- **WGSL 제약 대응**: `uMaskEnabled` 로 **분기하지 않는다.** 텍스처는 항상 **무조건 1회** 샘플하고 결과를 `mix` 로 섞는다 (`gravitational-lensing.ts` 의 "textureSample 은 분기 밖에서 1회만" 주석과 정합). 미도착 구간에도 바인딩이 존재하도록 **1×1 placeholder `RawTexture` 를 먼저 바인드**하고 `onLoad` 에서 교체한다.

#### 결정 8 — 생성 재현성 + 회귀 가드

- 커밋 대상: 에셋 1장 (`apps/web/public/textures/earth-land-mask.png`) + **생성 스크립트** `scripts/generate-earth-land-mask.mjs` (`pngjs` + `node:zlib` 만 — **신규 의존 0**). 네트워크 접근은 **개발자 실행 시점만** 이고 빌드·CI 경로가 아니다.
- **인코딩 파라미터를 상수로 박제한다 (reviewer 차단 1 수용)** — 같은 `pngjs` 로도 옵션에 따라 산출이 `27,295` ~ `101,045` B (3.7배) 로 갈리므로, 아래 4개가 스크립트 상수여야 재현된다:

  ```text
  colorType: 0          // GRAYSCALE (PALETTE 아님 — IHDR 바이트로 검증할 것)
  bitDepth: 8
  filterType: 0         // None — 65 계조 저엔트로피에 최적 (전수 sweep 최소)
  deflateStrategy: 3    // Z_RLE
  deflateLevel: 9
  ```

  스크립트는 산출 직후 **자기 검증 2축**을 수행한다: (i) IHDR `colorType == 0 && bitDepth == 8`, (ii) 재디코드 픽셀이 입력과 **완전 일치** (round-trip 불일치 `0` 실측 확인됨). ⚠️ **`sharp` 를 쓰지 않는다** — `next` 경유 전이 의존이라 §결정 2 가 기각했고, 헤드라인 바이트를 기각된 도구로만 재현할 수 있으면 계약이 깨진다.
- 스크립트 헤더에 결정 1 의 URL · VERSION · SHA256 · 취득일을 박제. `apps/web/public/textures/README.md` 에 출처·라이선스 **원문 인용** + 모순 표기 각주.
- **단위 테스트 (네트워크 무관 — 커밋된 PNG 만 대상)**:
  1. known-point 육지/바다 판별 — **양성 8 / 음성 6** (결정 3-a 목록), 해안 도시는 제외 (sub-texel 이라 판별력 없음)
  2. 면적가중 육지 비율 `28.75% ± 0.5pp`
  3. 크기 `1024×512`, 채널 grayscale

  → 마스크의 **상하·좌우 반전 / 손상 / 오교체**를 잡는다. (1) 은 규약 오류를, (2) 는 내용 손상을 잡아 축이 직교한다.

### A4.4 Concrete Prediction (구현 후 `git diff --stat` 실측 재현)

| 영역               | 파일                                                             | 예측 라인          | 근거                                                                                               |
| ------------------ | ---------------------------------------------------------------- | ------------------ | -------------------------------------------------------------------------------------------------- |
| 셰이더 rocky 확장  | `procedural-planet-shader.ts`                                    | ~70–120 변경/신규 | GLSL rocky 분기 +6–10 / sampler 선언 +1 / uniform +2 (`uMaskEnabled`, `maskWarpAmp`) / 상수 +2 / 팩토리 텍스처 배선 +25–40 / JS 미러 +15–25 / 헤더 주석 |
| 텍스처 헬퍼        | `earth-land-mask-texture.ts` (신규) 또는 셰이더 모듈 내          | ~40–70 신규       | `billboard-alpha-mask.ts` (per-scene 캐시 + placeholder + onLoad/onError) 동형                     |
| scene 배선         | `solar-system-scene.ts` / `body-mesh-factory.ts`                 | ~12–28 변경       | `surfaceMaskBaseUrl` 옵션 수신 → 팩토리 전달 + **원거리 LOD 규칙** (onBind 에서 투영 반경 `R < 16 px` 판정 → `uMaskEnabled = 0`, 결정 4 · cross-validate 권고 2). 반경 산식은 `browser-verify-783` 과 동일 (`boundingSphere.radiusWorld / √3` 투영) 재사용 |
| Phase 0 스파이크   | 임시 (`scripts/_debug-1119-*-tmp.mjs`, 측정 후 즉시 `rm`)        | **커밋 0**        | 결정 0 Step 1·2. volt #67 패턴 — 산출물은 측정값이고 코드는 남기지 않는다                          |
| web 배선           | `sim-canvas.tsx`                                                 | **0–3**           | 기본값이 `/textures/` 면 0. 옵션 명시 전달 시 3                                                    |
| 에셋               | `apps/web/public/textures/earth-land-mask.png` (신규)            | **27,295 B**      | 결정 2 (2-b′ `pngjs` 정본). DoD 9 절대 임계 `≤ 28,660 B`                                          |
| 생성 스크립트      | `scripts/generate-earth-land-mask.mjs` (신규)                    | ~150–220 신규     | SHP 파서 + 스캔라인 래스터화 + 면적 다운샘플 + pngjs write                                          |
| 단위 테스트        | `procedural-planet-shader.test.ts` / `earth-land-mask.test.ts`   | ~90–150 신규/변경 | 결정 8 3축 + `uMaskEnabled=0` 시 기존 미러 결과 **불변** 어서션                                     |
| browser verify     | `apps/web/scripts/browser-verify-1119-earth-mask.mjs` (신규)     | ~130–200 신규     | 대륙 형상 상관 측정 (§A4.5 DoD 1)                                                                  |
| **문서 (전칭 단정 회수)** | `README.md`                                                | **1 변경**        | *"절차적 표면 & 광원 **(전부 에셋 0 셰이더)**"* 가 마스크 도입으로 **거짓이 된다.** 예측표에 명시하지 않으면 dev 가 놓친다 (reviewer 권고 수용). 문구는 *"절차적 표면 & 광원 (지구 대륙 마스크 1장 외 에셋 0)"* 류로 한정 |
| **데이터**         | `packages/shared/data/solar-system.json`                         | **0**             | 결정 6 — rendering 에셋 참조는 코드 상수                                                           |
| **타 셰이더**      | `sun-shader.ts` / `ring-shader.ts` / `starfield.ts`              | **0**             | 무관 모듈                                                                                          |

**핵심 예측** (reviewer/qa 실측 대상):

- **JS 번들에 마스크 바이트 유입 0** — 마스크가 청크에 들어가면 `import` 로 잘못 배선한 것 (결정 2-d 위반 신호). ⚠️ **초판 문구 _"JS 번들 증가 0 B"_ 는 본 예측표 자신과 상호 배타였다** (shader `70–120` / helper `40–70` / scene `12–28` 라인의 클라이언트 JS 신규를 같은 표가 예측한다) — §A4.5-9 에서 존재 축(③-a)과 크기 축(③-b)으로 분리 재유도됐다 (2026-08-17).
- **`uMaskEnabled = 0` 경로가 Amendment 3 과 픽셀 동일** — 회귀 격리의 기계 판정 지점.
- **mars / jupiter / moon 픽셀 불변** — `browser-verify-783 MODE=others` + `MODE=diff` 재사용으로 그대로 측정 가능 (신규 측정 축 0).
- **fbm 호출 수 불변** — 신규 `fbm(` 호출이 생기면 결정 5 위반.
- **picking / camera / orbit / tier / LOD 변경 0** — fragment albedo + 텍스처 1장뿐.

### A4.5 DoD (측정 가능 — 실 Chrome GUI 필수, CRITICAL #3)

| #   | 기준                                                                                                                                                                                       | 측정 방법                                                                                                          |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| 0-1 | **Phase 0 Step 1 (컴파일·바인딩)** — WebGPU(실 Chrome) + WebGL2(swiftshader) 양쪽에서 `sampler2D` 렌더 + console error 0                                                                   | 결정 0 Step 1. **FAIL 이면 이하 전부 중단**                                                                        |
| 0-2 | **Phase 0 Step 2 (샘플링·좌표계 동일성)** — 4분면 색이 다른 `2×2` `RawTexture` 를 `u ∈ {0.25,0.75}` × `v ∈ {0.25,0.75}` 4점 샘플. **8 셀(4점 × 2 백엔드) 채널값 완전 일치** + 4분면 색 상이 양성 대조군 확인 | 결정 0 Step 2 (cross-validate 권고 1). 사람 눈 판정 금지 — 픽셀값 기계 assertion. **FAIL 이면 이하 전부 중단**     |
| 1   | **대륙 형상이 실제와 일치** — 화면 disk 를 위경도로 역투영해 육지/바다 분류한 결과가 **커밋된 마스크와 IoU ≥ 0.80**. OFF (`&surface=off`) 및 마스크 미적용 경로 대비 **유의 증가**           | 신규 `browser-verify-1119-earth-mask.mjs`, `?focus=earth&rotate=off&speed=0&beta=π/2` 결정적 프레임 + pngjs. **임계 `0.80` 근거**: 마스크 자체의 형상 충실도가 `98.48%` (§2-c) 인데 화면 측정은 그 위에 (i) fbm 도메인 워프 (ii) biome·극관 색 오버레이로 인한 육지/바다 오분류 (iii) limb 원근 왜곡 (iv) 밤면 탈락이 겹치므로 **`1:1` 재현을 요구할 수 없다.** `0.80` 은 *"대륙이 알아볼 수 있게 실제와 맞는가"* 의 하한이며 **1차 출발값 · dev measurement-first 조정 대상** (#774 결정 8 동형). 조정 시 §A4.7 재검토 조건에 근거 박제 의무 |
| 2   | **마스크 미적용이 CI 를 통과하지 못함** — `uMaskEnabled` 가 0 으로 고착된 상태를 고의 주입하면 DoD 1 이 **FAIL** (negative test)                                                            | 동일 스크립트 negative 실행 (가드 도입 4축 §2 3중 시뮬레이션)                                                       |
| 3   | **자전·tilt 정합** — `rotate=on` 에서 대륙이 표면과 함께 좌→우 이동, 극관·biome 위도 불변. `axialTiltDeg` 23.44° 로 극축 기울기 유지                                                        | 기존 `verify:782-rotation` PASS + 신규 스크립트의 2프레임 상관                                                      |
| 4   | **#783 무회귀** — 극관 남북 whiteDayPct ≥ 50, 적도 G-share > 중위도 G-share, 마젠타 0                                                                                                       | 기존 `verify:783-earth-detail` (현행 실측 baseline: N 72% / S 61.5%, eq 0.5057 > mid 0.4045, magenta 0)             |
| 5   | **#773 광원 무회귀** — 낮/밤 대비비 유지, 밤면 대륙도 어두움                                                                                                                                | 기존 `verify:773-light` + `verify:783` DoD 4 (현행 baseline: dayPolar 220.2 / nightPolar 52.4)                      |
| 6   | **분기 격리** — mars / jupiter / moon 스크린샷 diff ≈ 0 (diffPx 비율 < 0.001)                                                                                                               | 기존 `browser-verify-783 MODE=others` → `MODE=diff`                                                                |
| 7   | **LOD baseline** — `lod-body-{high,mid,low}.png` **재캡처는 의도된 변경으로 허용**. `lod-inner-*`(화성) / `lod-solar-*`(태양) 은 재캡처 전 diff 를 먼저 측정하고, **변화 픽셀이 지구 화면 bbox 밖이면 즉시 중단** | `browser-verify-lod.mjs` 판정(max pixel diff < 15%) + 변화 픽셀 bbox 대조. ⚠️ "지구 외 baseline 이 전혀 안 바뀐다" 는 전칭 단정 금지 — 광각 뷰에 지구가 들어오면 그 픽셀은 정당하게 바뀐다 |
| 8   | **fps 회귀 0** — tier-a/b/c `fps-baseline-guard` PASS (texture fetch 1회 + sample 1회 추가)                                                                                                 | CI workflow                                                                                                        |
| 9   | **번들 — 절대 바이트 임계** (2차 재유도, 아래 §A4.5-9 참조): ① 마스크 파일 `≤ 28,660 B` ② **배포 정적 증분** `≤ 65,000 B` ③-a **존재**: `.next/` 하위 `*.png` `0`건 ∧ `data:image/png` 청크 바이트 동일 ③-b **절대 상한**: **JS 총계 증가 `< 27,295 B`** ④ 마스크 IHDR `colorType == 0 && bitDepth == 8` | build 전후 `find … -exec stat` 합계 대조 + `grep -rl 'data:image/png' .next/static`. 유도·정정 이력은 **§A4.5-9** 에 분리 박제 |
| 10  | **에셋 무결성 단위 테스트** — 결정 8 의 3축 PASS                                                                                                                                            | vitest                                                                                                             |
| 11  | **데이터 0** — `git diff --stat` 에 `solar-system.json` 부재                                                                                                                                | reviewer 실측                                                                                                      |
| 12  | **core typecheck 0** + 기존 procedural-planet 테스트 전체 PASS                                                                                                                              | `pnpm --filter core typecheck` + vitest                                                                            |
| 13  | **실 Chrome GUI 수동 검증 1회** — headless false positive 차단 (CLAUDE.md §headless ≠ 실 브라우저)                                                                                          | qa                                                                                                                 |
| 14  | **원거리 축소 shimmer 0** — 전체 태양계 조감 (지구 disk `R < 16 px` 대역) 에서 `uMaskEnabled = 0` 전환 확인 + 카메라 후퇴 중 지구 픽셀 프레임간 변동이 마스크 OFF 상태와 동등              | 결정 4 LOD 규칙 (cross-validate 권고 2). `?rotate=off&speed=0` 결정적 프레임 2장 비교. 임계 16 px 는 dev 조정 대상 |
| 15  | **a11y 비대상 — 근거 박제** (reviewer 권고 수용): `verify:a11y` / `verify:hud-contrast` 는 **비-범위**이나 그 판단의 근거를 남긴다. ① 마스크는 **canvas 내부 albedo 만** 바꾸고 DOM·HUD·포커스 순서·ARIA 를 건드리지 않는다 ② 저장소 대비 측정은 **HUD chip 이 `bg-void@α0.85` backing 을 가져 canvas 휘도와 무관**하도록 이미 고쳐져 있다 (#749) ③ 대비 계산의 worst-case 는 **sun-white** 이고 마스크는 그보다 밝은 색을 만들지 않는다 (`ICE_COLOR_RGB` 상한) | 근거만 박제하고 **실행은 회귀 스위트(`verify:smoke`)에 이미 포함된 경로로 갈음**. r1-guard 를 canvas 미측정 근거로 비대상 처리한 §A2.3 결정 7 과 **같은 형식** — "docs 라서 생략" 류의 단독 사유가 아니라 **측정 대상 구조**를 근거로 한다 |

⚠️ **부기 (#1201 스윕, 2026-09-08) — 위 1·2·14 행에 콘솔 에러 축이 더해졌다.** 원문 행은 손대지 않는다. `browser-verify-1119-earth-mask.mjs` 는 세 모드 전부에서 `consoleErrors` 를 수집하면서 술어에 든 것은 `MODE=dod` DoD 1 의 ON 프레임 **하나뿐**이었고, `MODE=lod` 는 호출부가 배열을 **구조분해조차 하지 않아** 버리고 있었다. 배선 규칙은 §A3.5 부기와 같다 — 프레임을 **소비하는** 술어에 건다: DoD 1 에 ON + `?surface=off` 프레임 (`surfaceOffGap` 항), DoD 2 에 마스크고착 프레임, DoD 14 의 양성 대조군에 `near`, 두 원거리 술어에 `far`, `MODE=seam` 은 판정에 쓰이는 `best` 행. 술어는 §A7.5·§A3.5 와 같은 `hasSimErrors` 다. `MODE=lod` 가 특히 필요한 이유는 `farUnchanged` 가 「픽셀이 안 바뀐다」를 재는 술어라 **렌더가 예외로 죽어 아무것도 안 그려져도 초록**이 되기 때문이다.

[실측] 2026-09-08 로컬 `HEADFUL=0`(headless chromium) + `next dev :3001` — 무변이 `MODE=dod` / `MODE=lod` / `MODE=seam` **전건 `exit 0`** (IoU ON `0.936` / 마스크고착 `0.308` / `surface=off` `0` · lod `R 98.32 → 5.619` diff `40952px → 0%` · seam `0.9602` / `0.877`, 전부 기존 baseline 동일). 프레임 주입 시 — `forcedOff` → `exit 1` **DoD 2 단독 FAIL** / `surfaceOff` → `exit 1` **DoD 1 단독 FAIL** / `near` → `exit 1` **양성 대조군 단독 FAIL** / `far` → `exit 1` **원거리 2 술어 FAIL**(양성 대조군 PASS). 네 주입 전건에서 IoU·diff 수치가 무변이와 **완전히 동일**했다 — 콘솔 축 단독 발화 + 프레임별 분리.

#### A4.5-9 DoD 9 재유도 이력 (reviewer 차단 판정 수용, 2026-08-17 — 구현 PR [#1121](https://github.com/coseo12/astro-simulator/pull/1121))

**초판 → 1차 정정 → 2차 재유도** 로 두 번 고쳐졌다. 상태 토큰(`Accepted`)은 불변 — **DoD 술어 정정은 결정 변경이 아니다** (§결정 1~8 무변경).

- **초판**: _"증가가 마스크 크기와 일치"_ — **자기참조**라 어떤 크기든 통과.
- **1차 정정** (reviewer 차단 1, 설계 PR): 절대 임계 4항으로 교체. 그러나 ②③ 이 **`public/` 이 `.next/static` 에 복사된다는 무효 모델**에서 유도됐다.
- **2차 재유도** (본 절): 무효 모델 제거 + 존재/상한 축 분리.

**② 배포 정적 증분 `≤ 65,000 B`** — 종전은 _"`apps/web/.next/static` 총계 `≤ 10,970,000 B`"_ 였고 그 근거는 _"마스크 반영 후 static 총계 = baseline `10,933,577` + `27,295` = `10,960,872`"_ 였다. **그 덧셈이 성립하지 않는다** — Next.js 는 `public/` 을 정적 서빙하고 `.next/static` 으로 복사하지 않는다 (구현 PR 실측: `.next/` 하위 `*.png` **`0`건**). 아울러 **절대 총계는 무관한 PR 의 증가로 잠식**돼 본 feature 책임과 무관하게 포화한다 (실측 시점 잔여 `24,998` B = `0.23%`). ⇒ 축을 **총계 → 증분**으로 교체한다.

```text
② 측정식 (base rev 대비):
   Δ(apps/web/.next/static 총 바이트) + Δ(apps/web/public 총 바이트)  ≤  65,000

상한 유도:  ③-b 의 JS 증가 상한 27,295  +  public/ 트리 실측 32,781 (마스크 27,295 + 출처 README 5,486)
            = 60,076  →  여유 포함 65,000
```

**③-a 존재 / ③-b 절대 상한 (2축 분리)** — 종전 _"JS 총계 증가 정확히 `0` B"_ 는 **같은 ADR 안에서 §A4.4 와 상호 배타**였다. §A4.4 가 shader `70–120` / helper `40–70` / scene `12–28` / web `0–3` 라인의 **클라이언트 번들 JS 신규**를 예측하는데, 그 예측을 지키는 **어떤 구현도 `0 B` 를 만족할 수 없다.** 구성적으로 만족 불가였던 술어이므로 구현 책임이 아니다.

```text
③-a (존재)     .next/ 하위 *.png 파일 수 == 0
               ∧ `data:image/png` 포함 청크가 base rev 와 바이트 동일
③-b (절대 상한) Δ(.next/static 의 *.js 총 바이트)  <  27,295
```

⚠️ **③-a 단독은 불충분하다** — 순수 존재검사라 **JS 가 500 KB 늘어도 통과**한다. ③-b 의 상한값이 하필 마스크 raw 크기인 이유: 어떤 유입 기전이든 증가분의 **하한이 마스크 크기**다 (raw `27,295` B / base64 인라인 `36,396` B). 따라서 `< 27,295` 는 **산술적으로 유입을 배제**하면서 동시에 **절대 상한**으로 기능한다 — 존재검사와 상한을 한 술어로 겸한다.

> **일반화** — 「에셋이 번들에 안 들어갔는가」와 「코드가 안 늘었는가」는 **다른 질문**이다. 한 술어로 묶으면 (i) 존재검사만 남아 상한이 사라지거나 (ii) 상한이 `0` 이 되어 구성적으로 만족 불가해진다. **존재 축과 크기 축을 분리**하고, 크기 축의 임계를 **에셋 크기로 잡아** 두 축을 산술적으로 연결하는 것이 본 재유도의 형태다.

### A4.6 §Visual Fidelity 의무 체크리스트 4항목 (principles.md §1)

- [x] **데이터 SSoT 보존** — 마스크 파일명 매핑 · 워프 진폭은 전부 rendering-only 코드 상수. `solar-system.json` 직접 수정 **0** (DoD 11). ocean = `colorHint.hex` read-only 유지. 마스크는 **지리 형상**이지 IAU/NASA 물리 관측값이 아니므로 데이터 SSoT 와 경쟁하지 않는다.
- [x] **rendering 시점 분리** — fragment albedo 식 + 텍스처 1장. physics 엔진 (Rust+wasm) 무의존, P11-A 좌표 계약 위반 0.
- [x] **사용자 D-T2 가이드** — 대륙 윤곽은 **실제 지리의 저해상도 근사**이고, 특정 jd 의 sub-solar 경도는 **천문 정확하지 않다** (결정 3 한계). Info/focus 패널은 그것을 주장하지 않으므로 표기 불변.
- [x] **점유율 / 사실 비율 baseline** — mesh 기하·위치·rotation 불변 (albedo 만) → px diameter / 점유율 / 분리 마진 / #762 단조성 영향 **0**. LOD baseline 은 DoD 7 이 관할.

### A4.7 결과 · 재검토 조건

**기대 결과**: `?focus=earth` 에서 아프리카·아메리카·유라시아가 **알아볼 수 있는 형상**으로 보이고, 그 위에 Amendment 3 의 biome 3밴드 + 극관이 그대로 얹힌다. 해안선은 fbm 워프로 텍셀 계단 없이 자연스럽다. 자전 시 대륙이 표면과 함께 돈다. mars/jupiter/moon + 단색 22 + sun 무회귀. `?surface=off` 100% 복귀.

**재검토 조건**:

1. **Phase 0 게이트 FAIL** (결정 0) — `sampler2D` 가 WebGPU 또는 WebGL2 에서 동작하지 않으면 **본 Amendment 는 미실행 상태로 되돌리고 architect 재개봉**. 대안 축: (a) 4타입 공유 셰이더의 WGSL 이중 소스화 (비용 계급 상승 — C안 근거 붕괴) (b) `DynamicTexture` 로 CPU 에서 마스크를 그려 넣는 우회 (에셋은 여전히 필요) (c) C안 자체 철회 후 사용자 재협의.
2. **해안선 shimmer 인지** (결정 4) — `textureGrad` + seam 미분 wrap 보정으로 승격. 선행 조건: `textureGrad`/`dFdx` 의 Babylon GLSL→WGSL 변환 가능 여부 실측.
3. **해상도 부족 인지** — 사용자가 기본 focus 에서 형상을 "뭉개졌다" 로 인지하면 2048×1024 승격을 검토하되, **결정 4 의 noMipmap 과 커플링돼 있으므로 mip/seam 결정을 먼저 갱신해야 한다** (해상도만 올리면 shimmer 로 교환될 뿐).
4. **다른 body 마스크 요구** — 결정 6 의 테이블 1줄 + 에셋 1장. 단 화성 마스크는 "육지/바다" 가 아니라 albedo 지형이라 **의미가 달라** 별도 uniform 해석이 필요하다 (본 Amendment 의 자연 연장이 아님 — 별건 설계).
5. **바다 깊이색 / 대기 rim / 구름** — §A3.7 재검토 조건 1·2·3 그대로. 본 Amendment 는 **편승하지 않는다** (#1119 비목표).
6. **Natural Earth 버전 갱신** — `4.1.0` 고정. 상위 버전 도입 시 결정 8 의 단위 테스트 (면적가중 28.75% ± 0.5pp) 가 먼저 반응하므로, 값 갱신을 **의식적 SSoT 갱신**으로 처리한다 (조용한 임계 완화 금지).

### A4.8 교차검증 반영 사항 (agy 2026-08-17 — **4축 통합 완료, Accepted 전이**)

> ✅ **메인 통합 (2026-08-17).** cross-validate 판정 **조건부 승인**(차단 0) → 권고 3건 architect 반영 → **reviewer 차단 2건** → architect 재반영. 아래 ①~④ 가 4축 분류이며, 그 뒤는 architect 가 남긴 반영 이력이다.
>
> **① 합의** — 구면 역투영 수학 정합 / 라이선스 근거·해시 고정·런타임 외부 통신 `0` / SSoT 보존(`solar-system.json` 무변경, 렌더링 상수는 코드) / **가드↔렌더 축 분리**(*"완벽히 정합"* — 제품은 graceful degrade, CI 는 `uMaskEnabled=0` 고착을 FAIL) / 네트워크 `0` 의존 재현 스크립트.
>
> **② 이견 수용** — 없음 (cross-validate 차단 `0`).
>
> **③ 고유 발견 3건 — 전건 실질이었고 전건 반영됐다.** (a) **Phase 0 게이트가 「컴파일」만 쟀다** — `1×1` 바인딩 + 에러 `0` 은 「좌표계가 두 백엔드에서 같은가」를 못 잰다 ⇒ `2×2` 4분면 샘플링 assertion 으로 Step 2 신설 (b) **원거리 축소 모아레** — `noMipmap` 전제에서 `R < 16px` shimmer ⇒ LOD 규칙. ⚠️ 이는 새 제약이 아니라 **해상도 논거의 반대편 끝**이다 (정합 폭 `2πR` 구간의 하한) (c) **fbm 워프 극점 clamp**.
>
> **④ Claude 편향 셀프 체크 — 사후.** architect 가 호출 **전에** 2축을 미통과로 자인했고 **둘 다 실현됐다.** 「낙관적 일정」은 *"게이트가 부분 성공을 놓칠 수 있다"* 를 **스스로 적고도 그 간극을 닫는 술어를 설계하지 않은** 형태로, 「결합 간과」는 우려한 순환 정당화가 **아니라** *"같은 근거의 한쪽 방향만 전개"* 로 실현됐다.
>
> ⚠️ **가장 중요한 관측 — cross-validate 만으로 전이했다면 차단 2건이 그대로 착지했다.** cross-validate 는 **설계 판단**을 잡았고(위 ③), reviewer 는 **「내가 쓴 근거를 내 계약대로 재현할 수 있는가」** 를 잡았다: 헤드라인 `30,135 B` 가 **ADR 자신이 기각한 `sharp` 로만 재현**됐고(계약 툴체인 `pngjs` 30조합 sweep 도달 `0`건), known-point 계약이 자기모순(`14` vs `16` / FAIL `1` vs `2` / 좌표 미박제 / `13/14` 가 **nearest 에서만** 성립)이었다. **후자는 외부 모델이 못 잡고 재현 시도만이 잡는다.** 일반화 — **계약이 도구 A 를 기각했으면 헤드라인 수치도 도구 A 로 내면 안 된다** (계약을 지키는 순간 근거가 사라진다).
>
> **부수** — 정정이 결과를 **개선**했다. 계약 툴체인 최적 조합 `27,295 B` 는 기각된 `sharp` 의 `30,135` 보다 **작다**. `BILINEAR` 정렬로 known-point 는 `13/14` → **`14/14`**.

---

#### (이하 architect 반영 이력)


**호출 전 Claude 편향 셀프 체크** (4종, [cross-validate-protocol.md](../guides/cross-validate-protocol.md) §5):

- **낙관적 일정** — **미통과 의심.** 결정 0 게이트가 PASS 라고 암묵 가정한 채 A4.4 Concrete Prediction 을 작성했다. WGSL 변환이 부분 성공(컴파일은 되나 샘플 결과가 다름)하는 회색지대를 게이트 판정식이 덮지 못할 수 있다 → **명시 질문 1**.
- **결합 간과** — **미통과 의심.** 결정 2(해상도) ↔ 결정 4(noMipmap) ↔ 결정 5(fbm 워프) 3자가 서로를 근거로 삼는다 (해상도는 noMipmap 때문에 낮추고, 낮춘 해상도는 fbm 워프로 보완). 순환 정당화일 위험 → **명시 질문 2**.
- **폐기 프레이밍** — 통과 판단. 「에셋 0」 을 폐기가 아니라 **조건부 예외**로 좁혔고 색/고도/구름 텍스처는 명시 비목표로 유지 (§A4.7-5).
- **순수주의** — 통과 판단. 결정 7 에서 「fallback 금지」 규약을 기계적으로 확대 적용하지 않고 가드/렌더 경로를 분리 판정했다.

**cross-validate 명시 질문** (메인 수행 시 프롬프트 삽입):

1. (낙관적 일정) 결정 0 게이트의 판정식 — "렌더 + console error 0" 이 Babylon GLSL→WGSL 의 `sampler2D` 변환 **부분 실패**(컴파일 성공 · 샘플 좌표/필터링 상이)를 놓치지 않는가. 놓친다면 어떤 추가 술어가 필요한가.
2. (결합 간과) 결정 2·4·5 의 상호 정당화가 순환인가 — "2048 + mipmap + seam 보정" 조합을 1차에 채택하지 않은 판단이 타당한가, 아니면 `noMipmap` 전제 자체가 회피 가능한 제약인가.
3. equirectangular 마스크에서 **극 pinch** 를 `iceMask` 가 가린다는 결정 4 의 논거가 `|sin φ| ≥ 0.84` 임계에서 실제로 성립하는가 (극관 전이 하단 0.84 와 마스크 왜곡 가시 시작 위도의 관계).
4. 결정 7 의 "가드 ↔ 렌더 경로" 분리 판정이 §가드 설계 원칙의 의도와 정합하는가 — degrade 를 허용하되 검증을 fail-fast 로 두는 이중 구조에 사각이 있는가.

#### 수행 결과 (agy, 2026-08-17, outcome `applied` — architect 반영분)

**판정: 조건부 승인 (차단 0).** 수학·라이선스·SSoT·가드↔렌더 분리는 전건 「양호」. 특히 **명시 질문 4 (결정 7)** 는 _"완벽히 정합"_ 으로 확인돼 원안 유지.

> ⚠️ **본 절은 architect 가 반영한 부분만 기록한다.** 4축 분류 (합의 / 이견 수용 / 기각 / 고유 발견) 전체 통합과 `Provisional → Accepted` 전이는 **메인 오케스트레이터 소관**이다 (#479 — architect 는 cross-validate 를 직접 호출하지 않는다).

**수용 3건 — 전부 「자인한 편향 2축이 실현된 지점」에서 나왔다**:

| 권고 | 대상 | 반영 위치 | 실현된 편향 축 |
| --- | --- | --- | --- |
| 1 | Phase 0 게이트가 **「컴파일」만 재고 「좌표계 동일성」은 안 잰다** | §결정 0 을 **Step 1 / Step 2 로 분리**, Step 2 에 4분면 `2×2` `RawTexture` 8 셀 기계 assertion + 양성 대조군 신설. §A4.5 DoD `0` → `0-1` / `0-2` 분할 | **낙관적 일정** |
| 2 | `noMipmap` 하 **원거리 축소 모아레** (disk `R < 16 px`) | §결정 4 에 LOD 규칙 1줄 (`uMaskEnabled = 0` 전환, 결정 7 분기 재사용 → 신규 코드 표면 0) + §A4.5 DoD 14 신설 | **결합 간과** |
| 3 | fbm 도메인 워프의 **`v` 극점 clamp** | §결정 5 에 `v = clamp(v + warp.y, 0.001, 0.999)` 구현 가이드 + `u`(WRAP) 와 `v`(CLAMP) 의 **처리가 다르다**는 요지 명시 | **결합 간과** |

**부수 1 — 정밀화 (틀림이 아니라 한정 부족)**: `|sin φ| ≥ 0.84` = 위도 **`±57.14°`** 이고 **북반구 그 이상에 스칸디나비아·알래스카·시베리아·그린란드가 실재**한다. cross-validate 판정은 _"대체로 성립"_ (pinch 급격화는 `±80°` 이상). **결론은 유지하되 근거를 교체**했다 — "고위도는 전부 얼음" (전칭, 거짓) → "`57°` 대역은 pinch 실해가 작고 `±80°` 이상은 `iceMask` 가 포화" (한정, 참). §결정 4 극 특이점 항에 부기.

**사후 편향 셀프 체크 결과 (자인 2축의 실현 여부)**:

- **낙관적 일정 — 실현됨 (자인 적중).** "게이트가 부분 성공을 놓칠 수 있다" 까지는 스스로 적었으나, **그 간극을 닫는 술어를 설계하지 않고 명시 질문으로 넘겼다.** 미지를 인지한 것과 미지를 좁히는 것은 다르며, **게이트가 좁히지 못하면 "모른다" 를 "유예" 로 바꾼 것에 불과하다** — 이번 사이클의 가장 이전 가능한 교훈이다. 다음 설계에서는 **셀프 체크에서 미통과로 표시한 축은 cross-validate 로 넘기기 전에 술어화를 1회 시도**한다.
- **결합 간과 — 실현됨 (자인 적중, 단 방향이 달랐다).** 우려는 "결정 2·4·5 가 순환 정당화" 였고 cross-validate 는 **순환이 아니라고** 판정했다. 대신 걸린 것은 **같은 근거의 반대편 끝을 안 본 것** — 정합 폭 `2πR` 구간의 **상한**(R 이 크면 부족)으로 1024 를 정당화하면서 **하한**(R 이 작으면 과잉)을 결론으로 끌어내지 않았다. 즉 결합을 **과소평가**한 게 아니라 **한쪽 방향만 전개**했다. 권고 3(극점 clamp) 도 같은 형태다 — `u`/`v` 를 대칭으로 다루다 주소 모드가 다르다는 비대칭을 놓쳤다. **일반화: 구간·경계·축쌍을 근거로 쓸 때 양끝·양축을 각각 전개했는지 자문한다.**
- **폐기 프레이밍 / 순수주의 — 통과 유지.** 특히 순수주의 축(§결정 7 의 「fallback 금지」 비적용 판정)은 cross-validate 가 _"완벽히 정합"_ 으로 독립 확인했다.

#### reviewer 라운드 1 반영 (2026-08-17 — PR #1120)

reviewer 가 **독립 SHP 파서 + 래스터라이저로 재현**했고 **실측값은 전건 정확**했다 (SHA256 두 출처 동일 / IoU 4종 / 위도반전 `11.82%` / Sydney `60/255` / `28.75%`·`33.05%` / 110m `96.95%`, 파생 산술 12/12 자릿수 일치, 셰이더 주장·인용 좌표 3건 정확, sampler 전수에서 `gravitational-lensing.ts` 1건 유일). **결함은 전부 근거·계약 층이었다** — 이것이 본 라운드의 핵심 성질이다.

**🔴 차단 2건 (수용)**:

1. **헤드라인 수치가 ADR 이 기각한 도구로만 재현됐다** — `30,135` B 는 `sharp` 전용이고 §결정 8 은 `pngjs` + `node:zlib` 를 계약했다. 게다가 `PNG gray8` 라벨이 틀렸다 (IHDR `colorType=3` PALETTE). **계약 툴체인으로 전수 sweep 해 `27,295` B (`colorType:0` + `filterType:0` + `strategy:3`) 를 정본화**했고, 이는 `sharp` 의 어떤 산출물보다 작다 (§2-b′). 번들 프레이밍도 `+0.276% → +0.2496%`, 폰트 대비 `1.46% → 1.326%` 로 전면 교체. **DoD 9 의 자기참조 술어**(_"증가가 마스크 크기와 일치"_ — 어떤 크기든 통과)를 **절대 바이트 임계 4항**으로 교체.
   - **일반화**: 계약이 도구 A 를 기각했으면 **헤드라인 수치도 도구 A 로 내면 안 된다.** 근거와 계약이 다른 도구를 가리키면, 계약을 지키는 순간 근거가 사라진다.
2. **known-point 계약 자기모순** — 「14개」 ↔ 「8+4+4=16」 혼재 / 좌표 미박제로 **단위 테스트 작성 불가** / `13/14` 가 `NEAREST` 전용인데 결정 4 는 `BILINEAR` 채택. **A-집합(규약 검증 14점, 좌표 전건 박제) / B-집합(해상도 민감도 16점)** 으로 분리하고 판정을 `BILINEAR` 로 정렬했다 → **14/14**. 아울러 **이 대조군의 판별력이 약함**(오규약 잔존 `64.3%` / `42.9%`)을 명시하고, 강한 증거는 IoU 축(`11.82%`)임을 서열화했다 — 초판은 둘을 동급 병렬 제시했다.
   - ⚠️ **결론이 나빠진 게 아니라 좋아졌다** — 채택 샘플링과 계약을 맞추니 예외가 사라졌다. 「틀렸다」가 아니라 **「채택한 샘플링과 계약이 어긋나 있었다」** 가 정확한 기술이다.

**🟡 수용한 권고**: 줄 번호 참조 3건 → 심볼·인용문 교체 (ADR `20260808-983` §(ii) 확장 #1051 준수) / 무작위 대조군 `33.82% → 33.242% ± 0.073` (자작 LCG 하위 비트 편향 → `crypto` 재측정) / `50m@512` IoU 의 **기준 격자 2종 분리 표기** (`97.31` = 4096 기준 / `97.45` = 2048 기준 — 초판이 섞어 인용해 문서 내부 모순) / 커밋 PNG `91 → 87` + **디렉토리 전건 열거 + 합계 검산** / `180°` 시프트 대조군을 위도반전과 **동급 병렬에서 강등** / `README.md` 의 *"전부 에셋 0 셰이더"* **전칭 단정**을 §A4.4 예측표에 회수 대상으로 추가 / §배경 「에셋 0」에 **dated 전방 포인터** / a11y 비대상 **근거 3항 박제** (구조 근거 — "docs 라서" 류 단독 사유 금지) / DoD 1 임계 `0.80` **도출 근거 4요인 + 조정 경로** 명시 / AA 자기반박을 **기각된 WebP 가 아니라 채택 포맷(PNG) 단위**로 재서술.

**라이선스 — 축 하나가 빠져 있었다 (메인 원문 확인)**: reviewer 가 제3자 라이선스(WaPo / EC JRC / XNR / IMA)를 지적했고, 원문 확인 결과 전부 **`Natural Earth is hereby granted a non-exclusive license…`** 형태의 **상류 허가**라 하류 제약이 아니다 → PASS. 다만 **그 축이 ADR 에 없던 것은 사실**이라 §결정 1 에 부기하고, **`ne_50m_land` 가 그 제공자들에서 파생됐는지까지는 확정하지 않는다**는 한정을 함께 박았다. 아울러 _"직접 GET 이 `406` 이라 archive 미러 사용"_ 서술을 **정정** — `406` 은 **UA 의존**이고 (`Mozilla/5.0` → `406`, UA 미지정/`curl` → `200`) 원문은 직접 접근 가능했다.

**미측정으로 남은 축 (그대로 둔다)**: 화면 disk 반경 `98.3 / 147.5 / 295.0 px` 브라우저 실측은 reviewer 가 재현하지 못해 **「미측정」**으로 명시됐다. 단 _"1024 가 기본 focus 를 덮는다"_ ↔ _"최대 줌인은 못 덮는다"_ 는 **서로 다른 R 레짐(8.25배)** 이라 모순이 아님이 확인됐다.

**본 라운드의 교훈 (다음 설계 자산)**: cross-validate 라운드에서 걸린 것은 **설계 판단**이었고, reviewer 라운드에서 걸린 것은 **「내가 쓴 근거를 내 계약대로 재현할 수 있는가」** 였다. 후자는 외부 모델이 못 잡는다 — **재현 시도만이 잡는다.** 수치를 박제할 때 *"이 값을 계약된 도구·경로로 다시 낼 수 있는가"* 를 자문하는 것이 셀프 체크 5번째 축이 되어야 한다.

---

## Amendment 5 (2026-08-18) — 자전 **기준면** 정정: obliquity 는 궤도 법선에서 잰다 (#1130)

- **날짜**: 2026-08-18
- **상태**: Accepted (2026-08-18)
- **이슈**: [#1130](https://github.com/coseo12/astro-simulator/issues/1130) (type:feat, high, group:C-solar-system) / PR [#1131](https://github.com/coseo12/astro-simulator/pull/1131)
- **선행**: §Amendment 2 (#782) 가 도입한 self-rotation 의 **기준 자세**를 정정한다. 자전각·ω·quaternion 합성 순서 등 나머지 결정은 **불변**이다.

### A5.1 무엇이 틀렸나

#782 시점의 검사 기준은 *"지구 자전축이 **world Y 에서** 23.44° 기울어짐"* 이었다. **그 기준이 틀렸다.**

> ⚠️ **인용 출처 정정** — 이 문구의 실제 출처는 §A2.5 본문이 아니라 가드 스크립트
> `apps/web/scripts/browser-verify-782-rotation.mjs` 의 헤더 DoD 2 다. 초판 Amendment 5 는 이를 §A2.5 에
> 귀속시켰으나 §A2.5 에는 해당 서술이 없다 (reviewer 지적 N5).

이 씬의 기준 궤도면은 **XY** 이고 따라서 **궤도 법선은 world Z** 다. 근거는 측정이 아니라 **구조**다 — `physics/state-vector.ts` 의 `z = sinI · y₁` 이 inclination `0` 에서 `z ≡ 0` 을 보장하고, 씬은 이 좌표를 기저 변환 없이 직결한다 (`solar-system-scene.ts`). obliquity 는 정의상 궤도 법선에서 재는 각인데, #782 는 궤도면 **안**의 축(world Y)을 기준으로 삼았다.

> ⚠️ **초판 Amendment 5 의 근거 수치는 반증됐다** — *"전 행성 `|z|/r ≤ 0.07`"* 이라고 적었으나 실측은
> mercury `0.1220` · moon `0.0897` 로 **자전 9 body 중 2개가 초과**한다. 결론(궤도면 ≈ XY)은 위 구조
> 근거로 여전히 참이지만, **측정으로 뒷받침한 척한 것이 틀렸다.**

> ⚠️ **엄밀히는 「황도」 법선 기준의 근사다** — body 자기 궤도면과는 inclination 만큼 다르다 (mercury
> `7.005°` / moon `5.145°`). 데이터의 `axialTiltDeg` 도 NASA "obliquity to orbit" 이라 같은 계열의 근사이며,
> 자기 궤도면 기준 정밀화는 본 Amendment 범위 밖이다.

⇒ **전 행성이 90° 누웠다.** v0.76.0 실측:

| body | obliquity | 초판 측정 | 정정 후 |
| --- | ---: | ---: | ---: |
| earth | `23.44°` | `66.56°` | **`23.440°`** |
| mars | `25.19°` | `64.81°` | **`25.190°`** |
| uranus | `97.77°` | `7.77°` | **`97.770°`** |
| venus | `177.36°` | `87.36°` | **`177.360°`** |

천왕성이 이 진단을 확증한다 — 「옆으로 누운 행성」이 **오히려 똑바로 서 있었고** 정상 행성들이 누워 있었다. 오차가 아니라 **기준면이 뒤바뀐** 형태다.

### A5.2 왜 6주간 안 보였나 — 가드가 틀린 명제를 정확히 검사했다

`browser-verify-782-rotation.mjs` 의 DoD 2 는 `acos(pole.y)` 를, DoD 3 은 `pole.y` 부호를 봤다. **그 기준이 곧 버그의 정의였으므로 가드는 6주 내내 PASS 를 보고했고 그 PASS 는 정확했다** — 다만 물어야 할 명제가 아니었다.

단위 테스트도 같은 형태였다. 구 테스트 4건은 quaternion **성분**(`q.y ≈ √½` 등)을 직접 단언해 **구현 세부에 결합**돼 있었고, 「자전축이 어디를 향하는가」는 한 번도 묻지 않았다.

가시화 계기는 §Amendment 4 (#1119, v0.76.0) 다. 그 전에는 행성 표면이 절차적 fbm 이라 **자세가 틀려도 육안으로 드러나지 않았고**, 실제 대륙이 생기자 사용자가 즉시 발견했다.

⇒ **「표면이 추상적이면 자세 오류가 숨는다」.** 시각 검증의 판별력은 표면의 구체성에 의존한다 — 이것이 §Amendment 4 가 뜻밖에 만든 부수 효과다.

### A5.3 결정

1. **`ORBITAL_NORMAL_OFFSET = π/2`** 를 `computeSpinQuaternion` 의 tilt 각에 더한다. spin 축(local Y)·tilt 축(world X)은 그대로 두고 **기준 자세만** 옮긴다 — 셰이더의 `maskV = acos(p.y)`(local +Y = 북극) 계약 **불변**.
2. **ring 기준 회전을 상수화하고 같은 크기만큼 함께 옮긴다** — `RING_DISC_BASE_TILT_X`(`ring-shader.ts`) 를 신설해 `π/2` → **`π`** 로 이동, 3경로(shader/fallback/placeholder)가 이 SSoT 를 참조한다.
   두 상수는 **값이 다르다** (`π` vs `π/2`) — 차 `π/2` 는 **disc local 법선(+Z)** 과 **body pole(local +Y)** 의 축 차이다.
   ⚠️ **한쪽만 옮기면 안 된다.** 보정 전에도 두 축은 서로 정합했고 이번에 **같은 크기·같은 방향**으로 함께 옮겼으므로 상대 관계가 불변이다.
   > ⚠️ **초판의 `pole ↔ ring 법선 = 0°` 는 오측정이다.** 이 정렬에서 ring 법선은 pole 의 **반대 방향(`180°`)** 이다. disc 는 양면이라 법선 부호는 물리적 의미가 없고 **평면 일치**(`|cos| = 1`)만이 계약이다 — 보정 전에도 `180°` 였으므로 **결론(정합 유지)은 바뀌지 않는다.**
3. **가드 기준을 함께 교체한다** — DoD 2 `acos(pole.y)` → `acos(pole.z)`, DoD 3 `pole.y` 부호 → `pole.z` 부호. 구현만 고치면 가드가 FAIL 로 뒤집힌다.
4. **단위 테스트를 성분 단언 → 의미론적 단언으로 전환한다.** `angle(pole, 궤도법선) == obliquity` 를 **9 body 전건**으로 검사한다.
5. **ring 짝 불변식을 신설한다** — `|cos(pole, ringNormal)| == 1` (9 body) + `RING_DISC_BASE_TILT_X − ORBITAL_NORMAL_OFFSET == π/2`.
   ⚠️ **이게 없으면 ring 쪽만 되돌려도 전건이 초록이다** (reviewer 변이 M3 실측 `845/845 PASS`). 브라우저 가드 DoD 6 도 같은 disc 를 두 시점 자기비교라 구조적으로 못 잡는다.

### A5.4 의도적 비-범위

- **축 방위각(azimuth)** — 여전히 `world X` 고정 근사다. 실제 자전축은 춘분점 기준 특정 방향을 향하지만 본 Amendment 는 **기준「면」만** 다룬다.
- **`verify:lod` baseline 9장 재캡처** — 그 가드는 **CI 미배선**이고 baseline 이 이미 4개월 낡았다 ([#1127](https://github.com/coseo12/astro-simulator/issues/1127) 소관).

### A5.5 검증 (실측)

| 축 | 결과 |
| --- | --- |
| obliquity 정합 (9 body) | **9/9** — IAU 값과 소수 3자리 일치 |
| ring 평면 ↔ 적도면 | **`\|cos\| = 1` 유지** (9 body 단위 불변식 + jupiter · uranus · neptune 브라우저 실측). 법선 부호는 반대(`180°`) — disc 양면이라 무의미 |
| **변이 테스트** (판별력 실증) | ring 상수만 되돌림 → **2 FAIL** / body 상수만 되돌림 → **4 FAIL** / 부호 변이(`−π/2`) → **2 FAIL**. 원복 후 **847 PASS** |
| `verify:782-rotation` | **PASS** (기준 교체 후. 교체 전에는 DoD 2·3 **동시** FAIL) |
| `verify:1119-earth-mask` | **PASS** — IoU `0.9365` + negative 실증. 마스크는 local 좌표 기반이라 **자세와 독립** |
| `783-earth-detail` / `773-light` / `756-surface` | **PASS** — CI 배선 시각 가드는 전부 **의미론적 판정**(극관 비율 · 낮밤 대비 · hfEntropy)이라 자세 변경에 영향받지 않는다 |
| 단위 테스트 / typecheck | **847 PASS** / PASS |
| **공전 궤도** (별건 확인) | **8/8 정합** — 궤도면 경사가 IAU 값과 소수 3자리 일치. 회귀는 **자전 축에 국한**된다. ⚠️ 세션 내 임시 스크립트 1회 실측이고 **재현 스크립트를 리포에 박제하지 않았다** — 재검증하려면 재작성이 필요하다 (reviewer 지적 B3ⓒ) |

⚠️ **`r1-ui-regression-guard` 는 로컬 판정 불가**다 — baseline 이 Linux CI 캡처본이라 macOS 로컬에서는 폰트 렌더 차이로 항상 치수 mismatch 가 난다. 그리고 `shader-pixel-guard.yml` 이 규정하듯 그 가드는 **UI 영역만 보고 canvas 픽셀은 baseline 대상이 아니므로** 자전축과 구조적으로 무관하다. 판정은 CI 소관.

### A5.7 교차검증 반영 사항 (agy, 2026-08-18)

**결론: `APPROVED` / blocking `0`.**

| 축 | 내용 |
| --- | --- |
| **합의** | 기준면 진단의 정확성 · `π/2` 부호 · ring SSoT 상수화 · 성분 단언 → 의미론적 불변식 전환 · 변이 테스트로 판별력 실증 · dead reference 정정. reviewer 와 독립적으로 도달했다 |
| **이견** | 없음 |
| **고유 발견** | ① ring 정합 테스트가 **손유도식**(`(0, −sinθ, cosθ)`)을 써서 Babylon 파이프라인 변경에 눈이 멂 → **수용** ② `solar-system-scene.ts` 주석의 `π` 리터럴 → 상수 심볼로 → **수용** ③ 공전 궤도면 경사각 회귀 가드 자산화 → **후속 분리** ([#1132](https://github.com/coseo12/astro-simulator/issues/1132) — 본 Amendment 비목표) |
| **Claude 편향 셀프 체크** | **초판 Amendment 5 가 박제한 수치 2건이 반증됐다** (`\|z\|/r ≤ 0.07` · `pole ↔ ring = 0°`). 둘 다 **측정으로 뒷받침한 척했으나 실제로는 재지 않았거나 잘못 쟀다** — 결론이 우연히 맞았을 뿐이다. 적발한 것은 cross-validate 가 아니라 **reviewer 의 독립 재현**이었고, agy 는 **PR 본문의 수치를 그대로 인용해 승인**했다 (변이 테스트 결과를 *"입증합니다"* 로 재서술). ⇒ **cross-validate 는 근거의 참·거짓 검증에는 쓸 수 없고 각도 확장에만 유효하다**는 기존 관측이 이번에도 재현됐다 |

⚠️ **수용 전 실측 sanity check** (§교차검증 §0) — 권고 ① 은 「테스트가 틀린 것을 검증 중일 수 있다」는 의심을 포함하므로 채택 전에 편차를 쟀다. 손유도식 vs Babylon `Matrix.RotationX` 최대 편차 **`2.07e-8`** (Babylon `Matrix` 가 float32) 로 **유도는 정확**했다. 그럼에도 채택한 근거는 정확성이 아니라 **파이프라인 변경 감지**다. tolerance 완화(`9` → `7` 자리) 후 판별력을 재실측해 `π → π/2` **2 FAIL** · `π + 1e-3` **2 FAIL** 을 확인했다.

### A5.6 시각 대조 — 「토성과 천왕성이 서로 뒤바뀌어 있었다」

qa 가 구 상수를 런타임 주입한 negative 대조에서, **두 행성의 겉모습이 서로 교환돼 있었음**이 드러났다 (#382 embed 표준).

| | 보정 전 (구 상수) | 보정 후 (현재) |
| --- | --- | --- |
| **saturn** (obliquity `26.73°`) | ![1130 negative 대조 saturn 1280×720](../reports/1130-rotation-axis/NEG-old-saturn.png) | ![1130 보정 후 saturn 1280×720](../reports/1130-rotation-axis/ringDefault-saturn.png) |
| **uranus** (obliquity `97.77°`) | ![1130 negative 대조 uranus 1280×720](../reports/1130-rotation-axis/NEG-old-uranus.png) | ![1130 보정 후 uranus 1280×720](../reports/1130-rotation-axis/ringDefault-uranus.png) |

**보정 후가 물리적으로 정합한다.** 기본 focus 카메라는 궤도 법선 방향에 가까우므로 — 궤도면에서 `26.73°` 기운 토성 고리는 **정면 원**에, 궤도면에 거의 **수직**인 천왕성 고리(obliquity `97.77°`)는 **edge-on** 에 가깝게 보이는 것이 맞다. 구 상수에서는 기준면이 `90°` 어긋났으므로 둘이 정확히 **뒤바뀐다.**

> ⚠️ **구 렌더가 오히려 「아이코닉한 토성」처럼 보였다** — 우리가 사진으로 아는 토성은 *지구에서* 본 모습이라 고리가 적당히 열려 있고, 구 상수의 edge-on 토성이 그 인상에 더 가까웠다. **틀린 자세가 익숙해 보인 것**이 6주간 미발견에 기여한 것으로 관측된다. (보정 후 겉모습이 낯설다면 그것은 자세 오류가 아니라 **focus 카메라 기본 방위**의 문제이며 본 Amendment 범위 밖이다.)

### A5.6 결과 · 재검토 조건

1. **씬 좌표계(궤도면)가 바뀌면** `ORBITAL_NORMAL_OFFSET` 과 ring 의 `π` 를 **함께** 재유도한다. 두 상수는 같은 가정 위에 있다.
2. **축 방위각을 정밀화하면** 본 Amendment 의 X 축 고정 가정이 재검토 대상이 된다.
3. **본 Amendment 는 reviewer 지적 8건을 반영해 개정됐다** (PR #1131) — blocking 3건(CI 템플릿 / 주석 계약 잔존 6곳 / 수치 주장 3건 반증) + non-blocking 5건. 특히 **초판이 박제한 수치 2건(`|z|/r ≤ 0.07` · `0°`)이 반증**됐고, 결론은 유지되나 근거를 구조 논증으로 교체했다.
4. 부수 발견 — `self-rotation.ts` 가 참조하던 `docs/decisions/20260701-782-self-rotation.md` 는 **존재한 적이 없는 경로**였다 (dead reference). `.ts` 는 `verify-docs-links` 의 스캔 모집단(`docs/**` + 루트 md) 밖이라 잡히지 않았다. 본 Amendment 에서 실제 경로로 정정했다.

## Amendment 6 (2026-08-27) — 마스크 LOD 판정 반경을 회전 불변 산식으로 교체 (#1157)

**상태**: Accepted

### 배경 — Amendment 4 가 배선한 산식이 자기 목적을 훼손했다

Amendment 4 §결정 4 는 원거리 축소 shimmer 를 막으려고 *"투영 disk 반경 `R < 16 px` 면 `uMaskEnabled = 0`"* 을 배선했고, 배선 표(`:1123`)가 그 반경 산식을 **`browser-verify-783` 과 동일 (`boundingSphere.radiusWorld / √3` 투영) 재사용**으로 명시했다.

⚠️ **그 재사용에는 빠진 전제가 있었다.** `#783`·`#1119` 는 전 쿼리 site 에 **`rotate=off`** 를 강제하므로 그쪽에서는 `radiusWorld / √3` 이 참 반경과 항등이다. **런타임에는 그 전제가 없다** — Babylon 의 `radiusWorld` 는 `max|TransformNormal((1,1,1), world)| × localRadius` (`@babylonjs/core` `boundingSphere.js:75-76`) 이므로 **자전 위상의 함수**다.

### 실측 (#1157 Phase 0 — 수정 전 트리, 로컬 SWIFTSHADER 1280×720, `?focus=earth`)

카메라를 고정해 **참 반경을 불변**으로 둔 채 `jumpToJulianDate` 로 지구 자전 1주기를 16 스텝 순회:

| 축 | 값 |
| --- | --- |
| 참 반경 (`resolveMeshVisualRadius` 투영) | **`11.006 px` — 16 스텝 전건 불변** |
| 종전 산식 (`radiusWorld / √3` 투영) | `12.886 ~ 18.651 px` — 임계 `16` 을 넘나듦 |
| `uMaskEnabled` | **distinct `[0, 1]` — 자전 1주기 4회 전이** |

**가시성 (격리 — 같은 JD + `pause` + uniform 만 토글)**: 차이 픽셀 `143`, `maxDelta` `172` (disk 면적 `≈ 381 px`).

⇒ **Amendment 4 가 없애려던 shimmer 를 그 판정 입력이 스스로 만들고 있었다.**

### 결정

반경 산식을 **`resolveMeshVisualRadius`** (`packages/core/src/scene/camera-controller.ts`, #790 — 회전 불변)로 교체한다. 그 함수 주석이 이미 이 함정을 경고하고 있었다(*"√3 과대 + #782 자전 위상 진동"*).

- **임계 `SURFACE_MASK_MIN_DISK_PX = 16` 은 무변경**이다. 입력이 진동하는 상태에서 임계를 옮기는 것은 순서가 틀렸다 (CLAUDE.md §스프린트 계약 10).
- 부수로 **마스크가 켜지는 참 반경 하한이 이동한다** — 종전에는 부풀려진 값이 `16` 과 비교돼 하한이 `16 / ratio` (`ratio ∈ [1, √3]`) 로 `9.24 px` 까지 내려갈 수 있었고, 이후에는 참 반경 `16 px` 이 위상과 무관한 하한이다. **§결정 4 의 over-resolution 논거가 애초에 참 disk 반경 기준**이므로 그 문면 쪽으로 붙는 이동이다.

### 배선 표 정정

`:1123` 의 *"반경 산식은 `browser-verify-783` 과 동일 (`boundingSphere.radiusWorld / √3` 투영) 재사용"* 은 **본 Amendment 로 대체된다.** ⚠️ 원문은 **소급 편집하지 않는다** — 그 문장은 Amendment 4 시점의 결정 기록이고, 그것이 왜 부족했는지가 본 Amendment 의 배경이다 (`reviewer.md` §4 계급 2).

### ⚠️ 이 결함이 검출되지 않은 구조적 이유

§A4.5 **DoD 14**(`:1161`)가 검증 쿼리에 `?rotate=off&speed=0` 를 규정한다. 즉 **DoD 자체가 결함이 발현하지 않는 조건을 고정**하고 있었다. 가드가 초록인 것과 가드가 무언가를 지키는 것은 다르다.

### 잔여 — guard ↔ runtime 반경 정합의 근거가 바뀌었다

`browser-verify-783-earth-detail.mjs:191` 과 `browser-verify-1119-earth-mask.mjs:481` 은 **여전히 `radiusWorld / √3`** 로 같은 투영 disk 반경을 계산한다. 런타임만 회전 불변이 되었으므로, 종전 주석이 선언했던 *"값이 갈리면 스크립트 판정과 런타임 LOD 가 다른 반경을 본다"* 는 계약은 **설계상 깨졌고**, 남은 유일한 안전판은 **그 두 가드가 강제하는 `rotate=off`** 다 — 본 Amendment 가 취약하다고 판정한 바로 그 전제다.

두 가드가 `rotate=off` 를 강제하는 한 실제 불일치는 발생하지 않고 실피해 관측이 없으므로 **기록만 한다** (§검증 강도 게이트). 그 강제가 미래에 빠지면 이 절이 재검토 트리거다.

### 재검토 조건

1. `SURFACE_MASK_MIN_DISK_PX` 를 조정할 때 — 입력이 이제 위상 불변이므로 **측정 baseline 을 다시 잡는다**.
2. `#783`·`#1119` 가드에서 `rotate=off` 강제가 빠질 때 — 위 §잔여의 안전판이 소멸한다.
3. oblate 천체(비균등 scaling) 지원 시 — `resolveMeshVisualRadius` 의 `max(축별)` 이 장/단축을 뭉갠다 (cross-validate 고유 발견, 현 스코프 무영향).

---

## Amendment 7 (2026-09-06) — 지구 바다 깊이 색: `baseColor` 파생 감쇠 (#1197)

**상태**: Provisional (cross-validate 결과 통합 후 Accepted 전이 — CLAUDE.md §ADR Status 워크플로. 본 Amendment 는 「ADR 신규·개정」 앵커에 해당한다)

**이슈**: [#1197](https://github.com/coseo12/astro-simulator/issues/1197) — §A3.7 **재검토 조건 1 (Tier 2-3 바다 깊이 색)** 의 발동 결과다.

⚠️ **번호가 `5` 가 아니라 `7` 인 이유**: pm 계약 문면은 "Amendment 5" 라 적었으나 저장소 실물에는 Amendment 5 (#1130) · 6 (#1157) 이 이미 있다. 계약의 "Amendment 5" 는 **"다음 Amendment 번호"** 로 읽는다. 같은 이유로 상태 라인의 **Amendment 6 누락(선재 drift)** 도 본 Amendment 에서 함께 backfill 했다 — 상태 라인은 Amendment 마다 갱신되는 라인이므로 §A7.7 의 「원문 소급 치환 금지」(대상: §A3.3 Tier 표 행 · §A3.7 재검토 조건 1) 위반이 아니다. **의도된 부수 변경**이다.

### A7.1 배경 — 재검토 조건 1 의 스케치가 Amendment 4 이후 stale 하다

§A3.7 재검토 조건 1 은 `depth = smoothstep(landThresholdLo, 0.0, continents)` 를 스케치로 박제했다. 그 문면은 **Amendment 3 시점**의 것이고 두 축이 무효화됐다:

1. **앵커가 stale** — Amendment 4 (#1119) §A4.3 결정 5 가 `continents` 의 역할을 *"저주파 형상 → 고주파 디테일 + biome jitter"* 로 전환했고 대륙 형상은 마스크가 정한다. `landThresholdLo` 는 더 이상 해안선이 아니다.
2. **형태가 명세상 undefined** — GLSL(ES) `smoothstep(edge0, edge1, x)` 는 *"Results are undefined if edge0 >= edge1"* 인데 스케치는 `edge0 = 0.48 > edge1 = 0.0` 이다.

### A7.2 실측 (설계 결정의 근거)

커밋된 마스크를 `pngjs` 로 디코드하고 셰이더의 `fbm`/`smoothstep`/광원식을 그대로 옮긴 순수 JS 로 계산했다 (volt #67 debug-script 패턴 — 측정 후 `rm`). **GPU 실측 아님** — 아래 화면 휘도는 전부 「산식」이고, 게이트 임계의 정본은 §A7.5 의 GPU 실측이다.

**M1 — 마스크는 사실상 이진이다** (`earth-land-mask.png` `1024×512`, 전 텍셀 `524,288`):

| 값 | 텍셀 | 비율 |
| --- | ---: | ---: |
| 정확히 `0` (원양) | 340,511 | **64.947%** |
| 정확히 `255` (육지) | 163,774 | 31.237% |
| 중간 계조 (해안 AA) | 20,003 | 3.815% |

ocean 텍셀 (`maskLand < 0.5`, `n = 350,906`) 만 보면 **`97.038%` 가 `maskLand == 0`** 이다 — 단일 샘플이 원양에서 돌려주는 값은 전 지점 동일해 **정보량이 `0`** 이다.

**M2 — 스케치 depth 는 마스크 경로에서 수치적으로 죽는다.** well-defined 등가형 `1 - smoothstep(0, LO, continents)` 로 ocean 텍셀에 적용: 평균 depth `0.0441` / `depth == 0` **`59.78%`** / `[0, 0.1)` `85.7%`. 원인은 앵커다 — ocean 한정 `continents` 는 P10 `0.3598` / P50 `0.5064` / P90 `0.6766` 로 **전 구간에 퍼져** `LO = 0.48` 이상이 `59.78%` 다.

**M3 — 스케치 depth 는 해안과 거의 무상관.** 마스크 거리장(4-이웃 BFS, x 순환) 과 Pearson `r = 0.14404` (`n = 350,906`). 해안거리 밴드별 평균 depth 는 `0.0226 → 0.0641` 로 단조 증가하나 **절대 크기가 전부 `0.07` 미만**이라 시각 의미가 없다.

**M4 [명세 인용, 미실측]** — 위 A7.1-2. 증가 edge 형이 **비용 동일**이므로 논쟁 대상이 아니다.

**M5 — 낮면 ocean 은 이미 클리핑돼 있다.** `SOFT_TERMINATOR_WIDTH = 0.12` 라 `sunFactor` 는 `ndl >= 0.12` 전 구간에서 `1.0` 이다. `hemiFactor = 0.5` 대표값에서 `baseColor × shade = (0.6183, 1.2188, 1.5452)` → G·B 가 clamp 된다. 결과: (a) 얕은 대역은 blown-out 이라 **depth 장이 넓게 퍼져야** 하고, (b) 깊은 대역은 R 이 클리핑되지 않아 (`0.618 < 1`) 전 구간 연속 변화를 제공한다.

### A7.3 결정

#### 결정 1 — depth 소스는 `continents` fbm 재사용. 단 **앵커를 경로별로 분리**한다

(나) 「마스크 파생 depth」는 **M1 로 구현 불가**다 (선택지가 아니었다) — 거리장을 얻으려면 에셋 계약(`colorType=0` · `27,295 B` · 고유 계조 65 · §A4.3 결정 8)을 갈아엎거나 다중 오프셋 샘플이 필요한데 후자는 「텍스처 샘플 1 유지」를 정면으로 깬다. (가) 도 스케치 문면대로는 M2 로 죽으므로, 앵커를 **§A4.3 결정 7 의 `mix(…, uMaskEnabled)` 관용구**로 갈아탄다 (신규 분기 `0`).

```glsl
float depthEdgeHi = mix(landThresholdLo, oceanDepthEdgeHi, uMaskEnabled);
float oceanDepth  = 1.0 - smoothstep(depthEdgeHi - oceanDepthRange, depthEdgeHi, continents);
```

`OCEAN_DEPTH_EDGE_HI = 0.68` · `OCEAN_DEPTH_RANGE = 0.32` 는 **매직 넘버가 아니라 M2 의 실측 분위수**다 — ocean 한정 `continents` 의 P90 `0.6766` 과 P90−P10 `0.3168` 의 반올림이다. 절차 경로 edges `(0.16, 0.48)` 은 `RANGE < LO` 라 `continents = 0` 에서 depth 가 `1` 에 도달한다.

[산식] 마스크 경로 depth 분포: 평균 `0.0441 → 0.5183` / P50 `0.000 → 0.559` / `depth == 0` `59.78% → 9.56%`.

#### 결정 2 — 해안 감쇠 `oceanDepth *= 1.0 - landMask` (비용 `0`)

`landMask` 는 이미 계산돼 있다. 곱 1회로 마스크 계조 대역에서 depth 를 끌어내려 **해안 접점의 ocean 성분이 정확히 `baseColor` 로 수렴**한다 (결정 1 의 앵커 mix 가 절차 경로에서, 이 곱이 마스크 경로에서 D3 을 보장).

⚠️ **과대평가 금지 — 측정된 폭**: 이 항이 `0` 이 아닌 ocean 텍셀은 `10,395` 개 = ocean 의 **`2.96%`** (약 2텍셀 폭). 기본 focus 에서는 sub-pixel 이고 최대 줌인에서만 대륙붕처럼 보인다. 절차 경로에서는 사실상 no-op 이다. ⇒ **픽셀 게이트는 이 항에 의존하지 않는다**; 계약은 미러 단위 테스트가 걸고, 픽셀 층은 §A7.5 의 **비-게이트 진단 출력**으로 관측만 한다.

#### 결정 3 — (B′) `baseColor` 파생. `DEEP_OCEAN_FACTOR = { r: 0.35, g: 0.45, b: 0.62 }`

```glsl
vec3 oceanCol = baseColor * mix(vec3(1.0), deepOceanFactor, oceanDepth);
```

**ocean 색의 유일한 소스는 여전히 `colorHint.hex`** 이고 본 계수는 rendering-only 감쇠다. 「read-only」의 저장소 내 실제 의미는 **데이터 무변조**이지 출력 동일성이 아니다 — desert/gas-bands/sun 이 이미 `baseColor` 를 곱으로 변조한다. 따라서 규약 문면은 **개정이 아니라 부기**다.

제약 4종 (전건 단위 테스트):

| 제약 | 출처 | 실측 |
| --- | --- | --- |
| 각 성분 `∈ (0,1]` | pm 계약 | ✓ |
| `b >= g >= r` | pm 계약 (`B ≥ G` 보존 · 보라/마젠타 회피) | `0.62 ≥ 0.45 ≥ 0.35` ✓ |
| `r < 1` (감쇠 실재) | `(1,1,1)` 변이 차단 | ✓ |
| `b > r` (색조 이동 실재) | #775 「순수 스칼라 어둡게」 차단 | `0.62 > 0.35` ✓ |

`b >= g >= r` 이 §A4.5 IoU 가드의 화면 분류 `b < g` 를 **구조적으로 보존**한다 (deep albedo [산식] `(0.0810, 0.2153, 0.4401)` — `b > g`). 값은 **산식 근거의 출발값**이며 (#783 `ICE_LAT_LO 0.88 → 0.84` 선례 동형) D13 실 Chrome GUI 관찰에서 **무조정**으로 확정했다 (§A7.5).

#### 결정 4 — 삽입 위치: 첫 mix 의 `baseColor` 자리. `iceMask` 는 마지막 유지

`col = mix(oceanCol, landCol, landMask)` → … → `col = mix(col, iceColor, iceMask)` (불변, GLSL 문자열 가드 대상). `ndl`/`shade` 무접촉 — `col *= shade` 최종 곱 불변 (#773 규약).

#### 결정 5 — uniform 신규 3개, 4중 SSoT 전건

`deepOceanFactor` (`vec3`, `setColor3`) / `oceanDepthEdgeHi` / `oceanDepthRange` (`float`, `setFloat`). ① `uniforms:` 배열 ② setter ③ GLSL 선언 ④ 미러 — 4곳 전부. 미러는 **헬퍼를 새로 export** 한다 (식 중복 금지): `oceanDepthMirror(continents, landMask, maskEnabled)` 를 `surfaceColorMirror` 가 호출하고, D3/D4 단위 테스트는 그 헬퍼를 **직접** 불러 `toBe(0)` 정확 비교를 한다.

#### 결정 6 — 신규 noise/텍스처 샘플 `0`

FRAGMENT 의 `fbm(` 호출 **4개** (`p*2.4` / `p*3.6` / `p*4.0` / `p*5.0`) · `texture2D` **1개** 불변. 추가되는 것은 `mix`·`smoothstep`·곱셈뿐이다.

⚠️ **대가는 결합이다.** `continents` 는 이제 **4중 용도** (육지 임계 / `maskWarp` / biome·ice `latJ` jitter / **depth**) 다. 특히 `iceMask` 의 `latJ` 가 `continents` 기반이라 **극지 해빙 경계와 바다 깊이가 상관**된다 (낮은 `continents` → 깊은 바다 **그리고** ice 감소). 이는 §A3.7 **재검토 조건 4** 가 이미 관리하는 클래스이며 본 이슈 비목표다. ⚠️ 이 커플링을 「실제 해양 물리와 일치한다」로 정당화하지 않는다 — 우리 코드의 상관은 물리 채널이 아니라 **같은 노이즈 장을 공유한 결과**이고 `latJ` 는 육지 biome 에도 걸린다 (완결 서사 편향 회피). **관리 대상으로만 박제한다.**

### A7.4 Concrete Prediction

- 데이터 SSoT 무접촉 — `solar-system.json` `0` 행. 마스크 에셋 (`colorType=0` · `1024×512` · `27,295 B`) **무변경**.
- 비-rocky 3 분기 · sun-shader · `?surface=off` 경로의 **fragment 코드 무변경** → 그 body 들의 렌더 픽셀 diff `0`.
- 신규 스크립트 `0` (`browser-verify-783-earth-detail.mjs` 에 MODE 1개 추가) · workflow step `+1`.

### A7.5 DoD (측정 가능 — 실 Chrome GUI 필수, WebGPU readback 금지 #728)

픽셀 가드는 `browser-verify-783-earth-detail.mjs` **`MODE=ocean`** 이다. 프레임은 기존 결정적 레시피(`?focus=earth&rotate=off&orbits=off` → 정착 → `jumpToJulianDate(2451626.0)` → `pause` → `beta = π/2`)에 **`alpha += π/2`** 를 더한다.

⚠️ **그 방위 보정이 없으면 이 축은 표본 `0` 으로 구조적 측정 불능이다.** [실측] 기본 방위에서 sub-camera 점의 `ndl` 이 **정확히 `0`** (카메라가 terminator 정면) 이라 disk 전체의 `ndl` 최댓값이 `0.7869` 에 그치고 `ndl >= 0.9` 대역에 한 픽셀도 들어오지 않는다 (역투영 성공 `21,953` 픽셀 전건 제외). 방위 스윕 [실측]: `+0° → 0.0000` / `+30° → 0.4996` / `+60° → 0.8654` / **`+90° → 0.9993`** / `+180° → 0.0000`. **JD 와 `ndl` 대역은 건드리지 않았다** — 바꾼 것은 카메라 방위 하나이고, 방위는 낮면 반구를 **바꾸지 않는다** (그것은 JD 가 정한다). §A4.5 MODE=seam 이 이미 `alpha += offset` 를 도는 선례다.

**판정량**은 (b-2) **백분위 갭** `(P90 − P10) / P90` of Rec.709 휘도다. (b-1) 상관 대비 채택 근거는 §A7.5 게이트 실측 (아래) 이고, (b-1) 은 스크립트가 `fbm` + 마스크 샘플 + 앵커 mix 를 **재구현**해야 해 「셰이더가 아니라 재구현본을 검사」하는 위험과 미러 drift 축이 하나 더 생긴다.

| # | 축 | 판정 |
| --- | --- | --- |
| D3 | 해안 접점 연속성 | `oceanDepthMirror` 직접 호출: 절차 경로 `(LO, 0, 0) === 0` · 마스크 경로 `(c, 1, 1) === 0` (임의 `c` 8종) |
| D4 | 단조성 | `continents` `LO → 0` 9단계 `luminance709` 단조 비증가 + 양끝 상대 갭 `>= OCEAN_DEPTH_MIN_GAP (0.40)` |
| D5 | 픽셀 실측 | `ndl >= 0.9` ∧ `|sin lat| < 0.84` ∧ `b >= g` 인 ocean 픽셀의 상대 갭 `>= τ` **∧** 표본 `>= 900` |
| D6 | 판별력 | `deepOceanFactor` 를 `(1,1,1)` 로 고착 주입한 프레임에서 D5 가 **FAIL** + `patchedMaterials > 0` + `ON − negative >= M` |
| D6-b | 바인딩 기여도 | `deepOceanFactor` 를 **`(0,0,0)`** 로 고착 주입한 프레임의 갭 `zeroGap` 에 대해 `zeroGap − onGap >= M` + `patchedMaterials > 0` |

⚠️ **부기 (#1201, 2026-09-08) — 위 세 행에 콘솔 에러 축이 더해졌다.** 원문 행은 당시 결정의 기록이므로 손대지 않는다. 실제 구현은 세 프레임 **전부**에 `hasSimErrors(consoleErrors) === false` 를 추가로 요구한다 (1차 엄격 = 1건이라도 있으면 실패, `scripts/browser-verify-utils.mjs` SSoT). D5 는 도입 시점부터 코드에 이 축이 있었으나 **표 행이 그것을 적지 않아** 문서와 구현이 갈려 있었고, D6·D6-b 는 `consoleErrors` 를 **수집·인쇄만 하고 판정하지 않았다**. 재는 것은 갭이 아니라 **측정이 성립한 런타임인가**이며, 같은 이유로 §A8 G7 (#1202) 과 #1204 판정 축 2 가 이미 서 있다.

[실측] 2026-09-08 로컬 `SWIFTSHADER=1 HEADFUL=0` + `next dev :3000`, 각 프레임에 `console.error` 1건 주입 — 결함 보유판(`c3634f9`) negative 주입 **`exit 0` (전 게이트 PASS · 미검출)** / 본 판 negative 주입 `exit 1` **D6 단독 FAIL** / zero 주입 `exit 1` **D6-b 단독 FAIL** / ON 주입 `exit 1` **D5 단독 FAIL** / 무변이 `exit 0`. 네 변이 전건에서 갭 축 수치는 원본과 동일했다 (ON `0.2317` / negative `0.0027` / 낙차 `0.2289` / zero `0.5704` / 상승 `0.3388`) — **콘솔 축 단독 발화**이고, 세 프레임이 각기 별도 context/page 라 **주입한 프레임의 술어만** 붉어진다.

⚠️ **부기 확장 (#1201 R5, 2026-09-08) — 같은 클래스가 이 파일의 다른 MODE 에도 있었다.** reviewer 가 `MODE=dod` 를 지목했고, 스크립트 이름이 아니라 **「`consoleErrors` 를 수집하는데 판정식에 항이 없다」 패턴**으로 스윕해 전건을 닫았다. 결과: `MODE=dod` → §A3.5 부기 / `MODE=others` → 종료 코드 축 신설 (캡처 PNG 는 그대로 기록하고 exit 만 붉힌다 — 그 PNG 가 `MODE=diff` 의 입력이라 **에러 난 런타임의 캡처가 조용히 diff 로 흘러가는** 경로였다. [실측] jupiter 프레임 주입 → `exit 1` · 해당 body 만 `FAIL` · PNG `3`장 정상 기록 / 무변이 `exit 0`) / `MODE=diff` → 브라우저 미사용이라 **대상 아님**. 파일 밖으로도 같은 술어를 돌려 `browser-verify-1119-earth-mask.mjs` 3 모드를 닫았고(§A4.5 부기), `browser-verify-1202-atmosphere-rim.mjs` 는 G7 이 이미 서 있으며 `MODE=profile` 은 게이트 이전에 반환하는 **선언된 비-게이트 모드**라 해당 없음을 확인했다.

**임계는 절대값이 아니라 GPU 실측 확정치다** (ADR `20260705-759` 결정 3). [실측] 2026-09-06 로컬 `SWIFTSHADER=1 HEADFUL=0` + `next dev :3001`, **3회 전건 동일 (sd `0`)**: ON `0.2317` / negative `0.0027` / 낙차 `0.2289` / 표본 `n = 3,612`. ⇒ `τ = 0.11` · `M = 0.11` · 표본 하한 `900` (각각 실측의 절반 / 절반 / 1/4).

⚠️ **설계의 [산식] 예측 `0.4477` 을 옮겨 적지 않았다** — GPU 실측은 `0.2317` 로 그 절반 수준이다 (투영 foreshortening · AA · swiftshader · `ndl >= 0.9` cap 이 disk 중앙만 본다). 설계가 「그대로 옮겨 적지 말 것」이라 명시한 이유가 실측으로 확인됐다.

**픽셀 층 게이트는 D5 · D6 · D6-b 세 조건을 동시에 요구한다** — `ON >= τ` 만으로는(부호 비교) 낙차가 `0` 에 임의로 가까워도 통과하고 (#1163 라운드 2 [B4] 반증), `ON − negative >= M` 만으로는 **바인딩 소실이 갭을 오히려 키우는** 방향에 눈이 먼다 (변이 M-h, §A7.8 ④).

**표본 고갈은 fail-fast** 다 (cross-validate 이견 수용 1). 표본이 마르면 백분위가 잡음이 되는데 그 상태는 초록으로 보인다 — 관측 수를 항상 출력하고 하한 미달이면 즉사시킨다. ⚠️ **밴드를 넓히는 우회는 금지**이며 대체 JD 후보군도 **기각**이다 (`2451626.0` 은 §A3.5/§A4.5 와 공유하는 결정성 앵커이고, 후보군은 실행마다 다른 프레임을 재는 문을 연다).

**회귀 축** [실측]: `verify:1119 MODE=dod` IoU `0.9360 → 0.9374` (하락 없음) · `screenLandPct 50.93 → 51.28` (절대차 `0.35pp`) / `verify:783 MODE=dod` DoD 1~4 전건 PASS / `?surface=off` 프레임 base sha 대비 픽셀 diff **`0`** (전 프레임 `921,600` px, `maxDelta 0`) / mars·jupiter·moon 렌더 영역 diff `0`~`7` px `maxDelta <= 2` — **같은 코드 재실행 대조군과 같은 대역** (§A7.6).

### A7.5-1 D13 실 Chrome GUI 관찰 (headless:false · channel:chrome · WebGPU · console error `0`)

![1197 실 Chrome GUI 낮면 1280x720](../reports/1197-ocean-depth/1197-gui-dayside-1280x720.png)

disk 이미지 공간 확대 (같은 프레임 — 카메라 이동 없음):

![1197 실 Chrome GUI disk 확대](../reports/1197-ocean-depth/1197-gui-disk-zoom.png)

![1197 실 Chrome GUI 극지 1280x720](../reports/1197-ocean-depth/1197-gui-polar-1280x720.png)

**관찰 (i) 「무작위 얼룩으로 읽히지 않는가」 — 읽히지 않는다.** 깊이 특징의 크기가 **대륙 규모**이고 경계가 매끄러워 대양 분지처럼 읽힌다 (고주파 얼룩 아님). ⚠️ 다만 **M3 그대로 실제 해안선과는 무상관**이다 — 육지 바로 옆이 최심부이거나 원양 한가운데가 얕은 구간이 실제로 보인다. 이는 (나) 가 M1 로 불가능한 데서 오는 **의도된 추상화 한계**이고, 「얼룩」과는 다른 축이다.

**관찰 (ii) 해안선·극관 정상.** 대륙 윤곽이 선명하고 (#1119 무회귀), 극관 흰 모자가 남북 모두 유지된다. 결정 6 의 `continents` 4중 결합이 극지에서 **눈에 띄는 아티팩트를 만들지 않았다** — 해빙 경계는 여전히 위도 밴드로 읽힌다.

**관찰 (iii) 자전 시 painted-on 유지.** `jumpToJulianDate` 로 자전 2위상(`T_JD + 0.25` / `+ 0.5`)을 캡처했을 때 깊이 장이 **대륙과 함께 회전**한다 (공간 고정이 아님) — `vLocalPos` 기반 계약 유지.

⇒ **`DEEP_OCEAN_FACTOR` 무조정.** 결정 3 의 산식 출발값 `{0.35, 0.45, 0.62}` 을 그대로 확정한다 (measurement-first 절차상 「무조정」도 명시 의무).

⚠️ **카메라 줌인 관찰은 성립하지 않았다** — `camera.radius` 를 줄이면 focus framing 이 방위를 되돌려 밤면이 잡힌다 (본 변경과 무관한 선재 거동). 결정 2 의 해안 2텍셀 대역은 그래서 **육안 확인되지 않았고**, 그 한계는 §A7.6 이 이미 박제한 것과 같은 축이다 (픽셀 층에서는 비-게이트 진단 출력으로만 관측). 위 확대는 카메라가 아니라 **이미지 공간 crop** 이다.

### A7.6 자동 가드가 잡지 못하는 것 (정직성 박제)

**변이 M-i (`deepOceanFactor` 채널 역전) 도 어떤 픽셀 게이트도 FAIL 시키지 못한다.** 원인은 감쇠식이 아니라 **측정 집합의 정의**다 — ocean 표본 필터가 `b < g` 픽셀을 land 로 분류해 배제하므로, 색조가 뒤집힌 픽셀은 **판정에 도달하기 전에 사라진다** ([실측] `nOcean 3612 → 3557` · `excludedLand 3566 → 3621`). 즉 이 축을 닫으려면 술어가 아니라 **필터를 바꿔야 하고**, 그것은 §A4.5 IoU 가드가 공유하는 화면 분류 술어라 영향 범위가 이 Amendment 밖이다. 최심부 평균 RGB 는 **비-게이트 진단 출력**으로 인쇄해 로그에서 관측 가능하게 두었다 (§A7.8 ④).

**변이 M-e (해안 감쇠 항 `oceanDepth *= 1.0 - landMask` 삭제) 는 어떤 픽셀 게이트도 FAIL 시키지 못한다.** 해당 대역이 ocean 의 `2.96%` (약 2텍셀) 라 기본 focus 에서 sub-pixel 이기 때문이다. 게이트를 거기 걸면 플레이키가 된다 — 이것은 결정 2 에서 명시적으로 지불한 대가다. 미러 단위 테스트(U5)와 GLSL 문자열 가드(U7)가 **코드 층에서만** 막고, 픽셀 층은 **비-게이트 진단 출력** (해안 밴드 `0.1 < maskLand < 0.9` 평균 휘도 vs 원양 `maskLand == 0` 평균) 으로 관측만 한다 (cross-validate 이견 수용 2 — 「가드 없음」에서 「로그에 관측 가능」으로 한 단계).

[실측] 그 진단: 해안 밴드 `n = 31` 평균 휘도 `231.13` vs 원양 `n = 3,532` 평균 `218.84` — 해안이 더 밝다(=얕다)는 기대 방향이 관측된다.

⚠️ **캡처 프레임에는 HUD DOM 이 합성된다** (Playwright element screenshot 은 겹치는 DOM 을 포함한다). HUD 글리프 안티에일리어싱은 **실행 간 비결정적**이며 [실측] `534 px / maxDelta 120` 규모다 — **같은 코드로 두 번 캡처했을 때도 같은 서명이 재현**됐다 (base↔base 대조군에서 jupiter). 렌더 영역(`y < 660`)만 보면 그 대조군이 `0~7 px / maxDelta <= 2` 이므로, 회귀 판정은 **렌더 영역 한정**으로 읽어야 한다.

### A7.7 결과 · 재검토 조건

**기대 결과**: `?focus=earth` 에서 대양이 해안 근처는 밝은 청록, 원양 중심부는 어둡고 짙은 파랑으로 그라데이션. 해안선·극관·biome 밴드 무회귀. 자전 시 painted-on 유지. mars/jupiter/moon + 단색 22 + sun 무회귀. `?surface=off` 100% 복귀.

⚠️ **원문 소급 치환 금지** — §A3.3 Tier 표의 Tier 2-3 행과 §A3.7 재검토 조건 1 의 스케치는 **당시 결정의 기록**이므로 손대지 않고 각 앵커 아래 dated 부기만 달았다.

**재검토 조건**:

1. **깊이 패턴이 「무작위 얼룩」으로 읽힐 때** — M3 대로 depth 는 실제 해안선과 무상관(`r = 0.144`)이다. 이는 (나) 가 M1 로 불가능한 데서 오는 **의도된 추상화 한계**다. 얼룩으로 읽히면 값 튜닝이 아니라 **재검토 조건 4 승격(좌표 스위즐링 `fbm(p.zyx)`)** 으로 간다.
2. **`DEEP_OCEAN_FACTOR` 는 현재 earth 전용 rendering 상수다** — 다른 rocky body 확장 시 body 별 파라미터화가 필요하다 (§A3.7 재검토 조건 5 의 연장, cross-validate 합의 보강).
3. **마스크 에셋 포맷이 바뀔 때** — M1 이 (나) 를 기각한 근거가 현행 에셋 계약이다. 계조/채널이 늘면 (나) 가 다시 선택지가 된다.
4. **`τ`/`M` 재도출 트리거 (시간이 아니라 접촉)** — `OCEAN_NDL_MIN` / `OCEAN_DISK_SAMPLE_RADIUS` / 화면 분류 술어(`b >= g`) / earth `colorHint` / 프레임 방위 중 하나를 다음에 건드릴 때 위 실측을 다시 잡는다.

### A7.8 교차검증 반영 사항 (agy 2026-09-05 — **4축 통합 완료, Accepted 전이**)

> ✅ **메인 통합 (2026-09-06).** cross-validate 판정 **조건부 승인**(차단 `0`) → 이견 수용 3건 반영 → **reviewer 차단 `0`** (권고 다수) → qa 통과 → 사용자 합의로 M-h 보강. 아래 ①~④ 가 4축 분류다.
>
> **① 합의** — (나) 거리장 기각의 절대성(마스크 ocean 텍셀 `97.038%` 가 완전 `0`) / GLSL `edge0 >= edge1` undefined 교정 / 색 제약 `b >= g >= r` 이 §A4.5 화면 분류 `b < g` 를 구조적으로 보존 / 4중 SSoT 폐쇄 / 앵커 경로 분리(`mix`) 유지 필수 / `continents` 재사용(신규 noise `0`) 현행 유지 / M-e 한계 박제의 정직성.
>
> **② 이견 수용 3건** — (a) `N_ocean` **fail-fast** (표본 부족을 「측정 불가」로 즉시 실패). 하한은 agy 제안 `1,000` 이 아니라 실측 기반 **`OCEAN_MIN_SAMPLES = 900`** (b) **해안 밴드 관측**을 「가드 없음」에서 「로그에 관측 가능」으로 한 단계 — **비-게이트 진단 출력**으로만 (게이트화는 flaky, §A7.6) (c) `DEEP_OCEAN_FACTOR` **earth 전용 rendering 상수** 명시 → 재검토 조건 2 신설.
>
> **③ 기각·무효 8건 — 전건에 실측 근거를 붙였다.**
>
> | # | agy 지적 | 처분 | 근거 [실측] |
> | --- | --- | --- | --- |
> | 1 | 정반사광(Specular / Sun Glint) 과 깊이 감쇠의 상호작용 (§6 + 인수인계 3) | **무효** | 셰이더에 `specular` 매칭 **`0`건**. 존재하지 않는 항이다 |
> | 2 | mipmap LOD bias 로 거리장 근사 (Q2 대안) | **무효** (결론 동일, **근거 교체**) | agy 근거는 「해안선이 함께 뭉개짐」이나, 마스크는 `surface-mask-texture.ts:136` 에서 **`noMipmap: true`** 로 생성돼 **mip chain 자체가 없다** |
> | 3 | Q3 산술 — 단일 앵커 시 접점 깊이 **`0.625`** | **오류** (결론 **불변·강화**) | Hermite 누락. `t = 0.375` → `s = t²(3−2t) = 0.3164` → 깊이 **`0.6836`**. agy 는 `1 − t` 라는 **선형 램프**를 계산했다. 실제 아티팩트는 agy 서술보다 **더 크다** |
> | 4 | foreshortening 대비 **대체 JD 후보군** 명시 | **기각** | 이견 수용 (a) 의 fail-fast 가 같은 위험을 덮는다. 후보군을 미리 나열하면 **게이트가 통과할 때까지 JD 를 바꾸는 경로**가 생긴다 — 술어가 아니라 표본을 고르게 된다 |
> | 5 | `oceanDepthMirror` 시그니처에 `edgeHi?` / `range?` 확장 | **기각** | 현행 3-파라미터(`continents, landMask, maskEnabled`). 오버라이드 소비처가 `0` 이고, 파라미터화는 **미러 drift 축을 하나 더 만든다** (4중 SSoT 의 폐쇄를 여는 방향) |
> | 6 | 단위 테스트에서 `material.isReady()` 함께 검증 | **기각** | `isReady` 매칭 `0`건 유지. 바인딩 존재는 **uniforms 배열 · GLSL 선언 · setter 3면 대조**(U7 문자열 가드)가 이미 건다 |
> | 7 | 팩토리 단계 **기본값 주입 경로** 명시 | **이미 충족** | `setColor3`/`setFloat` 3건이 **material 생성 시점**에 호출된다 (`procedural-planet-shader.ts` 의 Amendment 7 바인딩 블록). 최초 렌더 전 uninitialized 구간이 없다 |
> | 8 | `fbm(p.zyx)` 도입 시 **「20~30% 비용 증가」** / 해빙 물리와 정성 일치 | **미실측 서술로 분류** | 두 주장 모두 근거 측정이 제시되지 않았다. 결론(현행 유지)은 채택하되 **수치·물리 논거는 인용하지 않는다** |
>
> **④ Claude 편향 셀프 체크 — 사후.** architect 가 호출 **전에** 자인한 축(결합 간과 — `continents` 4중 용도)은 cross-validate 가 **순환 아님**으로 판정했고 §A7.6 의 M-e 박제로 관리됐다. 그러나 **자인하지 않은 축에서 결함이 나왔다**: reviewer 가 D5 술어의 **단측성**을 적발했다 (아래).
>
> ⚠️ **가장 중요한 관측 — cross-validate 는 「설계」를 봤고 「가드의 판별력」은 못 봤다.** agy 는 M-e 미검출 박제를 *"훌륭한 엔지니어링 결정"* 으로 평가하며 **가드가 무엇을 못 잡는지를 함께 검토**했는데도, **`setColor3('deepOceanFactor', …)` 바인딩 한 블록만 지우면 바다가 검게 렌더되는데 전 가드가 초록**이라는 사실(R7 / 변이 M-h)은 잡지 못했다. 원인은 D5 판정식 `gap >= τ` 의 **단측성** — 갭이 **커지는** 방향의 실패에 눈이 멀고, 바다가 검어지면 갭은 오히려 벌어진다. 이를 잡은 것은 **reviewer 가 실제로 변이를 주입해 전 게이트를 돌려본 것**이다.
>
> **일반화 — 「가드의 한계를 문서화했다」는 「가드의 판별력을 측정했다」가 아니다.** §A7.6 은 M-e 한 변이의 한계를 정직하게 적었고 외부 모델도 그것을 칭찬했지만, 두 층 모두 **적지 않은 변이**를 검사하지 않았다. 한계 목록은 **자기가 떠올린 실패 모드**로만 채워지므로, 그 목록을 읽는 검토도 같은 사각을 물려받는다. 판별력의 정본은 서술이 아니라 **변이 주입 후 게이트 재실행**이다 (선례 #1123).
>
> ⚠️ **같은 클래스가 한 사이클 안에서 두 번 났다 — 두 번째 가해자는 메인이다.** M-h 를 닫으라는 사용자 결정 뒤, 메인이 처방한 술어 **`b > g > r` strict (D5-b) 는 M-h 를 잡지 못한다**. `deepOceanFactor = (0,0,0)` 은 `mix(vec3(1.0), vec3(0.0), d) = vec3(1.0 - d)` 라 **채널 공통 스칼라 감쇠**이고, `baseColor` 에 균일하게 곱해져 **색 순서가 보존**되기 때문이다 — 바다는 「검게」가 아니라 **어둡게** 렌더된다 ([실측] M-h 하 최심부 평균 `(29.66, 58.39, 73.93)`, `b > g > r` 성립). 메인은 reviewer 의 「검게 렌더」라는 **표현을 `(0,0,0)` 포화로 읽고** 그 도약을 검산하지 않은 채 처방을 발행했고, dev 의 3단 실측이 반증했다.
>
> **처방도 서술이다.** 이 절이 *"판별력의 정본은 변이 주입 후 게이트 재실행"* 이라고 적히던 바로 그 사이클에, 메인은 **실행 없이** 가드 술어를 발행했다. ⇒ **가드 술어를 제안할 때 그 술어를 변이에 대고 1회 돌려본 뒤 발행한다.**
>
> **닫은 방법 — 정적 속성이 아니라 동적 기여를 잰다.** 색 순서는 **정적 속성**이라 스칼라 감쇠에 눈이 멀다. 최종 술어는 D6 의 주입 기법을 재사용해 `deepOceanFactor = (0,0,0)` 프레임의 갭 `zeroGap` 을 재고 **`zeroGap − onGap >= OCEAN_GAP_MARGIN`** (기존 상수 재사용, 새 임계 `0`개) 을 요구한다 — **바인딩이 렌더 결과에 실제로 기여하는 양**을 재므로, M-h 하에서는 주입 프레임과 ON 프레임의 uniform 이 같아져 낙차가 `0` 으로 붕괴한다.
>
> [실측] 2026-09-06 로컬 `SWIFTSHADER=1 HEADFUL=0`, M-h 를 `packages/core` 소스에 주입하고 dist 재빌드 후 측정 — 원본 상승 `0.3388` PASS / M-h 하 **`0.0000` FAIL** (`exit 1`) / 원복 후 원본과 전 항목 동일. ⚠️ **그 변이에서 FAIL 하는 것은 D6-b 하나뿐**이다 — D5 갭은 `0.2317 → 0.5704` 로 **커지고**(단측 술어가 눈머는 방향), D6 낙차 `0.5677` 도 초록이다. 배선 확인: 임계를 임시로 올린 판(변이 없음)에서도 D6-b 단독으로 `exit 1` 이 났다.
>
> ⚠️ **환경 간 bit-identical 이 아니다** — D5·D6 은 로컬과 CI 에서 전 자릿수 같은데 **신규 축만 갈린다** (zero 갭 로컬 `0.5704` ↔ CI `0.5674` / D6-b 상승 로컬 `0.3388` ↔ CI `0.3357`). zero 프레임이 어두워 하위 비트가 살아 있고, 이 량이 백분위가 아니라 **픽셀 평균**이기 때문이다. **변동폭의 안전성은 단정하지 않는다** — 2 표본 1 쌍으로는 근거가 없다. 관측 사실만 적는다: 관측 폭 `0.0031`, 작은 쪽 여유 `0.3357 − 0.11`.
>
> ⚠️ **그리고 그 처방은 두 번 반증됐다 — D5-b 는 삭제됐다.** 메인은 D5-b 를 「M-h 는 못 잡아도 다른 실패 모드는 잡는다」며 남겼는데, reviewer 가 신규 변이 **M-i** (`deepOceanFactor` 채널 역전 `(0.35,0.45,0.62)` → `(0.62,0.45,0.35)` 를 ON 프레임에 주입) 로 **D5-b 가 스스로 선언한 실패 모드조차 못 잡음**을 실측했다. 최심부가 `(73.74,170.01,251.81)` → `(110.68,178.54,196.53)` 로 실제 뒤집혔는데 **전 게이트 초록 · `exit 0`** 이다. 기전은 **ocean 표본 필터**다 — `if (b < g) { excludedLand++; continue; }` 가 색조 뒤집힌 픽셀을 land 로 분류해 측정 집합에서 배제한다 ([실측] `nOcean 3612 → 3557` · `excludedLand 3566 → 3621`, 양쪽 델타 `55`). 필터를 통과한 표본은 **코드상 `b >= g`** 라 `b > g` 절은 준-항진명제이고, 유일하게 실증된 검출인 `(1,1,1)` 포화는 **D6 가 이미 닫는다**. ⇒ 겨냥한 것도, 선언한 것도 못 잡고, 잡는 것은 중복이므로 **삭제**했다 (§검증 강도 게이트 — *「가드를 하나 만들 때마다 그 가드를 검사할 표면이 하나 늘어난다」*). **M-i 는 닫지 않았고 사각으로 박제**했다 (§A7.6).
>
> **저자성은 보존 근거가 아니다.** D5-b 는 메인이 발행한 술어였고, 그것을 삭제하라는 권고를 낼 여지를 리뷰 프롬프트에 **명시적으로 열어 둔 것**이 이번 라운드에서 작동했다.
>
> **한 줄 일반화**: **판별식이 「값의 형태」를 보면 형태를 보존하는 실패에 눈이 멀고, 「값의 기여」를 보면 그 축이 닫힌다.**
>
> **전이 주체·시점**: 메인 오케스트레이터가 PR [#1198](https://github.com/coseo12/astro-simulator/pull/1198) 머지 직전 수행 ([#479](https://github.com/coseo12/astro-simulator/issues/479) — sub-agent 직접 호출 금지, reviewer·qa 도 sub-agent 다). cross-validate outcome `applied` (2026-09-05). 원 박제: `Provisional`.

---

## Amendment 8 (2026-09-07) — 지구 대기 산란 rim: 공유 셰이더 혼입 (#1202)

**상태**: Provisional (cross-validate 결과 통합 후 Accepted 전이 — CLAUDE.md §ADR Status 워크플로. 본 Amendment 는 「ADR 신규·개정」 앵커에 해당한다)

**이슈**: [#1202](https://github.com/coseo12/astro-simulator/issues/1202) — §A3.7 **재검토 조건 2 (Tier 2-4 대기 fresnel rim)** 의 발동 결과다. 그 조문이 못박은 **「공유 셰이더 varying 혼입 vs 별도 대기 레이어 비교 선행」** 을 §A8.1 에서 판정으로 수행했다.

### A8.1 결정 0 (게이트) — (A) 공유 셰이더 혼입 채택 / (B) 별도 대기 레이어 보류

| #   | 축                          | (A) 공유 셰이더                                                             | (B) 별도 레이어                                                                                        | 우위 |
| --- | --------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ---- |
| 1   | 신규 mesh 수                | `0` (high/mid 가 이미 동일 material 공유 — `body-mesh-factory.ts:121`)      | `+2` (high `:63` segments 32 / mid `:116` segments 12 각각)                                            | (A)  |
| 2   | 알파 블렌딩                 | 불필요 (`procedural-planet-shader.ts` 의 `gl_FragColor` 알파 1 고정 OPAQUE) | 필수. 본 저장소는 body 표면 알파 블렌드를 **이미 비용 사유로 기각**했다 (`body-mesh-factory.ts:220`)   | (A)  |
| 3   | log-depth 정합              | 무변경 (기존 `vFragmentDepth` 재사용)                                       | 신규 정합 필요 — §A1.8 재검토 조건 5 가 지목한 축                                                      | (A)  |
| 4   | rim 이 disk 밖으로 번지는가 | 구조적 불가                                                                 | 가능                                                                                                   | (B)  |
| 5   | 구름 인프라 공유            | `0`                                                                         | 공유 가능                                                                                              | (B)  |
| 6   | varying·uniform 증분        | varying `+1` / auto-bind `+1` + 미학 상수                                   | 신규 셰이더 1식 (`world`·`logDepthConstant`·광원 8종 중복 선언·바인딩)                                 | (A)  |

**(B) 기각의 근거는 (A) 의 전축 우위가 아니라 비용 대 효용의 불균형이다.** (B) 는 지구 1개 body 의 림 표현을 위해 (i) 24 body 씬 전체에 알파 블렌딩 back-to-front 정렬 오버헤드를 되돌리고 (`body-mesh-factory.ts:220` 이 이미 같은 비용을 사유로 기각한 값이다), (ii) §A1.8 재검토 조건 5 가 「핵심 위험 1」로 미해결 표시한 log-depth ↔ 투명 정렬 정합 리스크를 새로 들이며, (iii) `world`·`logDepthConstant`·광원 8종을 중복 선언·중복 바인딩하는 셰이더 1식을 복제한다. (A) 의 대응 비용은 varying `+1` 이다.

⚠️ **설계 초판(2026-09-07)은 이 기각을 「(B) 가 이기는 축 4·5 의 산출물이 #1202 비-범위에 걸린다」로 논증했다. 그것은 순환이다** — 그 비-범위는 (A)/(B) 미결 상태에서 쓰였으므로 기각의 닻이 될 수 없다 (cross-validate 발견 3 수용, §A4.8 부수 1 과 같은 형태의 「결론 유지 · 근거 교체」). 비-범위 1·2 는 이제 기각 근거가 아니라 **재검토 조건**으로만 남는다.

**§A3.3 Tier 표 `대기 fresnel rim` 행의 반대 근거 (i) 에 대한 응답 [실측]**: 그 행은 *"4 타입 공유 셰이더에 rocky 전용 varying 혼입 = #774 결정 1 의 역방향 침범"* 을 들었다. 그러나 Amendment 7 시점 `uniforms` 배열 **39개 중 18개(46.2%)가 이미 rocky 전용**이고 유일한 sampler `uSurfaceMask` 도 그렇다 — 전부 mars/jupiter/moon 에 무조건 바인딩된다. 규약은 코드 주석에 명시돼 있다 (Amendment 7 바인딩 블록). "rocky 전용 동거 회피" 는 **Amendment 1·3·4·7 에서 4회 연속 포기된 규약**이며, #774 결정 1 의 분리는 sun↔planet (광원 모델 자체가 없는 emissive 셰이더) 사이의 것으로 계급이 다르다.

⚠️ **§A3.3 Tier 표의 해당 행 원문은 소급 치환하지 않는다** — 당시 결정의 기록이고 그것이 왜 부족했는지가 본 Amendment 의 배경이다 (§A7.7 선례, `reviewer.md` §4 계급 2). 행 위에 dated 부기만 더한다.

### A8.2 결정 1 — viewDir 은 per-fragment (`varying vec3 vWorldPos`)

기각한 대안: `uniform vec3 uViewDirWorld` (CPU 가 카메라→body 중심 방향 산출, varying `+0`).

**기각 근거 (기하)**: 카메라가 중심에서 거리 `d`, body 반경 `r` 이면 실루엣은 `dot(N, U) = r/d` 에서 생긴다 (`U` = 중심→카메라 단위벡터). 상수 viewDir 을 쓰면 `1 - dot(N, U)` 의 림 최댓값이 `1 - r/d` 가 되어 **rim 대역 폭과 세기가 카메라 거리의 함수**가 된다 — 줌하면 rim 이 변한다. `?focus=earth` 는 근접 관측이라 무시할 수 없다: 결정적 프레임 실측 **`r/d = 0.11547`**. per-fragment 는 실루엣에서 정확히 `0` 이라 거리 불변이며, `sun-shader.ts:95` 가 *"per-fragment 정확 시선각"* 으로 같은 이유를 박제했다.

### A8.3 결정 2 — `vWorldPos` 공간 계약: 시선 기저 전용

§A2.3 결정 2 의 `vNormal`(world) / `vLocalPos`(local) 분리는 **깨지지 않는다** — 기존 두 varying 의 공간을 하나도 바꾸지 않는다. `vWorldPos` 는 제3의 공간(world position)이고 `vNormal` 과 같은 좌표계다.

**계약**: `vWorldPos` 는 viewDir 산출 전용이다. **절차 패턴(대륙/밴드/크레이터/biome/마스크 UV)의 입력으로 사용 금지** — 쓰면 패턴이 공간에 고정돼 mesh 가 미끄러진다. §A2.3 이 `vLocalPos` 를 local 로 둔 이유 그 자체다. `procedural-planet-shader.test.ts` 의 U11 이 **FRAGMENT 안 `vWorldPos` 등장 횟수를 `2` 로 고정**해 (선언 1 + viewDir 1) 정적으로 가드한다.

### A8.4 결정 3 — rim 연산은 rocky 분기 안, 합성만 밖

Amendment 4 가 `continents` 를 같은 이유로 분기 안에 둔 선례. mars/jupiter/moon 의 fragment 추가 비용은 합성 3 FMA(`rim = 0.0`)뿐. **varying 보간 `+3 float` 은 4 타입 공통**이며 이것이 (A) 의 정직한 잔여 비용이다.

### A8.5 결정 4 — 합성은 `col *= shade` 뒤, 기존 `clamp` 앞. 연산자는 **가산**

```glsl
col += rimColor * rim;
```

`mix` 는 채택하지 않았다 — §A8.11 재검토 조건 5 에 **대기**시킨다 (폐기가 아니다).

### A8.6 clamp 헤드룸 — 옳은 구현을 FAIL 시킬 수 있는 제약

셰이더 JS 미러(`lightingShadeMirror`)로 낮면/밤면 림의 post-clamp 헤드룸을 쟀다 [미러 실측]:

| 표면                        | 낮면 휘도 헤드룸 | 밤면 휘도 헤드룸 | 밤면/낮면            |
| --------------------------- | ---------------- | ---------------- | -------------------- |
| ocean 얕은 (baseColor)      | 0.0811           | 0.9234           | 11.38×               |
| ocean 최심 (baseColor\*DEEP) | 0.4926           | 0.9648           | 1.96×                |
| land 온대 (LAND_COLOR)      | 0.0589           | 0.9340           | 15.86×               |
| land 열대 (TROPICAL)        | 0.1689           | 0.9437           | 5.59×                |
| tundra (BIOME_TUNDRA_RGB)   | 0.0000           | 0.9041           | ∞ (낮면 전 채널 포화) |
| ice 극관 (ICE_COLOR_RGB)    | 0.0000           | 0.8364           | ∞ (낮면 전 채널 포화) |

**가산 합성의 낮면 상한 정리** [미러 실측]: 낮면 rim 의 ON−OFF 휘도 차분은 **`RIM_COLOR` 와 `RIM_STRENGTH` 에 무관한 천장**을 갖는다 — 그 표면색의 휘도 헤드룸이다. land 온대는 rim `r = 0.5` 에서 이미 `+0.0589` 로 천장에 닿고, `r = 2` 로 4배 올려도, `RIM_COLOR` 를 `(1,1,1)` 로 바꿔도 `+0.0589` 그대로다. ⇒ **G1 의 `M` 과 G2 의 `τ` 에는 절대 상한이 있다.**

⚠️ **`tundra` 와 `ice 극관`은 그 천장이 정확히 `0` 이다.** 실루엣은 대원이고 황도면 근처 시선에서는 극을 지나므로, 낮면 림 밴드에 극관이 들어오면 그 픽셀 기여는 `0` 이고 낮면 평균을 희석한다. 표본 수 `N` 이 충분해도 측정이 무의미해지는 구간이 실재한다 ⇒ §A8.8 「측정 불가」.

⚠️ **반직관**: rim 세기를 올리면 낮면 기여는 헤드룸에서 멈추지만 밤면 기여는 계속 자란다 — **최적 세기가 존재하고 그 너머는 마진이 단조 악화**한다. "안 보이니 세게" 가 정확히 게이트를 깨는 방향이다.

**[GPU 실측 확인]** 위 미러 정리를 실측이 재확인했다. `rimStrength` 를 `RIM_STRENGTH` 의 ×1~×5 로 스윕할 때 낮면 림의 **휘도 기여는 `0.07499 → 0.20751` (2.77배)** 에서 멎는데 (5배 입력 대비 열화된 수익), **채도 감소량은 `0.07479 → 0.35939` (4.80배)** 로 커진다. 세기 상향은 얻는 것보다 잃는 것이 빨리 커진다.

### A8.7 형태 보존 실패 모드 열거 + 술어 도달 판정

> 정적 속성(값의 형태)을 재는 술어는 그 형태를 보존하는 실패에 눈이 먼다. rim 은 「가장자리가 밝다」로 재기 쉽다. 그 형태를 보존하는 실패:

| #   | 실패 모드                                            | 형태 보존 | 술어 도달                                                                                                                                                                                    |
| --- | ---------------------------------------------------- | :-------: | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ①   | 광원각 무시 (순수 fresnel)                           |   보존    | **G1 도달 [실측]** — 변이 M-1 에서 G1 이 `-0.07396` 으로 부호까지 뒤집혔다                                                                                                                    |
| ②   | 바인딩 없이 uniform 기본값 잔존                      |   보존    | **G2 도달 [실측]** — 변이 M-2 에서 `0.00000`. ⚠️ 같은 변이에서 `packages/core` 단위 테스트 **1075건이 전건 통과**했다 (GLSL 소스 무변경이라 정적 assert 가 전부 눈이 먼다). #1197 M-h 동형 축 |
| ③   | 밝기는 맞고 **위치가 틀림** (rim 이 disk 전체/중심)  |   보존    | **G1 미도달** — 낮/밤 분할은 그대로 통과한다. ⇒ **G3(반경 프로파일) 신설로 닫음**                                                                                                            |
| ④   | clamp 포화로 낮면 기여 `0`                           |     —     | **술어가 도달하는 게 아니라 술어를 오작동시킨다** (옳은 구현이 FAIL). 게이트로 못 닫음 ⇒ 진단 헤드룸 인쇄 + §A8.8 「측정 불가」로 회피                                                        |
| ⑤   | 색상 탈색 (washout) — 플라스틱 하이라이트로 읽힘     |   보존    | **G1·G2·G3 전부 통과.** 가산에서는 가설이 아니라 구조적 귀결이다 (§A8.6 상한 정리) ⇒ **G4(채도 비붕괴) 신설 + M-6.** [실측] M-6 에서 G4 `0.35939` FAIL, 나머지 4 게이트는 전부 PASS          |
| ⑥   | 시간적 지글거림 — 림 밴드가 얇으면 자전 시 모아레    |   보존    | 게이트 아님. **밴드 두께 진단 인쇄** ([실측] 낮면 rim 기여 반경 프로파일의 반치폭 **7px** / disk 반경 98.32px) + 실 Chrome GUI 자전 육안 확인 1회 ⇒ `RIM_FALLOFF` 상한                        |
| ⑦   | 방위 편중 — rim 이 낮면 호 한쪽에만 몰림             |   보존    | **게이트 불가 [실측]** — 아래 M-8 참조. 초판은 G5(호 3분할 `> 0`)로 닫았다고 봤으나, 편중이 극단에 이른 상태에서도 G5 는 PASS 하고 (`0.00017 · 0.04576 · 0.00052`) 그 지점에서 **G2 가 먼저 FAIL** 한다 (`0.01543`). ⇒ **G5 삭제**, ⑥ 과 같은 처분(호 분할 진단 인쇄 + GUI 육안)                 |
| ⑧   | `RIM_NDL_LO` 부호 — terminator 박명 호 소멸          |   보존    | **G1~G4 전부 미도달 [실측]** — `LO ∈ {-0.25 … +0.05}` 전 구간에서 낮면 림 기여가 `0.07499` 로 **불변**이고 G1 은 오히려 좋아진다. 구조 원인: 낮면 대역 하한(`0.15`)이 셰이더 `RIM_NDL_HI` 와 같아 smoothstep 전이 구간이 두 대역 **사이에** 빈다 ⇒ **G6(박명 호) 신설 + M-7**       |

**③ 은 #1202 계약의 D1 술어에서 본 Amendment 가 새로 찾아낸 사각이다.** 계약이 고정한 「림 밴드를 낮면/밤면으로 나눈 차분」은 ③ 을 잡지 못한다. 계약 D2 의 *"핵심 계약을 비우는 사각이면 게이트를 보강한다"* 에 따라 **G3 을 추가**했다 (재는 것을 바꾸지 않고 축을 하나 더한다).

**⑦·⑧ 은 리뷰 라운드에서 추가된 행이고, 둘의 처분이 정반대인 것이 요점이다.** ⑧ 은 **이 Amendment 가 Phase 0 을 통째로 쓴 상수(`RIM_NDL_LO`)의 근거를 지키는 게이트가 하나도 없던** 상태였다 — 근거는 §A8.13 에 실측으로 박제됐는데 그 근거를 검사하는 술어가 없었다(#1127 「가드 이름이 LOD 인데 LOD 판정이 없음」과 같은 클래스). ⑦ 은 반대로 **게이트가 먼저 있고 실패 모드 행이 없던** 경우이며, 실측해 보니 겨냥한 것을 못 잡고 잡는 것은 G2 중복이었다(#1197 D5-b 동형). 「내가 만든 게이트」는 보존 근거가 아니다.

### A8.8 게이트 · 「측정 불가」 · 변이 3단 실증

가드: `apps/web/scripts/browser-verify-1202-atmosphere-rim.mjs` (`verify:1202-atmosphere-rim`). 표본 정의는 **전적으로 기하**다 (`dot(N, viewDir)` · `dot(N, sunDir)`) — `verify:1119` 의 색 기반 분류 술어(`b < g`)는 **재사용하지 않았다** (#1197 M-i 사각의 출처, #1202 비-범위 5).

| 게이트 | 술어                                                        | 임계     | 실측 baseline |
| ------ | ----------------------------------------------------------- | -------- | ------------- |
| G1     | 낮면 림 rim 기여 − 밤면 림 rim 기여                          | `≥ 0.025` | `0.07438`     |
| G2     | 낮면 림 rim 기여                                             | `≥ 0.025` | `0.07499`     |
| G3     | 낮면 림 기여 − 낮면 내부 기여                                | `≥ 0.025` | `0.07141`     |
| G4     | 낮면 림 채도 감소량 (`satOFF − satON`)                       | `≤ 0.24`  | `0.07479`     |
| G5     | **결번** — 낮면 림 호 `3` 분할 각 호 `> 0`                   | —         | 리뷰 라운드에서 **삭제** (§A8.7 ⑦) |
| G6     | **박명 호** rim 기여 (`-0.15 < ndl < 0` 인 림 픽셀)          | `≥ 0.02`  | `0.06086` (`N = 97`) |
| G7     | 런타임 콘솔 에러 수                                          | `== 0`    | `0`           |

**측정 조건**: headless chromium (WebGL2) · `?gpu=a&focus=earth&lod=auto&rotate=off&orbits=off` · 1280×720 · JD 2451626.0 · `beta = π/2`. **5회 반복 전 실행이 소수 5자리까지 동일 — 산포 `0`.** 임계는 baseline 의 약 1/3 (G1~G3, **G6 도 동일 관례** — `0.06086` 의 1/3) 이고, G4 는 낮면 림 OFF 채도 `0.47536` 의 절반을 올림한 값이다.

**G6 의 대역 경계에는 새 임계가 없다** — 하단은 기존 `NIGHT_NDL_MAX = -0.15`, 상단은 terminator 정의값 `ndl = 0` 이다. 이 대역은 **기존 세 대역이 구조적으로 비워 둔 구간**이고 (`DAY_NDL_MIN = 0.15` 가 셰이더 `RIM_NDL_HI` 와 같아 smoothstep 전이 구간 전체가 낮/밤 사이에 빈다), 그래서 `RIM_NDL_LO` 의 부호가 유일하게 드러난다. 좁은 대역이라 표본이 `97` 로 낮/밤(`867`)의 1/9 이므로 전용 표본 하한(`30`)을 둔다.

**G7 은 인쇄를 판정으로 승격한 것이다.** 종전에는 `consoleErrors` 를 세어 인쇄만 하고 게이트하지 않았다 — 픽셀 게이트가 전건 초록인 채로 WebGL 컴파일 경고·런타임 예외가 나는 상태를 통과시킨다. 판별력은 M-9 로 실증했다.

⚠️ **설계 스케치의 예측값을 옮겨 적지 않았다** — 위 숫자는 전부 가드의 GPU 실행 출력이다 (Amendment 7 에서 설계 예측 `0.4477` 대 GPU 실측 `0.2317` 로 절반이었던 전례).

**「측정 불가」 ≠ FAIL** — 아래 넷 중 하나라도 걸리면 가드는 PASS/FAIL 이 아니라 「측정 불가」로 즉시 종료한다. ⚠️ **종료 코드는 `2` 이며 `0` 이 아니다** (CLAUDE.md §가드 설계 원칙 — fallback 분기 절대 금지):

1. 대역별 표본 수 `N` 하한 미달 (`150`; 실측 최소 대역 `867`) — 박명 대역만 전용 하한 `30` (실측 `97`)
2. 낮면 림 밴드 평균 잔여 휘도 헤드룸 하한 미달 (`0.05`; 실측 `0.28218`) — §A8.6 극관 지배 구간
3. 측정 프레임 위상각 하한 미달 (`10°`; 실측 `90.0000°`) — §A8.13
4. **낮면 내부 평균 휘도(OFF) 하한 미달** (`0.15`; 실측 `0.76561`) — 측정 대상(절차 표면)이 화면에 없는 상태

⚠️ **4항은 설계에 없었고 dev 가 실행 중 발견해 추가했다.** 설계가 열거한 1~3 이 **전부 통과하는데 아무것도 재고 있지 않은 구간**이 실재한다 — `?gpu=a` 없이 돌려 tier-c 로 떨어진 실행에서 표본은 `N = 867` 로 정상이었고 헤드룸은 `0.964` 로 **하한보다 컸는데** 모든 대역 rim 이 `0` 이었다. 즉 1~3 은 **방향이 반대라** 이 상태에 눈이 멀다. 이는 D1 이 **재는 것**을 바꾸지 않는다 — 측정의 **유효성 전제**다.

**「측정 불가」 발화 횟수: 본 PR 의 전 실측에서 `0`.** 강제 발화 시험(하한을 실측값 위로 임시 상향)에서 전제 (3)·(4) 각각 `exit 2` 를 확인했다.

**변이 3단 실증 (원본 PASS · 변이 FAIL · 원복 PASS)** — 주입 가능성이 갈린다:

| #   | 변이                                   | 주입 방식                                                | 원본     | 변이                                          | 원복     |
| --- | -------------------------------------- | -------------------------------------------------------- | -------- | --------------------------------------------- | -------- |
| M-1 | 광원각 항 삭제 (순수 fresnel)          | 런타임 등가 (`rimNdlLo=-2.0` / `rimNdlHi=-1.9`)          | `exit 0` | **`exit 1` — G1 `-0.07396`**                  | `exit 0` |
| M-2 | 바인딩 블록만 삭제 (GLSL 무변경)       | **소스 변이 + `core` dist 재빌드**                       | `exit 0` | **`exit 1` — G1·G2·G3 `0`**                   | `exit 0` |
| M-3 | rim 항 전체 삭제                       | **소스 변이 + `core` dist 재빌드**                       | `exit 0` | **`exit 1` — G1·G2·G3 `0`** (+ 단위 3건)      | `exit 0` |
| M-4 | rim 세기 `0` 고착                      | 런타임 (`rimStrength=0`)                                 | `exit 0` | **`exit 1` — G1·G2·G3·G6 `0`**                | `exit 0` |
| M-5 | (B) 렌더 순서 — **해당 없음** (미채택) | —                                                        | —        | —                                             | —        |
| M-6 | rim 세기 ×5                            | 런타임 (`rimStrength=2.5`)                               | `exit 0` | **`exit 1` — G4 `0.35939`** (나머지 전부 PASS) | `exit 0` |
| M-7 | `RIM_NDL_LO` 부호 뒤집기               | 런타임 (`rimNdlLo=+0.05`)                                | `exit 0` | **`exit 1` — G6 `0.00000`** (G1~G4·G7 전부 PASS) | `exit 0` |
| M-8 | 방위 편중 (`ndl` 창을 위로 밀기)       | 런타임 (`rimNdlLo/Hi` 창 스윕)                           | `exit 0` | 창 `0.85` 에서 `exit 1` — 단 **FAIL 은 G2 이고 G5 는 PASS** (아래 표) | `exit 0` |
| M-9 | 런타임 콘솔 에러 1건                   | 런타임 (`console.error` 1회 주입)                        | `exit 0` | **`exit 1` — G7 `1`** (픽셀 게이트 전부 PASS) | `exit 0` |

**M-2 가 이 가드의 존재 이유다** — 그 변이에서 `packages/core` 단위 테스트 **1075건이 전건 통과**했고 (GLSL 소스가 무변경이므로 정적 assert 가 구조적으로 눈이 멀다) 오직 픽셀 게이트만 FAIL 했다. M-3 은 반대로 단위 3건(U12/U12-b/U12-c)과 픽셀 게이트가 **둘 다** 잡는다.

⚠️ **M-2·M-3 은 G6 신설 이전 라운드의 실측이라 그 표에 G6 값이 없다 — 추정으로 채우지 않는다.** 두 변이의 상태(rim ≡ 0)는 **M-4 가 런타임으로 정확히 재현**하며 거기서 G6 `0.00000` 을 실측했다. 표의 M-2·M-3 행은 당시 측정된 게이트만 적는다.

**M-7 이 G6 신설의 근거다** — `RIM_NDL_LO` 를 `+0.05` 로 뒤집어도 **G1~G4 가 전건 PASS** 이고 G1 은 `0.07438 → 0.07499` 로 오히려 좋아진다. 단위 테스트도 통과한다 (U18 은 「음수」만 요구하고, `+0.05` 가 아닌 `-0.05` 라면 그마저 통과한다). §A8.13 이 Phase 0 을 통째로 써서 확정한 상수의 근거를 **아무 술어도 지키지 않던** 상태였다.

**M-8 은 게이트를 하나 늘린 게 아니라 하나 지운 근거다** [실측, 창 하단 `0.30 / 0.50 / 0.70 / 0.85 / 0.90`]:

| 창 하단 | 낮면 호 3분할 기여                    | G5 (`> 0`) | 낮면 림 기여 | G2 (`≥ 0.025`) |
| ------: | ------------------------------------- | :--------: | -----------: | :------------: |
|  `0.30` | `0.07635` · `0.05360` · `0.09388`     |    PASS    |    `0.07466` |      PASS      |
|  `0.50` | `0.06006` · `0.05360` · `0.07230`     |    PASS    |    `0.06201` |      PASS      |
|  `0.70` | `0.02505` · `0.05360` · `0.03499`     |    PASS    |    `0.03786` |      PASS      |
|  `0.85` | `0.00017` · `0.04576` · `0.00052`     |  **PASS**  |    `0.01543` |    **FAIL**    |
|  `0.90` | `0` · `0.02512` · `0`                 |    FAIL    |    `0.00835` |      FAIL      |

편중이 **호 하나에 사실상 전부 몰린** `0.85` 에서도 G5 는 통과한다 (`> 0` 은 근사-0 을 거르지 못한다). 호가 정확히 `0` 이 되는 `0.90` 에서는 G2 가 이미 FAIL 이다. ⇒ **G5 가 단독으로 발화하는 구간이 없다** — 겨냥한 것(방위 편중)은 못 잡고 잡는 것은 G2 중복이다. 삭제하고 호 분할은 진단 인쇄로 남겼다 (§A8.7 ⑦).

**사각으로 남긴 것**: M-6 은 G4 만 잡고 G1·G2·G3 은 오히려 값이 커진다 (`0.20450` / `0.20751` / `0.19089`) — 단측 술어가 눈머는 방향이다. G4 가 없었다면 ⑤ washout 은 전 게이트 초록으로 통과했을 것이고, 이것이 G4 신설의 실측 근거다. **D1 핵심(광원각 의존)을 비우는 사각은 없다** — ① 은 G1 이 부호까지 뒤집어 잡는다. 방위 편중(⑦)은 **게이트로 닫지 못한 채 남긴 축**이고 진단 인쇄 + GUI 육안이 그 자리를 대신한다.

### A8.9 결정 5 — body 별 파라미터화 판정: **earth 전용**

rim 이 rocky 분기 안에 있고 `SURFACE_TYPE_BY_BODY` 의 Rocky 는 earth 하나뿐이라 구조적으로 earth 전용이다. `DEEP_OCEAN_FACTOR` 가 같은 축에서 earth 전용으로 결론난 §A7.7 선례 동형.

⚠️ 이 「구조적」은 조건부다 — 다른 body 를 Rocky 로 재분류하면 **대기 없는 body 가 rim 을 상속한다** (금성=농밀 / 화성=희박 / 달=없음, 셋의 요구가 다르다). 상수 주석에 적용 범위를 명시했고 아래 재검토 조건 3 을 신설한다.

**재검토 조건 3 이 발동해도 셰이더 변경은 0 이다** — rim 파라미터는 이미 uniform 이므로 body 별 값 교체만으로 확장된다. 따라서 지금 body 별 파라미터화를 **선제 구축하지 않는다** (cross-validate 발견 8 기각: 소비자 없는 인프라 + 검사 표면 +1). `if (rimStrength > 0.0)` 스킵 분기도 기각한다 — fragment 동적 분기이고, rocky = earth 하나뿐이라 한 번도 스킵되지 않는다.

### A8.10 비용

| 항목          | 전  | 후  | 증분                                          |
| ------------- | --- | --- | --------------------------------------------- |
| uniform       | 39  | 45  | **+6** (그중 `cameraPosition` 은 auto-bind — 수동 바인딩 `+5`) |
| varying       | 3   | 4   | +1 (`vWorldPos`)                              |
| sampler       | 1   | 1   | 0                                             |
| `fbm(`        | 5   | 5   | **0**                                         |
| `texture2D(`  | 1   | 1   | **0**                                         |

⚠️ uniform 증분에 `rimFalloff` 가 포함된다. **`RIM_FALLOFF > 0` 을 단위 테스트(U16)로 assert 한다** — `0` 이 바인딩되면 `pow(0.0, 0.0)` 이 GLSL 명세상 미정의다 (cross-validate 발견 7 의 잔여 수용). 셰이더 방어 분기는 넣지 않는다: `rimGeom = 1.0 - clamp(dot, 0.0, 1.0)` 이 `[0,1]` 을 보장하고, `normalize(cameraPosition - vWorldPos)` 는 `sun-shader.ts:129` 가 가드 없이 출하 중이며 이 저장소는 같은 계급의 미정의(`atan(0,0)` 극점)를 의도적으로 미조치로 결정한 선례가 있다.

### A8.11 결과 · 재검토 조건

**결과** [실측]: `?focus=earth` 에서 지구 가장자리에 대기 산란 rim 이 보이고 **낮면이 밤면보다 밝다** (균일한 테두리 링이 아니다). mars / jupiter / moon / 단색(venus) / sun 렌더 영역 픽셀 diff **`0`**, `?surface=off` **`0`** (base↔feature). earth 는 양성 대조로 `12661 px` 변화.

결정적 프레임 rim ON / OFF (headless WebGL2, 1280×720):

![1202 rim ON 1280x720](../reports/1202-atmosphere-rim/1202-rim-on-1280x720.png)

![1202 rim OFF 1280x720](../reports/1202-atmosphere-rim/1202-rim-off-1280x720.png)

실 Chrome GUI 제품 프레임 (WebGPU 백엔드, 자전 ON, 위상각 107.025°):

![1202 실 Chrome GUI 제품 프레임 1280x720](../reports/1202-atmosphere-rim/1202-gui-product-webgpu-1280x720.png)

**재검토 조건**:

1. **구름 레이어 또는 야간 도시 불빛이 범위에 진입** — §A8.1 축 5 의 값이 `0` 에서 살아난다. (B) 재평가 + 본 rim 을 shell 로 이관할지 판정 (§A1.8 재검토 조건 5 / §A3.7 재검토 조건 3).
   > ⏩ **결과 (2026-09-11, #1215 — Amendment 10, Accepted)**: 구름은 **(B) 형 별도 shell** 로 도입. **rim 이관은 「검토 후 유지」** (무처분이 아니다) — 이관 이득을 비용과 같은 단위로 서술할 수 없고, 조건부 재개 트리거(낮면 림 헤드룸의 하한 접근)는 미발화 (prototype 실측 `0.28218 → 0.34620`) — §A10.2 / §A10.13.
   > ⏩ **결과 (2026-09-13, #1226 — Amendment 11, Accepted)**: **불빛 진입분** — (B) 재평가: 불빛은 **(A) 표면 셰이더 혼입** (구름 shell 인프라를 쓸 속성이 없는 표면 발광). rim 이관: **검토 후 유지** (무처분 아님) — 재개 트리거 (낮면 림 헤드룸 하한 접근) 는 불빛 항이 `ndl ≥ 0` 에서 정확히 `0` 이라 **구조적으로 미발화** — §A11.7.
2. **disk 밖 halo 요구 발생** — 축 4 의 값이 살아난다. (A) 로는 구조적 불가이므로 (B) 승격.
3. **다른 body 가 `SurfaceType.Rocky` 로 재분류** — rim 이 대기 없는 body 에 상속된다. body 별 파라미터화 필요 (§A3.7 재검토 조건 5 연장).
4. **G3 도 통과하는 위치 오류 발견** — §A8.7 ③ 의 닫힘이 불완전했다는 뜻. 게이트 재설계.
5. **clamp 포화로 게이트 운용이 불가능해짐** — 낮면 림 밴드 평균 헤드룸 하한 미달로 §A8.8 「측정 불가」가 상시 발생하는 상태. 그때는 **합성 연산자와 판정량을 함께** 재검토한다 (가산 → mix / screen, 그리고 부호 있는 휘도 차분 → 절대값·색거리·RGB 거리 등). ⚠️ **판정량 변경은 CLAUDE.md §스프린트 계약 5항에 따라 사용자 명시 합의 대상이다.**

   ⚠️ **`mix` 는 폐기가 아니라 이 조건에 대기 중이다.** [미러 실측, rim `r = 0.5`] `mix`(pre-clamp)의 낮면 부호 있는 휘도 차분은 ocean 얕은 `-0.1112` / land 온대 `-0.1819` / land 열대 `-0.1456` (`RIM_COLOR = (0.35,0.55,1.00)`) 로 **부호가 뒤집힌다**. `RIM_COLOR` 를 `(0.75,0.87,1.00)` 까지 희석해도 land 온대는 `-0.0249` 로 여전히 음수다. 부호를 살리려면 `RIM_COLOR` 휘도가 포화된 낮면 표면 휘도(ocean 얕은 post-clamp `lum 0.9188`) 근처, 즉 **거의 흰색**이어야 하는데 그것이 §A8.7 ⑤ washout 그 자체다. **`mix` 채택 시 판정량은 반드시 함께 바뀐다.**

6. **LOD Low 전환 거동이 바뀜** — 현재 rim 의 Low 소멸은 신규 거동이 아니라 §결정 3(low = 자동 단색 billboard, `solar-system-scene.ts:467`)의 **상속**이다. Low 에 절차 표면이 도입되면 rim 의 전환 처리를 별도 판정해야 한다.
   > ⏩ **결과 (2026-09-11, #1215 — Amendment 10, Accepted)**: **발동·신규 결정.** 구름 mesh 는 이 상속을 받지 않는다 — host 자식으로 두면 low 에서도 그려짐을 실측 (disk `29144 / 29144 px` 변화) → 구름 가시성을 high/mid variant 가시성에서 파생해 **rim 과 같은 시점**에 소멸시킨다 — §A10.7.

### A8.12 교차검증 반영 사항 (agy 2026-09-07 — **4축 통합 완료, Accepted 전이**)

> ✅ **메인 통합 (2026-09-07).** 설계안 박제 직후 1회 수행 — 판정 **조건부 승인 (차단 `0`)**, `outcome: applied` · `exit_code: 0` · `plan_bypass: false` · `bypass_files: []` (#479 step 9 는 호출 주체인 메인이 확인). 이후 **architect 라운드 2 반영 → reviewer 차단 `0` · 권고 9건 → dev 라운드 2** 를 거쳐 전이한다.
>
> **① 합의** — D0 비교의 논리적 완성도 / `vWorldPos` 공간 계약의 엄격성 / (A-1) vs (A-2) 시선 벡터 기하 판정(*"완벽합니다"*) / GLSL 정의 → 단위 계약 가드 → 픽셀 가드 → CI → ADR 의 E2E 라이프사이클 완결성 / `?surface=off` 보존·신규 URL 파라미터 `0`·런타임 주입으로 씬 파서 변경 표면 `0`.
>
> **② 이견 수용 4건**
>
> | # | 지적 | 반영 |
> | --- | --- | --- |
> | 3 | **(B) 기각이 비목표에만 의존하면 순환논증** | **결론 (A) 유지, 근거 교체** — 비용 3항(정렬 오버헤드 · log-depth 정합 · 광원 모델 복제)으로 닻을 다시 내렸다. ⚠️ 이 적발이 **계약 D0 두 번째 술어의 철회**로 이어졌다 (사용자 합의 2026-09-07) — 그 술어가 요구한 「비목표와의 연결」이 곧 순환이었다 |
> | 4 ⑤ | **washout** — rim 과다로 대기가 아니라 플라스틱 하이라이트로 읽힘. G1·G2·G3 를 **전부 통과** | **G4(채도 비붕괴) 신설 + 변이 M-6.** 가산에서 ⑤ 는 가설이 아니라 구조적 귀결(낮면 점근값이 흰색)이라 열거로 끝낼 수 없었다 |
> | 5 | G3 를 통과하는 **위치 오류**(림이 특정 사분면에 몰림) | **사각 인정, 분할 방식은 수정.** 「4 사분면 균일성」은 이 셰이더에서 **정상 구현을 FAIL 시킨다**(rim 이 설계상 비대칭) → 낮면 호만 `>= 3` 분할. ⚠️ 그 게이트(G5)는 **reviewer 권고 3 으로 이후 삭제**됐다 (아래 ④) |
> | 9 | 브라우저 12회 재기동 대신 1회 기동 내 프레임별 주입 | **이미 이 저장소 방식**이라 그대로 수용하지 않고, 변이를 **주입 가능성으로 분류**했다 — M-1 은 uniform 등가 에뮬레이션, M-4·M-6·M-7·M-9 는 순수 주입, **M-2·M-3 만 소스 변이 + dist 재빌드** |
>
> **③ 기각 6건 — 전건에 근거를 붙였다**
>
> | # | 지적 | 처분 | 근거 |
> | --- | --- | --- | --- |
> | 1 | `col += ` 대신 **`col = mix(col, RIM_COLOR, rim)`** 로 clamp 헤드룸 문제를 소멸시켜라 | **기각 (폐기 아님 — §A8.11 재검토 조건 5 대기)** | 미러 산술 5 표면 × 3 연산자 × 2 `RIM_COLOR`: `mix` 는 낮면 P1 을 **5개 중 3개 표면에서 음수**로 만든다 (`land 온대 −0.1819`). 부호를 살리려면 `lum(RIM_COLOR)` 가 포화 낮면 휘도 근처여야 하는데 **그게 agy 자신의 발견 4 ⑤ washout 그 자체**다. `C3 (0.75,0.87,1.00)` 처럼 이미 창백한 색에서도 land 온대는 `−0.0249` |
> | 2 | **위상각·전방 산란 항 누락** — 역광에서 림이 수십 배 밝아진다 | **기각 (비-범위 3), 단 방향이 반대** | 전방 산란 항 신설은 물리 정확도 추구라 비-범위. **그런데 architect 는 「위상각은 물리 정확도가 아니라 rim 의 존재 조건」이라며 `RIM_NDL_LO` 부호를 열었고, 그 기하 논증이 dev 에게 반증됐다** (§A8.13) |
> | 6-a | 후처리 파이프라인(ToneMapping·Bloom·sRGB)과의 색공간 정합 미명시 | **전제가 비사실** | [실측] `DefaultRenderingPipeline` · `ImageProcessing` · `toneMapping` · `GlowLayer` **4종 전부 `0`건** (`packages/core/src` + `apps/web/src`). `PostProcess` 는 `?bh=1` 옵트인 1건뿐 |
> | 6-b | LOD 전환 시 rim popping 정책 미명시 | **신규 거동 아님** | `solar-system-scene.ts:467` — *"low (billboard) + tier-c 는 자동 단색 (별도 코드 0)"*. Low 에서는 **절차 표면 전체**가 사라지고 rim 은 그것을 상속만 한다 |
> | 7 | `normalize` 영벡터 가드 / `pow` 도메인 가드 | **둘 다 기각** | `rimGeom` 이 `clamp` 로 `[0,1]` 보장 + `sun-shader.ts:129`·`starfield.ts:230` 무가드 출하 선례. ⚠️ **다만 진짜 구멍 하나를 노출했다** — `rimFalloff` uniform 에 `0` 이 바인딩되면 `pow(0,0)` 미정의. 처분은 셰이더 분기가 아니라 **단위 테스트 assert** (§가드 설계 원칙 — 가드에 fallback 분기 금지) |
> | 8 | `rimStrength = 0.0` 이면 **무비용 스킵**되는 구조로 일반화 | **기각** | 「무비용 스킵」이 아니다 — fragment 동적 분기이고 rocky = earth 하나뿐이라 **한 번도 스킵되지 않는다**. 원하는 능력(`rimStrength=0` → 정확한 no-op)은 분기 없이 이미 있고, 그게 가드의 OFF 프레임 경로다 |
>
> **④ Claude 편향 셀프 체크 — 사후.** architect 가 호출 **전에** 축 1(낙관적 일정)·축 4(순수주의)를 미통과로 자인하고 명시 질문에 삽입했다. **둘 다 실현됐다** — 축 4 는 clamp 헤드룸 실측이 「원칙적으로 옳은 rim」과 「관측 가능성」의 충돌 구간을 드러낸 형태로, 축 1 은 변이 실행 부담을 12회 재기동으로 과대 추정한 형태로.
>
> ⚠️ **가장 중요한 관측 — cross-validate 는 「설계 판단」을 잡고 「기하 논증의 극한 가정」은 못 잡았다.** 발견 2 의 처방을 받아 architect 가 세운 근거는 *"실루엣에서 `ndl = sin(α)·cos(φ)`"* 였는데, 그것은 **직교(무한원) 근사**였고 `?focus=earth` 의 `r/d = 0.11547` 에서는 틀린다 — `α = 177.814°` 에서는 **부호까지 틀린다**. agy 도 architect 도 통과시켰고, **dev 의 수치 검산만이 반증**했다 (§A8.13·§A8.14).
>
> 이는 §A7.8(#1197)의 관측과 **같은 축이되 방향이 다르다**. 저번에는 외부 모델이 「가드가 못 잡는 것」을 검토하고도 **가드의 판별력**을 못 봤고, 이번에는 「더 물리적으로」를 권하면서 **그 물리 논증이 선 극한 가정**을 못 봤다. 공통점은 **문서 안에서 완결된 논증은 문서 안에서 검토해 봐야 그 논증의 전제까지는 열리지 않는다**는 것이다.
>
> ⚠️ **그리고 그 상수를 지키는 게이트가 없었다** — reviewer 가 `RIM_NDL_LO ∈ {−0.25 … +0.05}` 전 구간에서 **5 게이트가 완전 불변**임을 실측했다. 구조적 원인은 가드의 `DAY_NDL_MIN = 0.15` 가 셰이더 `RIM_NDL_HI = 0.15` 와 **정확히 같아 `smoothstep` 전이 구간 전체가 두 대역 사이에 비는** 것이었다. **Phase 0 이 통째로 이 상수의 부호를 정하는 데 쓰였고 근거가 라운드 중에 한 번 교체까지 됐는데, 정작 그 근거를 재검사하는 축이 `0` 이었다** (#1127 「가드 이름이 LOD 인데 LOD 판정이 없음」과 같은 클래스). **G6(박명 호) 신설 + 변이 M-7** 로 닫았다.
>
> **전이 주체·시점**: 메인 오케스트레이터가 PR [#1203](https://github.com/coseo12/astro-simulator/pull/1203) 머지 직전 수행 ([#479](https://github.com/coseo12/astro-simulator/issues/479) — sub-agent 직접 호출 금지, reviewer·qa 도 sub-agent 다). 원 박제: `Provisional`.

### A8.12-1 상수 근거의 강도 — 정직성 박제 (reviewer 권고 6)

**본 Amendment 의 상수가 모두 같은 강도의 근거를 갖지는 않는다.** 계약이 *"임계는 GPU 실측으로 확정 + 근거 박제"* 를 요구했으므로 강도를 구분해 적는다.

| 강도 | 상수 |
| --- | --- |
| **실측 파생** (스윕·분포에서 유도) | `RIM_NDL_LO` (§A8.13 박명 호 스윕) · `G1~G3 = 0.025` · `G4 = 0.24` (세기 ×3 `0.22854` 통과 / ×4 `0.29996` 발화 사이) · `G6 = 0.02` (baseline `0.06086` 의 1/3) · `MIN_SAMPLES` · `MIN_TWILIGHT_SAMPLES` · `MIN_DAY_HEADROOM` · `MIN_DAY_LIT_LUM` |
| **기존 상수 파생** (새 숫자 아님) | G6 대역 하단 = `NIGHT_NDL_MAX` · 상단 = terminator 정의값 `0` |
| **관례·관찰** ⚠️ | `RIM_STRENGTH = 0.5` (*"×2 는 육안으로 하이라이트로 읽혔다"* — **주관 관찰**) · `RIM_COLOR_RGB` · `RIM_FALLOFF` · `RIM_NDL_HI` · `RIM_BAND_NDV` · `DAY_NDL_MIN` · `NIGHT_NDL_MAX` · `INNER_NDV_MIN` · `ARC_BINS` |

⚠️ **아래 칸이 상위 칸으로 승격될 근거는 아직 없다.** 특히 `RIM_STRENGTH` 는 재현 경로가 「육안」뿐이라, 다음에 이 값을 건드릴 때 재도출이 필요하다 (§A8.11 재검토 조건에 접촉 트리거로 둔다). ⚠️ `MIN_PHASE_ALPHA_DEG = 10` 은 §A8.13 이 도달 최저 위상각을 `2.186°` 로 실측한 것과 **방향이 어긋난다** — 유효성 전제로서 과도할 수 있고, 이 역시 접촉 시 재판정 대상이다.

### A8.13 위상각 기하 — `RIM_NDL_LO` 의 근거는 **설계와 다르다** (설계 근거는 실측 반증)

설계 라운드 2 는 실루엣(`N ⊥ V`)에서 `ndl = sin(α) · cos(φ)` 이므로 낮면 림의 `ndl` 최댓값이 `sin(α)` 로 상한되고, 따라서 저위상각(「보름 지구」)에서 `RIM_NDL_LO >= 0` 이면 **rim 이 통째로 사라져 계약 2 가 미충족**된다고 판정했다. 그 판정이 `RIM_NDL_LO` 를 음수로 여는 근거였다.

**그 산식은 직교(무한원) 근사이고 `?focus=earth` 근접 관측에는 맞지 않는다.** 원근에서는 실루엣이 `N·U = r/d` 에 생기므로 상한은 `sin(α + asin(r/d))` 다. [해석 — 아래 항등식의 수치 검산. 실루엣 원 3600 분할 수치해 vs 해석식이 카메라 5 자세에서 전건 소수 4자리 일치했다]:

> ⚠️ **이 대조는 「측정」이 아니다** (reviewer 권고 7). `c·cosα + √(1−c²)·sinα ≡ sin(α + asin c)` 는 **항등식**이라 수치해와 해석식의 일치는 반증 가능한 명제가 아니고, 구현 오류가 없음만 확인한다. **반증 가능한 측정은 아래 박명 호 값과 제품 프레임 값**이며, 설계 근거를 실제로 뒤집은 것도 그쪽이다.

| 위상각 α  | 실루엣 `ndl` 최댓값 (수치해) | `sin(α)` (직교 근사) | `sin(α + asin(r/d))` (원근) |
| --------: | ---------------------------: | -------------------: | --------------------------: |
| 2.186°    | **0.1533**                   | 0.0381               | **0.1533**                  |
| 11.663°   | 0.3139                       | 0.2022               | 0.3139                      |
| 28.724°   | 0.5786                       | 0.4806               | 0.5786                      |
| 90.000°   | 0.9933                       | 1.0000               | 0.9933                      |
| 177.814°  | **−0.0775**                  | 0.0381               | **−0.0775**                 |

`r/d = 0.11547` (`asin = 6.631°`) 이다. **도달 가능한 최저 위상각(2.186°)에서도 실루엣 `ndl` 최댓값이 `0.1533` 으로 `SOFT_TERMINATOR_WIDTH = 0.12` 를 넘는다** — `sunFactor == 1` 인 호가 존재한다. 직교 근사는 α = 177.814° 에서 **부호까지 틀린다**.

**제품 프레임 실측으로도 확인된다**: 위상각 2.186° 프레임에서 림 밴드 평균 rim 기여는 `RIM_NDL_LO = -0.25` 가 `0.04662`, `+0.05` 가 `0.04614` — **차이 1.0%. rim 은 사라지지 않는다.**

**그럼에도 `RIM_NDL_LO` 를 음수로 두는 실측 근거는 따로 있다 — terminator 박명 호다.** 위상각 90° 프레임의 림 밴드(`ndv <= 0.25`)를 `ndl` 로 구간화하면:

| `ndl` 구간 | n   | `LO = -0.25` | `LO = +0.05` |
| ---------: | --: | -----------: | -----------: |
| −0.2       | 65  | `0.00813`    | `0`          |
| −0.1       | 66  | `0.04764`    | `0`          |
| 0.0        | 62  | `0.10006`    | `0`          |

즉 `LO >= 0` 은 **terminator 를 넘어가는 박명 호를 통째로 지운다.** 그 대가는 밤면 림 평균 기여 `0.00061` 이며, G1 실측 마진 `0.07438` 의 0.8% 다.

⚠️ **가드 프레임이 재지 못하는 것은 「저위상각」 축이다** — 결정적 프레임의 위상각은 **`90.0000°`** 로 3회 재실행 전부 동일했고, 저위상각은 사용자가 카메라를 돌려야 도달한다 (같은 JD 의 `(alpha, beta)` 12×11 격자에서 최소 **2.186°** / 최대 177.814° 실측). 위 **반증** 실측(직교 근사)을 가드가 아닌 임시 스크립트로 수행한 이유다.

⚠️ **부기 (리뷰 라운드): 박명 호 축은 그렇지 않다.** 그것은 `90°` 결정적 프레임에서 그대로 측정되며, 리뷰 라운드에서 **G6 (박명 호 rim 기여 `≥ 0.02`) 로 가드에 편입**했다 (§A8.8 · §A8.7 ⑧). **종전에는 이 절의 근거를 지키는 술어가 하나도 없었다** — 단위 테스트 U18 은 「음수」만 요구해 `LO = -0.05` 를 통과시키는데, 그 값은 박명 호를 실측 `0.00254` / baseline `0.06086` = **4.2%** 만 남긴다. 「Phase 0 을 통째로 쓴 상수의 근거가 박제만 되고 검사되지 않는」 상태는 #1127 과 같은 클래스다.

⚠️ `RIM_NDL_LO` 를 더 내릴수록 밤면 기여가 커져 D1 마진이 깎인다 — **「박명 호 ↔ D1 마진」의 단일 trade-off 노브**다.

**기각한 대안 (cross-validate 발견 2)**: `dot(-viewDir, uSunDirection)` 전방 산란 항 추가. 새 물리 모델이라 #1202 비-범위 3(레일리·미 물리 정확도)이고, 그 세기 축이 곧 §A8.7 ⑤ washout 방향이며, 튜닝 자유도를 하나 더 만든다. **본 결정은 새 항 없이 기존 파라미터의 부호만 연다.**

### A8.14 사후 — 「설계의 기하 논증」도 실행으로 검산해야 한다

본 Amendment 에서 **차단된 것은 구현이 아니라 근거**다. 설계 라운드 2 의 `ndl = sin(α)·cos(φ)` 는 **미러 실측·기하** 라벨을 달고 있었고 상수 주석 초안까지 그 문장으로 쓰였는데, 실행해 보니 근접 관측에서 반증됐다. 라벨이 「실측」이어도 **모델이 근사인지**는 별도 축이다.

일반화: **`sin(α)` 처럼 한 항으로 떨어지는 깨끗한 산식은 대개 극한(무한원·소각)에서 유도된 것이고, 그 극한이 실제 파라미터 영역에 성립하는지는 산식이 스스로 말해 주지 않는다.** 여기서 무너진 항은 `asin(r/d) = 6.631°` 하나였고, 그 하나가 「rim 이 사라진다 / 안 사라진다」를 갈랐다. §A8.13 의 검산은 해석식과 **수치해를 5 자세에서 대조**해서 이뤄졌다 — 산식 대 산식이 아니라 **산식 대 수치**여야 근사 오차가 드러난다.

---

## Amendment 9 (2026-09-07) — `?speed=0` 결정적 캡처의 **정착 조건**: LOD cross-fade (#1205)

- **이슈**: [#1205](https://github.com/coseo12/astro-simulator/issues/1205)
- **선행 ADR**: [20260907-1205 — per-frame 갱신의 위상 분리](20260907-1205-frame-phase-vs-time-phase.md) §결과 / §재검토 조건 2
- **대상 절**: §A2.3 결정 7 (snapshot 가드 대응) 의 *"결정적 재현 수단 존재 — `?t=<jd>&speed=0` … 임의 snapshot 을 프레임 독립으로 캡처 가능"*
- ⚠️ **원문 소급 편집 0.** 결정 7 은 자전각에 대해 **여전히 참**이고, 본 Amendment 는 그 문장이 **다루지 않았던 축**(LOD cross-fade)에 조건을 하나 **추가**한다.

### A9.1 무엇이 바뀌었나

결정 7 이 쓰일 당시 `?speed=0` 은 **LOD 를 통째로 얼렸다**. `runLodPass` 의 유일 호출부가 `updateAt` 안이었고 `updateAt` 은 `timeChanged` 바인딩이었기 때문이다 — 즉 「프레임 독립」이 성립한 이유의 일부가 **결함**이었다. #1205 가 LOD 를 프레임 위상으로 분리하면서 그 동결이 풀렸고, 그 결과 **200 ms cross-fade 가 일시정지에서도 `performance.now()` 기준으로 진행**한다 (`LOD_FADE_DURATION_MS`).

⇒ `?speed=0` 에서도 **LOD 레벨 전이 직후 200 ms 안에 찍은 스냅샷은 알파가 캡처 시각에 종속**된다.

[dev 실측 #1205 M7] `?gpu=a&focus=earth&speed=0&rotate=off` 에서 `setLodOverride('low')` → `'auto'` 왕복:

| 전이 후 경과 | 알파가 열린구간 `(0,1)` 인 mesh 수 | 표본 |
| --- | --- | --- |
| `+19.3 ms` | **10** | `sun 0.899` / `sun-lod-low 0.101` / `mercury-lod-mid 0.899` / `mercury-lod-low 0.101` … |
| `+209.2 ms` | `0` | — |

수정 전 같은 조건에서는 pause 중 LOD 레벨 전이가 **`0` 건**이었다 (얼어 있었으므로 이 창 자체가 없었다).

### A9.2 처방 — 캡처 측 정착 조건 (채택)

`getLodStats()` 에 **`fading`** (cross-fade 진행 중 body 수) 을 노출한다. `?speed=0` 결정적 캡처는 **`fading === 0` 을 확인한 뒤** 찍는다.

구현은 `scripts/browser-verify-utils.mjs` 의 **`waitForLodSettle(page)`** 다. 호출부는 정지 중 카메라를 움직인 **직후** 부른다.

- 산출 지점은 `runLodPass` 말미의 `lodStats.fading = lodFadeState.size` 다. 루프 안의 `applyLodVariantState` 가 종료된 fade 를 맵에서 지우므로, 루프 뒤의 크기가 곧 「아직 진행 중」 개수다 — **파생 상태를 새로 만들지 않는다.**
- ⚠️ **순간값 술어(`waitForFunction(() => …fading === 0)`)는 쓰지 않는다.** 본 Amendment 초판이 그 형태를 제시했고 **PR [#1208](https://github.com/coseo12/astro-simulator/pull/1208) R5 에서 반증됐다** — 두 구멍이 있다. (i) 카메라 조작 직후 첫 표본은 **아직 전이 전**이라 `fading === 0` 이고, 그 술어는 전이가 시작되기도 전에 통과한다 (상수 sleep 보다 나쁘다). (ii) `runLodPass` 는 `prevLevel === undefined` (그 body 최초 레벨 결정) 일 때 `lodFadeState` 에 등록하지 않으므로, **분포가 움직이는 중인데 `fading` 이 계속 `0`** 인 구간이 실재한다. `waitForLodSettle` 은 **「분포 동일 ∧ `fading === 0`」이 연속 N 회** (기본 `3 × 200ms` > fade `200ms`) 를 요구해 (ii) 를 닫는다. (i) 은 술어가 아니라 타이밍이 지탱한다 — 회귀 가드는 `scripts/browser-verify-utils.test.mjs` (변이 2종 검출).
- ⚠️ **적용 대상 — 「LOD 레벨을 바꾸는 조작 직후 캡처하는」 가드.** ⚠️ **여기에는 「본 변경으로 그 조작이 *새로* LOD 를 건드리게 된 기존 가드」가 포함된다** (초판은 범위를 「신규」로 적었고 **PR #1208 R5 가 반증했다**). `browser-verify-1119-earth-mask` / `-1202-atmosphere-rim` / `-783-earth-detail`(`MODE=dod`) 은 `pause` 직후 `camera.beta = π/2` 를 대입하는데, #1205 이전에는 그 대입이 LOD 를 **건드릴 수 없었다**:

  | 같은 시퀀스 | LOD 분포 | 전이 body 수 | `fading` 창 |
  | --- | --- | --- | --- |
  | #1205 이전 (결함 rev 재빌드) | `3/3/26` **불변** (표본 127/127 동일) | `0` | 없음 (`fading` 필드 부재) |
  | #1205 이후 | `3/2/27` → **`9/6/17`** | **`11`** | `12 ms` ~ `211 ms` |

  세 가드가 무수정으로 통과한 이유는 뒤따르는 **상수** `waitForTimeout(600)` 이 그 창을 덮었기 때문이고 (여유 `389 ms`), 이는 처방이 아니라 우연이다. ⇒ 셋 모두 `waitForLodSettle` 로 전환했다 (PR #1208). ⚠️ **`-783` 은 reviewer 가 명시한 목록 밖이었고 dev 스윕(`type: 'pause'` 를 보내는 verify 스크립트 전수 → 그중 카메라 속성 직접 대입)에서 발견됐다** — 「명시된 것만 고치고 닫음」을 피하려면 이 축의 술어는 스크립트 이름이 아니라 **`pause` + 카메라 조작 패턴**이어야 한다. 전환 후 재측정: `1119` `dod` IoU `0.936` (baseline 동일) / `lod` / `seam` · `1202` 게이트 6종 · `783` DoD 1~4 (전환 전과 **동일 수치** — N `70.3%` / S `55.7%` / eqG `0.5186` / midG `0.4029` / 마젠타 `0` px) · `1204` · `1205` **전건 exit 0**.

### A9.3 기각한 대안 2건

- ❌ **정지 중에는 fade 를 동결한다** — 정지 전용 분기는 「재생 경로 / 정지 경로」 이원화이며, 그것이 정확히 증상 1·2(#782/#785, #1204)를 낳은 구조다. 선행 ADR §후보 비교 의 후보 (D) 와 같은 패턴.
- ⏸ **fade 를 `performance.now()` 대신 jd 기반으로** — 보류. 정지에서 jd 가 안 흐르므로 fade 가 **영구 미완료로 얼어붙는다** — #1205 결함의 재생산이다. 「정지에서도 진행하되 결정적」이 되려면 fade 시계를 프레임 카운트로 바꿔야 하고, 그건 fps 종속을 들여온다.

### A9.4 재검토 조건

- **`fading` 을 확인하지 않는 픽셀 가드가 `?speed=0` 에서 flaky 해질 때** — 신규·기존을 가리지 않는다 (초판은 「신규」로 한정했고 R5 가 반증했다 — §A9.2). 본 Amendment 의 처방(`waitForLodSettle`)을 그 가드에 적용한다. flaky 가 아니라 **일관되게 틀린** 값이 나오면 fade 가 아니라 다른 축이므로 여기로 오지 말 것.
- **정지 중 카메라를 움직이는 가드를 새로 쓰거나, 기존 가드에 그런 조작을 더할 때** — `waitForTimeout(N)` 상수로 덮지 말고 `waitForLodSettle` 을 쓴다. 상수의 안전성은 「`N` > 그때 측정된 fade 창」이라는 **우연**이고, `LOD_FADE_DURATION_MS` 나 전이 시작 시각(셰이더 컴파일 stall) 이 움직이면 조용히 깨진다 — 그때 나오는 것은 **부분 fade 된 알파로 판정한 픽셀 가드 실패**라 셰이더 회귀로 오진하기 쉽다.
- **`waitForLodSettle` 의 「전이 미시작」 잔여 창이 실측으로 관측될 때** — 현재 그 다리는 술어가 아니라 타이밍(전이 `12 ms` vs 첫 표본 `200 ms`)이 지탱한다. 여유가 얇아지면 호출부가 「전이 관측」을 별도 조건으로 걸어야 한다 (helper JSDoc 에 동일 서술).
- **프레임 위상 멤버가 늘어나 `performance.now()` 종속 상태가 하나 더 생길 때** — 선행 ADR §결정 2 의 멤버십 조건 3(멱등) 예외가 2건째가 되므로, `fading` 처럼 개별 필드를 늘리는 대신 **「정착 완료」 단일 술어**로 통합할지 재평가한다.

---

## Amendment 10 (2026-09-11) — 지구 구름 레이어: host 자식 shell · ALPHABLEND · 재검토 조건 4건 결과 기록 (#1215)

- **이슈**: [#1215](https://github.com/coseo12/astro-simulator/issues/1215)
- **상태**: Accepted (cross-validate agy 2026-09-11 — §A10.16 4축 통합 완료. 본 Amendment 는 「ADR 신규·개정」 앵커에 해당해 Provisional 로 박제됐고, 메인 재분석 반영 개정 `924f798` 후 전이했다)
- **선행 판정** (전부 #1215 코멘트): 계약 `5613443708` · architect Phase 0 `5613553836` · cross-validate `5613589876` · 계약 재조정 1 `5613600171` · 정정 `5613952227` · dev Phase 0 `5613929741` · 계약 재조정 2 `5615851703`
- **원자료**: [`docs/reports/1215-cloud-layer/`](../reports/1215-cloud-layer/) — Phase 0 (dev) + `phase1-architect-*.json` (본 Amendment 결정 3·4·5 의 근거)
- **결과 기록 대상**: §A1.8 재검토 조건 5 · §A3.7 재검토 조건 3 · §A8.11 재검토 조건 1 · §A8.11 재검토 조건 6. 원문은 소급 수정하지 않고 각 조건 아래 ⏩ 포인터만 추가했다.
- ⚠️ **본 Amendment 는 설계 박제다.** 가드 임계 수치는 여기서 정하지 않는다 — dev 가 measurement-first 로 baseline 을 얻어 §A10.11 의 **도출 규칙**으로 채운다 (§A8.8 _"설계 스케치의 예측값을 옮겨 적지 않았다"_). 「실측」 라벨은 실행 출력에만 붙였고, 실행되지 않은 것은 §A10.15 에 모았다.

### A10.1 게이트 판정 — `(가)`, 채택안 ALPHABLEND

| 게이트 조건 (계약 재조정 1) | 판정 | 근거 (실측, dev Phase 0) |
| --- | --- | --- |
| 조건 1 — ALPHATEST 성립 | ❌ | 실 Chrome GUI 육안 — 하드 엣지 블롭, 계조 `0` |
| 조건 2 (a) 투명 큐 증분 `+1` | ✅ | `_transparentSubMeshes` `0 → 1` (`["cloud-shell-proto"]`) — metal · swiftshader · 독립 2세션 |
| 조건 2 (b) 렌더 상태 비-오염 | 재정의 | `consoleErrors` 전 셀 `0`. `verify:1202` 는 `G6` FAIL 이나 **커버리지 축** (ALPHATEST 도 FAIL, `cover 0.70` 에서 둘 다 PASS) → 계약 재조정 2 로 `G6` 재정의 (§A10.10) |
| 조건 2 (c) 달 오클루전 | ✅ | transit `jd 2451638.75` 침식 원판 내 구름 기여 `0` · occultation `jd 2451651.55` 지구 disk 내 달 누출 `0` |

- **dither (제3 후보) 기각** — 순서 독립·결정성은 통과했으나 스티플이 육안 식별되고 ALPHATEST 대비 품질 이득이 없다 (disk 변화 `8205` vs `8148` px).
- **`body-mesh-factory.ts:220` 「ALPHABLEND 정렬 부하」 = `설계 추정`** — 원출처 [`20260502-391`](20260502-391-phase2-billboard.md) §암묵 전제 의 「발생 가능」, forensic SSoT 에 `frame`/`fps`/`sort` 토큰 `0`, 구현 PR #394 에 A/B 대조군 없음. 그리고 `?focus=earth` 정착 프레임의 런타임 투명 큐는 **`0`** 이다 (ring 10 mesh 전부 frustum 밖) — 구름은 `n → n+1` 이 아니라 `0 → 1`.
- **`renderingGroupId` 「선례」 무효** — `starfield.ts:315` 의 `= 0` 은 Babylon 기본값 (`abstractMesh.pure.js:200`) 재기술이고 저장소 비-0 사용 `0` 건. 그룹 분리는 정렬을 **제거하지 않고 분할**한다.
- 프레임 시간 (swiftshader, 240 표본 × 독립 2세션): 구름 유무 차 `≈1.7~1.9 ms`, ALPHABLEND − ALPHATEST 중앙값 차 `0.3` / `0.1 ms` 가 각 조건 IQR `0.8~1.1 ms` 보다 작다 — **알파 모드의 영향은 분리되지 않는다**.

### A10.2 §A8.1 저울 재평가 — 축 2 약화 · 축 5 생존 · rim 유지

- **축 2** ((A) 우위 — _"본 저장소는 body 표면 알파 블렌드를 이미 비용 사유로 기각했다"_) — 인용 원천이 `설계 추정`으로 판정됐으므로 **크기 주장은 무너졌다**. 구조 주장 (ALPHATEST 는 정렬 리스트 밖) 은 유효하다.
- **축 5** (구름 인프라 공유) — 구름 shell 이 실제로 생기므로 값은 `0` 이 아니다. ⚠️ 「`(가)` 로 닫혔으니 축 5 는 여전히 `0`」 은 **순환**이며 쓰지 않는다 (계약 위험 7).
- **결론** — 구름은 **(B) 형 레이어 (별도 shell mesh)** 로 도입한다. **rim 은 (A) 공유 셰이더에 유지한다** (이관하지 않는다). 이관 이득을 비용 (게이트 6종 재baseline · 「측정 불가」 전제 4종 · 변이 8 → 9종 · `RIM_NDL_LO`) 과 **같은 단위로 서술할 수 없다** (architect Phase 0). 조건부 재개 트리거 (낮면 림 헤드룸이 하한 `0.05` 에 접근) 는 **발화하지 않았다** — 실측 `0.28218 → 0.34620` (하한에서 멀어짐 — 구름이 grazing 각에서 림을 어둡게 한다).
- §A8.8 `M-5` ((B) 렌더 순서) 는 rim 을 옮기지 않으므로 **여전히 「해당 없음」** 이다. 구름 자신의 렌더 순서는 §A10.6 이 따로 결정하고 변이 `MC-4` 로 실증한다.

### A10.3 결정 1 — 구조: 구름 = earth **host mesh 의 자식** shell (별도 anchor 기각)

- 구름 mesh 는 earth high mesh (host) 의 **자식**이다. local 위치 `0`, local scaling = 반경비 상수, local 회전 = 상대 자전 (§A10.8) 만.
- **별도 cloud-anchor (ring-anchor 의 거울상) 는 기각한다** — architect Phase 0 골격 4 의 정정. ring-anchor 는 host 의 position·scaling 을 `updateAt` 과 `setTier` **두 곳**에서 복사해야 했고, 한 곳 누락이 실결함이었다 (`solar-system-scene.ts` `setTier` 안 ring-anchor 동기 주석 — #782/#785, 실측 drift 최대 `1733%`). 자식은 position·scaling·host 회전을 **구조적으로 상속**하므로 동기 코드가 `0` 이다. ring 이 anchor 를 쓴 이유는 host 자전을 **격리**하기 위해서였고, 구름은 반대로 host 자전을 **상속한 위에 차등을 더한다** — 목적이 반대이므로 구조도 반대가 맞다.
- 실측: architect probe (§A10.12) 가 이 구조 (host 의 자식, `scale 1.02`) 로 렌더됐고 투명 큐에 1개로 들어갔다.
- **geometry** — host 와 같은 diameter 산식의 별도 sphere (`MeshBuilder.CreateSphere`, segments 는 high variant 와 같은 `32`). 반경비는 **제품 상수**다 (Phase 0 의 `1.02` 는 프로토타입 임의값) — D1 사용자 육안이 정하고, 가드가 정하지 않는다.
- **Visual Fidelity — shell 반경비 자체가 rendering 왜곡이다** (cross-validate 메인 고유 발견 C2, [principles.md §1](../architecture/principles.md)). 메인 재분석 인용: 구름 상층 `~10 km` / 지구 반경 `6378 km` ≈ `1.0016` (architect 미대조), Phase 0 프로토 `1.02` 는 그 약 `12` 배. 적용 트리거는 §1 트리거 1 (가시성 임계 미달) 동형이다 — [도출] 결정적 프레임 disk 반경 `98.3 px` (§A10.12 실측) × `0.0016` ≈ `0.16 px`, 즉 물리 비율이면 shell 이 표면과 서브픽셀 거리라 림 바깥 돌출이 보이지 않는다. **§의무 체크리스트 4항목**:
  1. **데이터 SSoT 보존** — 반경비는 `packages/core/src/scene/` 의 rendering-only 상수다. `solar-system.json` 변경 `0`, 구름 고도 데이터 필드 신설 `0`.
  2. **rendering 시점 분리** — physics 엔진 (Rust/wasm) 은 구름 mesh·상수를 참조하지 않는다 (scene 전용 mesh).
  3. **사용자 D-T2 가이드** — UI overlay (focus · Info 패널) 는 구름 고도를 표기하지 않는다. 표기를 도입한다면 실측 고도로 하고 반경비 파생값을 쓰지 않는다.
  4. **baseline 박제** — D1 승인 반경비에서 결정적 프레임의 림 돌출 px (`disk 반경 × (반경비 − 1)`) 를 본 ADR 에 박제한다 (dev · D1 시점). 참고 [도출]: 프로토 `1.02` 는 `98.3 × 0.02 ≈ 2.0 px`.
     > ⏩ **박제 (2026-09-11, D1 사용자 승인 — #1215 코멘트 `5632521560`)**: 반경비 **`1.01`** (후보 B · `CLOUD_SHELL_RADIUS_RATIO`). 결정적 프레임 (`verify:1202` 레시피 — `?gpu=a&focus=earth&lod=auto&rotate=off&orbits=off` · JD `2451626.0` · `beta = π/2` · 1280×720) 의 host disk 반경 `98.32 px` [실측 — `verify:1202` 인쇄] → disk 지름 `196.64 px`, 구름 shell 반경 `99.30 px`, **림 돌출 `0.98 px`** [도출 `98.32 × 0.01`]. 물리 비율 `≈ 1.0016` 이면 `0.16 px` 라 보이지 않는다 — 과장 배수 약 `6.2` 배 (`0.01 / 0.0016`). 차등 속도는 과장하지 않았다 (D1 — 풍속 `10 m/s` 유지, 배수 없음) 이므로 §A10.8 의 두 번째 체크리스트는 **발동하지 않았다**. 후보 비교 원자료: [`docs/reports/1215-cloud-layer/`](../reports/1215-cloud-layer/) `phase1-d1-*`.
- ⚠️ 차등 속도 과장 (§A10.8) 도 같은 체크리스트 대상이다 — 두 왜곡은 **각각** 박제한다.

### A10.4 결정 2 — 재질: ALPHABLEND `ShaderMaterial` · `backFaceCulling = true` · log-depth · 조명 재사용

- `needAlphaBlending: true` + `alphaMode = 2` (ring 레시피 — `ring-shader.ts` `createRingShaderMaterial`).
- **`backFaceCulling = true`** — ring (`false`) 과 반대. 닫힌 구에서 `false` 면 반대편 구름이 비친다 (Phase 0 확인).
- **log-depth 필수** — `LOG_DEPTH_FRAGMENT_WRITE_GLSL` 재사용 + `logDepthConstant = 2 / log2(maxZ + 1)` 바인딩. [실측] 없으면 disk 변화 `11736 → 159 px` (ALPHABLEND). `log-depth-glsl.test.ts` 의 `SHADERS` 는 **3 → 4**.
- **noise** — 구름 fbm 을 새로 쓰지 않는다. `hash13` / `fbm` 본문은 planet · sun · starfield 셰이더에 **텍스트 동일**하게 이미 3벌 있다 (본 설계 시 `diff` 로 동일 확인). 4번째 사본은 `sun-shader.test.ts` 의 `NOISE_CONTRACT_LINES` 대상에 구름 fragment 를 **추가**해 같은 계약으로 묶는다. 공용 상수 추출은 3 셰이더의 최종 GLSL 을 건드려 픽셀 재실측을 부르므로 **비-범위**.
- **조명** — 구름도 태양 방향에 따라 낮/밤이 갈려야 한다. 광원 입력은 `SurfaceLightingArgs` (`lighting` 상수 + `sunPositionProvider`) 를 **그대로** 받아 onBind 에서 매번 읽는다. 태양 벡터를 캐시한 사본 금지 (#1204 영벡터 클래스), 조명 상수 신설 금지 (`PlanetLightingConstants` 재사용).

### A10.5 결정 3 — `disableDepthWrite = true` (명시). **이 플래그는 블렌드 draw 에서 무효임이 실측됐다**

Phase 0 는 이 축을 「열리지 않았다」로 유보했다. 본 설계에서 **왜 안 열리는지**를 실행으로 닫았다.

- [실측, §A10.12] 구름을 **먼저** 그리게 강제한 프레임 (`alphaIndex 0`) 에서 `disableDepthWrite` `false` / `true` 두 판본이 **바이트 동일**했고, 둘 다 뒤에 그려진 지구가 구름을 **disk 거의 전면 (`28734 / 29144 px`) 에서 덮어썼다**. `false` 에서도 구름이 depth 를 쓰지 않았다는 뜻이다.
- [코드] Babylon 9.19.0 의 `setAlphaMode` 는 `noDepthWriteChange` 가 아니면 `depthMask = (mode === ALPHA_DISABLE)` 로 둔다 — WebGL `Engines/Extensions/engine.alpha.pure.js` · WebGPU `Engines/WebGPU/Extensions/engine.alpha.pure.js` 둘 다. 즉 블렌드 draw 는 **플래그와 무관하게 depth 를 쓰지 않는다** (`forceDepthWrite` 가 유일한 예외).
- ⇒ **`disableDepthWrite = true` 를 명시한다.** 거동은 같지만 코드가 엔진의 실제 거동을 말하게 한다 (주석 계약 vs 구현 drift 클래스 차단). **`forceDepthWrite` 사용 금지** — 켜면 결정 4 의 순서 문제가 depth 차폐로 바뀌어 지구가 구름 아래에서 사라진다.
- ⚠️ WebGPU 경로는 **코드 판독만** 했다 (§A10.15).

### A10.6 결정 4 — 그리기 순서: **구름은 자기 host 계열 mesh 보다 항상 뒤에 그린다** (신규 실측 결함)

**결함 [실측, §A10.12]** — LOD cross-fade 창에서 구름이 **disk 전면에서 사라진다.**

1. fade 중 variant 는 `material.alpha < 1` 이 되고 (`setVariantAlpha`), Babylon `ShaderMaterial.needAlphaBlending()` 은 `alpha < 1.0 || options.needAlphaBlending` 이라 절차 셰이더 variant 가 **투명 큐로 들어간다** (절차 셰이더는 `gl_FragColor.a = 1.0` 이라 색은 불투명 그대로 — 실측으로 확인).
2. 투명 큐는 bounding sphere **중심**까지의 거리로 정렬하는데, 구름과 host 계열은 **중심이 같다** — 실측 거리가 전부 `36.826845601460036` 으로 **완전 동률**이다. `backToFrontSortCompare` 는 동률에 `0` 을 돌려주므로 순서는 **삽입 순서**가 정한다.
3. mid variant 는 **lazy 생성**이라 구름보다 나중에 `scene.meshes` 에 들어간다 (실측 index 구름 `88` < mid `90`). fade (to = mid) 상태에서 큐 순서가 `[cloud, earth-lod-mid]` 이고, 뒤에 그려진 mid 가 구름을 덮어 **프레임이 구름 없음과 바이트 동일**했다 (`changed 0 / 29144`).

**결정 (cross-validate 2026-09-11 개정 — 메인 C1 · U3 반영)** — 렌더링 그룹 0 의 투명 정렬 함수를 **정렬 키 치환**으로 교체한다. 모든 투명 submesh 의 정렬 키는 사전식 3-튜플 `(alphaIndex, distance, rank)` 이다:

- **host 계열** — earth host · mid variant · low billboard · 구름 — 은 `alphaIndex` 와 `distance` 를 **host 의 값으로 치환**한다. `rank` 는 구름 `1`, 나머지 `0`.
- **계열 밖 mesh** 는 자기 `(alphaIndex, distance)` 와 `rank 0` 이다 — Babylon `defaultTransparentSortCompare` 와 **같은 결과**를 낸다.
- **비교 순서**: `alphaIndex` 오름차순 → `distance` 내림차순 (back-to-front) → `rank` 오름차순 → 끝까지 같으면 `0` (안정 정렬이 삽입 순서를 보존).
- **계열 판정은 mesh 식별자 집합 조회**다 — 이름 문자열 비교 금지. 구름·host 는 생성 시, lazy 생성되는 mid·low 는 `getVariantMesh` 의 생성 지점에서 집합에 등록한다. 조회는 `O(1)`.
- **host 의 `distance`** 는 Babylon 이 쓰는 식과 같다 — `Vector3.Distance(boundingSphere.centerWorld, cameraPosition)` (`renderingGroup.js` `_RenderSorted`). host 가 숨겨져 큐에 없을 때도 host 의 bounding 정보에서 직접 계산한다 (host 는 `setEnabled(true)` 유지라 world matrix 가 갱신된다 — 구현 시 확인).
- 설치: `scene.setRenderingOrder(0, null, null, compareFn)`. [코드] `null` 은 `RenderingGroup` 생성자 기본값과 같다 (opaque · alphaTest → `PainterSortCompare`) — 불투명·alphaTest 경로 불변. 구름이 비활성이면 **설치하지 않는다** (구조적 no-op).

**왜 이 형태인가** — 초판의 「거리를 보지 않는 쌍 규칙」 은 `d_A < d_C < d_B` 인 제3 mesh `C` 가 있으면 비교가 **순환**할 수 있었다 (A·B 는 중심이 같아 그 구간 폭이 부동소수 잡음 수준이라 실무상 거의 불가능하나, 형태로 제거할 수 있다 — cross-validate Q1 / 메인 C1). 사전식 키는 **엄격 약순서가 구조적으로 성립**하고, 계열이 한 블록으로 모이며 구름이 블록 끝에 온다. 계열 내부의 host · mid · low 순서는 `rank` 가 같아 **현행 삽입 순서 그대로**다 — 기존 fade 창 픽셀을 바꾸지 않고 구름만 블록 끝에 얹는다.

**명세 공백 해소 (cross-validate U3)**:

- **(a) `alphaIndex` 와의 선후** — 치환이 **먼저**다. 계열 전원이 host 의 `alphaIndex` 를 첫 키로 쓰므로 구름 자신의 `alphaIndex` 는 순서에 쓰이지 않는다. 구름에 `alphaIndex` 를 따로 주는 코드는 금지한다 (효과가 없고 오해만 만든다).
- **(b) low billboard 포함** — 포함한다. `setVariantAlpha` 는 level 과 무관하게 적용되고 (메인 독립 확인), billboard 는 `StandardMaterial` 이라 alpha 가 실제로 블렌드되며 fade 중 투명 큐에 들어간다. host 자식이고 `position (0, 0, 0)` 이라 중심이 같다 (`body-mesh-factory.ts` `createBodyBillboard` — 구조상 동일, 거리 값은 미실측).

**단위 테스트** — 정렬 함수에 대해 (1) 계열 밖 쌍은 `defaultTransparentSortCompare` 와 부호가 같다 (2) 구름은 같은 계열의 host · mid · low 보다 항상 뒤 (거리 잡음을 넣어도) (3) 반사성·반대칭·추이성 — 무작위 submesh 스텁 3-조합 전수로 엄격 약순서를 확인한다. C5 의 fade 재현은 `material.alpha` 기전에 **의도적으로 결합**돼 있다 — 결정 4 가 그 기전 때문에 존재하므로 기전이 바뀌면 결정 4 자체가 재검토 대상이다 (코드 주석에 기록).

**기각**:

- ❌ **host 계열을 불투명 큐에 머물게 하기** (`transparencyMode = MATERIAL_OPAQUE` — `Material.needAlphaBlendingForMesh` 가 `_hasTransparencyMode` 를 먼저 보므로 `alpha < 1` 이어도 불투명 큐. cross-validate U1). 원인 (투명 큐 진입) 을 고치는 방향이라 **실측으로 비교했다** [§A10.12-U1]:
  - **(i) fade 창 픽셀이 바뀌고 새 아티팩트가 생긴다.** 현행 fade 창은 disk 전면이 mid 정착 프레임과 같다 (`onlyM 28085` · `neither 0` · 행 방향 H/M 전환 `0`). 불투명 강제는 high · mid 두 구가 depth 로 경쟁해 대부분 high (`onlyH 27723`) 이면서 **어느 variant 정착 프레임에도 없는 픽셀 `139`** 와 mid 조각 `223`, 행 방향 전환 `469` 회가 생긴다 — 테셀레이션이 다른 두 구의 depth 교차 패턴이다. 정지 프레임에서는 독립 2회 로드 결정적 (`0 px`) 이나, 줌이 LOD 를 넘기는 **카메라 이동 중** 거동은 미실측이다.
  - **(ii) 범위** — 절차 셰이더 전 body 에 걸면 mars fade 창도 바뀐다 (`onlyH 13622` · `onlyM 27` · `neither 3` · 전환 `45`). 계약 D6 (비-earth 무회귀) 과 충돌하므로 가능한 범위는 earth 전용뿐이다.
  - **(iii) earth 전용으로 채택해도 결정 4 가 없어지지 않는다** — low billboard 는 `StandardMaterial` 이라 투명 큐에 남고 구름과 중심이 같다. 삽입 순서 의존이 billboard 쪽에 남는다. 그리고 fade 창의 알파 무반응은 **범위 밖 기존 거동**이라 (메인 처분: PR 코멘트 기록), 그 픽셀을 바꾸는 것은 범위 이탈이다.
  - 구름 존재 자체는 불투명 강제에서도 복원됐다 (구름 유/무 full frame `31643 px` vs 양성 대조 `31622`) — **기각 사유는 구름이 아니라 지구 표면 쪽에 있다.**
- ❌ `renderingGroupId = 1` — 구름을 그룹 0 의 **모든** 투명 mesh 뒤로 보낸다. 지구 앞을 지나는 달의 LOD variant 가 fade 중 (투명 큐) 이면 구름이 그 위에 그려진다 → 게이트 (c) 의 기전 위반 **(기전 추론, 미실측)**. 저장소 첫 그룹 분리이기도 하다.
- ❌ `alphaIndex` — 기본값이 `Number.MAX_VALUE` (실측 `1.7976931348623157e+308`) 라 구름 쪽을 **올려서** 뒤로 보낼 수 없다. host 계열을 내리면 전역 순서가 바뀐다. cross-validate 대안 B 의 「host `100` / 구름 `200` 계층화」 도 같은 사유다 — 지구가 **거리와 무관하게** 다른 모든 투명 mesh (`MAX_VALUE`) 보다 먼저 그려져, 지구 **뒤**에 있는 달의 fade variant 가 지구 위에 그려진다 (게이트 (c) 기전).
- ❌ 구름을 mid 생성 뒤에 만들기 — 삽입 순서 의존 그 자체이며, 결정 4 가 없애려는 것이다.
- ❌ fade 중 구름 숨김 — 결함과 같은 깜빡임을 결정적으로 만들 뿐이다.

### A10.7 결정 5 — LOD: 구름 가시성은 host 계열 **high / mid variant 의 가시성에서 파생**한다 (§A8.11 조건 6)

- [실측, §A10.12] 구름을 host 자식으로 두고 아무 처리도 하지 않으면 **low 에서도 그대로 그려진다** — `setLodOverride('low')` 에서 투명 큐에 구름이 남고 disk 전 픽셀 (`29144 / 29144`) 이 바뀌었다 (평균 휘도 `0.03589 → 0.51836`, 작은 billboard 둘레의 흰 구). 원인: variant 숨김은 `isVisible` 로 하고 (`isVisible` 은 자식에게 상속되지 않는다), host 는 자식에게 transform 을 공급하려고 `setEnabled(true)` 를 **유지해야** 한다 (`hideVariantEntirely` 주석 — 리뷰 #321 Blocking 1).
- **결정**: 매 LOD pass 에서 `cloud.isVisible = (host.isVisible || midVariant?.isVisible === true)`. 즉 **구름은 rim 을 싣고 있는 variant 가 보이는 동안만 보인다** — rim 의 low 소멸 (§결정 3 상속) 과 **같은 시점**에 사라진다.
  - high ↔ mid fade: 양끝 모두 구름이 있으므로 계속 보인다 (순서는 결정 4 가 지킨다).
  - mid ↔ low fade: mid variant 가 `isVisible` 인 동안 (fade 전 구간) 보이고, fade 종료의 `hideVariantEntirely` 와 **같은 프레임**에 사라진다. 절차 셰이더는 `material.alpha` 를 출력에 쓰지 않으므로 rim 도 이 시점에 사라진다 — 구름에 별도 알파 fade 를 붙이지 않는다 (새 타이밍 상수 `0`). 이 창에서 fade 중인 low billboard 는 host 계열이라 결정 4 에 따라 구름보다 **먼저** 그려진다 (구름이 billboard 위). ⚠️ 이 창의 구름·billboard 조합에는 게이트가 없다 — D1 GUI 육안이 대신한다.
  - cross-validate Q2 (「mid ↔ low 하드 팝핑은 새 결함」) 는 기각했다 — 팝은 기존 제품 거동이고 (절차 셰이더는 alpha 를 출력에 쓰지 않는다), 구름에만 알파 fade 를 붙이면 **구름만 흐려지고 표면은 팝**하는 새 비대칭이 생긴다 (§A10.16).
  - tier-c (`forceOverride: 'low'`): 자동 소멸.
- ⚠️ **위상** — 이 대입은 `runLodPass` 안 (프레임 위상) 에 둔다. `updateAt` (시간 위상) 에 두면 일시정지 중 LOD 가 바뀌어도 구름 가시성이 얼어붙는다 — [선행 ADR 20260907-1205](20260907-1205-frame-phase-vs-time-phase.md) 가 닫은 클래스의 재생산이다. 새 멤버 추가가 아니라 `runLodPass` 의 기존 책임 (variant 가시성) 에 속한다.

### A10.8 결정 6 · 7 — 차등 자전 (jd 순수 함수) + `?rotate=off` 상속 (§A3.7 조건 3)

- **형태** — 구름 local 회전 = local Y (자전축) 주위 `Δθ(jd) = ((jd − rotationEpoch) × CLOUD_DRIFT_OMEGA) mod 2π`. host 가 `tilt ∘ spin(θs)` 이므로 world 는 `tilt ∘ spin(θs + Δθ)` — 구름의 유효 각속도는 `ω_earth + CLOUD_DRIFT_OMEGA`. `self-rotation.ts:80` 과 **같은 식**이며 `(jd − epoch)` 뺄셈을 float64 로 먼저 한다.
- **매 프레임 누적 금지** (§A2.3 결정 5 — frame-rate 의존 / float drift / timeScale 불연속).
- **식 SSoT** — `((jd − epoch) × ω) % 2π` 를 `self-rotation.ts` 의 순수 함수 하나로 추출해 `computeSpinQuaternion` 과 구름이 **함께 호출**한다. 같은 식의 사본 2벌은 숨은 상수 drift 클래스 (volt #69) 다. 추출은 값 불변 이동이며, 기존 `self-rotation.test.ts` 가 무수정 통과하는 것이 증거다.
- **위치·위상** — host 자전과 **같은 루프** (`updateAt` 의 `rotationStates` 루프, 시간 위상), 같은 `rotationEpoch`.
- **`?rotate=off` (결정 7)** — 상대 자전 계산을 **`rotationStates.has(host.id)` 와 같은 조건**으로 건다. `rotate=off` 면 `rotationStates` 가 비어 host 회전도 구름 상대 회전도 설정되지 않는다 → 구름 **identity** (구조적 상속). 기존 결정적 가드 3종 (`783` / `1119` / `1202`) 의 `?rotate=off` 전제가 보존된다.
- **`CLOUD_DRIFT_OMEGA` 상수 근거** — `= CLOUD_ZONAL_WIND_MS × 86400 / body.radius` [rad/day]. `body.radius` 는 데이터 SSoT (`solar-system.json`), 부호는 **양 (순행)**. `CLOUD_ZONAL_WIND_MS` 는 **출처 인용 값**이며 코드 주석에 출처를 박는다 — architect 는 값을 대조하지 않았다 (§A10.15). 가드 통과를 위해 고르지 않는다.
  - 기본 속도는 `86400` (1 일/초 — `apps/web/src/core/url-sync.tsx` 의 기본값 판정) 이라 실시간 1초당 상대각 = `CLOUD_DRIFT_OMEGA` rad 이다. 그 속도에서 차등이 **인지 불가**라고 D1 사용자가 판정하면, principles.md §1 Visual Fidelity 의 rendering-only 배수로 과장할 수 있다 — **§의무 체크리스트 4항목을 본 ADR 에 박제한 뒤에만.**
  - 단위 테스트 필수: `CLOUD_DRIFT_OMEGA > 0` (`0` 이면 「다른 속도」 계약이 공허하게 참이 된다).

### A10.9 결정 8 — 활성 조건: `?clouds=off` 옵트아웃 + `surfaceDetail` 종속

- `apps/web/src/core/parse-cloud-mode.ts` (`parseCloudsVisible`) — `parse-surface-mode.ts` 동형 (기본 ON · `off` 옵트아웃 · 대소문자 무시 · 미지 값 → ON + `console.warn`) + 단위 테스트. URL 초기값만 (런타임 토글 UI 비-범위).
- core 옵션 `clouds?: boolean` — core 기본 **false** (`surfaceDetail` · `starfield` · `selfRotation` 동형 레이어 분리). **유효 조건 = `clouds && surfaceDetail`** — 계약 D6 이 `?surface=off` 픽셀 diff `0` 을 요구하므로 구름도 함께 꺼져야 한다.
- 비활성이면 구름 mesh **미생성** + 정렬 함수 **미설치** — develop tip 과 **같은 코드 경로**. 이 동일성이 §A10.10 의 전제이며, D6 이 직접 잰다.

### A10.10 결정 9 — `G6` 재정의: **(1) 구름 OFF 프레임에서 잰다** (계약 재조정 2)

**선택 = (1).** `verify:1202` 가 `?clouds=off` 로 **두 번째 페이지**를 열어 rim ON/OFF 쌍을 한 벌 더 찍고, **`G6` 만** 그 쌍에서 잰다. `G1`~`G4` · `G7` 은 기존 페이지 (구름 기본 ON) 에서 그대로 잰다 — 사용자 합의 범위는 `G6` 하나다.

**(1) 을 고른 근거 (실행으로 확인된 사실만)**:

- `G6` 의 baseline `0.06086` (`N = 97`) · 임계 `0.02` (= baseline 의 1/3) · 판별 변이 `M-7` 은 **전부 구름 없는 프레임에서** 확립됐다 (§A8.8). `?clouds=off` 가 develop tip 과 같은 코드 경로 (결정 8) 이면 그 프레임이 **그대로** 재현되고 baseline · 임계 · `M-7` 이 옮겨 온다 — 새 임계 `0`.
- **(2) 대역 축소는 prototype `cover` 에서 표본 하한을 넘지 못한다** — [실측 2값에서의 도출, 가정 2개] 구름 존재 시 박명 대역은 `N = 97` 그대로인데 평균 기여가 `0.06086 → 0.00382` (`6.3%`) 로 떨어졌다. rim 은 표면 셰이더 안의 **가산**이고 구름은 그 위에 블렌드되므로, 픽셀 기여 `lum(on) − lum(off)` 는 `(1 − α) × (rim 증분) ≥ 0` 이다 (가정 1 — clamp 가 단조라는 전제 포함). 구름 없는 픽셀이 baseline 수준의 기여를 유지한다면 (가정 2) 그런 픽셀은 `97` 의 약 `6%` — 한 자릿수로, `MIN_TWILIGHT_SAMPLES = 30` 에 한참 못 미친다 → 상시 「측정 불가」. ⚠️ 구름 없는 박명 픽셀을 **직접 센 값은 없다** (§A10.15).
- (2) 는 또 **측정 집합이 제품 파라미터 (`cover`) 로 정의된다** — `cover` 를 바꾸면 재는 픽셀이 바뀐다. #1197 `M-i` (술어 도달 전 집합 필터가 결함을 흡수) 클래스이고, 「구름 없음」 판정 임계가 새로 필요하다 (#1214 판정 순서 4항 — 교정이 새 표면).

**토글 수단 = URL flag `?clouds=off` (런타임 `setEnabled(false)` 기각)** — URL flag 경로는 mesh 미생성 + 정렬 함수 미설치로 develop tip 과의 동일성이 **구조적**이고, D6 이 따로 잰다. 런타임 비활성은 mesh 와 정렬 함수가 남아 동일성을 **별도로 증명**해야 한다. 비용은 페이지 부트스트랩 1회 추가.

**구현 계약**:

- `INJECT` 변이는 **두 페이지 모두**에 주입한다 — 한쪽만 주입하면 `M-7` 이 `G6` 에 도달하지 못한다 (재정의가 판별력을 조용히 지우는 경로).
- 「측정 불가」 4전제는 **두 쌍 각각**에서 평가한다 (`G6` 의 유효성은 자기 프레임의 표본 · 위상각 · 휘도에 달렸다). 추가 전제: `?clouds=off` 페이지에 구름 mesh 가 **없다** (`getMeshByName` → `null`). 위배 시 `exit 2`.
- `G7` 은 두 페이지 콘솔 에러의 합이다.
- 구름 ON 페이지의 박명 호 값은 **진단으로 인쇄**한다 (커버리지 축 관측을 지우지 않는다).
- **임계 `0.02` · 대역 (`-0.15 < ndl < 0`) · `MIN_TWILIGHT_SAMPLES` 무변경.** 재는 **프레임**을 바꿀 뿐 임계를 낮추지 않는다. `cover` 를 가드 통과 값으로 고르는 것은 금지 (C1 클래스).
- **3위치 박제** (§스프린트 계약 7항): ① 코드 주석 — `G6_MIN_TWILIGHT_RIM` 정의부와 두 번째 페이지 부트스트랩에 「왜 구름 OFF 프레임인가 + `cover` 를 고르지 않은 이유」 ② PR 본문 — 계약 재조정 2 코멘트 링크 ③ CHANGELOG Notes — `G6` 변경을 「가드 약화」로 오인하지 않도록.

### A10.11 결정 10 — 신규 가드 `verify:1215-cloud-layer` (도출 규칙만 — 수치는 dev)

[#1214](https://github.com/coseo12/astro-simulator/issues/1214) fail-open 시그니처 5종을 전부 적용한다. 헬퍼는 새로 만들지 않는다 — `launchBrowser` / `bootstrapScene` / `collectConsoleErrors` / `waitForLodSettle` / `hasSimErrors` / `withBrowser` (`scripts/browser-verify-utils.mjs`).

**프레임** — `verify:1202` 와 같은 결정적 조건 (`?gpu=a&focus=earth&lod=auto&rotate=off&orbits=off` · JD `2451626.0` · pause · `beta = π/2` · `waitForLodSettle`). ON = 기본, OFF = `&clouds=off`. 픽셀 영역은 `verify:1202` 의 ray-sphere 역투영, 대역은 **낮면 내부** (`ndv ≥ INNER_NDV_MIN (0.6)` ∧ `ndl ≥ DAY_NDL_MIN (0.15)` — 1202 정의 재사용, 새 대역 상수 `0`). 밤면은 구름도 어두워 「변화 없음」과 섞이므로 제외한다.

> ⏩ **결과 (2026-09-11, #1215 Phase 1b — dev 실측)**: 위 제외 근거 문장은 **반증됐다** — D1 캡처에서 밤면 구름이 ambient 조명으로 밝은 회색으로 보이고 사용자가 그 밝기를 유지로 결정했다 (#1215 코멘트 `5632521560`). 그래서 대역을 미리 정하지 않고 D1 승인 파라미터의 baseline 으로 다시 판단했고 **낮면 내부를 유지**한다 [실측, **로컬** swiftshader 5회 산포 `0` — CI 렌더러와는 소수 4~5 자리 차이, 아래 반려 라운드 부기]: 낮면 내부 `N 7225` · C1 량 `0.034201` · OFF 채널 `255` 포화 `3000` 제외 후 C2 표본 `4225` · 맑은 하늘 비율 `0.55598` / 밤면 내부 `N 7225` · C1 량 `0.02294` · 포화 `0` · 비율 `0.51599`. 포화 제외 후에도 C2 표본이 하한 위이고 C1 량은 낮면이 더 크다 — 대역을 옮겨 얻는 판별력이 없다. 도출 임계: `T_DELTA 0.0114` (`0.034201 ÷ 3`) · `T_CLEAR 0.1853` (`0.55598 ÷ 3`) · `MIN_EXPECTED 2408` (`⌊7225 ÷ 3⌋`). 원문은 소급 수정하지 않는다 (근거 문장만 교체 기록).

> ⏩ **결과 (2026-09-11, #1215 PR #1217 반려 라운드 — reviewer B1 · cross-validate X1~X4)**: 위 「측정 불가」 전제 2 · 3 이 **주 쌍에만** 걸려 있어 `changed == 0` 을 보는 C6 · C7a · C8b 가 대상이 비어도 통과했다 (reviewer 변이 R2 — rotate ON 에서 지구 scaling `0` — 가 exit `0`, C7 쌍 disk `n = 0`). 새 상수 없이 전제 적용 범위를 넓혔다 [실측 — 원본 실행 값]:
>
> | 쌍 | 쓰는 게이트 | 전제 2 (낮면 내부 N ≥ `2408`) | 전제 3 (OFF 낮면 휘도 ≥ `0.15`) | 전제 7 (C2 표본) |
> | --- | --- | --- | --- | --- |
> | main | C1 · C2 · C6 | ✅ `7225` | ✅ `0.76919` | ✅ `4225` |
> | mid · fade | C5a · C5b | ✅ `7225` | ✅ `0.88277` | ❌ — C2 를 안 재고 `1109` 라 걸면 상시 측정 불가 |
> | c7Load | C7a | ✅ `6407` | ✅ `0.90962` | ❌ — `350` |
> | c8Load | C8b | ✅ `7225` | ✅ `0.80339` | ❌ |
> | low | C6 | ✅ `7225` | ❌ — 대역 OFF 휘도 `0.03559` = 씬 배경색 `(8, 9, 13)` 의 휘도 `0.03559` (대역이 배경이다) | ❌ |
>
> ⚠️ **한계 (reviewer B2)** — C6 의 판정 근거는 `isVisible === false` 구조 읽기이고, 픽셀 항 (`changed == 0`) 은 배경 위에 구름이 그려지는 경우 (MC-5 `14211 px`) 만 잡는다. low 프레임에 지구가 실제로 그려졌는지는 **보증하지 않는다** — 전제 2 는 ray-sphere 기하 계수이고 C1 은 high 프레임 값이다 (reviewer 주입: low 정착 뒤 두 페이지의 지구 계열 mesh 를 `layerMask = 0` 으로 빼도 exit `0`).
>
> 추가: **전제 8** — fade 정지 재현의 투명 큐에 `earth-lod-mid` 가 있어야 한다 (**하네스 설정만** 묻는다 — 구름이 투명 큐에 있는가는 제품 속성이라 C3 · C5b 가 FAIL 로 잰다. 메인 결정, X2). **전제 6 확장** — 비유한 · 퇴화 기하 (반경 ≤ 0) 와 쌍별 페이지 기하 불일치 (X3 — `≥` 술어에서는 통과 방향) 를 측정 오류로. **C5b** 에 `∧ C5a PASS` 결합 (reviewer A1). baseline 산포 `0` 은 **로컬** swiftshader 5회에 한한다 — CI 렌더러 (run `34591856729`, `5f72be7`) 와는 소수 4~5 자리 차이 (C1 `0.034201` vs `0.034194`, 맑은 하늘 비율 `0.55598` vs `0.55624`), 임계와는 멀어 무변경. 판별 실증: 반려 대응 변이 6건이 전건 `exit 2` — rotate ON 지구 NaN quaternion (전제 6 기하 무효) · 지구 scaling `0` (전제 6 — 기하 무효 또는 쌍 기하 불일치. 쌍 기하 대조 → 반경 검사 → 전제 2 · 3 세 겹이 각각 독립으로 막는다 — 앞 두 겹을 모두 제거해도 전제 2 · 3 이 `exit 2`, reviewer 실행) · 카메라 이탈 (전제 2 · 3) · fade 정지 mid alpha 제거 (전제 8) · settle timeout 강제 (전제 1) · `verify:1202` ON 페이지 구름 부재 (ON 전제 5), 원복 전건 PASS · 원본 판정량 무변경. ⚠️ MC-9 (구름 `needAlphaBlending` 거짓) 는 전제 8 첫 판본 (구름 · mid 둘 다 요구) 에서 C3 FAIL 이 가려져 `exit 2` 였다 — 전제가 제품 속성을 섞은 오류라 mid 만 묻도록 좁혔고, 재실행에서 **FAIL** (C2 · C3 · C5a · C5b) 로 돌아왔다. 원자료 `docs/reports/1215-cloud-layer/phase1-1b-mc-mutations.json` `reviewRound`. 원문은 소급 수정하지 않는다.

| # | 술어 | 겨냥 | 위배 시 |
| --- | --- | --- | --- |
| **C1** | 낮면 내부 평균 `abs(lum(ON) − lum(OFF))` ≥ `T_DELTA` | 결함 문장 「구름이 안 보인다」의 **문자 그대로의 부정** (판별력 하한) | FAIL |
| **C2** | 낮면 내부 중 **OFF 픽셀의 어느 채널도 정확히 `255` 가 아닌** 픽셀만 표본으로, **맑은 하늘 비율** (채널 최대차 `== 0` 인 픽셀 비율) ≥ `T_CLEAR` | **과다 상한** — 표면 전부 덮음 / 얇은 베일 전면. C1 은 이 방향에 눈이 멀다 (§A8.8 `M-6` 동형). 포화 제외 이유: OFF 가 이미 `255` 인 채널 (극관 등) 은 흰 구름이 덮어도 diff `0` 이라 「맑음」 으로 오계수된다 (cross-validate U2 — 새 상수 `0`) | FAIL |
| **C3** | 투명 큐: ON 개수 − OFF 개수 `== 1` ∧ ON 이름 목록에 구름 포함 | 게이트 (a) 의 제도화 — **큐를 잰다** (frustum culling 무관) | FAIL |
| **C4** | `!hasSimErrors(consoleErrors)` (두 페이지, `pageerror` 포함) | §A8.8 `G7` 동형 | FAIL |
| **C5** | `setLodOverride('mid')` 정착 쌍의 C1 량 ≥ `T_DELTA` **그리고** 같은 상태에서 mid variant `material.alpha = 0.999` 를 매 프레임 덮어쓴 쌍 (fade 창 정지 재현) 의 C1 량 ≥ mid 정착 쌍 C1 량의 1/3 | 결정 4 (fade 창 소멸). 뒤 항은 **같은 실행의 양성 대조에 대한 비**라 절대 상수가 없다 | FAIL |
| **C6** | `setLodOverride('low')` 에서 `cloud.isVisible === false` ∧ low 쌍의 disk 변화 px `== 0` | 결정 5. 「불변」 술어라 **C1 PASS 를 선행 결합**한다 (구름이 그려지는 실행에서만 의미가 있다) | FAIL |
| **C7** | `rotate` ON 쿼리에서 같은 JD 독립 2회 로드의 disk 변화 px `== 0` ∧ JD `+Δjd` 에서 구름 local 회전각 = `(Δjd × CLOUD_DRIFT_OMEGA) mod 2π` (구조 읽기) | D3 결정성 + 차등의 **실재**. 표면 자전이 픽셀을 바꾸므로 픽셀로는 구름 차등을 분리하지 못한다 — **구조 읽기**가 양성 대조 | FAIL |
| **C8** | `rotate=off` 에서 JD 2점 모두 구름 local 회전 identity ∧ 독립 2회 로드 disk 변화 px `== 0` | D4 | FAIL |

**「측정 불가」 (`exit 2`)** — PASS/FAIL 이 아니다. **fallback 분기 금지**:

1. 어느 페이지든 `waitForLodSettle` 의 `timedOut === true` — ⚠️ `verify:1202` 는 현재 경고 후 진행한다. 신규 가드는 따르지 않고, 1202 쪽은 #1214 재판정 코멘트에 기록한다
2. OFF 낮면 내부 표본 `N < MIN_EXPECTED`
3. OFF 낮면 내부 평균 휘도 `< MIN_DAY_LIT_LUM (0.15)` — §A8.8 전제 4 와 정의·값 동일 (1202 가 SSoT, 주석으로 참조)
4. 위상각 `< MIN_PHASE_ALPHA_DEG (10°)` — 동일
5. `?clouds=off` 페이지에 구름 mesh 존재
6. `measure()` 가 `error` 를 반환 — **판정식은 `error` 를 모든 게이트보다 먼저 본다** (#1214 시그니처 5). 부분 결과로 게이트를 계산하지 않는다
7. **C2 표본 (포화 제외 후) `N < MIN_EXPECTED`** — 같은 `MIN_EXPECTED` 를 재사용한다 (새 상수 `0`). 제외된 픽셀 수는 매 실행 인쇄한다. ⚠️ cross-validate 가 제안한 `0.95` 비율 · LSB 허용오차 `2/255` 는 **발명 임계라 쓰지 않는다**

**임계 도출 규칙** (수치 발명 금지):

- `T_DELTA` = baseline C1 량 ÷ 3 · `T_CLEAR` = baseline 맑은 하늘 비율 ÷ 3 · `MIN_EXPECTED` = ⌊baseline 낮면 내부 `N` ÷ 3⌋ — §A8.8 의 1/3 관례 (`G1`~`G3` · `G6`, 박명 표본 하한 `30 ≈ 97 / 3`).
- baseline 은 **D1 에서 사용자가 승인한 최종 구름 파라미터**로, CI 렌더러 (swiftshader) 에서, 반복 실행하며 산포를 함께 기록한다 (§A8.8 은 5회 동일 = 산포 `0`). 산포가 있으면 평균으로 덮지 말고 보고한다.
- baseline 맑은 하늘 비율이 `0` 이면 C2 를 도출할 수 없다 — 보고한다 (전면 헤이즈 형태는 C2 재설계 대상).
- 각 임계의 코드 주석에 **baseline 값 + 규칙**을 박는다 — 근거 없는 임계는 교정이 새 취약점이다 (#1214 판정 순서 4항).
- `== 0` 술어 (C2 의 맑은 하늘 · C6 · C7 · C8) 는 새 임계가 아니다. 근거: 페이지 로드 간 결정성이 실측됐다 (Phase 0 결정성 대조군 — 실 GPU 전 화면 `0`, swiftshader disk 내부 `0`). GPU 1-LSB 지터가 실측되면 **보고**한다 — 허용오차를 먼저 넣지 않는다 (α = `0` 픽셀의 `ALPHA_COMBINE` 결과는 `dst × 1`).
- C1 은 포화 픽셀을 **제외하지 않는다** — 포화 픽셀은 C1 량을 낮추는 쪽 (FAIL 방향, fail-closed) 이라 공허 통과를 만들지 않는다. baseline 이 그 효과를 포함한다.

**변이 3단 실증** (원본 PASS · 변이 FAIL · 원복 PASS. 소스 변이는 `packages/core` dist 재빌드 후, 변이 상태의 `packages/core` 단위 테스트 통과 수를 함께 기록):

| # | 변이 | 주입 | 기대 FAIL |
| --- | --- | --- | --- |
| MC-1 | **바인딩 삭제** — 구름 외형 uniform (커버 / 불투명도 등) 의 바인딩 블록만 삭제, GLSL 무변경 | 소스 + dist 재빌드 | C1 (단위 테스트는 통과 예상 — §A8.8 `M-2` 동형 사각) |
| MC-2 | 상대 자전 계산을 회전 루프에서 삭제 (순수 함수는 유지) | 소스 + dist 재빌드 | C7 구조 읽기 |
| MC-3 | 상대 자전 게이트 (`rotationStates.has`) 삭제 | 소스 + dist 재빌드 | C8 |
| MC-4 | 정렬 키 치환 함수 설치 삭제 | 소스 + dist 재빌드 | C5 뒤 항 (architect 실측 동형: `changed 0`) |
| MC-12 | 구름 `rank` 차순위 제거 (계열 치환은 유지 — 계열 전원 `rank 0`) | 소스 + dist 재빌드 | C5 뒤 항 — 동률이 삽입 순서로 돌아가 lazy mid 가 구름 뒤. `rank` 가 판별력의 실제 담지자임을 실증 |
| MC-5 | low 가시성 파생 삭제 | 소스 + dist 재빌드 | C6 (architect 실측 동형: `29144 px`) |
| MC-6 | 과다 커버 (전면 덮음) | 런타임 uniform | **C2 만** FAIL, C1 PASS — 단측 사각 실증 |
| MC-7 | 콘솔 에러 1건 | 런타임 | C4 |
| MC-8 | 구름 fragment 의 log-depth 문장 삭제 | 소스 + dist 재빌드 | `log-depth-glsl.test.ts` + C1 |
| MC-9 | `needAlphaBlending` 거짓 | 런타임 | C3 |
| MC-10 | `?clouds=off` 무시 (parse 가 항상 ON) | 소스 (web) | 측정 불가 5 (`exit 2`) + D6 `?clouds=off` diff ≠ 0 |
| MC-11 | `verify:1202` `INJECT=m7` / `m4` 를 재정의 구조에서 | 런타임 | `G6` (m7 은 `G1`~`G4` PASS 유지) |

### A10.12 architect 실측 — 결정 3 · 4 · 5 의 근거

런타임 주입만 했다 (프로덕션 코드 `0` 줄, 임시 스크립트는 실행 후 삭제 — volt #67). headless chromium `--use-angle=swiftshader` · `?gpu=a&focus=earth&lod=auto&rotate=off&orbits=off` · JD `2451626.0` · pause · `beta = π/2` · `waitForLodSettle` (전 시나리오 `9/6/17` · `fading 0` · `timedOut false`) · 1280×720. probe = earth host 의 자식 clone, `scale 1.02`, 균일 알파 `0.5` 흰색, log-depth 기록, `backFaceCulling = true`, `alphaMode = 2`. 지구 disk 표본 `n = 29144`. 콘솔 에러는 전 시나리오 `0`. 원자료 `phase1-architect-depthwrite-lodlow.json` · `phase1-architect-fade-order.json`.

| 비교 | disk 변화 px | 평균 휘도 | 의미 |
| --- | ---: | --- | --- |
| 구름 없음 ↔ 지구만 투명 큐 강제 | `0` | `0.39783` 동일 | 절차 셰이더의 alpha 강제는 **색을 바꾸지 않는다** (큐 배치만) |
| 구름 없음 ↔ 구름 (depth write 기본) | `28734` | `0.39783 → 0.69921` | 양성 대조 |
| 구름 (기본) ↔ 구름 (`disableDepthWrite`) | `0` | — | Phase 0 재현 |
| 구름 ↔ 지구 투명 강제 + 자연 순서 | `0` | — | 삽입 순서 `[earth, cloud]` 면 무결 |
| 구름 ↔ 지구 투명 강제 + **구름 먼저** (`alphaIndex 0`), depth write 기본 | `28734` | `0.69921 → 0.39783` | 구름 **소멸** |
| 위와 같음, `disableDepthWrite = true` | `28734` | `0.69921 → 0.39783` | 플래그 무관 — **결정 3** |
| 구름 없음 ↔ 구름 먼저 (depth write 기본) | `0` | — | 소멸 프레임 = 구름 없음과 **바이트 동일** |
| mid 정착 구름 없음 ↔ mid 정착 구름 | `28707` | `0.44719 → 0.72377` | mid 에서 구름 존재 (양성 대조) |
| mid 정착 구름 없음 ↔ **mid fade 정지 재현 + 구름** (실경로: 구름 idx `88`, mid idx `90`) | **`0`** | — | **실경로 소멸 — 결정 4** |
| low 구름 없음 ↔ low 구름 (처리 없음) | `29144` | `0.03589 → 0.51836` | low 에서도 그려짐 — **결정 5** |

투명 큐 거리는 전 시나리오에서 구름 · `earth` · `earth-lod-mid` 모두 `36.826845601460036` (완전 동률), `alphaIndex` 기본값은 `1.7976931348623157e+308`.

#### A10.12-U1 cross-validate U1 대안 (host 계열 불투명 강제) 실측 비교

같은 측정 조건. fade 창 정지 재현 = `setLodOverride('mid')` 정착 후 host · mid 를 매 프레임 `isVisible = true` + `material.alpha = 0.999` 로 덮어씀 (`setVariantAlpha` 와 같은 속성). 불투명 강제 = 두 variant 재질에 `transparencyMode = 0` (`MATERIAL_OPAQUE`) — U1 의 프로덕션 형태와 같은 속성. 분류 기준 H = high 정착 프레임, M = mid 정착 프레임, disk `n = 29144`. 원자료 `phase1-architect-u1-opaque-fade.json` · `phase1-architect-u1-determinism.json`. 콘솔 에러 전 시나리오 `0`.

| body · 시나리오 | 큐 | disk 분류 | 행 방향 H/M 전환 |
| --- | --- | --- | ---: |
| earth — 현행 fade | transparent `[earth, earth-lod-mid]` | M 과 전부 동일 (`onlyM 28085` · `eqBoth 1059` · `neither 0`) — H≠M 픽셀 `28085` | `0` |
| earth — 불투명 강제 fade | opaque `[earth, moon-lod-mid, earth-lod-mid]`, transparent `[]` | `onlyH 27723` · `onlyM 223` · **`neither 139`** · `eqBoth 1059` | `469` |
| mars — 현행 fade | transparent `[mars, mars-lod-mid]` | M 과 전부 동일 (`onlyM 13650` · `neither 0`) | `0` |
| mars — 불투명 강제 fade | opaque 3개, transparent `[]` | `onlyH 13622` · `onlyM 27` · **`neither 3`** | `45` |

| 구름 결합 (earth, full frame 변화 px) | 값 | 의미 |
| --- | ---: | --- |
| mid 정착: 구름 없음 ↔ 구름 | `31622` | 양성 대조 |
| 현행 fade: 구름 없음 ↔ 구름 | `2002` | disk 안 구름 소멸 (disk 밖 halo 만 남음 — 위 표의 disk `0` 과 정합) |
| 불투명 강제 fade: 구름 없음 ↔ 구름 | `31643` | 구름 복원 — 큐 transparent `[cloud-probe]` 1개 |

**결정성 대조** (별도 실행, earth): H × 2 · 현행 fade × 2 · 불투명 강제 fade × 2 의 독립 로드 쌍 — disk 내부 · 림 링 (`R ~ 1.1R`) · 바깥 **전부 `0` px**. ⚠️ 1차 실행에서는 불투명 강제 독립 2회 로드가 full frame `22745 px` 달랐다 (disk 분류는 동일). 대조 실행에서 **재현되지 않았고 원인은 규명하지 않았다** — 원인으로 승격하지 않는다 (§A10.15).

### A10.13 재검토 조건 결과 기록 (계약 D8)

| 조건 | 결과 |
| --- | --- |
| **§A1.8 조건 5** (대기/구름 — 알파 + depth 우선순위, log-depth 핵심 위험 1) | **발동·처리.** 알파 = ALPHABLEND (§A10.1). depth: log-depth 기록 필수 (없으면 `11736 → 159 px`), `disableDepthWrite` 는 블렌드 draw 에서 무효 → `true` 명시 (§A10.5). 우선순위: 신규 결함 (fade 창 동률 정렬) 을 정렬 키 치환으로 해소 (§A10.6 — 불투명 강제 대안은 실측 비교 후 기각) |
| **§A3.7 조건 3** (구름 / 야간 도시 불빛 — 차등 offset) | **구름: 발동·처리** — host 자식의 local 상대 자전, jd 순수 함수, `?rotate=off` 구조적 상속 (§A10.8). **야간 도시 불빛: 미발동** — 계약 비-범위. 인프라 (자식 shell · 정렬 키 치환 · 가시성 파생) 재사용 여부는 그 이슈에서 판정 |
| **§A8.11 조건 1** ((B) 재평가 + rim 이관) | **(B) 재평가: 구름은 (B) 형 별도 shell 로 도입.** rim 이관: **검토 후 유지** — 이득을 비용과 같은 단위로 서술할 수 없고 재개 트리거 (헤드룸 하한 접근) 미발화 (`0.28218 → 0.34620`) (§A10.2). ⚠️ 무처분이 아니다 |
| **§A8.11 조건 6** (LOD Low 전환 거동) | **발동·신규 결정.** 구름은 별도 mesh 라 상속되지 않고 low 에서도 그려짐을 실측 → 가시성을 high/mid variant 가시성에서 파생, rim 과 같은 시점에 소멸 (§A10.7) |
| §A8.11 조건 5 (clamp 포화) — 참고 | **미발동.** 계약 위험 5 의 「구름이 rim 헤드룸을 먹는다」 는 prototype 에서 반대 방향 (`0.28218 → 0.34620`). 최종 파라미터에서 D5 가 다시 인쇄한다 |

### A10.14 재검토 조건 (신규)

1. **최종 구름 파라미터에서 `G1`~`G4` 중 하나가 FAIL** — `G1`~`G4` 는 구름 ON 프레임에서 잰다. FAIL 이면 가드를 고치지 말고 보고한다 — `G6` 과 같은 재정의 여부는 **사용자 명시 합의 대상**이다 (§스프린트 계약 5항).
2. **`verify:783` / `verify:1119` (및 지구 픽셀을 읽는 다른 CI 가드) 가 구름 ON 에서 FAIL** — 둘은 표면 계약 (극관 · biome · 대륙 IoU) 을 재며, 구름의 영향은 **미실측**이다. 처분은 같다: 보고 후 사용자 합의 (`?clouds=off` 프레임 이관이 후보이나 architect 가 정하지 않는다).
3. **WebGPU 실행에서 결정 3 · 4 의 전제가 다름** — 코드 판독만 했다. 실 Chrome GUI (WebGPU) 에서 LOD 경계를 넘나드는 줌 중 구름 깜빡임이 보이면 결정 4 를 재검토한다.
4. **다른 body 가 구름/대기 shell 을 갖게 됨** — 정렬 키 치환은 host 별 계열 집합이라 body 가 늘어도 형태는 불변이나, 정렬 함수가 그룹 0 전역에 걸리므로 설치 조건을 재확인한다.
5. **야간 도시 불빛 착수** — 자식 shell · 정렬 키 치환 · 가시성 파생의 재사용 여부 판정 (§A3.7 조건 3 잔여).
   > ⏩ **결과 (2026-09-13, #1226 — Amendment 11, Accepted)**: **발동·판정** — 자식 shell · 정렬 키 치환 · 가시성 파생 **3건 모두 비재사용** (불빛 = 표면 셰이더 혼입). 단 구름의 불빛 차폐는 정렬 키 치환의 보장에 **의존**한다 — §A11.1 · §A11.2.
6. **`hash13` / `fbm` 사본이 5벌째가 됨** — 공용 GLSL 상수 추출 (log-depth #845 선례) 을 재판단한다.
   > ⏩ **결과 (2026-09-13, #1226 — Amendment 11, Accepted)**: **미발화** — 불빛은 표면 셰이더 혼입 (A) 이라 `hash13` / `fbm` **함수 사본 증가 `0`** (호출 증가는 사본과 별개 — §A11.5). 공용 추출 재판단은 열지 않는다 (§A11.8).
7. **LOD fade 기전이 `material.alpha` 가 아닌 것으로 바뀜** — 결정 4 는 alpha 기반 fade 가 절차 셰이더 variant 를 투명 큐로 보내기 때문에 존재한다. 기전이 바뀌면 결정 4 · C5 를 함께 재검토한다 (불투명 강제 대안 §A10.6 도 그때 다시 비교).

### A10.15 미확인 (실행되지 않은 것 — 근거로 인용 금지)

- WebGPU 경로의 depth mask · 정렬 거동 (코드 판독만)
- `rotate` ON 에서의 페이지 로드 간 결정성 (Phase 0 은 `rotate=off` 만 쟀다)
- `verify:783` · `verify:1119` · `verify:756` · `verify:762` · `verify:773` · `verify:1204` · `verify:1205` 의 구름 ON 결과 (Phase 0 은 `verify:1202` 만 돌렸다)
- 구름 없는 박명 픽셀 수의 직접 계수 (§A10.10 의 (2) 기각은 실측 2값에서의 도출)
- `CLOUD_ZONAL_WIND_MS` 의 출처 값
- 정렬 키 치환 설치 후 fade 창에서 구름이 **복원되는지** (결함은 실측했고 처방은 아직 실행되지 않았다 — C5 가 첫 실행)
- 정렬 함수 교체의 프레임 시간 영향
- low billboard 와 구름의 거리 동률 (구조상 중심 동일 — host 자식 `position (0, 0, 0)` — 거리 값은 미실측)
- mid ↔ low fade 창에서 구름 · billboard 조합의 시각 결과 (게이트 없음 — D1 GUI)
- 불투명 강제 대안의 카메라 이동 중 거동, 그리고 그 1차 실행의 `22745 px` 차이의 원인
- earth 낮면 내부의 채널 `255` 포화 픽셀 수 (C2 제외량 — `verify:1202` 의 포화율 `14.76%` 는 **낮면 림** 대역 값이라 여기에 쓰지 않는다)

### A10.16 교차검증 반영 사항 (agy 2026-09-11 — 개정 반영, **Accepted 전이**)

수행: 메인 (#479) · `agy` · outcome `applied` · `plan_bypass=false` · 로그 `.claude/logs/cross-validate-architecture-20260911-155553.log` · 메인 재분석 #1215 코멘트 `5630728164`. agy 결론은 「Accepted 반대」 였고, 메인이 Babylon 실코드 · 저장소 실물과 대조해 재분석한 결과로 본 개정을 재위임했다.

**전이 판단 (메인, 2026-09-11)** — agy 가 반대 사유로 든 세 요구 (결정 4 대안 전환 · C2 완화 · LOD 팝핑 대책) 는 아래 표대로 **실측 비교 후 원안 형태 수정** (U1·C1) / **새 상수 없는 형태로 수용** (U2) / **기존 거동이라 기각** 으로 전부 처분됐다. 남은 §A10.15 미확인 항목은 **구현 시점에만 잴 수 있는 량** (C5 첫 실행 · 최종 파라미터의 기존 가드 결과 등) 이고, 교차검증이 답할 수 있는 설계 판단이 아니다 — 그 결과가 결정을 바꾸면 **후속 Amendment** 로 기록한다. ⇒ Accepted 로 전이한다.

#### 합의 (설계 유지)

- 결정 1 (host 자식 shell) · 결정 6 (jd 순수 함수 자전) · 결정 8 (`clouds && surfaceDetail`) · #1214 시그니처 5종 적용.
- `hash13` / `fbm` 4벌째 부채 — §A10.14-6 재검토 조건으로 이미 기록.
- 차원 검산 (메인 C3) — `CLOUD_ZONAL_WIND_MS × 86400 / body.radius` 는 `radius` 가 m (`solar-system.json` earth `6378137.0`) 이라 rad/day 로 맞다.

#### 이견 수용 (원안 수정)

| # | 원안 | 수정안 | 수용 근거 |
| --- | --- | --- | --- |
| **U1** | 결정 4 기각 목록에 「불투명 큐 유지」 부재 | 대안을 **실측 비교**하고 기각 사유를 박제 (§A10.6 · §A10.12-U1). 결정 4 는 유지 | 원인 (투명 큐 진입) 을 고치는 방향은 옳았고 비교 없이 둔 것은 누락이었다. 다만 agy 의 「부작용 0」 은 실측에서 반증됐다 — 새 아티팩트 `139 + 223 px`, mars fade 창 변경, billboard 잔여 규칙 필요 |
| **C1** (메인) | 거리를 보지 않는 쌍 규칙 | host 값 치환 사전식 키 `(alphaIndex, distance, rank)` + 구름 `rank 1`, 식별자 집합 조회 | 비추이성 (`d_A < d_C < d_B`) 을 형태로 제거. 계열 내부 순서는 현행 그대로 |
| **U2** | C2 표본 = 낮면 내부 전체 | OFF 채널 하나라도 정확히 `255` 인 픽셀 제외 + 제외 후 `N` 을 「측정 불가」 7 에 결합 | 포화 채널은 흰 구름이 덮어도 diff `0` → 「맑음」 오계수. 새 상수 `0` |
| **U3** | `alphaIndex` 선후 · billboard 포함 미정 | 치환이 `alphaIndex` 보다 먼저 · billboard 포함 | `setVariantAlpha` 가 level 무관 (메인 확인), billboard 는 host 자식 · 원점 |
| **C2** (메인) | Visual Fidelity 체크리스트를 차등 속도에만 적용 | shell 반경비에도 4항목 박제 (§A10.3) | 반경비 자체가 rendering 왜곡 (물리 `≈ 1.0016` 대비 프로토 `1.02`) |

#### Claude 재분석으로 기각한 외부 모델 제안

| agy 주장 | 기각 근거 |
| --- | --- |
| U2 처방의 `0.95` 비율 · LSB 허용오차 `2/255` | 발명 임계. 포화 제외 (새 상수 `0`) 로 대체 |
| 대안 B `alphaIndex` 계층화 (host `100` / 구름 `200`) 가 전역적으로 옳다 | 지구가 거리와 무관하게 먼저 그려져 지구 **뒤**의 달 fade variant 가 지구 위에 그려진다 (게이트 (c) 기전) — 원 기각 사유 유지 |
| Q2 결정 5 의 mid ↔ low 하드 팝핑 = 새 결함 | 기존 제품 거동 (절차 셰이더는 alpha 를 출력에 안 쓴다). 구름만 알파 fade 하면 구름만 흐려지고 표면은 팝하는 새 비대칭 |
| [Critical] LOD fade 알파 무반응 = 버그 방치 | 범위 밖 기존 거동 — 본 이슈가 만든 것이 아니다. PR 코멘트 기록 (§검증 강도 게이트 기본 처분) |
| Q3 `G6` 만 구름 OFF 로 옮긴 혼합 구조 = False Negative | 계약 재조정 2 의 사용자 합의 선택지. 구름 ON 박명 값은 진단 인쇄로 남고, `G1`~`G4` 도피는 §A10.14-1 이 사용자 합의 게이트로 막는다 |
| C2 `== 0` 이 GPU 1-LSB 지터로 상시 FAIL | α = `0` 은 `dst × 1`, 로드 간 결정성은 실측 (swiftshader disk 내부 `0`, 본 개정 대조 실행 `0`). 지터가 실측되면 보고 |
| 음수 JD 에서 `%` 가 음수 → 축 반전 | 음수 각은 유효한 회전이고 `(jd − epoch)` 가 `0` 을 지날 때 각도는 연속이다. 기존 `self-rotation.ts:80` 과 같은 식 |
| 정렬 함수 GC · 프레임 시간 (High) | `?focus=earth` 정착 투명 큐는 `0`~`1` 개 (Phase 0 실측). 식별자 집합 조회로 구현 (반영). 프레임 시간은 §A10.15 미확인 |
| C5 의 fade 기전 화이트박스 결합 | 의도다 — 결정 4 가 그 기전 때문에 존재한다. 코드 주석 기록 + §A10.14-7 |
| 확장성 `O(K²)` | 계열 판정은 집합 조회 `O(1)` |

#### 고유 발견 (후속 분리)

- **LOD fade 창의 알파 무반응** (agy [Critical] 의 실체) — 절차 셰이더 variant 는 fade 창에서 cross-fade 가 아니라 **삽입 순서가 늦은 쪽이 전면 대체**한다 (본 개정 실측: earth · mars 현행 fade 창 = mid 정착 프레임과 disk 전면 동일). 범위 밖 기존 거동이라 이슈화하지 않고 **PR 코멘트에 기록**한다 (메인 처분).
- 불투명 강제 1차 실행의 `22745 px` 차이 — 재현 안 됨, 원인 미규명 (§A10.15).

#### Claude 편향 셀프 체크

- **원인 수정 서사** — 「원인을 고치는 대안이 결과를 고치는 원안보다 낫다」 는 서사에 메인도 architect 도 끌리기 쉽다. 채택 여부를 실측으로 넘겼고, 결과는 원안 쪽이었다 — 단 **원안의 형태는 수정됐다** (C1).
- **순수주의** — 정렬 함수 교체가 전역 표면을 하나 만든다는 초판 △ 는 남는다. 사전식 키로 형태 안전성을 확보했고, 계열 밖 쌍의 결과가 기본 비교와 같다는 것을 단위 테스트로 묶는다.
- **결합 간과** △ — 지구 픽셀 가드 (`783` / `1119` 등) 의 구름 ON 결과는 여전히 미실측이다 (§A10.14-2).
- **낙관적 일정** △ — 변동 없음 (D1 사용자 왕복 · §A10.14-1 · 2 발화 시 정지).

---

## Amendment 11 (2026-09-13) — 지구 야간 도시 불빛: 표면 셰이더 혼입 (A) · 재검토 조건 결과 기록 (#1226)

- **이슈**: [#1226](https://github.com/coseo12/astro-simulator/issues/1226) — 계약 D0 (§A10.14 조건 5 · §A8.11 조건 1 · §A3.3 Tier 표 685행 · §A10.14 조건 6 · Visual Fidelity 판정)
- **상태**: Accepted (cross-validate 2026-09-13 — agy, 반영 내역 §A11.16. U1 · U2 사용자 결정 2026-09-13 반영 §A11.11)
- **선행 결정**: 사용자 Q1~Q5 권고안 전건 채택 — #1226 코멘트 [`5652235616`](https://github.com/coseo12/astro-simulator/issues/1226#issuecomment-5652235616). Q2 는 「최종 판정은 architect D0」 조건부였고, 본 Amendment 가 그 판정이다.
- **원자료**: [`docs/reports/1226-night-lights/`](../reports/1226-night-lights/) — `architect-probe-*.json`. 측정 스크립트는 임시였고 삭제했다 (volt #67). 주입 레시피는 그 폴더 README 에 적었다.
- **결과 기록 대상**: §A3.7 조건 3 · §A8.11 조건 1 · §A10.14 조건 5 · §A10.14 조건 6. 원문은 소급 수정하지 않고 각 조건 아래 ⏩ 포인터만 추가했다. §A3.3 Tier 표 685행에는 dated 부기를 더했다.
- ⚠️ **본 Amendment 는 설계 박제다.** 가드 임계 수치는 정하지 않는다 — §A10.11 과 같이 **도출 규칙**만 두고 수치는 dev 가 D1 승인 파라미터의 baseline 으로 채운다. 「실측」 라벨은 실행 출력에만 붙였고, 「도출」은 실측값에서 산술로 얻은 것, 「구조」는 코드 경로 판독, 「추론」은 실행되지 않은 예측이다. 실행되지 않은 것은 §A11.14 에 모았다.

**측정 조건 (아래 「실측」 공통)**: 로컬 headless chromium `--use-angle=swiftshader` · 1280×720 · `packages/core` 를 `808b574` (develop tip) 에서 빌드 · `next dev`. 결정적 프레임 = `verify:1202` 레시피 (`?gpu=a&focus=earth&lod=auto&rotate=off&orbits=off` · JD 고정 · pause · `beta = π/2` · `waitForLodSettle`, 전 실행 `timedOut false`). **프로덕션 코드 `0` 줄** — 지구 표면 머티리얼 uniform 을 `onBindObservable` 로 덮어쓰는 런타임 주입만 했다 (`verify:1202` `injectFloats` 선례). 콘솔 에러 전 페이지 `0`.

- **게이트 맵** — `sunIntensity 0` · `ambientIntensity 1` · `ambientGround = ambientSky = (1,1,1)` · `baseColor (0,0,0)` · `landColor = biomeTropicalColor = biomeTundraColor = (1,1,1)` · `iceColor (0,0,1)` · `rimStrength 0`. 셰이더 식상 `R = landMask · (1 − iceMask)`, `B − R = iceMask` 가 된다 (8-bit).
- **구름 알파 맵** — 위와 같되 `baseColor` · `iceColor` 도 `(1,1,1)` (표면 전면 `255`) + 구름 머티리얼 `cloudColor (0,0,0)`. `ALPHA_COMBINE` 이므로 `R = 255 · (1 − α)`.

### A11.1 결정 0 (게이트) — Q2 = **(A) 표면 셰이더 혼입 확정**

| # | 축 | (A) 표면 셰이더 혼입 | (B) host 자식 shell | 근거 |
| --- | --- | --- | --- | --- |
| 1 | 신규 mesh · 투명 큐 | `0` · `0` | `+1` · `+1` | [구조] |
| 2 | 구름이 불빛을 가리는 순서 | **구조적** — 불빛은 표면 `col` 의 일부이고 구름은 host 계열 draw 뒤에 블렌드된다 (§A10.6). [실측 — 게이트 맵이 같은 합성 경로를 탄다] JD `2451808.0` 밤면 내부 육지에서 구름 ON/OFF 게이트 가중 감쇠 `0.2619` | `rank` 가 정수 `0`(host 계열) · `1`(구름) 이라 사이 순위 신설 필요 — `verify:1215` `MC-12` 전제 변경 | [파일] `cloud-layer.ts` `HOST_FAMILY_RANK = 0` 주석 (구름 `1`) |
| 3 | LOD low 소멸 | **구조적** — low billboard 는 `StandardMaterial` 이라 표면 셰이더 미진입 (§A10.6 (b)). mid variant 는 같은 절차 셰이더를 쓴다 | 가시성 파생 재사용 필요 — 누락 시 low 에서 그려짐 (§A10.7 실측 `29144 px`) | [파일] `body-mesh-factory.ts` `createBodyMeshMid` |
| 4 | `hash13` / `fbm` **함수 사본** | 증가 `0` | 5벌째 (§A10.14 조건 6 발화) | [grep] FRAGMENT 안 `fbm(` `5` · `hash13(` `9` (정의 포함) |
| 5 | `verify:675-glow-marker` 도달 경로 | `0` | 가시성 파생 누락 시 누수 | [실측] 40 AU · 100 AU 에서 지구 `level low` (`pxDiameter 0.786` · `0.314`, 분포 `0/0/32`) |
| 6 | §A3.3 685행 「별도 mesh/레이어」 | 다름 → 부기 | 일치 | [파일] |
| 7 | 광원 입력 | 기존 `ndl` 재사용 | 광원 uniform 중복 선언·바인딩 (§A8.1 축 6) | [구조] |

**(B) 가 이기는 축은 6 (원문 문면 일치) 하나이고, 실측으로 (B) 우위가 드러난 축은 없다.** 축 5 는 계약 위험 R3 의 「원거리라 low 일 것이다 [추론]」을 실측으로 확정한 것이다. ⇒ 사용자 재결정 불요.

⚠️ 셀프 체크 — §A8.1 초판의 순환논증 (비-범위를 기각 근거로 인용) 을 재생산하지 않았는지: 위 표의 어느 행도 #1226 비-범위를 근거로 쓰지 않는다.

### A11.2 §A10.14 조건 5 — 인프라 3건 재사용 판정

| 인프라 | 판정 | 근거 |
| --- | --- | --- |
| 자식 shell (§A10.3) | **비재사용** | 불빛은 고도 `0` · 알파 `0` 의 표면 발광이다. shell 을 쓰면 구름과의 순서를 `rank` 사이에 끼워야 한다 (§A11.1 축 2) |
| 정렬 키 치환 (§A10.6) | **비재사용 — 단, 의존한다** | 불빛은 투명 mesh 를 만들지 않는다. 그러나 「구름이 불빛 위」는 구름이 host 계열 뒤에 그려진다는 §A10.6 의 보장 위에 선다. 따라서 §A10.14 조건 7 (fade 기전 변경) 이 발동하면 불빛 차폐도 함께 재검토한다 |
| 가시성 파생 (§A10.7) | **비재사용** | 표면 셰이더 항은 rim 과 같이 low 소멸을 **상속**한다 (§A8.11 조건 6 원문의 「상속」). 계약 D7 (3) 은 「구조적으로 해당 없음」 |

### A11.3 결정 1 — 불빛 항의 형태와 합성 위치

rim 과 같은 배치다 — 연산은 rocky 분기 안, 합성은 `col *= shade` 뒤 · 기존 `clamp` 앞, 연산자는 **가산** (발광이라 밤면 명암에 곱해지지 않는다).

```text
// rocky 분기 안 (landMask · iceMask · ndl 은 이미 계산돼 있다 — 재계산 금지, volt #21)
float nightFactor = 1.0 - smoothstep(-nightLightTwilightWidth, 0.0, ndl);
float lightGate   = landMask * (1.0 - iceMask) * uMaskEnabled;
lights = nightLightStrength * nightFactor * lightGate * lightDensity;   // lightDensity: 결정 3

// 분기 밖, col *= shade 뒤 · col += rimColor * rim 옆 · clamp 앞
col += nightLightColor * lights;
```

- **`nightFactor` (Q5)** — `ndl ≥ 0` 에서 **정확히 `0`**. 계약 D3 (`ndl ≥ 0.15` 불변 `== 0`) 이 구조적으로 성립한다 (`x + 0.0` 은 정확). `nightLightTwilightWidth > 0` 을 단위 테스트로 assert 한다 — `0` 이면 `smoothstep` 의 `edge0 >= edge1` 로 GLSL 명세상 undefined 다 (§A3.7 조건 1 의 #1197 부기 — `smoothstep(landThresholdLo, 0.0, …)` — 와 같은 클래스).
- **입력 공간** — 분포 입력은 전부 `p = normalize(vLocalPos)` 파생으로 제한한다 → 표면과 함께 돈다 (painted-on), `?rotate=off` 는 신규 게이트 없이 상속. **`vWorldPos` 사용 금지** (§A8.3 계약 — `procedural-planet-shader.test.ts` U11 이 FRAGMENT 안 등장 횟수 `2` 로 고정해 이미 가드한다).
- **OFF = `nightLightStrength = 0`** (같은 프로그램). rim 의 `rimStrength = 0` 선례다. 비-rocky 타입은 `lights = 0.0` 이라 합성이 정확한 no-op (rim 합성과 같은 형태).
- ⚠️ **밤면 림 clamp 결합** — rim 과 불빛이 같은 픽셀에 가산되면 `clamp` 가 비선형이 된다. `verify:1202` `G1` (밤면 림) · `G6` (박명 호) 은 rim ON/OFF 두 프레임에 불빛이 똑같이 있어 상쇄될 것으로 보나 **[추론]** 이다 — D10 전·후 인쇄로 확인한다.

### A11.4 결정 2 — 게이트 `landMask × (1 − iceMask) × uMaskEnabled` (Q1 (c) · Q1-b)

계약 Q1 이 architect 에게 넘긴 「`maskLand` 직접 / `landMask`」 선택에 셋째 안을 더해 비교했다.

| 안 | 원거리 (`R < 16 px`) · 마스크 미도착 | 판정 |
| --- | --- | --- |
| (α) `maskLand` | 표시 대륙은 절차 경로인데 불빛은 마스크 대륙 → **표시된 바다 위 불빛** | 기각 |
| (β) `landMask` | 표시와 일치하나 불빛 분포가 절차 대륙으로 **전환** (계약 R6). 고주파 분포 노이즈가 작은 disk 에서 over-resolution shimmer 를 낼 축 (§A4.3 결정 4 논거의 연장) | 기각 |
| **(γ) `landMask × uMaskEnabled`** | **마스크 경로가 꺼지는 곳에서 불빛도 꺼진다** — 분포 전환 `0`, 신규 uniform `0`, 로드 실패 시 §A4.3 결정 7 graceful degradation 과 같은 경로 | **채택** |

- **(γ) 의 대가** — 반경 `16 px` (지름 `32 px`) 경계에서 불빛이 켜지고 꺼진다. 그 크기의 밤면 불빛은 수 px 이지만 인지 여부는 **미실측**이다 → D13 줌 관찰 항목.
- **[실측] 전환 지점** — `?focus=earth` 에서 카메라 반경을 `1~96` 배로 늘린 스윕: `uMaskEnabled` 는 지름 `32.77 px` 에서 `1`, `24.58 px` 에서 `0` (임계 `SURFACE_MASK_MIN_DISK_PX = 16` 반경과 정합). **같은 스윕에서 지구 LOD 는 지름 `2.05 px` 까지 `high` 였고 mid · low variant 는 생성되지 않았다.** 즉 focus 상태에서는 마스크 OFF 구간이 **표면 셰이더가 실제로 그려지는 구간**이다. ⚠️ §A4.3 결정 4 의 「이 규칙이 실제로 걸리는 구간은 mid variant 의 원거리 끝」 은 **focus 가 없는** 경우의 서술일 수 있다 — focus 에서 high 가 유지되는 원인 코드는 확인하지 못했다 (§A11.14).
- **Q1-b 극관 억제** — `(1 − iceMask)`, 이미 계산된 값이라 신규 샘플 `0`. ⚠️ **픽셀 가드 사각 [실측]**: 결정적 프레임 밤면 내부 (`ndl ≤ −0.15` ∧ `ndv ≥ 0.6`) 의 `iceMask` 포화 픽셀이 JD `2451626.0` 에서 `0` 이다. 극관 억제를 제거하는 변이는 신규 가드가 판별하지 못한다 → 단위 테스트 (GLSL 토큰 또는 JS 미러) 로 고정하고, `verify:783` DoD 4 (밤면 극 휘도) 의 전·후 값을 D10 에서 관측한다 (계약 R2). 현행 상수는 `ICE_LAT_LO = 0.84` · `ICE_LAT_HI = 0.92` 다 [파일 — `procedural-planet-shader.ts`. §A3.3 결정 3-b 표의 `0.88 / 0.96` 은 출발값]. `783` 의 극 대역 하한 (sin `0.88`) 은 그 램프의 **한가운데**라 대역 하단의 `iceMask` 는 `latJ` 요동 전 기준 `0.5` 다 [도출 — `smoothstep(0.84, 0.92, 0.88)`] — 극 대역 안 육지 불빛이 **절반만 억제되는 구간**이 있다.

### A11.5 결정 3 — 분포 `lightDensity`: 후보만 두고 선택은 D1

- **noise 함수 사본 증가 `0`** (§A10.14 조건 6 미발화). 호출 증가는 사본과 별개인 fragment 비용이다.
- **후보** (D1 에서 캡처 비교 ≥ 2):

  | 후보 | 형태 | rocky fragment 추가 hash | 위험 |
  | --- | --- | ---: | --- |
  | (d1) value noise 군집 | `smoothstep(lo, hi, valueNoise(p * K))` | `+8` (`hash13` 8회) | 주파수 과다 시 shimmer |
  | (d2) 셀 점 분포 | `step(th, hash13(floor(p * K)))` | `+1` | 3D 격자 셀 경계가 보일 수 있음 |
  | 공통 | 대규모 밀도 변조에 기존 `continents` 재사용 | `0` | §A3.3 결정 3-c 와 같은 상관 (대륙 형상과 연동) |

- **`fbm` 신규 호출은 기각** — `+24` hash (value noise 3회). §A3.3 결정 3-c 의 fill-rate 논거 (earth focus 대면적) 를 그대로 적용한다.
- **주파수 상한 [도출 — 근사]**: 결정적 프레임 disk 반경 `98.32 px` [실측]. `p` 공간 격자 간격이 `1/K` 이고 disk 중심부에서 `p` 1 단위가 약 반경 px 에 대응하므로 셀 폭은 약 `98.32 / K` px 다. `K` 가 약 `98` 을 넘으면 셀이 1 px 미만이 되어 noMipmap 마스크의 over-resolution 과 같은 축 (§A4.3 결정 2·4 커플링) 에 들어간다. `K` 는 D1 이 정하되 자전 ON 실 Chrome GUI shimmer 관찰 (D13) 을 동반한다.

> ⏩ **D1 사용자 육안 승인 (2026-09-14)** — #1226 코멘트 [`5663330554`](https://github.com/coseo12/astro-simulator/issues/1226#issuecomment-5663330554). **승인 = 후보 (d1) value noise 군집 + 「공통」 행의 `continents` 재사용 두 형태 (곱 · 임계)**. (d2) 셀 점 분포는 미채택 (1차 `b` — 3D 격자 셀 경계 가시 · 채널 포화 `640 px`) 이고 코드에서 삭제했다.
>
> | 항목 | 승인값 |
> | --- | --- |
> | 분포 | `smoothstep(0.55, 0.72, valueNoise(p * 48))` |
> | 대륙 변조 (곱) | `mix(1.0, continents, 0.5)` |
> | 군집 게이트 (임계) | `smoothstep(0.52, 0.60, continents)` — `continents = fbm(p * 2.4)` 재사용, 추가 hash `0` |
> | 색 · 세기 · 황혼 폭 | `(1.00, 0.72, 0.38)` · `0.9` · `W 0.12` |
>
> **후보 이력** (원자료 [`docs/reports/1226-night-lights/d1-candidates/`](../reports/1226-night-lights/d1-candidates/) — 실 Chrome GUI · WebGPU 캡처, 각 차수의 사용자 결정 코멘트):
>
> 1. **1차 `a` · `b` · `c`** — 분포 (d1)/(d2) · 밝기 · 색 · 황혼 폭을 축별로 달리함 → **전건 미승인** ([`5662682559`](https://github.com/coseo12/astro-simulator/issues/1226#issuecomment-5662682559) — 사하라 · 아마존까지 거의 균일한 「육지 전면 발광」)
> 2. **2차 `a1` · `a2` · `a3`** — `a` 의 형태를 두고 임계 `lo/hi` · `K` 로 켜진 면적만 `0.56` · `0.41` · `0.21` 배 → **미승인** ([`5663066189`](https://github.com/coseo12/astro-simulator/issues/1226#issuecomment-5663066189) — 면적은 줄었으나 「도시처럼 몰림」 없음)
> 3. **3차 `g1` · `g2` · `g3`** — `continents` 를 곱이 아니라 임계로 쓰는 군집 게이트 (`0.52/0.60` · `0.58/0.64` · `0.60/0.66`) → **`g1` 승인**
>
> - 3차의 GLSL 형태 변경 (군집 게이트) 은 본 절 표의 「공통 — 기존 `continents` 재사용 · hash `0`」 행 안이라고 판정했다 (noise 함수 사본 · `fbm` 호출 · `texture2D` 증가 `0` — 단위 테스트 N4). 표의 위험 칸 「대륙 형상과 연동」 은 곱보다 **강하게** 작용한다 — 불빛이 몰리는 위치를 `continents` 의 높은 영역이 정하며 실제 인구 밀집지와 무관하다.
> - 주파수 `K 48` 은 상한 `≲ 98` 안이다. 자전 ON shimmer 는 D13 (실 Chrome GUI 사용자 육안) 에서 확인한다.
> - 군집 게이트는 분포 패턴 변경이라 §A11.17.5 재실측 조건 3 이 발화한다 — 결과는 §A11.17.5 ⏩.

### A11.6 결정 4 — 활성 조건 (Q4)

- `apps/web/src/core/parse-night-lights-mode.ts` — `parse-cloud-mode.ts` 동형 (기본 ON · `off` 옵트아웃 · 대소문자 무시 · 미지 값 → ON + `console.warn`) + 단위 테스트. URL 초기값만.
- core 옵션 `nightLights?: boolean` — core 기본 `false` (`clouds` 동형). **`nightLightStrength` 바인딩 값 = `nightLights && surfaceDetail ? NIGHT_LIGHT_STRENGTH : 0`**. `surfaceDetail = false` 면 절차 머티리얼 자체가 없으므로 `?surface=off` 픽셀 동일성은 구조적이다.
- `?clouds=` 와 **독립** — 두 옵션은 서로를 읽지 않는다.
- ⚠️ `?nightlights=off` ↔ develop tip 동일성 (계약 D9 (a)) 은 **프로그램이 다르다** (GLSL 에 항이 추가됨). 선례: Amendment 8 에서 가산 항 `col += rimColor * rim` 을 추가한 뒤 rim `0.0` 인 mars / jupiter / moon 과 `?surface=off` 가 diff `0` 이었다 [§A8.11 실측]. 선례이지 보증이 아니므로 D9 (a) 가 직접 잰다.

### A11.7 §A8.11 조건 1 — 불빛 진입분 결과 · rim 이관

- **(B) 재평가** — 불빛은 (A). §A8.1 축 5 (구름 인프라 공유) 는 구름 shell 이 실재하므로 값이 살아 있지만, **불빛은 그 인프라를 쓸 속성이 없다** (고도 · 알파 · 별도 정렬이 필요 없는 표면 발광). 이는 「(A) 로 정했으니 축 5 는 `0`」 (§A10.2 가 금지한 순환) 이 아니라 불빛의 물리적 배치에서 온 판정이다.
- **rim 이관: 검토 후 유지** (무처분 아님). 조건부 재개 트리거 「낮면 림 헤드룸이 하한 `0.05` 에 접근」 은 **구조적으로 미발화** — 불빛 항은 `ndl ≥ 0` 에서 정확히 `0` 이고 낮면 림 대역은 `ndl ≥ 0.15` 다. 오히려 공유 셰이더의 가산 발광 항이 rim · 불빛 둘이 되어, rim 만 shell 로 옮기면 두 항의 합성 위치가 갈라진다 — 이관 비용이 느는 방향이다. D10 의 `verify:1202` 전·후 수치가 확인한다.

### A11.8 §A10.14 조건 6 — **미발화**

함수 사본 증가 `0` (§A11.1 축 4). 공용 GLSL 추출 재판단은 열지 않는다.

### A11.9 Visual Fidelity 판정 (계약 D0 (5))

- **적용 트리거 해당 없음** — principles.md §1 「적용 트리거」 4종 (mesh px diameter 임계 · fusion · 점유율 · 사실 비례 역전) 은 전부 기하이고 밝기는 목록에 없다 [파일]. 더 근본적으로, 불빛은 데이터 SSoT 의 물리량 (반경 · 거리 · `colorHint`) 을 **과장하는 것이 아니라 데이터에 없는 표현을 더한다** — 야간광 데이터 필드가 `0` 이므로 「왜곡」 이 성립하지 않는다.
- 4항목은 판정 결과로 기록한다: (1) **데이터 SSoT** — `solar-system.json` 변경 `0`, 신규 에셋 `0` (기존 마스크 재사용 — 에셋 수 불변, §A4.3 결정 6 「마스크 소비는 rocky 분기 내부에서만」 과 정합) (2) **rendering 시점 분리** — physics 엔진 무관 (3) **D-T2** — UI 는 도시 · 인구 정보를 표기하지 않는다 (비-범위) (4) **baseline** — mesh 크기 · 위치 불변이라 해당 없음.
- ⚠️ 트리거 목록에 밝기 · 발광 축이 없다는 사실만 기록한다 (목록 개정은 본 Amendment 범위 밖).
- 천문 정확성: 어느 대륙이 밤인지는 §A4.6 한계를 그대로 상속한다.

### A11.10 결정 5 — 신규 가드 `verify:1226-night-lights` 의 측정 설계 (도출 규칙만 — 수치는 dev)

계약 D2~D12 의 술어 · 변이 표를 따르되, 실측으로 드러난 **판별력 결손 3건**을 설계로 보강한다. 보강 중 계약 문면을 바꾸는 것은 §A11.11 사용자 결정 항목으로 올렸다.

**페이지 (JD 하나당)** — P1 `&clouds=off` · P2 `&clouds=off&nightlights=off` · P3 구름 ON · P4 구름 ON `&nightlights=off`. **게이트 맵 G** 는 P2 에서 제품 캡처 뒤 같은 페이지에 주입해 찍는다 (같은 기하). 게이트 맵은 **불빛 강도 `0` 페이지에서 불빛과 무관한 uniform 으로** 렌더되므로 불빛 결함이 G 를 움직일 수 없다.

**표본 집합**

- `NI` = 밤면 내부 (`ndl ≤ NIGHT_NDL_MAX` ∧ `ndv ≥ INNER_NDV_MIN`), `DI` = 낮면 내부 — 기하 (계약 그대로).
- `NI_land` = `NI` ∩ {증폭 게이트 맵 `R > 0`}, `NI_sea` = `NI` ∩ {증폭 게이트 맵 `R == 0`}.
- **증폭 게이트 맵** = 위 게이트 맵에서 `ambientIntensity` 를 `255` 로 둔 판본 — `R > 0` 이 `landMask · (1 − iceMask) ≥ 약 0.5/255²` 와 같아진다 [도출]. 증폭이 필요한 이유 [도출]: 비증폭 맵에서 `R == 0` 인 해안 픽셀은 게이트가 `(0, 0.5/255)` 일 수 있고, 거기 더해지는 sub-LSB 불빛이 **기존 `col` 의 8-bit 반올림 경계를 넘겨** 계약 D5 `== 0` 을 옳은 구현에서 깰 수 있다. 증폭 맵에서 남는 그 대역은 쌍선형 보간 가중 `~5e-4` 텍셀 폭이라 사실상 비어 있다 (마스크 바다 텍셀은 정확히 `0` — §A4.3 결정 2 의 65 계조). dev 는 두 맵의 `R == 0` 불일치 픽셀 수를 인쇄한다.

**보강 1 — D4 표본은 `NI_land` (계약: D2 대역 = `NI`)** [도출 — 실측 표본 수]

`NI` 전체의 「불빛 ON/OFF 변화 없는 비율」 은 바다 비율이 하한을 **구조적으로** 채운다. 바다 비율은 JD `2451626.0` 에서 `6462 / 7225 = 89.4%`, JD `2451808.0` 에서 `3130 / 7225 = 43.3%` 다 [실측 게이트 맵]. 겨냥 변이 MN-4 (분포 게이트 제거 — 육지 전면 발광) 에서도 비율은 바다 비율 아래로 내려가지 않고, baseline ÷ 3 임계는 그보다 낮을 수 있어 **MN-4 가 통과한다.** `NI_land` 로 좁히면 MN-4 에서 비율이 `0` 근처로 떨어진다.
- ⚠️ M-i 클래스 (#1197 — 술어 도달 전 집합 필터가 결함을 흡수) 점검: 집합은 불빛 강도 `0` 의 G 에서 정해지므로 불빛 결함은 집합을 옮기지 못한다. `landMask` 자체를 바꾸는 결함은 집합과 대상이 함께 움직여 흡수되는데, 그 축은 `verify:1119` 대륙 IoU 가 잰다.

**보강 2 — 계약 「측정 불가」 전제 7 의 D6 양성 대조는 fail-open 이다** [실측]

계약은 「같은 실행에서 밤면 내부 구름 ON/OFF 휘도차 > 0」 을 전제로 둔다. JD `2451626.0` 에서 그 값은 양이다 (`NI` 전체 구름 알파 평균 `0.23792`, `#1215` 실측 휘도차 `0.02294`). **그러나 불빛이 사는 `NI_land` `763 px` 중 구름이 덮은 픽셀은 `6` 개, 게이트 가중 감쇠 `0.00006`** 이다. D6 는 신호가 `0` 인데 전제는 통과한다 — **전제가 판정 표본과 다른 집합에 걸린** #1215 B1 클래스다.
- 정정: 전제 7 을 **`NI_land` 에서 P4 ↔ P2 휘도가 다른 픽셀 수 ≥ `MIN_EXPECTED_CLOUDED_LAND`** (baseline ÷ 3) 로 건다. 두 페이지는 불빛 OFF 이고 구름 유무만 다르다. ⚠️ 구름 자체의 소멸은 이 전제를 `exit 2` 로 만들지 FAIL 로 만들지 않는다 — 그 제품 속성은 `verify:1215` C1 이 FAIL 로 잰다 (하네스 전제와 제품 게이트의 분리, #1215 X2).
- D6 판정량 = `NI_land` 평균 `lum(P3) − lum(P4)` 와 `lum(P1) − lum(P2)` 의 비. 구름의 가산 색은 ON/OFF 차분에서 상쇄된다 (clamp 미포화 전제 — D10 인쇄).

**보강 3 — D2 · D4 · D5 에 육지/바다 표본 하한 전제**

`|NI_land| < MIN_EXPECTED_NIGHT_LAND` (D2 · D4 · D6) · `|NI_sea| < MIN_EXPECTED_NIGHT_SEA` (D5) → `exit 2`. 하한은 baseline ÷ 3. [실측] `|NI_land|` 는 JD 에 따라 `763 ~ 4095` 로 5배 이상 달라진다 (§A11.11 표).

**계약 변이의 (A) 판본**

| # | 계약 문면 | (A) 판본 | 기대 |
| --- | --- | --- | --- |
| MN-5 | 마스크 게이트 제거 | 소스 — `lightGate` 에서 `landMask` 인자 삭제 | D5 FAIL |
| MN-5b (신규 관측) | 극관 억제 제거 | 소스 — `(1 − iceMask)` 인자 삭제 | **판별 불가 기록** (§A11.4 [실측] 사각) — 단위 테스트가 잡는지만 기록. ⚠️ 판별 가능 여부는 U1 JD `2451808.0` 의 `NI` ∩ 육지 ∩ `iceMask` 포화 픽셀 수로 dev 가 재판정한다 — 그 픽셀은 G 에서 `R == 0` 이라 `NI_sea` 에 들어가 **D5 가 잡는 자리**다 (§A11.16 기각 1) |
| MN-6 | 「합성을 구름 블렌드 뒤로 옮기는 동형 주입」 | **표현 불가** — (A) 에서 불빛은 표면 `col` 의 일부라 구름보다 나중에 합성될 경로가 없다. 차폐 실패가 나타날 수 있는 형태는 「구름이 불빛 위에 없음」 뿐이다 → 런타임: **P3 에만** `earth-cloud` 를 `setEnabled(false)` (§A10.7 결정 문면상 LOD pass 는 `isVisible` 만 대입하므로 덮어써지지 않는다 — dev 가 확인) | D6 FAIL (전제 7 은 P4 에서 재므로 유지). ⚠️ **기대값 미확정** — P3 단독 주입은 분자에 구름 자체의 밤면 휘도항이 섞여, FAIL 여부가 그 부호에 달린다 (§A11.16 수용 1) |
| MN-7 | low billboard 에 불빛 항 주입 | 런타임: P1 low 쌍에서만 `earth-lod-low` 머티리얼 `emissiveColor` 를 백색으로 | D7 (2) FAIL |

### A11.11 사용자 결정 필요 (dev 가드 구현 전)

**U1 — 신규 가드의 측정 JD.** 계약 공통 프레임은 JD `2451626.0` 인데, 그 프레임에서는 D6 신호가 `0` 이다 (보강 2).

> ⏩ **사용자 결정 (2026-09-13)**: **(b) 채택** — 신규 가드 `verify:1226-night-lights` 전체를 JD `2451808.0` 에서 잰다. 기존 가드 프레임은 무변경.

[실측 — 4점 표본, 모두 위상각 `90°`]

| JD | `NI` N | `NI_land` | `NI_land` ∩ 구름 | 게이트 가중 구름 감쇠 | `DI` N |
| --- | ---: | ---: | ---: | ---: | ---: |
| `2451626.0` (계약) | `7225` | `763` | `6` | `0.00006` | `7225` |
| `2451717.0` | `7205` | `1989` | `1056` | `0.23901` | `7205` |
| **`2451808.0`** | `7225` | **`4095`** | **`2194`** | **`0.26190`** | `7225` |
| `2451899.0` | `7238` | `2644` | `577` | `0.07708` | `7238` |

| 선택지 | 내용 | 결과 |
| --- | --- | --- |
| (a) D6 만 `2451808.0` | 나머지는 계약 프레임 | 페이지 수 증가, 프레임 두 벌 관리 |
| **(b) 신규 가드 전체를 `2451808.0` (권고)** | 기존 가드 (`1202` · `1215` 등) 는 무변경 | `NI_land` 5.4배 · D6 신호 확보. 프레임 한 벌 |
| (c) `2451626.0` 유지 + D6 의도적 스킵 | 3위치 박제 | **비권고** — 핵심 계약 「구름이 불빛을 가린다」 가 무검사 |

- 선택 기준은 **불빛과 무관한 량** (육지 · 구름 표본 수) 이고 불빛 파라미터는 아직 없다 — 가드 통과 값으로 프레임을 고르는 C1 클래스가 아니다. ⚠️ **4점 표본이지 최적 탐색이 아니다.**
- `2451808.0` 에서 `verify:1202` 의 기존 전제 상수 (`MIN_DAY_LIT_LUM` 등) 가 성립하는지는 위상각 `90°` 와 표본 수만 쟀다 — 나머지는 dev 첫 실행이 확인한다.

**U2 — D4 · D5 표본을 게이트 맵으로 정의.** 계약 Q3 (i) 문면은 「측정 집합은 기하 (`ndl`/`ndv`) 로만 정의」 다. D5 는 계약 자신이 「마스크 계조 `0` 텍셀」 을 요구하므로 문면상 이미 기하 밖이지만, **D4 (보강 1) 는 계약의 「D2 대역」 에서 좁히는 변경**이다. 권고: 게이트 맵 정의 채택 (근거 보강 1 — 기하 집합으로는 MN-4 판별 불가).

> ⏩ **사용자 결정 (2026-09-13)**: **채택** — D4 · D5 표본은 게이트 맵 G 로 정의한다. 계약 Q3 (i) 「측정 집합은 기하로만」 문면에 대한 명시적 예외다.

### A11.12 기존 가드 영향 — 계약 R1 · R3 의 전제 재실측

**R1 (`verify:773` 헤드룸) — 「낮면 평균 불변」 전제는 거짓, 결론 자릿수는 유지**

[실측] `773` 의 earth 프레임 (`?gpu=a&focus=earth&lod=auto&rotate=off`, JD 미고정 — 기본 시각에서 약 2.8 초 진행) 은 위상각 `107.27°` 였다. `773` 은 화면 반평면으로 낮/밤을 나누는데 (계약 E7), 그 「낮면」 절반 `15261 px` 중 **`5110 px` (`33.5%`) 가 `ndl < 0`** 이다 — 불빛이 켜지는 픽셀이 `773` 의 낮면 평균에 들어간다. 「밤면」 절반 `15507 px` 은 전부 `ndl < 0` 이다. 게이트 평균은 밤면 절반 `0.28642`, 낮면 절반 중 `ndl < 0` 픽셀 `0.12953`.

[도출 — 이 실행의 disk 전체 평균 (낮면 `142.67` · 밤면 `30.58`, Rec.601 8-bit) + 계약 E8 의 OFF 낙차 `52.77%` 인용. `773` 은 `DISK_SAMPLE_RADIUS = 0.95` 라 절대값은 E8 과 다르다 — 보정하지 않았다] 게이트 `1` 당 평균 불빛 휘도를 `X` (분포 밀도 평균 포함, `nightFactor ≈ 1` 상한 근사) 라 하면 낙차 마진 `0.1` 조건은

`(142.67 + 0.04337·X) / (30.58 + 0.28642·X) ≥ 4.6655 × (1 − 0.5277) / 0.9 = 2.448`

이고 `X ≤ 약 103` (밤면 평균 `≤ 약 60`) 이다. 낮면 누설을 무시하면 `X ≤ 약 97` (밤면 `≤ 약 58`). ⇒ 계약 R1 의 「밤면 평균 ≲ 55」 와 **같은 자릿수**. **예산은 보수 쪽인 누설 무시 한계 (`X ≤ 약 97`, 밤면 `≤ 약 58`) 를 쓴다** — 앞의 누설 포함 식은 낮면 절반 누설 픽셀에도 `nightFactor ≈ 1` 을 곱한 상한 근사라, 반평면 경계 부근 황혼 대역의 실제 불빛 기여를 과대 계상한다 (§A11.16 수용 2). D1 후보 비교 시 `X` (게이트 가중 평균 불빛 휘도) 를 함께 인쇄하면 `773` 선발동 여부를 캡처 단계에서 예측할 수 있다.

⚠️ `773` 프레임은 JD 를 고정하지 않으므로 위상각이 실행 대기 시간에 따라 조금씩 달라진다 — 위 수치는 1회 실행이다.

⏩ **R1 도출이 실측으로 재현됐다 (qa D12 독립 재현, 2026-09-18 — §A11.20)**. MN-3 · MN-4 (분포 게이트 제거 → 밤면 전면 발광) 에서 `773` 의 밤면 평균이 **`76.1`** 로 위 예산 상한 (`밤면 ≤ 약 58`) 을 넘고 `773` 이 **FAIL** 한다 (`149.9/76.1` · `139.9/76.1`). 즉 「밤면 평균이 상한을 넘으면 `773` 이 선발동한다」 가 도출이 아니라 관측이 됐다.

⚠️ **그러나 계약 Q3 (i) 「기존 가드가 불빛 과다를 잡는다」 는 절반만 성립한다** [실측]. **MN-1 (황혼 게이트 제거 — 낮면에도 켜짐) 에서 `773` 은 PASS** 다 (`137.3/33.3`, 기준 `136.7/33.3` 과 사실상 불변). 기전은 위 문단이 이미 적은 **`773` 의 화면 반평면 정의** (계약 E7) 다 — 낮면 누출은 밤면 평균을 올리지 않으므로 낙차 판정에 걸리지 않는다. ⇒ **MN-1 축은 신규 가드 `D3` 의 고유 검출력**이고, 기존 가드로 대체되지 않는다.

**R3 (`verify:675-glow-marker`)** — [실측] 40 · 100 AU 에서 지구는 `low` 다 → (A) 에서 불빛이 cluster 계수에 닿는 경로는 **없다** [구조]. D10 에서 증가분을 전·후 인쇄하는 것은 유지한다 (관측).

**낮면만 재는 가드 [구조]** — `verify:1119` (`ndl < DAY_SIDE_MIN_NDL (0.15)` 픽셀 제외 — 스크립트 422행) · `verify:1215` C1 · C2 (낮면 내부) · `verify:1202` G2~G4 (낮면 림) 은 불빛 항이 `ndl ≥ 0` 에서 정확히 `0` 이라 **판정량 불변이 예상된다**. 예상이므로 D10 표에서 확인한다.

### A11.13 Concrete Prediction (구현 후 `git diff --stat` 재현)

| 영역 | 파일 | 예측 |
| --- | --- | --- |
| 셰이더 | `procedural-planet-shader.ts` | GLSL rocky 분기 + 합성 1줄 + uniform (강도 · 색 · 황혼 폭 · 분포 파라미터) + 바인딩 + 헤더 주석 |
| noise 함수 정의 | 4 셰이더 파일 | `float fbm(` · `float hash13(` 정의 수 **불변** |
| FRAGMENT 불변식 | `procedural-planet-shader.ts` | `texture2D(` `1` · `vWorldPos` `2` · `varying` `4` **불변** |
| 구름 · LOD · 정렬 | `cloud-layer.ts` · `body-mesh-factory.ts` · 정렬 함수 | **`0` 줄** |
| 데이터 · 에셋 | `solar-system.json` · `apps/web/public/textures/` | **`0`** |
| 기존 테스트 목록 | `log-depth-glsl.test.ts` `SHADERS` · `sun-shader.test.ts` `NOISE_CONTRACT_LINES` | **무변경** — 신규 셰이더 `0` · 신규 noise 사본 `0` (계약 D14 의 「무변경 사유」) |
| web | `parse-night-lights-mode.ts` (+ test) · `sim-canvas.tsx` 배선 · `browser-verify-1226-night-lights.mjs` · `package.json` script | 신규 / 배선 |

> ⏩ **결과 — 편차 2건 (2026-09-14, dev Phase 2)**: 예측 표에 없던 core 파일이 둘 바뀌었다.
>
> - `solar-system-scene.ts` — core 옵션 `nightLights?: boolean` (기본 `false`) 선언 · 구조 분해 · 배선 묶음 전달. §A11.6 결정 4 가 core 옵션을 요구했으므로 **예측 표의 누락**이다 (결정과 모순은 아니다).
> - `body-mesh-factory.ts` — `SurfaceLightingArgs` 에 `nightLights?` 필드 `+1`. 이 묶음이 `createProceduralPlanetMaterial` 옵션으로 **그대로** 전달되는 배선이라 필드 선언이 필요했다. 표의 「`body-mesh-factory.ts` `0` 줄」 은 LOD · 정렬 코드 불변을 뜻했고, **LOD · 정렬 · 구름 코드 변경은 `0` 줄**로 성립했다 (`cloud-layer.ts` · 정렬 함수 · `createBodyMeshLow` 무접촉).
> - 나머지 행 (noise 정의 수 · FRAGMENT 불변식 · 데이터 · 에셋 · `SHADERS` · `NOISE_CONTRACT_LINES` 무변경) 은 예측대로다 — 신규 셰이더 `0` · noise 사본 `0`.

### A11.14 미확인 (실행되지 않은 것 — 근거로 인용 금지)

- 불빛 항이 들어간 뒤의 모든 기존 가드 값 (`773` · `783` · `1119` · `1202` · `1215` · `675` · `756` · `1204` · `1205`) — 전부 D10
- 밤면 림에서 rim + 불빛 가산의 `clamp` 비선형 (§A11.3)
- 분포 후보 (d1)/(d2) 의 외형 · shimmer · fps 비용 (hash 증분은 식에서 센 값이다)
- (γ) 게이트의 반경 `16 px` 경계 on/off 가 인지되는지
- focus 상태에서 지구가 지름 `2 px` 까지 `high` 로 유지되는 **원인 코드** (관측만 했다)
- JD `2451808.0` 에서 `verify:1202` 기존 전제 상수 · 대역의 성립 (위상각 · 표본 수만 쟀다)
- 증폭 게이트 맵과 비증폭 맵의 `R == 0` 불일치 픽셀 수 (§A11.10 — 설계 논증이고 실행하지 않았다)
- CI 렌더러 (GitHub Actions swiftshader) 에서의 위 실측값 — 전부 로컬 swiftshader 1회 (결정성: 독립 2회 로드 disk 내부 변화 `0 / 33469 px` — 게이트 맵 · 구름 ON 제품 프레임 둘 다)
- WebGPU 실 GPU 에서의 불빛 외형 (D13)
- `773` 프레임의 위상각 산포 (1회 실행)
- MN-6 주입 시 D6 판정량의 부호 — `NI_land` 에서 `mean(lum(P2) − lum(P4))` (구름이 밤면 육지를 어둡게 하는지 밝게 하는지) 는 제품 프레임에서 재지 않았다 (게이트 맵 · 구름 알파 맵은 `cloudColor (0,0,0)` 주입 판본) (§A11.16 수용 1)
- ~~JD `2451808.0` 의 `NI` ∩ 육지 ∩ `iceMask` 포화 픽셀 수~~ — JD `2451626.0` 원자료 `landIce` 는 전 대역 `0` 이었다 (§A11.16 기각 1). ⏩ **해소 (2026-09-18, §A11.18.1)**: U1 JD 에서 재도 `0`, **JD 4대 거점 + 카메라 방위각 7종 전부 `0`** 이고, 원인은 표본 부재가 아니라 **가드가 고정한 카메라 고도**다 — `beta = π/2` 에서 `NI` 안 최대 `|lat|` 이 `46.63°` 인데 극관은 `|lat| ≥ 56.61°` 에서 시작한다. `beta` 를 낮추면 열린다 (`70°` → `25 px` · `30°` → `833 px`). ⚠️ 초판은 이를 「구조적으로 불가」 로 적었고 그 전칭 주장은 **반증됐다** (§A11.18.1). 또 `?rotate=off` 가 자전축 기울기를 `0` 으로 두므로 obliquity 경로는 이 가드에서 발화하지 않는다. 실측 근거는 결함 렌더 `50 px` 전량 덤프 (`diag/m3-mn5b-defect.log`) + `diag/m3b-jd-ice.log` · `m3c-alpha-ice.log` · `m3c2-beta-ice.log`

### A11.15 재검토 조건 (신규)

1. **D10 에서 기존 가드 FAIL** — 가드를 고치지 않고 보고한다. 프레임 이관 (계약 Q3 (ii)) 은 사용자 결정이다.
2. **D1 승인 파라미터에서 `max(nightLightColor) × nightLightStrength > 1`** — 증폭 게이트 맵 논증 (§A11.10) 의 「sub-LSB」 전제가 약해진다. D5 표본 정의를 재검산한다.
3. **D13 에서 반경 `16 px` 경계 on/off 또는 자전 shimmer 가 인지됨** — 결정 2 (γ) 또는 결정 3 의 주파수를 재검토한다. 경계 on/off 의 처방 후보 (agy 2026-09-13, 미검증): 마스크가 켜진 구간 안 (반경 `16 ~ 24 px` 등) 에서 `nightLightStrength` 를 연속 감쇠 — (γ) 의 「마스크 OFF 에서 불빛 `0`」 은 유지된다.
4. **`SURFACE_MASK_MIN_DISK_PX` 변경** — 불빛 on/off 경계가 함께 움직인다 (결정 2 결합).
5. **§A10.14 조건 7 발동 (LOD fade 기전 변경)** — 구름의 불빛 차폐도 함께 재검토한다 (§A11.2).
6. **다른 body 가 `SurfaceType.Rocky` 로 재분류** — 불빛을 상속한다 (§A8.11 조건 3 동형).
   > ⚠️ 부기 (2026-10-02, #1274 — §A12.3): 「불빛을 상속한다」 는 **조건부**다 — 게이트가 `uMaskEnabled` 를 곱하고 (`procedural-planet-shader.ts:890`), `uMaskEnabled` 는 `SURFACE_MASK_BY_BODY` 등록 body 에서만 `1` 이 될 수 있다. 반대로 biome · 극관 · 바다 깊이 · fbm 대륙 · rim 은 **무조건** 상속된다. 위 원문은 소급 수정하지 않는다.
7. **극관 억제의 픽셀 판별이 필요해짐** — 밤면 내부에 극관 포화 픽셀이 생기는 프레임을 채택할 때 게이트 편입을 재판단한다 (§A11.4 사각).

### A11.16 교차검증 반영 사항 — **반영 완료** (agy 2026-09-13, Accepted 전이)

**호출 전 Claude 편향 셀프 체크** ([cross-validate-protocol.md](../guides/cross-validate-protocol.md) §5):

- **낙관적 일정** △ 미통과 — U1 · U2 사용자 왕복 + D1 육안 왕복 + D10 FAIL 시 정지가 모두 남아 있다.
- **결합 간과** △ 미통과 — `773` 반평면 · `783` 극 대역 하단 · `1202` 밤면 림 clamp 는 구조 판독과 도출뿐이다.
- **폐기 프레이밍** ✓ — (B) 기각을 비-범위 인용 없이 축별 근거로만 적었다 (§A11.1 셀프 체크).
- **순수주의** △ — 결정 2 (γ) 는 원거리에서 불빛을 끈다. 「원거리에서도 불빛은 있다」 는 입장과 충돌하므로 외부 검토가 필요하다.

**메인이 cross-validate 프롬프트에 넣을 명시 질문**:

1. (γ) 의 반경 `16 px` 경계 on/off 와 (β) 의 분포 전환 — 어느 쪽이 인지 비용이 큰가
2. MN-6 을 「표현 불가 → 차폐 소멸 등가」 로 재정의한 것이 D6 의 판별력 요구를 충족하는가
3. D4 · D5 표본을 게이트 맵으로 정의한 것이 M-i 클래스를 재생산하지 않는다는 논증 (§A11.10 보강 1) 의 빈틈
4. `773` 예산 도출 (§A11.12) 의 전제 — 반평면 분할 · `nightFactor ≈ 1` · E8 낙차 인용

**실행**: `cross_validate.sh architecture` — 입력은 본 Amendment 전체 (구조 경계 발췌, 앞 Amendment 미포함) + 메인 맥락 헤더 (사용자 결정 Q1~Q5 · 반복 결함 클래스 4종). outcome `applied` · exit `0` · plan-bypass 가드 사후 diff empty. 로그 `.claude/logs/cross-validate-architecture-20260913-183055.log` (gitignored, 로컬).

**합의 (수용)**

1. **MN-6 주입 교란** (질문 2) — agy 는 P3 단독 구름 제거가 「비정상 차분」 을 만든다고 지적했고, 메인 재분석과 교란의 **존재**에서 일치한다. 기전: D6 판정량 분자 `lum(P3) − lum(P4)` 에서 P3 의 구름을 끄면 `lum(P3) = lum(P1)` 이 되어 분자 = `[lum(P1) − lum(P2)] + [lum(P2) − lum(P4)]` 다. 둘째 항은 불빛과 무관한 **구름 자체의 밤면 육지 휘도 효과**이고 부호가 재지 않은 값이다 (§A11.14) — 양이면 비가 `1` 을 넘어 FAIL, 음이면 통과할 수 있다. ⇒ dev 는 가드 구현 전 baseline 에서 둘째 항의 부호를 인쇄하고, MN-6 의 기대값을 그 부호에서 도출한다. 음이면 MN-6 설계를 다시 연다.
   - ⏩ **결과 (2026-09-14)**: 부호 **음** (`−0.02608`, dev 선행 실측 1) → 재설계 발동. 실측 결과 구름 자체 휘도는 **건강판 D6 판정량에서는 상쇄**되고 (잔차 `≤ 2e-5`), 교란은 원안 주입 (P3 단독 구름 비활성) 에만 있어 원안이 3 밀도 변형 모두 **미검출**이었다. MN-6 을 「불빛 항만 구름 블렌드 뒤 (rendering group 1) 에 가산하는 overlay」 로 교체 — 3 변형 모두 `R ≈ 1.000` 으로 D6 FAIL. D6 판정량 정의는 무변경 (D2 선행 결합만 추가). → [§A11.17](#a1117-mn-6-재설계-선행-실측-1-음수-부호-대응) (**Accepted**, cross-validate 2026-09-14)
   - **agy 처방 (구름 alpha `0` 강제) 은 기각** — (A) 에서 alpha `0` 구름은 시각적으로 구름 제거와 같은 조작이라 같은 교란을 갖는다. agy 가 든 「`ALPHA_COMBINE` 파괴 · depth 쓰기 충돌」 은 구름이 모든 표면을 덮는 방식이 깨지는 결함이라 `verify:1215` 의 판정 영역이다.
   - 양쪽 페이지 (P3 · P4) 에서 모두 구름을 끄면 비는 정확히 `1` 이 되지만, 전제 7 (P4 ↔ P2) 이 신호를 잃어 `exit 2` 가 된다 — FAIL 이 아니므로 변이 판정으로 쓸 수 없다. 대안으로 채택하지 않았다.
2. **§A11.12 누설 예산** (질문 4 의 2) — `nightFactor ≈ 1` 은 반평면 경계 부근 황혼 픽셀의 불빛을 과대 계상한다. 「낮면 누설이 예산을 넓힌다」 문장을 삭제하고 보수 한계 (`X ≤ 약 97`) 를 쓰도록 §A11.12 를 고쳤다.

**부분 수용**

- **(γ) 경계 on/off 의 인지 비용** (질문 1) — 자리는 인정한다 (focus 에서 지름 `2 px` 까지 `high` 가 유지되므로 불빛만 꺼지는 구간이 실재 — §A11.4 [실측]). 「인간 시각은 전역 점멸에 극도로 민감」 은 근거 없는 단정이라 인용하지 않는다. 결정 2 는 유지하고, 처방 후보 (마스크 ON 구간 안 연속 감쇠) 만 §A11.15 조건 3 에 적었다. 판정은 D13.
- **§A11.12 의 1회 실행 · E8 비보정** (질문 4 의 1 · 3) — 둘 다 본문이 이미 ⚠️ 로 고지한 한계와 같다. 문면 변경 없음. 「CI 에서 `773` 이 간헐 FAIL 할 위험이 매우 높다」 는 실행 근거가 없어 기각 — D10 이 잰다.

**기각 (근거)**

1. **MN-5b 극관 억제 제거가 M-i 클래스로 흡수된다** (질문 3 의 2) — 기전이 반대다. `(1 − iceMask)` 를 뺀 결함에서 불빛이 새로 켜지는 픽셀은 육지 ∩ 극관 포화인데, 그 픽셀은 G 에서 `R = landMask · (1 − iceMask) = 0` 이라 **`NI_sea` 로 분류된다**. D5 는 `NI_sea` 무변화를 요구하므로 그 자리에서 잡힌다 — 배제가 아니라 검출 경로다. 판별 불가의 실제 원인은 표본 부재 (JD `2451626.0` 원자료 `nightInner.landIce 0`) 이고, U1 JD 에서의 표본 수를 §A11.14 에 추가했다. ⏩ **반증 (2026-09-18, §A11.18.1)**: 「`NI_sea` 로 분류되어 D5 가 잡는다」 는 실측에서 어긋났다 — 그 픽셀은 `NI` 대역 자체에 들어오지 않고 (`50/50` 전부 `ndv < 0.6`), `9/50` 은 `R > 0` 이라 `R == 0` 전제도 성립하지 않는다. 「판별 불가의 실제 원인은 표본 부재」 도 정정된다 (원인은 대역 정의와 카메라의 조합).
2. **`lightGate` 누락 시 G 가 정상이라 결함이 격리되지 않는다** (질문 3 의 1) — G 가 불빛 결함에 움직이지 않는 것이 설계 속성이다. 게이트가 빠지면 바다 픽셀 (`NI_sea`) 에 불빛이 켜져 D5 가 FAIL 한다 (MN-4 · MN-5).
3. **해안 sub-LSB 누설이 `NI_land` 평균에 희석된다** (질문 3 의 3) — D4 는 평균이 아니라 「변화 없는 픽셀 비율」 이다. 판별력이 떨어지는 방향과 크기가 제시되지 않아 반영하지 않았다.
4. **지구 외 rocky 천체로 불빛 누출** (§2.1) — [파일] `SurfaceType.Rocky` 는 `SURFACE_TYPE_BY_BODY` 에서 `earth` 한 곳뿐이고 (`procedural-planet-shader.ts:170`), `SURFACE_MASK_BY_BODY` 도 `earth` 한 줄이다 (`:324`). 미등록 body 는 `uMaskEnabled = 0` 이라 게이트 (γ) 가 구조적으로 `0` 이다. 재분류 시점은 §A11.15 조건 6 이 이미 다룬다.
5. **자전축 경사 · 계절에 따른 극관 변화** (§2.6) — [파일] `iceMask = smoothstep(iceLatLo, iceLatHi, latJ)` 이고 `latJ` 는 `abs(p.y)` (로컬 좌표) 파생이다 (`:758` · `:783`). 시간 입력이 없는 painted-on 이라 시간축이 없다.
6. **`exit 2` 가 fail-open** (§3) — [파일] `.github/workflows/**` 에 `exit 2` 를 특별 처리하는 경로가 없고, `shader-pixel-guard.yml` 의 가드 스텝에 `continue-on-error` 가 없다. 비영 종료는 CI 실패다. 이 저장소에서 `exit 2` 는 「측정 불가」 를 FAIL 과 구분해 보고하는 코드이지 통과가 아니다.
7. **저사양 폴백 부재 · `onBindObservable` 주입의 엔진 결합** (§2.1 · §2.3) — 전자는 `?surface=off` 가 명시 옵트아웃이라 결함이 아니고, 후자는 `verify:1202` 선례의 기존 관행이다. 반영하지 않았다.

**메인 원자료 대조 (반영 중 발견 1건 — 해소)**: `architect-probe-gate-lod-773-glow.json` 의 `detCloudsOffReload.identicalToFirstLoad` 가 `false` 인데 §A11.14 는 「disk 내부 변화 `0 / 33469 px`」 라고 적었다. README 가 앞의 것을 full-frame PNG 비교 1차 판본 (DOM HUD 혼입으로 판별력 없음, #1219 동형) 으로 명시하고, 인용값은 `architect-probe-clouds-jd.json` `determinism.gateMapReload` · `productReload` (`changed 0`) 와 일치한다. 모순 아님.

**Claude 편향 셀프 체크 (반영 후)**: 외부 지적을 일괄 기각하는 방향으로 기울었는지 — 수용 2 · 부분 수용 2 · 기각 7 이고, 기각 7건은 전부 파일 · 원자료 근거를 달았다. 수용 1 은 메인이 발췌를 읽으며 먼저 적은 교란과 같은 지점이라 **독립 발견이 아니라 합의**로 분류했다.

### A11.17 MN-6 재설계 (선행 실측 1 음수 부호 대응)

- **상태**: **Accepted** (cross-validate agy 2026-09-14 — §A11.17.8 4축 통합 완료. 원 박제: `Provisional`). 전이 전 메인 재분석 반영 — 퇴화 수렴 서술 정정 · 레시피 보강 3건 · 재실측 조건 1 · 5 보강. 보강 레시피는 **실행 전**이라 dev 가 D12 구현 시 V1~V4 로 재실측하고, 위배되면 해당 보강을 철회한다.
- **발동**: §A11.16 수용 1 의 조건 「음이면 MN-6 설계를 다시 연다」. dev Phase 1 선행 실측 1 — `NI_land` `mean(lum709(P2) − lum709(P4)) = −0.02608` ([`dev-phase1-premeasure-jd2451808.json`](../reports/1226-night-lights/dev-phase1-premeasure-jd2451808.json)). 사용자 결정 2026-09-14 — #1226 코멘트 [`5662682559`](https://github.com/coseo12/astro-simulator/issues/1226#issuecomment-5662682559).
- **원자료**: [`docs/reports/1226-night-lights/mn6-redesign/`](../reports/1226-night-lights/mn6-redesign/) — 측정 스크립트는 임시였고 삭제했다 (volt #67). 레시피 · 프레임 정의 · 판독 주의는 그 폴더 README 에 있다.
- **측정 조건 (아래 「실측」 공통)**: §A11 공통 조건 (headless chromium `--use-angle=swiftshader` · 1280×720 · `verify:1202` 결정적 프레임) · JD `2451808.0` (U1) · `packages/core` = `3dfe672` 빌드 · `next dev`. 페이지 P1~P4 는 §A11.10 정의 그대로다. 추가 조건 하나 — **DOM 전 요소 `visibility: hidden`, canvas 만 visible** (#1219 HUD 글리프 혼입 차단). 전 페이지 `lodSettle.timedOut false` · 콘솔 에러 `0` · canvas 개수 `1` · 카메라 · 중심 · 태양 · fov 페이지 간 동일. 변형마다 1회 실행 + 건강판 독립 재로드 1회 (R3 ↔ P3 full frame `0 px`, 3 변형 모두).
- **D1 대리 변형**: `a` = 후보 a 그대로 · `a-d1` / `a-d2` = 전 페이지 host 에 `nightLightLo/Hi` 를 `0.65/0.80` · `0.72/0.85` 로 주입. 사용자 방향 「a 기반 밀도 하향」 의 **대리**다 — dev 가 병행 중인 최종 파라미터가 아니다.

#### A11.17.1 기전 판정 — 구름 자체 휘도는 **판정량에서 상쇄**되고, 교란은 **원안 주입에만** 있다 [실측]

`NI_land` 평균 (`n = 4104`). `α` = 구름 알파 맵 (§A11 README 레시피 — P4 페이지에 백색 표면 + `cloudColor (0,0,0)` 주입, `R = 255·(1 − α)`).

| 변형 | 구름 OFF 불빛 기여 `P1 − P2` | 구름 자체 항 `P2 − P4` | 건강판 분자 `P3 − P4` | 예측 `(1 − α)·(P1 − P2)` | 잔차 평균 / 절대 평균 |
| --- | ---: | ---: | ---: | ---: | --- |
| `a` | `0.11984` | `−0.02608` | `0.08882` | `0.08884` | `−0.00001` / `0.00023` |
| `a-d1` | `0.06172` | `−0.02608` | `0.04486` | `0.04487` | `−0.00001` / `0.00013` |
| `a-d2` | `0.03365` | `−0.02608` | `0.02421` | `0.02423` | `−0.00002` / `0.00008` |

- **(i) 건강판 판정량에는 교란이 없다.** D6 분자 `lum(P3) − lum(P4)` 는 픽셀마다 `(1 − α)·[lum(P1) − lum(P2)]` 와 일치한다 (평균 잔차 `≤ 2e-5`). 구름의 자체 휘도 `α·K` 는 P3 · P4 에 **똑같이** 들어가 차분에서 빠진다. §A11.10 보강 2 의 「구름의 가산 색은 ON/OFF 차분에서 상쇄된다 (clamp 미포화 전제)」 가 실측으로 확인됐다. 선행 실측 1 의 음수 부호 (dev 값 `−0.02608` 을 소수 5자리까지 재현) 는 D6 판정량 자체의 결함이 아니다.
- **(ii) 교란은 원안 MN-6 주입 (P3 단독 `earth-cloud` `setEnabled(false)`, 이하 M6a) 에만 있다.** M6a 프레임은 P1 과 **full frame `0 px` 차이** — 픽셀 동일이다. 그래서 분자가 `[P1 − P2] + [P2 − P4]` 로 정확히 분해되고, 비는 `1 + self/off` 가 된다 (`a`: `1 − 0.02608 / 0.11984 = 0.78238`, 실측 비와 일치). `self < 0` — 밤면 구름이 어두운 육지보다 밝다 (메인 육안 관찰과 정합) — 이라 비가 `1` **아래로** 내려간다.
- **(iii) 원안의 비는 D1 밀도에 역방향으로 의존한다.** 분모 `off` 가 줄수록 `self/off` 의 크기가 커져 FAIL 에서 **멀어진다** — `0.78238 → 0.57749 → 0.22501`. 사용자 D1 방향 (밀도 하향) 은 원안 MN-6 을 더 확실하게 통과시킨다.

#### A11.17.2 후보 비교 [실측 — 「판정」 열의 `K` 는 도출 규칙 (baseline 감쇠율 ÷ 3) 을 **같은 실행의 건강판**에 적용한 예시다. 임계 확정이 아니며, 이 구성에서 건강판 PASS 는 산술상 자명하므로 판별력은 주입판 판정에서만 읽는다]

`NI_land` 비 `R = mean(lum(X) − lum(P4)) / mean(lum(P1) − lum(P2))`. `K` 예시 — `a` `0.08626` · `a-d1` `0.09110` · `a-d2` `0.09350`.

| 후보 | 주입 (프로덕션 코드 `0` 줄) | `R` — `a` / `a-d1` / `a-d2` | 판정 (`R ≤ 1 − K`) | 처분 |
| --- | --- | --- | --- | --- |
| 건강판 (P3) | — | `0.74121` / `0.72671` / `0.71949` | PASS ×3 | 기준. R3 재로드 비 소수 5자리 동일 |
| **C-1 원안** (§A11.10) | P3 에서 `earth-cloud` `setEnabled(false)` | `0.78238` / `0.57749` / `0.22501` | **PASS ×3 — 미검출** | **기각** (§A11.17.1 (ii)(iii)) |
| C-2 양쪽 비활성 | P3 · P4 모두 구름 비활성 | `1` [도출] | 판정 전 `exit 2` [도출 — M6a ↔ P1 픽셀 동일이므로 P4 쪽도 P2 와 같아져 전제 7 표본 `0`] | 기각 (§A11.16 기존 판단 유지 — FAIL 이 아니다) |
| C-3 원안 + 집합 축소 | C-1 을 `NI_land ∩ {P1 ≠ P2} ∩ {P4 ≠ P2}` (불빛 ∩ 구름) 에서 판정. 그 집합의 `K` 예시 `0.16303` / `0.16361` / `0.15954` | `0.84638` / `0.83899` / `0.82010` | FAIL / FAIL / **PASS** | **기각** — 밀도에 따라 판정이 뒤집힌다. 집합이 제품 프레임 (`P1 ≠ P2` 는 불빛 자신) 으로 정의되는 M-i 인접 구조이기도 하다 |
| **C-4 채택 — 불빛 항만 구름 블렌드 뒤에 가산** | §A11.17.3 레시피 | `1.00004` / `1.00007` / `1.00044` | **FAIL ×3** | **채택** |
| C-5 CPU 합성 | 스크립트가 `P4 + (P1 − P2)` 를 픽셀 합성 | `1` (산술 항등) | — | 기각 — 제품 렌더 경로를 한 번도 타지 않는 동어반복이라 판별력 실증이 아니다 (실행하지 않았다) |

⚠️ §A11.10 MN-6 행의 「**표현 불가** — 불빛은 표면 `col` 의 일부라 구름보다 나중에 합성될 경로가 없다」 는 **제품 코드 경로**에 대해서만 참이다. 변이 주입은 제품 경로 밖에서 합성 순서를 만들 수 있고, C-4 가 그 반례다.

#### A11.17.3 채택안 — MN-6 (Q2=(A) 판본) 「불빛 항을 구름 블렌드 뒤로 옮기는 동형 주입」

**결함 문장과의 동형**: 결함 「불빛이 구름 위에 그려짐」 의 합성식은 `C = (1 − α)·S + α·K + L` 이고, 건강판은 `C = (1 − α)·(S + L) + α·K` 다 (`S` 표면 · `K` 구름색 · `L` 불빛 항). C-4 는 host 의 불빛 세기를 `0` 으로 두어 표면을 P4 와 같게 만들고, 불빛 항**만** 싣는 host clone 을 구름이 속한 rendering group 0 **전체 뒤** (group 1) 에 `ALPHA_ADD` 로 그린다 — 앞 식 그대로다. clone 의 셰이더 출력은 식상 `clamp(col·0 + 0 + nightLightColor · lights)` 다 (`sunIntensity 0` · `ambientIntensity 0` 이면 `shade = 0`, `rimStrength 0`). 구름 알파가 불빛에 곱해지는 경로가 레시피에 없으므로 `R = 1` 은 `α` 분포와 무관하다 (구조).

**Developer 인수인계 — 박제 대상 레시피 (raw text)**

```text
MN-6 (Q2=(A)) — 불빛 항을 구름 블렌드 뒤로 옮기는 동형 주입. 프로덕션 코드 0 줄. 대상 페이지 = P3 (구름 ON · 불빛 ON)
1. host 와 earth-lod-* 머티리얼 onBindObservable 에 nightLightStrength = 0 을 매 bind 덮어쓴다 (verify:1202 injectFloats 선례). 주입 전 host 값 S 를 먼저 읽어 둔다
2. overlay = host.clone('<이름>', null, true); overlay.parent = host; position (0,0,0) · rotationQuaternion null · rotation (0,0,0) · scaling (1,1,1)
3. overlayMat = host.material.clone('<이름>'); overlayMat._options = { ...host.material._options, needAlphaBlending: true }; overlayMat.alphaMode = 1 (ALPHA_ADD); overlayMat.disableDepthWrite = true (블렌드 draw 에서 무효 — §A10.5 규약상 명시); overlay.material = overlayMat
4. overlay.renderingGroupId = 1; scene.setRenderingAutoClearDepthStencil(1, false, false, false); overlay.alwaysSelectAsActiveMesh = true
5. scene.onBeforeRenderObservable 에서 매 프레임 host 머티리얼의 _floats · _ints · _vectors3 · _colors3 · _textures 를 overlayMat 의 같은 맵으로 복사한 뒤
   sunIntensity = 0 · ambientIntensity = 0 · rimStrength = 0 · nightLightStrength = S 로 덮어쓴다
6. 원복 = 5 의 observer 제거 · overlay.dispose() · overlayMat.dispose(false, false) (텍스처 비해제 명시) · scene.setRenderingAutoClearDepthStencil(1, true, true, true) (Babylon 기본값 복원) · host nightLightStrength 를 S 로 다시 덮어쓴다
   하네스는 1~5 를 try, 6 을 finally 에서 실행하고 판정 종료 코드는 finally 뒤에서 낸다 (try 안 process.exit 는 finally 를 건너뛴다 — #940)
```

- `_options` 는 **복사**한다 — 공유된 채 `needAlphaBlending` 을 켜면 host 까지 투명 큐로 옮겨 간다. `clone()` 의 기본 동작이 `_options` 를 공유하는지는 재지 않았다 (§A11.17.7). 레시피대로 복사한 상태에서 host `needAlphaBlending() === false` · overlay `true` · 공유 `false` [실측].
- 원 설계의 「P3 단독 구름 비활성」 은 쓰지 않는다. 전제 7 (`NI_land` 에서 `P4 ≠ P2` 표본 하한) 은 §A11.10 보강 2 그대로다 — 채택안은 P4 를 건드리지 않으므로 전제는 건강판과 같은 값이다 [실측 `2083 px`, dev 선행 실측 `item1_changedPx_NI_land 2083` 과 일치].

**주입 유효성 전제** — 변이 결과를 쓰기 **전에** 같은 실행에서 확인한다. 하나라도 위배되면 그 변이 실행은 PASS/FAIL 이 아니라 **무효** (주입 도구 고장) 로 보고한다. 가드 본체의 「측정 불가」 전제가 아니라 D12 변이 하네스의 전제다.

| # | 확인 | 실측 (`a`) |
| --- | --- | --- |
| V1 | overlay 를 세기 `0` 으로 설치한 프레임 ↔ 설치 전 (P4) — full frame 변화 `0 px` (설치 자체의 부작용 없음) | `0 px` (3 변형 모두) |
| V2 | 구름 OFF · 불빛 OFF 페이지 (P2) 에 세기 `S` overlay 를 얹은 프레임의 `NI_land` 평균 기여 = P1 기여, 픽셀당 차이 `≤ 1 LSB` (overlay 가 불빛 항을 충실히 재현) | `0.11984` vs `0.11984` · 최대 `|Δlum| 0.00392` (= 1/255). `a-d1` `0.06173` vs `0.06172` · `a-d2` `0.03367` vs `0.03365` |
| V3 | 1 단계만 적용한 P3 프레임 ↔ P4 — full frame `0 px` (host 불빛 차단) | `0 px` |
| V4 | 6 단계 원복 후 ↔ 주입 전 P3 — full frame `0 px` | `0 px` |
| — | P3 판본 (1~5) ↔ P4 페이지에 overlay 만 얹은 판본 (M6b) — full frame `0 px` · 주입 전 대비 변화 `1662 px` | 둘 다 실측 |

즉 원본 (P3) → 변이 (1~5) → 원복 (6) 3단이 **같은 페이지에서** 성립했다 (`mn6-probe-p3inject-a.json`).

**퇴화 수렴 점검**

- 건강판 `R` = 불빛 픽셀 위 `(1 − α)` 의 기여 가중 평균이다 — [실측] 가중 평균 `0.74132` / `0.72693` / `0.71996` ≈ 건강판 `R`. 변이판 `R = 1` 은 `α` 와 무관하다. 둘이 같은 상수로 수렴하는 조건은 **불빛 ∩ 구름 픽셀의 기여 가중이 `0`** 인 경우 하나다. 그때 `K_OCC = (1 − R_baseline) / 3` 도 **같은 baseline 에서 함께 작아지므로** 건강판은 PASS 를 유지하고, 판별 여유가 `K_OCC` 대 C-4 반올림 이탈 `|1 − R|` 로 줄어든다 — **fail-open 방향 (여유 붕괴)** 이다. 이 방향은 새 임계가 아니라 **D12 MN-6 을 최종 상수로 실발화**해 잡고, baseline 실행에서 겹침 px · `K_OCC` · C-4 `R` 을 함께 인쇄한다 (§A11.17.5 조건 1). ⏩ **정정 (2026-09-14, cross-validate — §A11.17.8 고유 발견 1)**: 원 서술 「건강판이 `1` 로 올라가 D6 가 건강판을 FAIL — fail-closed」 는 §A11.17.2 머리말 (같은 실행 도출 시 건강판 PASS 는 산술상 자명) 과 모순이었다.
- 실측 범위에서 불빛 ∩ 구름 (`P1 ≠ P2` ∧ `P4 ≠ P2`) 은 `810` / `471` / `294 px`, 건강판 `R` 은 `0.72 ~ 0.74` 로 수렴 징후가 없다.
- 반대 방향 (변이판이 건강판 쪽으로 내려옴) 은 overlay 에 `(1 − α)` 가 곱해져야 하는데 레시피에 `α` 입력이 없다 (구조).
- 원안 C-1 은 퇴화 수렴이 아니라 **역방향 이탈**이다 — `a-d2` 에서 건강판 (`0.71949`) 보다도 아래 (`0.22501`) 로 내려간다.

#### A11.17.4 D6 판정량 — 정의 무변경, 정밀화 1건

- **판정량 무변경**: §A11.10 보강 2 그대로 — `R = mean_NI_land(lum(P3) − lum(P4)) / mean_NI_land(lum(P1) − lum(P2))`, 판정 `R ≤ 1 − K_OCC`, `K_OCC` = baseline 감쇠율 `(1 − R_baseline)` ÷ 3. 판별력 하한은 계약 결함 문장의 **문자 그대로의 부정**이다 — 「불빛이 구름 위에 그려지지 않는다」 ⇔ 구름 알파만큼 불빛이 감쇠된다 ⇔ `R < 1`. 그 결함의 합성식을 그대로 구현한 C-4 에서 `R = 1.0000x` 가 나왔다.
- **정밀화 1 — D2 선행 결합**: D6 는 **D2 PASS 뒤에만** 판정한다. 분모 (구름 OFF 불빛 기여) 가 `0` 근처면 비가 정의되지 않거나 8-bit 반올림이 지배한다. 불빛 소멸은 D2 가 FAIL 로 잡는 **제품 속성**이라 「측정 불가」 전제로 올리지 않는다 (#1215 X2 — 하네스 전제와 제품 게이트의 분리).
- **기각 — 판정 집합 축소**: `NI_land ∩ {P4 ≠ P2}` 에서 재면 `K` 여유가 커진다 [실측 `K` 예시 `0.16303` vs `0.08626`, 건강판 `R` `0.51090` · C-4 `0.99997`]. 그러나 판정 집합이 구름 제품 프레임으로 정의돼 구름 투명화 결함이 집합과 대상을 함께 옮기고 (#1197 M-i 인접), 채택안의 판별에 필요하지 않다.

#### A11.17.5 D1 파라미터 의존성

- **채택안 MN-6 의 FAIL — 측정 범위에서 D1 비의존.** `R = 1.00004 / 1.00007 / 1.00044`. `|1 − R|` 은 기여가 줄수록 커지지만 (8-bit 반올림의 상대 비중) `K` 예시보다 약 `200` 배 이상 작다 [도출 — 최소 여유 `a-d2` `0.09350 / 0.00044 ≈ 212`].
- **건강판 baseline (→ `K_OCC`) — 약하게 의존.** `R = 0.74121 / 0.72671 / 0.71949`. 기전은 「불빛 픽셀 위 `(1 − α)` 의 기여 가중 평균」 이다. 분포 noise 가 구름과 공간적으로 독립이면 게이트 영역의 구름 감쇠로 수렴한다 — 실측한 축은 `lo/hi` 뿐이다.
- **원안 C-1 — 강하게, 역방향으로 의존** (§A11.17.1 (iii)). 재설계가 필요했던 두 번째 이유다.
- **재실측이 필요한 조건** — 도출 규칙은 그대로 두고 수치만 다시 잰다:
  1. **D1 최종 승인 파라미터** — `K_OCC` 는 원래 승인값 baseline 에서 도출한다 (계약 임계 규칙). 그 baseline 실행에서 채택안 MN-6 의 `R` 과 V1~V4 를 **함께** 인쇄한다. 같은 실행에서 불빛 ∩ 구름 px (`P1 ≠ P2` ∧ `P4 ≠ P2`) · 판별 여유 `K_OCC / |1 − R_C4|` · `NI_land` 채널 포화 px 도 인쇄한다 — 앞 둘은 퇴화 (여유 붕괴) 의 조기 판독이고, 포화 px `> 0` 이면 §A11.17.1 (i) 상쇄의 전제 (clamp 미포화) 를 재확인한다. 판정은 D12 실발화가 하며 이 인쇄값에는 임계를 두지 않는다 (§A11.17.8).
  2. 승인 파라미터의 `NI_land` 평균 기여가 **`0.03365` 미만** (실측 최저, `a-d2`) — 반올림 이탈이 측정 범위 밖으로 커진다.
  3. 분포가 구름 noise 와 **상관을 가질 수 있는 변경** (패턴 교체 · `clusterMix` · 구름과 같은 입력 공간이나 주파수 사용), **또는 현행 분포와 구름 noise 가 이미 입력 공간 · 시드 · 격자 주파수를 공유하고 있음이 확인될 때** — 가중 평균 기전의 전제 (공간 독립) 가 흔들린다. ⏩ **술어 개정 (2026-09-18, §A11.19 합의 3)**: 뒤의 절은 신설이다. 변화량만 트리거로 쓰면 「현행 상태가 이미 전제를 깨고 있는 경우」 를 영구히 놓친다 (조건 5 에서 실제로 그 일이 났다 — §A11.17.9).
  4. **구름 파라미터** (`cover` · `opacity` · `frequency`) · **측정 JD** · 구름 drift 변경, **또는 현행 측정 JD · 카메라 리그에서 검증 대상 대역의 가시성 전제가 성립하지 않을 때** — `α` 분포가 바뀐다. ⏩ **술어 개정 (2026-09-18)**: 뒤의 절은 신설이고 **실제 사례가 있다** — §A11.18.1 의 극관은 카메라 고도 `beta = π/2` 고정 때문에 `NI` 대역 밖에 놓이는데, 아무도 JD·구름 파라미터를 「변경」하지 않으므로 원 술어로는 영구 침묵이었다.
  5. 레시피가 의존하는 **Babylon 내부 필드** (`_options` · `_floats` 계열 맵 · group 자동 depth clear) 가 엔진 업그레이드로 바뀜, 또는 **렌더 파이프라인 설정** (MSAA · 톤매핑 · 후처리 · 그룹 0 뒤에 그려지는 레이어 도입 · `renderingGroupId` 1 을 쓰는 제품 코드 등장) 변경, **또는 현행 값이 `V2` 의 전제를 깨는지** — `V2` 가 먼저 깨지는 자리다. ⏩ **술어 개정 (2026-09-18, §A11.17.9)**: 뒤의 절은 신설이다. **이 조건은 원인 (MSAA) 을 이름으로 담고도 발화하지 않았다** — MSAA 는 처음부터 켜져 있고 「변경」되지 않았기 때문이다.

#### A11.17.6 앞 절과의 관계 (원문 소급 수정 `0`)

- §A11.10 계약 변이 표 MN-6 행 — 주입과 기대값 미확정 문구를 본 절 §A11.17.3 이 **대체**한다. 기대 「D6 FAIL」 과 전제 7 은 유지된다.
- §A11.10 보강 2 「구름의 가산 색은 ON/OFF 차분에서 상쇄된다」 — 실측으로 **확인** (§A11.17.1 (i)).
- §A11.14 「MN-6 주입 시 D6 판정량의 부호」 — **해소**. dev 실측 `−0.02608` 을 본 실측이 같은 값으로 재현했다.
- §A11.16 수용 1 — 교란의 존재는 확인했다. 처방은 「기대값을 부호에서 도출」 이 아니라 **주입 교체**다 (부호가 음이면 원안은 구조적으로 미검출이고, 양이더라도 D1 밀도에 의존한다).
- 계약 #1226 D12 MN-6 행 「Q2=(A): 합성을 구름 블렌드 뒤로 옮기는 동형 주입 → D6 FAIL」 — 문면 그대로 성립한다. 계약 변경 없음.

#### A11.17.7 미확인 (실행되지 않은 것 — 근거로 인용 금지)

- CI 렌더러 (GitHub Actions swiftshader) 에서의 위 실측값 — 전부 로컬 swiftshader, 변형당 1회 (+ 건강판 재로드 1회)
- WebGPU · 실 GPU 에서 overlay 레시피의 거동 (group 1 depth 재사용 · `ALPHA_ADD`)
- **D1 최종 파라미터** — `a-d1` · `a-d2` 는 `lo/hi` 만 바꾼 대리다. 황혼 폭 · 색 · `clusterMix` · 주파수 · 패턴 변경은 재지 않았다
- JD `2451808.0` 외의 JD
- C-2 (P3 · P4 양쪽 구름 비활성) 의 `exit 2` — M6a ↔ P1 픽셀 동일에서 도출했을 뿐 실행하지 않았다
- C-5 (CPU 합성) — 실행하지 않았다
- Babylon `ShaderMaterial.clone()` 이 기본적으로 `_options` 를 공유하는지 (레시피는 복사를 강제했다)
- mid LOD · fade 창 · `?rotate` ON 에서 overlay 레시피의 거동 — focus `high` 정착 프레임만 쟀다
- 백색 표면 점검에서 disk 중 `R ≠ 255` 인 `271 px` 의 위치 (`NI_land` 잔차 `≤ 2e-5` 라 판정 집합 영향은 없다고 본다 — 도출)
- overlay 설치가 **다른 기존 가드**와 결합하는지 — 변이 하네스 전용이라 기존 가드 실행 경로에는 들어가지 않는다 (구조)

#### A11.17.8 교차검증 반영 사항 — **반영 완료** (agy 2026-09-14, Accepted 전이)

**호출 전 Claude 편향 셀프 체크** ([cross-validate-protocol.md](../guides/cross-validate-protocol.md) §5):

- **낙관적 일정** ✓ — 일정 주장이 없다. 남은 왕복 (D1 재승인 · cross-validate) 은 본 절 결정과 독립이다.
- **결합 간과** △ 미통과 — 레시피가 scene 설정 (group 1 자동 depth clear) 을 바꾼다. V1 이 full frame 부작용 `0` 을 보지만 focus `high` 한 프레임에서만이다.
- **폐기 프레이밍** ✓ — C-1 기각은 3 변형 실측 수치로만 근거를 댔다.
- **순수주의** △ — 채택안은 Babylon 내부 필드 (`_options` · `_floats` 계열) 에 의존한다. 「공개 API 만」 원칙과 부딪칠 수 있어 주입 유효성 전제 V1~V4 로 보완했다. 외부 검토가 필요하다.

**메인이 cross-validate 프롬프트에 넣을 명시 질문 (제안)**:

1. C-4 가 결함 문장 「불빛이 구름 위에 그려짐」 의 합성식과 동형이라는 논증 (§A11.17.3) 의 빈틈 — 특히 clamp · 8-bit 반올림 순서가 달라지는 지점
2. 건강판 판정량에서 구름 자체 휘도가 상쇄된다는 실측 (§A11.17.1 (i)) 이 **clamp 포화 픽셀**이 생기는 파라미터에서도 유지되는가
3. 재실측 조건 5종 (§A11.17.5) 의 누락 — 특히 퇴화 수렴 (불빛 ∩ 구름 가중 → `0`) 을 D1 승인 단계에서 조기 감지할 방법

---

- **호출**: `cross_validate.sh architecture` (outcome `applied`, plan-bypass 가드 diff empty). 입력 = §A11.17 절 전체 + 원자료 README + 계약 D6 · MN-6 원문 (구조 경계 발췌, 필수 토큰 grep 확인). 병행 dev 체크아웃 보호를 위해 유휴 worktree 에서 실행했다.
- **Claude 사전 분석**을 agy 결과 열람 **전에** 따로 기록했다 (편향 대조용 — 아래 「고유 발견 (Claude)」).

**합의 (반영)**

1. C-1 · C-2 · C-3 · C-5 기각과 C-4 채택의 합성식 논증 (§A11.17.3) — 양측 동의.
2. clamp · 8-bit 순서 (명시 질문 1) — C-4 는 `clamp(clamp((1−α)S + αK) + L)` 이라 결함식 `clamp((1−α)S + αK + L)` 와 중간 clamp 한 번이 다르다. `NI_land` 는 밤면이라 중간 항이 포화에서 멀고, 실측 `R − 1 ≤ 0.00044` 가 1 LSB 양자화 누적의 크기와 맞는다 — 판별에 영향 없음.
3. 구름 자체 휘도 상쇄는 **clamp 포화 픽셀에서 깨진다** (명시 질문 2) — `P3` 가 포화하면 `P3 − P4 < (1−α)L` 이 되고 `αK` 가 잔차로 남는다. §A10/§A11.10 보강 2 의 「clamp 미포화 전제」 가 이미 조건으로 달려 있다.
4. 주입 원복 계약 보강 (agy 구조 [MAJOR]) — 레시피 1~5 중 예외가 나면 6 이 돌지 않는다 → 하네스는 1~5 를 `try`, 6 을 `finally` 에서 실행한다. ⚠️ `try` 안의 `process.exit` 는 `finally` 를 건너뛴다 (#940) — 판정 종료 코드는 `finally` 뒤에서 낸다.

**이견 (근거와 함께 처분)**

1. agy **[CRITICAL] 텍스처 공유 파괴** (`overlayMat.dispose()` 가 host 텍스처를 해제) — **기각.** Babylon `9.19.0` `ShaderMaterial.dispose(forceDisposeEffect, forceDisposeTextures, notBoundToMesh)` 는 `forceDisposeTextures` 가 참일 때만 `_textures` 를 `dispose()` 하고, 기본 (`undefined`) 에서는 자기 맵 참조만 비운다 [소스 확인 — `Materials/shaderMaterial.pure.js`]. 원복 후 full frame `0 px` (V4) 도 host 텍스처가 살아 있음을 보인다 [실측]. 다만 인자를 명시하는 것은 비용이 없어 **레시피에 `dispose(false, false)` 로 적는다** (거동 불변, 코드가 의도를 말하게 함).
2. agy **[CRITICAL] 렌더 그룹 설정 원복 누락** (`setRenderingAutoClearDepthStencil(1, …)` 을 6 에서 되돌리지 않음) — **지적은 수용, 등급은 기각.** 제품 코드에서 `renderingGroupId` 를 0 이 아닌 값으로 쓰는 곳이 `0` 건이다 [grep — `packages/core/src` · `apps/web/src`, 명시 대입은 starfield `0` 뿐]. 그래서 그룹 1 자동 depth/stencil clear 설정은 overlay dispose 뒤 어떤 draw 에도 닿지 않고, V4 `0 px` 와 정합한다. 후속 측정 오염 가능성은 **그룹 1 을 쓰는 코드가 생길 때**만 생긴다 → 레시피 6 에 Babylon 기본값 복원 `setRenderingAutoClearDepthStencil(1, true, true, true)` 을 추가한다.
3. agy 「`NI` 의 밤면 조건 (`ndl ≤ −0.15`) 이 포화 부재를 보장한다」 — **기각.** 포화원은 표면·구름이 아니라 **불빛 자신**이다. 1차 D1 후보 `b` 에서 밤면 육지 채널 포화 `640 px` 가 실측됐다 (dev Phase 1). 따라서 포화 부재는 밤면이라서 자동으로 참이 아니라 **D1 파라미터에 달린 제품 속성**이다 → 「측정 불가」 전제로 올리지 않고 (#1215 X2), baseline 도출 실행의 **인쇄 항목**으로 둔다 (아래 재실측 조건 1 보강).
4. agy 퇴화 수렴 조기 감지 — 겹침 지표 `Ω` 에 「최소 유효 픽셀 `≤ 50 px`」 임계 + `WARN` — **지표 인쇄는 수용, 임계는 기각.** `50` 은 도출 근거가 없는 새 임계다 (계약 「수치 발명 금지」). 겹침 px 와 판별 여유를 baseline 실행에서 **인쇄**하고, 판별 가능 여부는 D12 MN-6 실발화가 정한다 (아래 고유 발견 1).
5. agy 재실측 누락 조건 — **KTX2/Basis 텍스처 압축은 기각** (본 기능은 텍스처 `0` — 절차 셰이더, ADR 「에셋 0」 원칙). **MSAA · 톤매핑 · 후처리 · 그룹 0 뒤에 그려지는 대기/후처리 레이어 도입은 수용** — 조건 5 를 「Babylon 내부 필드」 에서 「엔진 내부 필드 **또는 렌더 파이프라인 설정**」 으로 넓힌다.
6. agy `overlayMat.disableDepthWrite = true` 명시 — **수용 (거동 근거는 정정).** §A10.5 실측상 이 플래그는 블렌드 draw 에서 **무효**다 (구름에서 `false`/`true` 바이트 동일). agy 가 댄 「그룹 1 depth 덮어쓰기 방지」 효과는 없다. 같은 절의 규약 — 거동이 같아도 코드가 엔진의 실제 거동을 말하게 명시한다 — 에 따라 레시피 3 에 적는다.

**외부 모델 고유 발견**

1. 그룹 설정 원복 · 예외 안전성 — 위 합의 4 · 이견 2 로 처분.
2. overlay 가 host 만 복제 (LOD 메시 미포함) — §A11.17.7 미확인 「mid LOD · fade 창」 과 같은 축이다. 변경 없음.

**고유 발견 (Claude — agy 미검출)**

1. **「퇴화 수렴 = fail-closed」 논증이 §A11.17.2 머리말과 모순된다 (본 절에서 정정).** 머리말은 `K` 를 같은 실행의 건강판에서 도출하면 「건강판 PASS 는 산술상 자명」 이라 적었다. 그런데 퇴화 점검은 불빛 ∩ 구름 가중 → `0` 이면 「건강판 R → 1 → D6 가 건강판을 FAIL」 이라 적었다. 실제 가드에서 `K_OCC` 는 D1 승인 baseline 에서 도출되는 상수라, baseline 자체가 퇴화하면 `K_OCC = (1 − R_baseline)/3` 도 **같이 작아진다** — 건강판은 여전히 PASS 하고, 판별 여유는 `K_OCC` 대 C-4 의 반올림 이탈 `|1 − R|` 로 줄어든다. 즉 퇴화의 실제 모습은 **판별 여유 붕괴 (C-4 가 `R ≤ 1 − K_OCC` 로 통과 — fail-open 방향)** 이다. 이를 잡는 것은 새 임계가 아니라 **D12 MN-6 을 최종 상수로 실발화**하는 것이고 (계약에 이미 있다), 조기 판독을 위해 baseline 실행에서 겹침 px · `K_OCC` · C-4 `R` 을 함께 인쇄한다. agy 는 명시 질문 3 에서 문서의 「건강판 FAIL」 프레이밍을 그대로 이어받았다 — 명시 질문이 문서 프레이밍을 운반한 **앵커링**으로 본다.
2. **재실측 조건 2 는 D1 3차 (군집화) 에서 발화 가능성이 높다** [추론]. 2차 `a3` 의 켜진 면적이 `a` 대비 `0.21` 이었고 군집화는 면적을 더 줄이는 방향이다. 조건 2 발화 시 조건 1 인쇄 항목으로 판별 여유를 먼저 본다.
3. C-4 는 제품 코드로 도달할 수 없는 합성 결함이다 (§A11.17.2 ⚠️ 인정). 계약 D12 문면을 충족하므로 문제는 아니나, Q2=(A) 에서 D6 가 **실제로 막는 제품 회귀**와의 대응 — 구름 알파 소실은 E10 양성 대조 `exit 2`, 구름 shell 정렬 변경은 D6 비 변화 — 는 여기 기록만 한다 [추론, 미실측].
4. 조건 5 (엔진 업그레이드) 의 조기 감지 수단은 V1~V4 뿐이고, 이는 변이 하네스 실행 때만 돈다. 엔진 업그레이드 PR 에서 MN-6 재실증을 강제하는 배선은 없다 — 기록만 (범위 밖, 실피해 관측 전 이슈화하지 않음).

**Claude 편향 셀프 체크**

- **낙관** — 레시피 보강 3건 (`disableDepthWrite` · 그룹 설정 복원 · `dispose` 인자) 은 **실행하지 않았다.** 거동 불변을 소스·§A10.5 실측에서 도출했을 뿐이다 → dev 가 D12 구현 시 V1~V4 를 보강 레시피로 재실측하고, 하나라도 위배되면 해당 보강을 철회한다.
- **결합 간과** — 이견 2 의 「그룹 1 사용 `0` 건」 은 현재 코드 grep 이다. 그룹 1 을 쓰는 코드가 생기면 조건 5 로 재실측한다.
- **순수주의** — 내부 필드 의존은 유지한다 (V1~V4 로 무효 판정이 먼저 난다). 공개 API 대체는 재지 않았다.

**전이**: 위 반영 (정정 1 · 레시피 보강 3 · 재실측 조건 1·5 보강) 후 **Provisional → Accepted (cross-validate 2026-09-14)**.

#### A11.17.9 V2 전제 술어 재정의 — **Accepted** (cross-validate agy 2026-09-18, §A11.19 반영 완료)

> ⚠️ **이 절의 초판 (2026-09-18 Provisional) 처방은 cross-validate 와 후속 실측으로 반증됐다.** 반증된 것은 **처방**이고, 원인 규명 (MSAA 4x resolve) 은 그대로 유효하다. 무엇이 어떻게 뒤집혔는지는 아래 §「초판 처방의 반증」 에 남긴다 — 회수 키이므로 지우지 않는다.

**발화 경위.** D1 최종 승인값 `g1` 의 군집 게이트는 분포 패턴 변경이므로 §A11.17.5 **재실측 조건 3** 을 발화시켰다. 그 재실측에서 `V1` · `V3` · `V4` 는 충족이고 변이도 픽셀을 `988` 바꾸는데 **`V2` 만** 위배됐다 — 4회 전건 (`repeat2` · `repeat3` · `MN6_SKIP_DEPTH_WRITE=1` 판본 포함) `exit 2`.

[실측 `docs/reports/1226-night-lights/phase2/mutations/mn6.log:21`] `V2` = overlay 기여 `0.038509` vs P1 `0.038502` · 최대 `|Δlum| 0.005059` · **1 LSB 초과 `1 px`**. §A11.17.3 원문의 `V2` 실측 (후보 `a`) 은 최대 `|Δlum| 0.00392` (= 1/255) 로 정확히 1 LSB 였다 — `g1` 에서 `≈ 1.3/255` 로 올라가 술어 `≤ 1 LSB` 를 넘겼다.

**원인 — MSAA 4x resolve. 개입 실험으로 확정.**

환경 [실측 `diag/m1b-mn6-quant.log`]: `ANGLE (Vulkan 1.3.0 SwiftShader)` · **`gl.SAMPLES 4`** · `SAMPLE_BUFFERS 1` · post-process `0` · tone mapping `false` · DPR 1 · renderWidth = canvas = 스크린샷 (스케일 `1`).

- 문제 픽셀은 좌표 `(701, 395)` 하나다. `ndl −0.583147` · `ndv 0.694246` · `r/R 0.7197` — **terminator 도 disk 윤곽도 아니다** (경계는 `ndl 0` · `r/R 1`). 실제 정체는 밝은 불빛 군집 경계 + **삼각형 경계**다: sub-pixel faceId 가 `2739` · `2740` **두 개**이고 이웃 `(702,395)` 이 10배 이상 밝다 (국소 기울기 `76`, `NI_land` 평균 `18.51`).
- **3방향 분해** [실측] — `P2 = q(S)` · `H = q(S+N)` (= P1, full frame `0 px` 로 동일) · `NA = q(N)` (불빛 항만) · `O` = overlay 2-pass:
  - `d1 = (H − P2) − NA = [+1, −2, −1]` — **host 단일 패스 자신이 이미 분해 불가**. 히스토그램 `{0:3701, 1:402, 2:1}`
  - `d2 = (O − P2) − NA = [0, 0, 0]` — **overlay 는 host 의 불빛 항을 완전 재현**. 히스토그램 `{0:4087, 1:17}` (MSAA 켜진 채로 전량 `≤ 1 LSB`)
  - ⇒ `V2` 가 실패한 원인은 overlay 결함이 아니라 **비교 기준 `P1` 자체가 2 LSB 흔들리는 것**이다.
- **개입** [실측 `diag/m1e` · `m1f`] — `HTMLCanvasElement.prototype.getContext` 후킹으로 `antialias:false` (`glSamples 0` 확인) 하면 2 LSB 픽셀이 소멸하고 `V2` 가 `0 px` 로 통과한다. `d2` 도 `{0:4104}` 로 전량 `0`.
- **배제** [전부 실측] — `gl.disable(DITHER)` 시 히스토그램·대상 픽셀 비트 동일 (Vulkan 백엔드에 dither 상태 없음과 일치) / `readPixels` 3×3 블록이 PNG 값과 동일 (캡처·합성 경로 무관) / Geometry 객체 공유 + overlay world matrix 가 host 와 원소 전부 동일 (기하 차이 없음) / `MN6_SKIP_DEPTH_WRITE=1` 로 §A11.17.3 보강 1 을 철회해도 같은 값 (§A10.5 「블렌드 draw 에서 무효」 와 일치) / `d2 = 0` 이 정렬·깊이 축도 배제한다.
- **강도 의존성이 단조가 아니다** [실측] — `0.45` → `0 px` · `0.9` → `1 px` · `1.8` → `0 px`. 반올림 knife-edge다. ⇒ **`> 1 LSB px == 0` 은 MSAA 하에서 구조적으로 보장되지 않는다.**
- 이 기전은 **서로 다른 합성 경로 2개를 비교하는 술어에만** 걸린다. `D3` · `D5` 는 같은 경로의 두 프레임 비교라 무관하다 [실측 — 전 실행 `0 px`].

**⚠️ 조건 5 는 원인을 이름으로 담고도 발화하지 않았다.** §A11.17.8 이견 5 (agy) 가 MSAA 를 조건 5 에 넣게 했으나 술어가 「**도입** · **변경**」 이었다. MSAA 는 이 저장소에서 **처음부터 켜져 있고 바뀌지 않았다** (`packages/core/src/engine/engine-factory.ts:43` `new Engine(canvas, true, …)` · `:30` `antialias: true`). ⇒ 조건 5 의 술어를 **「변경」 + 「현행 값이 전제를 깨는지」** 양쪽으로 넓혔다. 「가드 술어가 계약보다 좁다」 의 변형이고, 여기서는 **트리거를 변화량으로 쓴 것**이 축이었다.

⏩ **cross-validate 가 같은 결함을 두 곳 더 찾았다 (§A11.19 합의 3)** — 조건 **3** (분포 ↔ 구름 noise 상관) 과 조건 **4** (구름 파라미터 · 측정 JD) 도 「변경」만 트리거로 썼다. 특히 조건 4 는 **실제 사례를 이미 갖고 있었다**: §A11.18.1 의 극관이 카메라 고도 고정 때문에 `NI` 대역 밖에 놓이는데, 아무도 JD 를 「변경」하지 않으므로 영구 침묵이었다. 세 조건 모두 §A11.17.5 에서 개정했다.

**초판 처방의 반증**

초판은 `V2` 를 **`V2-a`** (`d2 = (O − P2) − NA` 의 `> 1 LSB px == 0`, 주판정) + **`V2-b`** (`O ↔ P1` 의 `> 1 LSB px ≤ 3`, 백스톱) 로 나누고 `d1` 을 진단 인쇄로 두었다. 세 갈래로 반증됐다.

1. **`V2-b` 임계 `3` — 「의사 형식주의」 (agy [High], 수용).** 원 관례 `K_OCC = (1 − R_baseline)/3` 의 `/3` 은 *물리적 감쇠율*의 유의 변위 한계를 잡는 안전율인데, 이를 단일 관측 정수 `1` 에 곱한 `1 × 3` 은 형식만 빌린 것이다 — `1` 은 표준편차가 아니라 서브픽셀 knife-edge 좌표 `(701,395)` 한 곳의 이산 아티팩트다. 구면 메시에는 폴리곤 경계가 수천 개 있어 JD·카메라·텍스처 변경으로 오차 픽셀이 튈 수 있다.
2. **`NI_land` 한정이 누출 결함을 원천적으로 놓친다 (agy [High], 실측 실증).** `V2-a` · `V2-b` 가 **둘 다** `NI_land` (4104 px) 안만 본다. `V1` 은 세기 `0` 으로 설치해 누출이 구조적으로 `0` 이고 `V4` 는 원복 후이므로, **세기 `S` 에서 `NI_land` 밖을 보는 술어가 없었다.** [실측 `diag/m1j-leak-scope.log`] 주간 반구 `21×21` 사각형에만 기여를 더하는 누출 고장 (게이트·`nightFactor` 우회) 에서 `NI_land` 판정량이 **건강판과 완전히 같다** (`> 1 LSB` `1` · `≥3` `0` · 성분 `0` · `d2` `0` · 상대오차 `0.0184 %`). `disk` 로 넓히면 `442 px` (`≥3` `441` · 단일 성분 크기 `441`) 로 FAIL 한다.
3. **`d2` 는 범위를 넓힐 수 없다 (실측, 기전 확정).** `NA` 는 disk **안에서만** 순수 불빛 기여이고 밖에서는 **배경** (clear color `(8,9,13)` + starfield) 이다. 따라서 `d2 = (O − P2) − NA ≈ −배경` → 건강판 `disk` `271 px` · full frame **`891,103 px`** (배경 픽셀 전량). 확장하려면 배경을 뺀 기준 프레임이 필요하고 현 레시피는 그것을 만들지 않는다. ⇒ `V2-a` 를 주판정으로 두는 한 위 2번을 닫을 수 없다.

부수로 **`d1` 연동 동적 임계** (agy 대안 A) 도 기각했다 — 허용치를 다른 측정량에 연동하면 **그 측정량이 새 공격면**이 된다. [실측] `NA` 고장이 `d1` 을 `172` / `511` / `507` 로 부풀리므로, `NA` 주입이 틀어진 상태에서 허용치가 `173~512` 로 열려 L1′(`12`) · L1(`17`) · L2(`116~384`) · 전역 a(`172`) · 전역 b(`444`) 까지 통과할 수 있다 [도출].

**확정 — `V2` = `O ↔ P1` 을 `disk` 범위에서, 술어 둘, `NA` 불도입** (사용자 결정 2026-09-18)

**핵심 논거 (구조)**: `O ↔ P1` 이 같으면 `(O − P2) = (P1 − P2)` 이고 우변은 host 의 불빛 기여다. 즉 **「overlay 기여 = host 기여」 가 `NA` 없이 직접 따라온다.** 초판이 `NA` 를 들인 이유는 「건강판 `0`」 을 얻기 위해서였는데, 아래 술어가 `NA` 없이 그것을 달성한다.

| # | 술어 (판정 집합 = `disk`, `n 30768`) | 건강판 | 잡는 형태 |
| --- | --- | ---: | --- |
| **V2-①** | `O ↔ P1` 의 **`chMax ≥ 3` 인 px `== 0`** | **`0`** | **오차 크기** — MSAA resolve 실측 상한이 `2 LSB` 이므로 `3` 이상은 신호다 |
| **V2-②** | `O ↔ P1` 의 `> 1 LSB` 픽셀에서 **크기 `≥ 2` 인 4-이웃 연결 성분 `== 0`** | **`0`** | **공간 구조** — MSAA 오차는 고립 1픽셀로만 나타난다 [실측 건강판 성분 히스토그램 `{1: 1}`] |
| (진단 인쇄 — 술어 아님) | `> 1 LSB` px 계수 · `chMaxHist` · 최대 `\|Δlum\|` · 평균 기여 상대오차 | `1` · — · `0.005059` · **`0.0059 %`** (`disk`) | 위배 시 판독용 |

- **새 임계 `0` 개.** 둘 다 `== 0` 이고, 두 상수 (`3` · `2`) 는 임계가 아니라 **MSAA 오차의 실측 상한** (`chMax ≤ 2`) 과 **최소 비고립 크기** (`2`) 다. §A11.17.8 이견 4 의 「수치 발명 금지」 를 위반하지 않는다. ⏩ **보강 (2026-09-18, reviewer 권고)**: 두 술어가 **`== 0` 불변성 검사**이므로 표본이 비면 증거 `0` 으로 통과한다 (#1201 §감사 시그니처 2 동형 — reviewer 가 `v2.n` 을 보는 판정부가 없음을 `git grep` 으로 적발했다). `v2.n === 0` 을 **「측정 불가」** 로 올렸다 — 임계가 아니라 **공집합 판정**이라 위 「새 임계 `0` 개」 는 유지된다.
- ⚠️ **진단 인쇄의 상대오차는 두 범위를 함께 낸다** — 판정 집합이 `disk` 라 그 범위 값은 `0.0059 %` 이고, ADR·보고서가 인용해 온 `NI_land` 값 `0.0184 %` 도 계속 재현되도록 둘 다 인쇄한다 (새 프레임·새 상수 없이 이미 찍는 게이트 맵만 재사용). 위 표의 셀은 **판정 집합 기준**이다.
- **범위가 `disk` 인 근거** [실측 `diag/m1i-conn-scope.log`]: `O ↔ P1` 의 건강판 기준선이 `NI_land` (`n 4104`) → `disk` (`30768`) → full frame (`921600`) 에서 **완전히 불변**이다 — 같은 한 픽셀 `(701,395)` 뿐이고 `≥3` 과 「성분 ≥2」 는 세 범위 전부 `0`. 표본이 `225배` 커져도 MSAA 꼬리가 늘지 않았다. `disk` 를 고른 것은 full frame 이 starfield·배경을 판정 집합에 들이는 데 비해 이득이 없기 때문이다 (누출 고장은 `disk` 에서 이미 `442 px` 로 잡힌다).
- **둘을 함께 두는 이유 — 검출 토대가 다르다.** [실측] 같은 `≥3` 술어가 `O↔P1` 에서는 전역 `S×1.01` 을 `10` 으로 잡는데 `d2` 에서는 `0` 으로 **놓친다** (그 고장의 `d2` 는 `2` 에 `172 px` 이 몰려 있다). 즉 **작지만 뭉친 오차**는 크기 술어의 사각이고, 그 형태를 V2-② 가 잡는다 (그 판본의 성분 크기 ≥2 가 `29` 개). 역으로 큰 오차가 흩어져 있으면 V2-① 이 잡는다. 각각 단독으로도 측정한 전 고장을 잡지만 (아래 격자) 사각의 방향이 직교하므로 둘을 남긴다 — 임계 증가가 `0` 이라 비용이 없다.
- **`NA` 불도입으로 함께 닫힌 것** — 새 주입 경로 `0` 이므로 (i) 「전제의 전제」 (주입이 틀리면 전제가 무의미해지는 회귀) 가 성립하지 않고 (ii) cross-validate 가 [High] 로 지적한 **「`NA` 와 `O` 가 같은 결함을 공유하면 차분 술어가 눈이 먼다」 축이 소멸**하며 (iii) 「`d1` 을 술어로 올릴지」 논쟁도 소멸한다. 초판이 `V2-b` 를 백스톱으로 둔 이유가 (ii) 였는데, `NA` 를 쓰지 않으면 막을 대상 자체가 없다.
- **CI 리스크 없음** [실측] — `V2` 는 D12 변이 하네스 전용이고 CI 는 `INJECT` 없이 기본 모드만 돌린다 (`.github/workflows/shader-pixel-guard.yml:215-220` — 같은 파일 `:214` 주석이 「변이 주입은 두 번째 서버 · 소스 변이가 필요해 CI 에 배선하지 않는다」 로 선언한다). 따라서 §A11.17.7 의 「CI 렌더러 미확인」 은 `V2` 판정에 닿지 않는다. ⚠️ cross-validate 는 이를 「본말전도 — 본 ADR 의 목적이 향후 D12 를 CI 게이트로 안착시키는 것」 이라 반박했으나 **기각한다**: D12 의 CI 배선 불가는 계획이 아니라 **구조적 제약** (두 번째 서버 + 소스 재빌드) 이고 계약은 「PR 시점 1회 의무」 로 규정한다 (§A11.19 이견 2). 단 같은 지적에 딸린 **로컬 렌더러 변동** 우려는 유효하고, 위 두 술어가 그것까지 흡수한다 (기준선이 범위·표본 수에 불변).

**판별력 격자 (a) — `NI_land` 범위 실측** [`diag/m1d` · `m1g` · `m1h` · `m1i` · `m1j`] — `n 4104` (건강판 lit `655`). 「영향 px」 = 고장 overlay 프레임이 건강 overlay 프레임과 8-bit 채널이 다른 픽셀 수. `V2-①` = `O↔P1` 의 `chMax ≥ 3` · `V2-②` = `O↔P1` `>1 LSB` 의 크기 ≥2 성분 수 · 참고로 기각한 `(F)` (`d2 > 1 LSB`) 와 `(C)` (상대오차) 를 함께 싣는다.

| 고장 | 영향 px | **V2-①** | **V2-②** | `(F)` | `(C)` | `d1` |
| --- | --: | --: | --: | --: | --: | --: |
| **건강** | `0` | **`0`** | **`0`** | `0` | `0.0184 %` | `1` |
| 전역 — `S×1.01` | `445` | `10` | `29` | `172` | `1.0424 %` | `1` |
| 전역 — `S×1.05` | `557` | `376` | `37` | `439` | `5.0097 %` | `1` |
| 전역 — `ALPHA_COMBINE` | `4104` | `4104` | `7` | `4104` | `132.65 %` | `1` |
| 국소 — 주파수 `×(1+1e-4)` | `278` | `60` | `23` | `113` | **`0.0809 %`** | `1` |
| 국소 — 주파수 `×(1+5e-4)` | `359` | `216` | `54` | `267` | **`0.4627 %`** | `1` |
| 국소 — 주파수 `×(1+2e-3)` | `440` | `352` | `68` | `386` | `2.2347 %` | `1` |
| 국소 — 밝은 `7×7` kill | `19` | `15` | `1` | `16` | `1.2998 %` | `1` |
| 국소 — 어두운 `7×7` kill | `14` | `10` | `2` | `11` | **`0.2062 %`** | `1` |
| **누출 A — 주간 반구** | **`0`** | **`0`** ❗ | **`0`** ❗ | **`0`** ❗ | `0.0184 %` ❗ | `1` |
| 누출 B — `lightGate = 1.0` | `44` | `35` | `9` | — | `2.9014 %` | `1` |
| 전제 — `NA` strength `×1.01` | `0` | `0` | — | `172` | `0.0184 %` | **`172`** |

- **`NI_land` 범위에서는 누출 A 를 어떤 술어도 잡지 못한다** (❗ 행 — 전 판정량이 건강판과 동일). 그것이 범위를 `disk` 로 넓힌 이유다.
- **L2 계열의 `chMax` 꼬리** [실측] `{… 6:3}` / `{… 33:1}` / `{… 116:1}` — 미세 변조라 `1~2` 에 머물 것이라는 예상은 **반증됐다** (메인 우려, §A11.19 Claude 셀프 체크 1).
- ⚠️ `V2-②` 열의 성분 수는 **`NI_land` 범위 실측**이다. `disk` 범위의 고장별 성분 수는 전량 재지 않았다 — 고장 픽셀이 `NI_land` ⊂ `disk` 이므로 **`disk` 값은 이 값 이상**이다 [도출, 단조성]. 건강판과 누출 A 만 `disk` 에서 직접 쟀다 (아래 (b)).

**판별력 격자 (b) — 범위 확장 실측** [`diag/m1i` · `m1j`]

| 판본 · 범위 | n | `O↔P1 > 1` | **`V2-①`** | **`V2-②`** | `(F)` = `d2 > 1` |
| --- | --: | --: | --: | --: | --: |
| 건강 · `NI_land` | `4104` | `1` | `0` | `0` | `0` |
| 건강 · **`disk`** | `30768` | `1` | **`0`** | **`0`** | `271` |
| 건강 · full frame | `921600` | `1` | `0` | `0` | `891103` |
| 누출 A · `NI_land` | `4104` | `1` | `0` | `0` | `0` |
| 누출 A · **`disk`** | `30768` | `442` | **`441`** | **`1`** (크기 `441`) | `712` |
| 누출 A · full frame | `921600` | `442` | `441` | `1` | (무효) |

- 누출 A 는 `ndl ≥ 0.15` 영역에만 기여를 더하므로 `NI_land` (`ndl ≤ −0.15`) 와 **교집합이 구조적으로 `0`** 인 순수 누출이다. 주입 4중 실증 (치환 `1/81` 청크 · 페이지에서 읽은 실제 셰이더 소스 확인 · **host 3 프레임 full frame `0 px`** · 마커 없는 음성 대조 `0 px`).
- 누출 B (`lightGate = 1.0`) 는 해안선·극관 계조에서 게이트가 올라가 `NI_land` 도 `44 px` 건드리므로 현행 범위가 **우연히** 잡는다. 누출의 `1480 / 1521 px` 은 범위 밖이다. `DI` 가 `0` 인 이유는 `nightFactor` 가 `ndl ≥ 0` 에서 정확히 `0` 이라 게이트만 열어도 주간 누출이 생기지 않기 때문 — 그래서 순수 주간 누출을 재려면 누출 A 처럼 `nightFactor` 까지 우회해야 한다.

국소 고장의 주입 유효성은 4중으로 실증했다 [실측] — 셰이더 치환 `1/81` 청크 (0건이면 throw) · 페이지에서 읽은 실제 셰이더 소스 확인 · **host 3 프레임 (`P2` · `NA` · `H`) 불변 `0 px`** · 마커 없는 음성 대조가 건강판과 동일. 마커는 `craterDepth` (rocky 분기에서 출력 영향 `0` 인 uniform) 를 썼다 — `sunIntensity` 계열을 게이트로 쓰면 `NA` 프레임 (`sun 0`) 이 **같은 서명**이라 V2-a 가 구조적으로 눈이 먼다.

**기각한 후보**

1. **(C) 평균 기여 상대오차 `≤ 0.5 %` — 기각. fail-open 이 실측됐다.** 위 격자에서 **고장 3종** (주파수 `1e-4` · `5e-4` · 어두운 kill) 이 통과한다. 사각의 축은 「국소성」이 아니라 **「손실 픽셀의 기여 몫」과 「부호 상쇄」** 다 — 같은 `7×7` 사각형인데 기여 합이 5.8배 차이 나 밝은 쪽은 `1.2998 %` (FAIL) · 어두운 쪽은 `0.2062 %` (통과) 이고, 주파수 변이는 일부가 밝아지고 일부가 어두워져 평균이 보존되면서 `278 px` 를 바꾼다. ⚠️ 이 반증은 **메인이 「국소 완전 손실이면 평균이 통과할 것」 이라는 [추론] 으로 요청한 측정에서 나왔고, 추론의 결론은 맞았으나 기전은 정정됐다.**
2. **`(F)` `d2 > 1 LSB px == 0` — 기각 (초판의 주판정).** `NI_land` 에서는 성립하나 **범위를 넓힐 수 없어** 누출 A 를 구조적으로 놓친다 (위 §초판 처방의 반증 3). `NA` 주입이라는 새 경로를 요구하는 것도 비용이다.
3. **`(i′)` `d2` 에 `chMax ≥ 3` 적용 — 기각. fail-open 이 실측됐다.** 전역 `S×1.01` 의 `d2` 는 `2` 에 `172 px` 이 몰려 `≥3` 이 **`0`** 이다. 같은 술어가 `O↔P1` 에서는 `10` 으로 잡는다 — `O↔P1` 은 `d1` 반올림 잡음이 신호에 더해져 일부를 `3` 으로 밀어올리고, `d2` 는 잡음이 조용해 (`17 px at 1`) 신호가 `2` 에 머문다. **잡음이 큰 쪽이 높은 임계에서 더 잘 잡는다** — 임계를 올릴 때 어느 비교량에 올리는지를 함께 정해야 한다는 뜻이고, 이것이 V2-① 의 비교량을 `O↔P1` 로 못박은 이유다.
4. **`(iii)` `d1` 연동 동적 임계 — 기각** (위 §초판 처방의 반증 말미. 허용치를 다른 측정량에 연동하면 그 측정량이 새 공격면이 된다).
5. **`> 2 LSB px == 0` 으로 완화 — 기각.** 초판 맥락에서 판정했다. 건강판 (최대 `2`) 은 통과하나 최소 현실 고장 (`S×1.01`) 을 잡는 근거가 `chMax 3` 인 **`10 px` 뿐**이라 여유가 가장 얇다 [실측]. ⚠️ 확정안 V2-① 이 바로 이 술어와 **같은 형태**다 — 차이는 (a) 판정 집합이 `disk` 라 누출을 함께 보고 (b) V2-② 가 「작지만 뭉친 오차」 축을 보완한다는 것이다. 여유 `10 px` 이 얇다는 판정 자체는 유효하므로 **단독으로 쓰지 않는다.**
6. **판정 집합에서 삼각형 경계 픽셀 제외 — 기각.** 결함 픽셀도 함께 빠질 수 있고, 판정 집합을 렌더 구조로 정의하는 것은 #1197 M-i 인접이다.
7. **가드 렌더를 `antialias:false` 로 — 기각.** `V2` 는 `0 px` 로 통과하고 판별력도 유지되나 (`167`), **전 판정량이 바뀌어** baseline 전면 재도출이 필요하고 「가드가 제품 렌더 설정을 바꿔서 잰다」 는 새 비대칭을 들인다.

**미확인 (근거로 인용 금지)**

- 확정한 `V2-①` · `V2-②` 로 **MN-6 을 실제로 통과시켜 D6 FAIL 을 확인한 실행** — 구현 전이다. `D6` 의 변이 검출력은 **아직 미확인**이고, 그것이 이 개정의 목적이다.
- **`disk` 범위에서 고장별 `V2-②` 성분 수** — 건강판과 누출 A 만 쟀다. 나머지는 `NI_land` 값이 하한이라는 도출에 기댄다.
- 국소 고장 3종 · 누출 고장 2종은 **화면 좌표 사각형 또는 게이트 치환** 기반 합성 결함이다 — 제품 코드로 도달하는 결함의 분포와 같은지는 재지 않았다.
- `O ↔ P1` 의 건강판 `1 px` 이 다른 JD · 다른 카메라 · 다른 해상도에서도 `chMax ≤ 2` 에 머무는지. ⚠️ cross-validate 가 지적한 대로 `|round(A+B) − round(A) − round(B)| ≤ 1.5 LSB` 이므로 **`2 LSB` 는 산술 상한이 아니라 실측 관측**이다 (§A11.19 합의 4). 상한을 넘는 픽셀이 나오면 V2-① 이 허위 발화하고, 그때는 `chMax ≥ 4` 가 아니라 **왜 상한을 넘었는지**를 먼저 본다.
- cross-validate 가 격자 누락으로 지적한 결함 형태 — 텍스처 어드레싱·UV 래핑 / 프레임 동기화 지연 (`onBeforeRenderObservable` 복사 uniform 과 draw call 의 1프레임 lag) / LOD 서브메시 전환 시 overlay 형상 불일치. 셋 다 주입하지 않았다 (§A11.19 고유 발견 4).
- CI 렌더러에서의 위 전 수치 (전부 로컬 swiftshader) — 단 위 「CI 리스크 없음」 대로 `V2` 판정 경로에는 닿지 않는다.

---

### A11.18 MN-5b 예측 반증 · MN-7 — **Accepted** (cross-validate agy 2026-09-18, §A11.19 반영 완료)

#### A11.18.1 §A11.16 기각 1 의 예측이 반증됐다 (MN-5b)

§A11.16 기각 1 은 극관 억제 `(1 − iceMask)` 인자 삭제 결함의 픽셀이 *「G 에서 `R = landMask · (1 − iceMask) = 0` 이라 **`NI_sea` 로 분류**된다. D5 는 `NI_sea` 무변화를 요구하므로 그 자리에서 잡힌다 — 배제가 아니라 검출 경로다」* 로 예측했다. **실측은 이 예측과 두 겹으로 어긋난다.**

[실측 `mutations/mn5b.log`] 결함 판본이 `exit 0` (전 게이트 PASS). `NI` · `NI_land` · `NI_sea` 판정량이 baseline 과 소수 6자리까지 **동일**하고 (`NI 0.02187` · `NI_land 0.038502` · `NI_sea changed 0`) `disk` 만 다르다 (`changed 995 → 1045` · `fullChanged 1006 → 1061`).

변경 픽셀 집합을 `page.route` 셰이더 치환으로 재현해 전량 덤프했다 [실측 `diag/m3-mn5b-defect.log` — 등가는 `995 → 1045` · `1006 → 1061` 재현 + P2 결함판 ↔ 건강판 `0 px` 로 실증]. 집합 A (`P1d ≠ P2d` ∧ `P1b == P2b`) = **정확히 `50 px`**:

| 항목 | 값 |
| --- | --- |
| `ndv` 범위 | **`[0.0482, 0.3752]`** — 전량 `INNER_NDV_MIN 0.6` 미만 |
| `r/R` 범위 | **`[0.927, 0.9988]`** (disk 주변부) |
| `\|lat\|` 최소 | **`61.63°`** (북 `27` / 남 `23`) |
| `NI` 탈락 사유 | `ndv<0.6 ∧ ndl>−0.15` **38** · `ndv<0.6` 단독 **12** ⇒ **50/50 전부 `ndv < 0.6`** |
| 게이트 맵 `R` | `R == 0` **`41 px`** · `R > 0` **`9 px`** |
| **`NI` 안에 들어온 픽셀** | **`0`** |

**어긋난 두 겹**: (i) `41/50` 은 실제로 `R == 0` 이지만 **애초에 `NI` 대역 (`ndv ≥ 0.6`) 에 들어오지 않아** `NI_sea` 표본 자체에 포함되지 않는다 — `D5` 가 「잡고도 통과」한 것이 아니라 **표본 밖**이다. (ii) `9/50` 은 `R > 0` 이라 예측의 전제 (`R == 0`) 조차 성립하지 않는다.

**⚠️ 초판의 구조 논증은 전칭 주장이었고 반증됐다.** 초판은 *「가드는 카메라를 적도면에 고정하므로 `ndv ≤ cos φ` 이고, `ndv ≥ 0.6` 은 `|φ| ≤ 53.13°` 를 요구하는데 극관은 `|lat| ≥ 56.61°` 라 **어떤 JD 를 골라도** 교집합이 공집합」* 이라 적었다. cross-validate 가 [Critical] 로 지목하고 (obliquity `23.44°` 가 극을 카메라 쪽으로 숙이면 `cos(33.17°) ≈ 0.837 ≥ 0.6`), 후속 실측이 **결론은 확인하고 기전은 반증**했다.

**실측으로 확정한 축 — obliquity 가 아니라 카메라 고도 `beta`**

| 축 | 결과 [실측] |
| --- | --- |
| JD 5개 (춘분 `2451623.816` · 하지 `2451716.575` · 추분 `2451810.2278` · 동지 `2451900.0674` + 가드 `2451808.0`) | `NI ∩ land ∩ ice` **전부 `0`** · 극축↔카메라 각 **전부 `90.000°`** |
| 카메라 방위각 `α` 7개 (`+0°`~`+180°`) | **전부 `0`** · 극축↔카메라 각 전부 `90.000°` |
| **카메라 고도 `beta`** | `90°`(가드)→`0` · `80°`→`0` · **`70°`→`25`** · `60°`→`176` · `50°`→`417` · `40°`→`520` · `30°`→`833` |

**기전** [실측 `diag/m3c2-beta-ice.log`]: 가드 프레임 (`?rotate=off`) 은 `rotationQuaternion = null` 이라 **자전축 기울기가 `0.0000°`** 다 (자전축 world `[0, 1, 0]`). `rotate` ON 프레임에서는 `66.56°` 다. 카메라는 `upVector [0,1,0]` (코드에 `upVector` 대입이 **없다** — grep `0` hit, Babylon 기본값) 이고 가드가 `beta = π/2` 를 주므로 시선의 world-Y 성분이 `0` 이다. 가드 프레임의 자전축이 정확히 world `+Y` 이므로 **시선 ⊥ 자전축이 JD · `α` 와 무관하게 성립**한다 — 12 구성 전부 `90.000°` 인 이유다.

⇒ **cross-validate 의 기전은 이 가드에서 발화하지 않는다** (obliquity 가 `0` 이라 극이 카메라 쪽으로 숙지 않는다). 그러나 **초판의 전칭 주장도 거짓이다** — 여는 축이 JD 가 아니라 `beta` 이고, 임계는 `beta ≈ 75 ± 5°` 사이다. 정확한 서술은 **「`beta = π/2` 고정의 결과」** 이며, 살아나는 대안은 JD 변경이 아니라 **카메라 고도 변경**이다.

⚠️ `|lat| ≥ 56.61°` 는 게이트 맵 2장으로 `landMask` · `iceMask` 를 복원한 **대리 측정**이고 혼입이 있다 — disk 실루엣에서 MSAA 가 배경색 `(8,9,13)` 을 섞어 `iceMask` 를 가짜로 만든 `18 px` (`iceMask ∈ {0.004, 0.008, 0.012}` · `r/R ≥ 0.9959` · `|lat| < 50°`) 를 제외한 `278 px` 가 근거다. **정본은 결함 렌더 실측 `50 px`** 이고 대리 측정은 보조로만 쓴다.

⚠️ **부수 관측 — `?rotate=off` 가 자전축 기울기까지 제거한다** [실측]. **이것은 의도된 설계다** — `apps/web/src/core/parse-rotate-mode.ts` 주석이 *「`off`: 자전 정지 — `?rotate=off` 진입 시 **자전 도입 전 픽셀 100% 복귀** (snapshot 가드 격리)」* 로 계약을 명시하고, Amendment 2 (#782) 가 self-rotation 과 obliquity 를 **함께** 도입했으므로 둘 다 되돌리는 것이 정합이다. 남는 질문은 「`rotate=off` 로 판정량을 도출한 위도 의존 가드 12종이 기울기 `0°` 기하에 노출되는가」 이고, 별건 [#1230](https://github.com/coseo12/astro-simulator/issues/1230) 으로 분리했다 (사용자 결정 2026-09-18 · `deferred:no-incident` — 실피해 미관측, 해제 트리거는 **접촉**).

**처분 — 「단위 테스트가 잡는 자리」로 남긴다** (사용자 결정 2026-09-18). 가드 판정량은 **무변경**이다. 근거는 「구조적으로 불가」 가 아니라 **「가드가 고정한 카메라 고도에서 표본이 존재하지 않음」** 이다 (JD 는 무관하다 — 5/5 `0`).

- 단위 테스트가 실제로 잡는다 [실측 `mutations/unit-tests.txt` — `mn5b unit core: 1 failed | 1129 passed`]. 대상은 `procedural-planet-night-lights.test.ts` 의 극관 억제 단언이다.
- 기각한 대안: **`NI` 의 `ndv` 하한 인하** — 이 결함을 보려면 `0.0482` 까지 내려야 하고 (실루엣 포함) 그 대역은 위 MSAA 배경 혼입 구간이며 `verify:1202` 와 공유하는 대역 상수를 건드린다 (계약 「대역 상수 신설 `0`」 충돌). **극관 전용 판정 대역 신설** — `|lat| ≥ 61.63°` · `r/R ∈ [0.927, 0.999]` 에 새 상수 2개 + 실루엣 혼입 처리가 따라온다. **카메라 `beta` 기울이기** — 결정적 프레임이 바뀌어 전 판정량 재도출.
- ⇒ §A11.14 에 이 결함의 픽셀 검증 가능성이 **구조적으로 없음** 을 기록한다 (표본 부재가 아니라 **대역 정의와 카메라의 조합**이다 — §A11.16 기각 1 이 「판별 불가의 실제 원인은 표본 부재」 로 적은 것도 정정된다).

#### A11.18.2 MN-7 — 환경 요인, 해소

원 실행은 판정에 도달하지 못했다 (`mutations/mn7.log` 8행 전부 `Target page, context or browser has been closed`). 동일 조건 재실행 **3/3 전부 판정 도달** [실측 `diag/m2-mn7-run1~3.log`] — 전부 `exit 1` 이고 **`D7(2)` 가 `low` 정착 쌍 disk 변화 `12 px` 로 잡는다** (나머지 9 게이트 PASS · 판정량은 baseline 과 동일). 소요 `86.5~87.0 s` · max RSS `1.11~1.15 GB`.

원 크래시 stack 의 `runMain:725` 는 그 시점 파일에서 **6번째 브라우저 컨텍스트 생성** 지점이고, mn7 주입 지점보다 3단계 뒤다. [추론, 미실측] 컨텍스트 7개 · MSAA 4x · 1280×720 의 메모리 압력 — 당시 머신 상태는 소급 측정 불가하므로 이 연결만 추론이다. **코드 처방 대상이 아니다.** 재발 시 판별에 쓸 관측은 「peak RSS `≥ 1.1 GB` · 6번째 컨텍스트」다.

#### A11.18.3 측정 방법의 계약 이탈 (기록)

`pnpm --filter @astro-simulator/core build` 가 권한 분류기에 반복 차단돼 「소스 변경 + dist 재빌드」 경로를 쓸 수 없었다. 위 두 측정은 페이지 레벨 개입으로 대체했고 (MSAA = `getContext` 후킹 · MN-5b = JS 응답 본문 셰이더 치환) 개입 유효성과 판정량 등가를 매 건 실증했다. MN-5b 의 계약 문면 판본은 `mutations/mn5b.log` (소스 + 재빌드) 가 이미 갖고 있다. ⚠️ 남은 D12 (확정한 V2 로 MN-6 실발화) 는 소스 변이가 필요할 수 있어 빌드 권한이 선행 조건이다.

---

### A11.19 교차검증 반영 사항 (개정 1) — **반영 완료** (agy 2026-09-18, Accepted 전이)

- **호출**: `cross_validate.sh architecture` (outcome `applied`, exit `0`, plan-bypass 가드 사후 diff empty). 입력 = §A11.17.3 · §A11.17.5 · §A11.17.9 · §A11.18 **절 경계 전체** + `installOverlay`/`uninstallOverlay` **함수 경계** (`37,597 B`, 임의 행 범위 `0`), 필수 토큰 grep 6/6 통과. 병행 dev 체크아웃 보호를 위해 **유휴 worktree 를 cwd 로** 사본 실행했다 (L3 롤백 사거리 회피).
- agy 판정은 **조건부 보류** (Critical 1 · High 2) 였고, 지적 3건의 처분과 그에 따른 재측정 (`diag/m1i` · `m1j` · `m3b` · `m3c` · `m3c2`) 을 거쳐 전이한다. **처방이 바뀐 것이 이 라운드의 결과다** (§A11.17.9 초판 처방의 반증).

**합의 (반영)**

1. **조건 5 의 결함 진단** — 「트리거를 변화량으로 쓴 것이 축」 에 agy 가 「정확」 으로 동의.
2. **조건 1·2 는 델타 결함 없음** — 조건 1 은 릴리스 마일스톤 이벤트, 조건 2 는 절대 상태값. agy 독립 판정이고 수용한다.
3. **조건 3·4 에 같은 결함 잔존** — 수용해 §A11.17.5 에서 개정했다. 조건 4 는 §A11.18.1 이 **실제 발현 사례**다.
4. **`V2` 의 `== 0` 은 구조적 필연이 아니다** — `|round(A+B) − round(A) − round(B)| ≤ 1.5 LSB` 이므로 `2 LSB` 는 산술 상한이 아니라 실측 관측이다. 초판의 「합성 경로가 정렬돼 구조적으로 성립」 은 과장이었다. §A11.17.9 §미확인 에 명시했다.
5. **MN-5b 처분 타당 + 기각 대안 3종 근거 타당** — agy 도 같은 결론.
6. **기각 근거 타당** — (C) 상대오차 (「fail-open 이 완벽히 입증됐다」) · 삼각형 경계 제외 (#1197 M-i 위배) · `antialias:false` (제품·테스트 비대칭).
7. **MSAA 개입 실험의 근인 규명** — agy 평가 「탁월」. 기전은 이 라운드에서 유지된 유일한 초판 결론이다.

**이견 (근거와 함께 처분)**

1. agy **[Critical] obliquity `23.44°` 반례** — **기전 기각 · 결론 수용.** [실측] 가드 프레임 (`?rotate=off`) 은 `rotationQuaternion = null` 이라 **자전축 기울기가 `0.0000°`** 이고 (rotate ON 은 `66.56°`), 극축↔카메라 각이 JD 5개 × 방위각 7개 **12 구성 전부 `90.000°`** 다. 따라서 「obliquity 가 극을 카메라 쪽으로 숙인다」 는 이 가드에서 발화하지 않고 JD 를 바꿔도 열리지 않는다 (5/5 `0`). **그러나 초판의 전칭 주장도 거짓이다** — 여는 축은 카메라 고도이고 `beta ≤ 70°` 에서 `25~833 px` 로 열린다. ⇒ agy 는 **자리를 옳게 짚고 기전을 틀렸다.** 이 조합은 「처방·기전이 갈려도 자리는 유효하다」 의 사례로 §A11.18.1 에 박제했다.
2. agy **「CI 리스크 없음 논증은 본말전도」** — **기각.** agy 는 「본 ADR 의 목적이 향후 D12 를 CI 게이트로 안착시키는 것」 이라 추정했으나, D12 의 CI 배선 불가는 계획이 아니라 **구조적 제약** (두 번째 서버 + 소스 재빌드) 이고 `.github/workflows/shader-pixel-guard.yml:214` 주석과 계약 (「PR 시점 1회 의무」) 이 그렇게 선언한다. 단 같은 지적에 딸린 **로컬 렌더러 변동** 우려는 유효하고, 확정 술어가 그것까지 흡수한다 (기준선이 범위·표본 수에 불변 — `NI_land`→full frame 에서 `1` 고정).
3. agy **「색상 채널 왜곡이 `|Δlum|` 의 대표적 사각」** — **부분 기각.** 술어는 처음부터 `chMax` (채널별 최대 차이) 기반이라 휘도 보존 색 왜곡을 잡는다. `|Δlum|` 은 진단 인쇄값이다. 단 초판 문면이 `|Δlum| 0.005059` 를 앞세워 오해를 유발했으므로 격자에서 `chMax` 를 앞세우도록 정정했다.
4. agy **대안 A (`d1` 연동 동적 임계)** — **기각.** [실측] `NA` 고장이 `d1` 을 `172` / `511` / `507` 로 부풀리므로 허용치가 `173~512` 로 열려 전역 b (`444 px`) 까지 통과할 수 있다 [도출]. **허용치를 다른 측정량에 연동하면 그 측정량이 새 공격면이 된다** — agy 가 임계 `3` 을 「의사 형식주의」 로 비판한 것과 같은 논거가 자기 대안에 돌아온다.
5. agy **[High] 「`V2-b` 가 공유 결함 축을 덮는다는 판단은 빈틈」** — **수용하되 처방이 다르다.** agy 는 `V2-b` 의 범위 확장을 요구했으나, `NA` 를 **쓰지 않으면** 「`NA`·`O` 공통 결함」 축 자체가 소멸한다. 확정안은 `NA` 불도입이라 이 지적이 가리킨 결함이 존재할 자리가 없다.
6. agy **「`copy()` 의 객체 맵을 deep copy 하라」** — **보류 (기록).** 현 레시피는 `_floats` 스칼라만 덮어쓰므로 참조 공유가 발현하지 않고, **host 3 프레임 (`P2`·`NA`·`H`) full frame `0 px`** 실측이 그것을 실증한다. 벡터·색을 덮어쓰는 변경이 생기면 발현하므로 §A11.17.9 §미확인 에 남긴다.

**외부 모델 고유 발견**

1. **공간 마스킹 사각** (`V2-a`·`V2-b` 가 둘 다 `NI_land` 한정 → 터미네이터·해양·주간면·우주 배경 누출이 원천 사각) — **실증 후 수용.** 누출 A 주입에서 `NI_land` 판정량이 건강판과 완전히 같음을 실측하고, 판정 범위를 `disk` 로 넓혔다. **이 라운드 최대 수확이고, 발췌에 없던 축이다.**
2. **임계 비발명 대안 2종** — 대안 B (크기·연결성 필터) 가 확정안 `V2-①`·`V2-②` 의 직접 근거가 됐다. 「MSAA 오차는 고립 1픽셀로만 나타난다」 는 주장은 실측으로 확인됐다 (건강판 성분 히스토그램 `{1: 1}`).
3. `Object.assign` **얕은 복사 → 객체 참조 공유** (`_vectors3`·`_colors3`·`_textures`) — 위 이견 6 으로 처분.
4. **격자 누락 결함 4종** — 텍스처 어드레싱·UV 래핑 / 색상 채널 왜곡 (위 이견 3) / 프레임 동기화 지연 / LOD 서브메시 전환. 셋은 §A11.17.9 §미확인 에 기록했다.
5. **`V2` 측정은 P2 인데 변이 대상은 P3** → P3 의 렌더 큐·깊이 상호작용 결함이 P2 측정에 드러나지 않는다. §A11.17.9 §미확인 에 기록.
6. **단위 테스트 위임의 잔여 위험 3종** — (i) CPU 단위 테스트는 셰이더 컴파일러 최적화·`mediump` 정밀도 손실·유니폼 바인딩 누락 등 **GPU 실구동 결함을 원리적으로 못 잡는다** (ii) 「기하학적으로 까다로우면 단위 테스트로 위임」 이라는 **선례가 가드 검출력 보증 계약을 약화**시킬 수 있다 (iii) 극관 시각 결함이 가드 영구 사각으로 남는다. 수용해 여기 박제한다.
7. **극관 전용 보조 렌더 패스** (baseline 무영향 장기 구상) — 기록만. 실피해 미관측이라 이슈화하지 않는다 (CLAUDE.md §검증 강도 게이트).
8. `copy()` 의 `0` 강제가 3개뿐이라 주간 조명 인자 추가 시 `NA`·`O` 가 함께 누출 — `NA` 불도입으로 소멸.

**Claude 편향 셀프 체크**

1. **전칭 단정 (재발).** 「어떤 JD 를 골라도 검증 불가」 를 **한 프레임 `50 px` 실측**으로 유도했다. 반증됐고, 이 저장소가 반복 박제한 클래스 그대로다. 교훈은 「전칭 양화사를 쓰려면 양화 대상 축을 실제로 훑어야 한다」 이고, 이번에 훑은 것은 JD 5개 · 방위각 7개 · 고도 7개다 (그래서 축이 **고도**임이 드러났다).
2. **우려가 반증됐다.** 「L2 는 미세 변조라 `chMax` 가 `1~2` 에 머물러 `≥3` 술어가 놓칠 것」 — 실측 `≥3` 이 `60` / `216` / `352` 였다. 내 우려로 요청한 측정이 내 우려를 반증한 것이고, **요청 자체는 옳았다** (측정 없이 `≥3` 을 채택했다면 근거가 비어 있었다).
3. **임계 발명을 형식으로 가렸다.** `3` 을 「1/3 관례의 역방향 적용」 으로 정당화했는데, agy 지적대로 `1` 은 표준편차가 아니라 단일 knife-edge 아티팩트다. **형식을 빌리는 것은 근거가 아니다.** 확정안은 임계를 `0` 개로 만들어 이 축을 없앴다.
4. **낙관.** 확정한 `V2-①`·`V2-②` 로 **MN-6 을 실발화시킨 실행이 없다.** `D6` 의 변이 검출력은 이 개정 후에도 **미확인**이고, 그것이 이 개정의 목적이다 — 구현·실발화 전에 「해소됐다」 고 적지 않는다.
5. **결합 간과.** `disk` 범위의 **고장별** `V2-②` 성분 수를 전량 재지 않고 단조성 도출에 기댔다 (건강판·누출 A 만 직접 측정). §A11.17.9 §미확인 에 명시했다.

**전이**: 위 반영 (조건 3·4·5 술어 개정 · `V2` 확정안 교체 · §A11.18.1 전칭 철회와 축 정정 · 미확인 6항 추가) 후 **Provisional → Accepted (cross-validate agy 2026-09-18)**.

---

### A11.20 D12 소스 변이 독립 재현 (qa, 2026-09-18) — 계약 충족 + 측정 방법 교훈 3건

빌드 권한이 열려 **소스 변이 7종 (MN-1 · 2 · 3 · 4 · 5 · 5b · 8) 을 qa 가 독립 재현**했다. 그 전까지 이 7종은 dev 로그 의존이었고 qa 가 검증한 값이 아니었다. 원자료 `docs/reports/1226-night-lights/qa/d12-source/` (레시피 `git diff` 7종 포함).

**측정 환경 동일성이 먼저 실증됐다** — qa 의 clean baseline 이 커밋된 dev 값과 소수점까지 같다 (`D2 0.021870` · `D4 0.840400` · `D6 0.699314` · `D7(1) 0.021659`).

| 변이 | 계약 기대 | 실제 FAIL 게이트 | `exit` | dev 일치 |
| --- | --- | --- | :-: | :-: |
| MN-1 | D3 FAIL | **D3** `110 px` | `1` | ✅ |
| MN-2 | D2 FAIL | **D2 `0.000000`** + D3·D5·D6·D7(1)·D7(2)·D8×2 = **8종** | `1` | ✅ |
| MN-3 | D3 · D4 FAIL | **D3 `956`** · **D4 `0.001706`** | `1` | ✅ |
| MN-4 | D4 FAIL · D2 PASS | **D4 `0.001706`** (D2 `0.354185` PASS) | `1` | ✅ |
| MN-5 | D5 FAIL | **D5 `300 px`** | `1` | ✅ |
| MN-5b | **`exit 0`** (예상됨) | 없음 — 판정량이 baseline 과 전 항목 동일 | `0` | ✅ |
| MN-8 | 측정 불가 | 전제 `(5)` (`dod` 3쌍 / `d9` 2쌍) | `2` | ✅ |

- **MN-2 의 사각이 실측으로 닫혔다** — 가드 **8 게이트 FAIL** ↔ 단위 테스트 **`1130/1130` 통과**. 「테스트가 있다 ≠ 그 테스트가 작동한다」 의 반대 방향 실증이고, 신규 가드의 고유 검출력이다.
- **MN-5b** 는 단위 테스트가 `1 failed / 1129` 로 잡는다 (처분 그대로 — §A11.18.1).

#### 측정 방법 교훈 3건 (이 재현의 핵심 산출)

1. **`shasum packages/core/dist/index.js` 는 셰이더 변이에 판별력이 `0` 이다.** 그 파일은 **re-export 배럴**이라 셰이더 코드를 담지 않는다. [실측] **MN-1 변이를 빌드한 상태에서도 해시가 불변**이었고, 같은 시점 `dist/scene/procedural-planet-shader.js` 에는 `MN-1` 마커가 있었다. ⚠️ 메인이 이 해시를 「원복 검증의 정본」 으로 지시했고 **그 지시가 틀렸다** — qa 가 대체 기준 (`dist/scene/procedural-planet-shader.js` 해시, clean `f8f54a47…` + 변이 7 판본 전부 상이) 을 박제해 매 변이의 dist 전파를 실증했다. **dist stale 판정은 수정한 파일의 emit 산출물을 봐야 한다** (`dist/` 는 gitignored 라 `git status` 에도 안 보인다 — volt #70 클래스).
2. **소스 변이 상태의 단위 테스트 실패 «수» 는 레시피 형태에 의존한다.** MN-3 · MN-4 에서 dev 기록은 `1 failed` 인데 qa 는 `2` 였다. [실측 3 판본] 삭제형 `2` / 주석형 `2` (`CODE` 가 `//` 를 제거 — #995) / **`d1` 보존 + 덮어쓰기형 `1`** (= dev). 기전은 `N4 painted-on` 단언이 `valueNoise(…)` 호출의 **존재**를 재는 것이다. ⇒ **레시피 없이 이 수치를 인용하면 재현 불가**다. 픽셀 판정량은 형태에 불변이므로 D12 본체 근거로 적합하다. (본 ADR 이 인용하는 것은 MN-5b 의 `1 failed` 뿐이고 그것은 형태 무관하게 재현됐다.)
3. **MN-8 의 계약 문면 「D9 (a) FAIL + 측정 불가」 는 구현에서 양립하지 않는다.** 전제 5 (불빛 OFF 페이지의 불빛 uniform 비-`0`) 가 게이트보다 **먼저** 발화해 `exit 2` 로 나가므로 게이트 줄이 인쇄되지 않는다. dev 로그도 같다 ⇒ **계약 문면 ↔ 구현 표현의 차이이고 구현이 옳다** (#1215 X2 — 하네스 설정 실패는 전제, 제품 속성은 게이트). 계약 문면은 소급 수정하지 않고 여기 기록한다.

#### 원복 검증 4/4

`git diff -- packages apps` **`0` 줄** · `dist/scene/procedural-planet-shader.js` 가 clean 해시 `f8f54a47…` 로 복귀 · 기본 모드 `exit 0` 으로 게이트 10줄이 clean 기록과 **완전 동일** · `pnpm -r test` core `1130` / web `567` / shared `4` / physics-wasm `11` 전건 통과.

#### 후속 권고 (기록 — 이슈화하지 않음)

- **소스 변이 로그에 `git diff` 동시 박제를 dev 절차로 승격**. `phase2/mutations/mn*.log` 7개가 전부 `INJECT=none` 헤더뿐이어서 **이전 라운드의 재현이 불가능했다** (레시피를 계약 문면에서 다시 세워야 했다).
- `phase2/README.md` 의 MN-5b 처분 문장이 두 단언이 함께 잡는 것으로 읽히나, GLSL 변이에 하중을 지는 것은 **문자열 assert 하나**다 (미러 테스트는 통과 — 직교 축).

---

## Amendment 12 (2026-10-02) — 천왕성·해왕성 절차 표면: `IceGiant` 타입 + 밴드 파라미터 body 별 테이블 (#1274)

- **이슈**: [#1274](https://github.com/coseo12/astro-simulator/issues/1274) — 스프린트 계약 D1~D17 · 위험 R1~R4. §결과·재검토 조건 3 (표면 타입 확장) **발동**.
- **상태**: Accepted (cross-validate 2026-10-02 — agy, 반영 내역 §A12.18. U1 · 계약 조정 C1~C5 사용자 결정 2026-10-02 반영 §A12.12 · §A12.17) — **개정 1 (§A12.19, 2026-10-03): Accepted** (cross-validate 2026-10-03 — §A12.19.11)
- **선행 결정 (사용자, 2026-10-02 — 재해석 금지)**: Q1 = uranus · neptune 만, 신규 `IceGiant` (저대비 위도 밴드), Rocky 재분류 없음 / Q2 = Cratered 확장 제외 (로드맵 잔류) / Q3 = 이슈 1 + PR 2 (PR1 파라미터화 · 시각 변화 0 → PR2 신규 타입·body) / Q4 = 프리뷰 → 육안 승인 (D13) → D4 수치 확정 / Q5 = 비-범위 전부 제외.
- **결과 기록 대상**: §결과·재검토 조건 3 (⏩ 발동) · §A11.15 조건 6 (⚠️ 부기 — §A12.3). 원문은 소급 수정하지 않았다.
- ⚠️ **본 Amendment 는 설계 박제다.** 밴드 파라미터 수치 · 가드 수치는 정하지 않는다 (D13 승인 후 dev). 라벨: 「실측」 = 실행 출력, 「도출」 = 실측값·데이터에서 산술, 「구조」 = 코드 경로 판독, 「추론」 = 실행되지 않은 예측. 실행되지 않은 것은 §A12.15 에 모았다. 줄 번호는 전부 HEAD `58c02060` 기준이다.

### A12.1 배경 · 설계 입력 (실측)

| # | 사실 | 라벨 · 근거 |
| --- | --- | --- |
| 1 | 밴드 변조 uniform 은 `gasBandAmplitude` · `gasBandCount` · `gasTurbulence` 3종이고, GLSL 에서 이 셋을 읽는 곳은 `uSurfaceType == 2` 분기뿐이다 | 구조 — `procedural-planet-shader.ts:921-930` |
| 2 | 그 3종은 body 분기 없이 **전 표면 body 에** jupiter 상수로 바인딩된다 | 구조 — `:1267-1269` (`GAS_BAND_AMPLITUDE` 등, `:196-202`) |
| 3 | uniforms 배열 항목 수 `54` (auto-bind `worldViewProjection` · `world` · `cameraPosition` 포함). 이슈 R4 의 「현재 `45`」 는 §A8.10 시점 값이고, Amendment 11 이 `+9` 를 더했다 | 실측 — uniforms 배열 블록의 `'…'` 항목 계수 |
| 4 | GLSL `float fbm(` 함수 사본 = `cloud-layer.ts` · `procedural-planet-shader.ts` · `starfield.ts` · `sun-shader.ts` 각 `1` | 실측 — `git grep -c "float fbm(" -- packages apps` |
| 5 | `?rotate=off` 면 `rotationQuaternion` 을 설정하는 블록 전체가 skip 된다 → 자전·기울기 모두 identity | 구조 — `solar-system-scene.ts:741` (#1230 실측과 일치) |
| 6 | ring disc 의 기울기는 `rotate` 와 무관하게 적용된다 (`rotation.x = RING_DISC_BASE_TILT_X + axialTiltRad`) — `rotate=off` 프레임에서 uranus 는 **본체 기울기 `0°` · 고리 기울기 `97.77°`** 로 그려진다 | 구조 — `ring-placeholder.ts:114` |
| 7 | `verify:756` · `verify:773` 의 `PLAIN_BODIES` 는 **로그만** 찍고 판정에 들어가지 않는다 (판정 루프는 `SURFACE_BODIES` 만 돈다) | 구조 — `browser-verify-756-surface.mjs:447-458` · `:522` / `browser-verify-773-light.mjs:537-543` (`out.plain` 대입 1곳) |
| 8 | 두 가드 모두 배경 배제가 휘도 임계가 아니라 **기하** (투영 disk) 다 — 이슈 R2 가 인용한 `lum < 8` 은 #1146 / #1155 이전 코드다 | 구조 — `browser-verify-756-surface.mjs:126-135` · `browser-verify-773-light.mjs:390` |
| 9 | 낮면 중심 라이팅 계수 `(2.67, 2.55, 2.18)` · 광원 감쇠 없음 | 실측 — §A1.2 표 / 구조 — `solar-system-scene.ts:675` (PointLight) · `procedural-planet-shader.ts:1049-1056` (`DEFAULT_PLANET_LIGHTING`) |

### A12.2 결정 0 — 형식: **본 ADR 의 Amendment 12** (신규 ADR 기각)

- **채택 근거 1 — 발동 대상이 이 ADR 자신의 재검토 조건이다.** §결과·재검토 조건 3 이 「ice giant 추가 — 테이블 + enum 추가」 를 이미 예고했다. 신규 ADR 로 쓰면 「조건 3 의 결과」 가 다른 문서에 놓여 ⏩ 포인터가 문서 경계를 넘는다.
- **채택 근거 2 — 바꾸는 SSoT 가 전부 이 ADR 소관이다.** `SURFACE_TYPE_BY_BODY` (§결정 2) · 단일 셰이더 if-else 분기 (§결정 2) · §A8.9 결정 5 (body 별 파라미터화 판정). 신규 ADR 은 이 셋을 다시 인용해야 하고, 판정이 두 문서로 갈린다.
- **채택 근거 3 — 계약 D16 이 Amendment 12 를 명시했다.** 이를 뒤집을 사유가 없다.
- **비용 (기록)**: 이 파일은 Amendment 11 시점에 이미 `3112` 행이다 [실측 — `wc -l`, HEAD `58c02060`]. 「표면 타입 카탈로그」 를 별도 ADR 로 분리할지는 §A12.16 조건 5 에 둔다 — 지금 분리하면 계약 범위 밖 문서 이동이 생긴다.

### A12.3 상속 서술 정정 (계약 D16) — dated 부기

로드맵 `roadmap-track-ab.md` 68행과 §A11.15 조건 6 은 「(Rocky 로 재분류하면) 불빛을 상속한다」 고 적었다. 코드 경로상 [구조]:

| 항목 | Rocky 재분류 시 | 근거 |
| --- | --- | --- |
| biome 육지색 · 극관 · 바다 깊이 감쇠 · fbm 절차 대륙 · 대기 rim | **무조건** 상속 | `:859` · `:881` · `:877` · `:848` · `:912`/`:956` |
| 야간 불빛 | **조건부** — `lightGate = landMask * (1.0 - iceMask) * uMaskEnabled` (`:890`). `uMaskEnabled` 는 `0` 출발 (`:1363`) 이고 `SURFACE_MASK_BY_BODY` 등록 + 로드 완료 (`:1381`) + disk `≥ SURFACE_MASK_MIN_DISK_PX` (`:1409`) 일 때만 `1` | 같은 줄 |

- 두 원문에는 ⚠️ dated 부기만 더했다 (§A11.15 조건 6 · 로드맵 표 아래). 원문 소급 수정 `0`.
- **본 이슈에서는 발동하지 않는다** — Rocky 재분류가 없다 (Q1). `IceGiant` 는 비-Rocky 분기라 `rim = 0.0` · `lights = 0.0` 초기값 (`:813` · `:816`) 을 그대로 합성한다 [구조 — `:956` · `:959`].

### A12.4 결정 1 — 밴드 파라미터: **별도 테이블 `SURFACE_BAND_PARAMS_BY_BODY`**, 이관 축 = 밴드 uniform 3종

**형태 비교**

| 축 | (가) `SURFACE_TYPE_BY_BODY` 값 확장 (`{ type, bands? }`) | **(나) 별도 테이블 + 소비 타입 집합 (채택)** | (다) 타입별 상수 (`ICE_GIANT_*`) |
| --- | --- | --- | --- |
| uranus ↔ neptune 값 분리 | ✓ | ✓ | ✗ (타입 단위라 두 body 가 같은 값) |
| 기존 소비자 영향 | 값 형태 변경 → `SURFACE_TYPE_BY_BODY[id]` 를 읽는 전 소비자 수정 (`createProceduralPlanetMaterial` `:1174`, 테스트 `:121-136` · `:734`, `sun-shader.test.ts:284`) | **0** — 기존 테이블 무변경 | 0 |
| §A8.9 결정 5 (소비자 없는 파라미터 금지) | earth · mars · moon 행이 「밴드 없음」 을 표현해야 함 | 밴드를 읽는 타입의 body 만 행을 가진다 | — |
| 선례 | 없음 | **`SURFACE_MASK_BY_BODY`** — earth 만 행을 가진 별도 per-body 테이블 + 「마스크 키 ⊂ 표면 타입 키」 단위 테스트 (`procedural-planet-shader.test.ts:732-736`) | — |

→ **(나) 채택.** (다) 는 Q1 의 2 body 가 같은 타입이라 구조적으로 불충분하다.

**이관 축 = 3종 (`amplitude` · `count` · `turbulence`) 만.** 근거: 밴드 식이 읽는 uniform 이 정확히 이 3종이다 (§A12.1 #1). rocky · desert · cratered 상수와 earth 전용 블록 (biome · 극관 · 바다 · rim · 불빛) 은 **이관하지 않는다** — 소비자 (재분류된 body) 가 없다 (§A8.9 결정 5 동형). 이슈 계약 D1 의 「최소 밴드 진폭 · 밴드 수」 에 난류를 더한 이유는 저대비 ice giant 의 형태 차이가 난류 축에 있을 가능성이 높아서이고 (D13 후보 축 — §A12.10), 추가 uniform 은 `0` 이다 (기존 uniform 재사용).

**계약 (dev 구현 대상)**

1. `SurfaceBandParams = { amplitude: number; count: number; turbulence: number }`.
2. `BAND_SURFACE_TYPES: ReadonlySet<SurfaceType>` — PR1 `{ GasBands }`, PR2 `{ GasBands, IceGiant }`.
3. `SURFACE_BAND_PARAMS_BY_BODY` — PR1 은 `jupiter` 1행. **jupiter 행의 값은 기존 상수 `GAS_BAND_AMPLITUDE` · `GAS_BAND_COUNT` · `GAS_TURBULENCE` 를 참조**한다 (값 사본 금지 — #69. 기존 상수 단언 `procedural-planet-shader.test.ts:263-275` 가 그대로 유효하다).
4. **불변식 (양방향)**: `keys(SURFACE_BAND_PARAMS_BY_BODY) == { id | SURFACE_TYPE_BY_BODY[id] ∈ BAND_SURFACE_TYPES }`. 단위 테스트로 집합 동일을 단언한다 (`toHaveLength` 단독 금지).
5. **해석 함수 `resolveSurfaceBandParams(bodyId, surfaceType)`** — 밴드 타입인데 행이 없으면 **throw**, 비-밴드 타입인데 행이 있으면 **throw** (불변식의 런타임 사본 — 기본값 fallback 없음). 비-밴드 타입은 `{ 0, 0, 0 }` 을 반환해 바인딩한다.
   - ⚠️ 비-밴드 body (earth · mars · moon) 의 바인딩 값이 `0.28 / 9 / 0.12` → `0` 으로 **바뀐다**. 픽셀 영향은 `0` 이어야 한다 — 그 3종을 읽는 GLSL 이 밴드 분기뿐이기 때문이다 [구조 — §A12.1 #1]. 이것이 D2 가 재는 명제다. 바꾸는 이유는 「jupiter 상수를 모든 body 가 상속하는 형태」 가 이슈가 지목한 earth 전용 상수 상속과 같은 구조이기 때문이다.
6. `surfaceColorMirror` 는 밴드 타입에서 파라미터를 **인자로** 받는다 (미전달 시 throw). GLSL 식 자체는 PR1 에서 **무변경** — `PLANET_FRAGMENT_SHADER` 문자열 바이트 동일이 PR1 의 기대 상태다.

### A12.5 결정 2 — `IceGiant` = **별도 enum 값 + 별도 GLSL 분기**, 밴드 uniform 은 **공유**

| 축 | (가) GasBands 파라미터 변형 (enum 무추가) | (나) enum 추가 + 분기 공유 (`== 2 \|\| == 4`) | **(다) enum 추가 + 별도 분기 + uniform 공유 (채택)** | (라) 별도 분기 + 전용 uniform |
| --- | --- | --- | --- | --- |
| 사용자 Q1 · 계약 D3 (`SurfaceType` 에 `IceGiant`) | ✗ 위배 | ✓ | ✓ | ✓ |
| jupiter 픽셀 격리 (D6 (i)) | 형태 변경 = jupiter 변경 | 형태 변경 시 **jupiter 도 바뀐다** | **구조적 격리** — ice giant 형태를 바꿔도 분기 2 무접촉 | 구조적 격리 |
| D13 후보의 형태 자유도 | 파라미터만 | 파라미터만 (형태 변경은 jupiter 회귀) | 파라미터 + 형태 | 파라미터 + 형태 |
| uniform 증분 | 0 | 0 | **0** (파라미터 축만이면) | `+3` (값은 결정 1 테이블과 중복) |
| D5 M1 (분기 본문 제거) 의 대상 | 없음 | 조건식 `\|\| == 4` | 분기 본문 | 분기 본문 |

→ **(다) 채택.** `SurfaceType.IceGiant = 4`, `else if (uSurfaceType == 4) { … }`. 분기 본문의 출발 형태는 GasBands 식과 같은 「`baseColor * (1 + sin((lat + turb) * count * π) * amplitude)`」 이고, D13 승인 후보가 형태를 바꾸면 이 분기 안에서만 바꾼다.

- **GLSL 식 사본 (~5행) 은 수용한다.** 대가는 jupiter 와 ice giant 의 형태가 따로 진화할 수 있는 격리이고, 이는 D6 (i) 「jupiter diff `0`」 을 구조로 보장하는 유일한 안이다.
- **uniform 이름 `gasBand*` 는 유지한다** (밴드 계열 공용임을 GLSL 선언부 주석으로 명시). 이름 변경은 4중 SSoT (상수 → uniforms 배열 → 바인딩 → GLSL 선언) 전부를 건드리는 비요청 리팩터라 비-범위다.
- 승인 후보가 **3종 밖의 축** (예: 극 휘도 · 색조) 을 요구하면 그 축은 `IceGiant` 전용 uniform 으로 추가하고, §A12.6 비용 표를 그 PR 에서 갱신한다.

### A12.6 결정 3 — 비용

| 항목 | 현행 | PR1 | PR2 (파라미터 축만인 후보 승인 시) |
| --- | --- | --- | --- |
| uniform (배열 항목) | `54` | `54` | `54` (형태 축 1개당 `+1`) |
| GLSL `float fbm(` 함수 사본 | `4` 파일 | `4` | `4` — `IceGiant` 는 같은 셰이더의 `fbm` 을 호출한다 (D10, §A10.14 조건 6 미발화) |
| fragment 비용 | — | 불변 (GLSL 무변경) | uranus · neptune draw 만 밴드 식 1회 (`fbm` 호출 `1` = 분기 2 와 동일). 다른 body 의 draw 는 분기 진입 없음 [구조 — draw 단위 균일 분기, §결정 2] |
| 데이터 `solar-system.json` | — | `0` 줄 | `0` 줄 (D9) |

R4 의 「WebGPU uniform 한도」 는 저장소 안에 수치로 박제된 적이 없다 [실측 — 본 ADR 에 「한도」 · `maxUniform` 0건]. 그래서 판정 대신 **증분 기록**을 의무로 둔다 (위 표).

> ⚠️ **부기 (2026-10-04, PR2 결과 — §A12.20)**: U1 (b) 채택으로 PR2 uniform 은 `54 → 55` (`iceGiantAlbedo` +1) 이다. 위 표 PR2 열의 「`54` (파라미터 축만이면)」 은 그 조건이 성립하지 않았다. `fbm` 정의 사본은 `4` 그대로다.

### A12.7 결정 4 — PR 경계

- **PR1 (파라미터화, 시각 변화 `0`)**: 결정 1 의 테이블 · 집합 · 해석 함수 · 바인딩 교체 · 미러 인자화 + 단위 테스트 (D1) + D2 하네스 (§A12.8) 신설 · 실행. GLSL · 데이터 · 가드 판정 무변경.
- **PR2 (신규 타입 · body)**: enum · 테이블 2행 · 밴드 테이블 2행 · `IceGiant` 분기 · 미러 분기 · 프리뷰 (§A12.10, 머지 전 삭제) · 가드 확장 (§A12.9) · D15 처분 (§A12.11) · 본 Amendment 결과 기록.
- PR2 착수 순서: **Phase 0 측정 (§A12.12) → 프리뷰 → D13 승인 → 수치 확정 · 후보 삭제 → 가드 · 변이 → qa**. Phase 0 결과가 U1 (§A12.12) 을 먼저 열 수 있다.

### A12.8 결정 5 — D2 base↔feature 하네스 (PR1 신설 · PR2 재사용)

**`apps/web/scripts/browser-verify-1274-surface-invariance.mjs`** (npm `verify:1274-invariance`). 두 빌드를 비교하므로 CI 상시 가드가 아니다 (비-범위) — dev · qa 실행 도구이고 실행 로그를 PR 코멘트에 박제한다.

- **2 모드**: `MODE=capture OUT=<dir>` (현재 서버의 시나리오 캡처) / `MODE=compare A=<dir> B=<dir> EXPECT_ZERO=… EXPECT_NONZERO=…` (디렉터리 비교). 한 포트로 base 캡처 → feature 빌드 → feature 캡처 순서로 쓸 수 있다.
- **시나리오**: `body × {on, off}` — PR1 `earth · mars · jupiter · moon`, PR2 에서 `uranus · neptune` 추가. 쿼리 `?gpu=a&focus=<id>&lod=auto&speed=0&rotate=off` (+ `&surface=off`). 1280×720 · `deviceScaleFactor 1`.
- **캡처 절차**: `hideDomOverlays` (#1219 — HUD 글리프 오염) → `waitForLodSettle` (§A9.2) → canvas 스크린샷. 표본 = 투영 disk `0.95R` 안 (`verify:756` P2 와 같은 식. 사본이면 출처 주석).
- **판정량**: 시나리오별 disk 표본에서 **채널 하나라도 다른 픽셀 수**. `EXPECT_ZERO` 는 정확히 `0`, `EXPECT_NONZERO` 는 `> 0`.
- **exit**: `0` 기대 전건 충족 / `1` 기대 위반 / **`2` 측정 불가** — 아래 전제 중 하나라도 실패. 측정 실패를 diff `0` 으로 읽지 않는다.

| 전제 (위반 = exit `2`) | 닫는 구멍 |
| --- | --- |
| 캔버스 개수 `=== 1` | 다른 캔버스를 찍는 경로 (glow-marker 선례) |
| 대상 mesh 존재 · disk 표본 픽셀 `> 0` | mesh 부재 · 화면 밖 → 빈 표본의 diff `0` |
| 전 시나리오 투영 disk 반경 `≥ SURFACE_MASK_MIN_DISK_PX` (기존 상수 재사용 — 새 임계 `0`. 하네스에 사본으로 두면 출처 주석) | 표본이 너무 작아 diff `0` 이 판별력 없이 나오는 경로. earth 의 `uMaskEnabled === 1` 전제는 같은 상수의 하한을 이미 함의한다 (`procedural-planet-shader.ts:1409`) — cross-validate F2 수정 수용 |
| **자기 대조** — 같은 빌드 · 같은 시나리오를 **독립 page load 2회** 캡처해 diff `0` | 페이지 로드 축 비결정성을 「변경 없음」 으로 오독 (#1219) |
| A · B 의 disk 기하 (중심 · 반경) 동일 · 렌더러 문자열 동일 | 서로 다른 영역 · 렌더러를 비교 |
| earth 시나리오: high 머티리얼 `uMaskEnabled === 1` (마스크 로드 완료) | 마스크 도착 전/후 프레임 혼합 (§A4.3 결정 7 의 `0` 출발) |
| `EXPECT_*` 비어 있지 않음 · 명시된 시나리오가 A · B 양쪽에 존재 | 기대 목록 공백의 공허 통과 |
| **캡처된 시나리오 집합 == `EXPECT_ZERO` ∪ `EXPECT_NONZERO`** | 캡처는 했으나 기대에 넣지 않은 시나리오가 판정 밖으로 빠지는 경로 (cross-validate F3 수용) |

- **양성 대조 (D2)**: feature 에 `GAS_BAND_AMPLITUDE` 만 바꾼 **미커밋 변이** 빌드를 C 로 캡처 → `compare A=base B=C EXPECT_NONZERO=jupiter:on EXPECT_ZERO=<나머지 전부>`. 변이의 `git diff` 를 로그와 함께 박제한다 (§A11.20 후속 권고 — 레시피 없는 변이 로그는 재현 불가).
- **판정 범위의 한계 (기록)**: 표본이 `0.95R` 안쪽이므로 `0.95R ~ R` 가장자리 띠 (rim 대역 포함) 의 변화는 **판정 밖**이다. PR1 은 rim 경로 (`:912` · `:956`) 를 건드리지 않아 수용한다. 가장자리를 바꾸는 변경에 이 하네스를 쓸 때는 이 한계를 먼저 재판정한다.
- **PR2 재사용**: D6 (i) (4 body `EXPECT_ZERO`) 과 D8 (uranus · neptune `:off` `EXPECT_ZERO` + `:on` `EXPECT_NONZERO`) 을 **한 번의 compare** 로 낸다 — `:on` 의 비-0 이 같은 실행의 양성 대조를 겸한다.

> ⚠️ **부기 (2026-10-03, PR2 착수 보정 — §A12.19)**: 위 항은 현 하네스로 실행되지 않는다 — base 캡처의 미등록 uranus · neptune 이 P8 · P10 위반으로 exit `2` 다 (§A12.19.1). 또 미등록 body `:on` 의 비-0 은 다른 전제가 이미 정하는 값이라 양성 대조를 겸하지 못한다 (§A12.19.4). 보정: 「미등록 선언」 전제 P11 ~ P13 · C8 · C9 (§A12.19.3) + D6 (i) 양성 대조 별도 compare (§A12.19.5).

### A12.9 결정 6 — 신규 body 가드 (PR2)

**D3 · D1 단위 테스트**

- 등록 집합 정확 단언: `SURFACE_TYPE_BY_BODY` 를 `{ earth: Rocky, mars: Desert, jupiter: GasBands, moon: Cratered, uranus: IceGiant, neptune: IceGiant }` 와 `toEqual`. 기존 `:128` `toHaveLength(4)` 와 `:120` 설명문은 이 단언으로 **교체** (사유: 계약 변경 — PR 본문 박제).
- enum ↔ GLSL 정수: 기존 `:114` `toBe(4)` 를 「enum 값 집합 == GLSL `uSurfaceType == N` 정수 집합」 의 **집합 동일**로 교체.
- **등록 키 ⊂ `solar-system.json` body id** (신규) — 테이블 키 오타는 그 body 를 조용히 미등록으로 만든다. D5 M3 의 테이블 측 짝이다.
- `:864` 「비-rocky 타입은 mask 인자 무시」 의 타입 목록은 하드코딩 대신 enum 에서 Rocky 를 뺀 집합으로 (drift 0).

**D7 — earth 전용 효과 `0`**: `FRAGMENT_SHADER` 의 **정적 블록 분석**. `//` 주석을 제거한 뒤 `uSurfaceType == N` 으로 가드된 모든 블록을 괄호 매칭으로 추출해 N 별로 합친다.

- `rim =` · `lights =` 대입은 N = `0` 블록에만 존재하고 N = `4` 블록에는 없다. **양성 대조**: N = `0` 블록에 둘 다 존재해야 한다 (없으면 FAIL — 공허 통과 차단).
- `gasBandAmplitude` · `gasBandCount` · `gasTurbulence` 참조가 있는 블록의 N 집합 == `BAND_SURFACE_TYPES` (결정 1 의 집합과 GLSL 의 양방향 일치 — 「데이터 파생 == 하드코딩」 volt #120).
- 수치 양성 대조: `nightLightTermMirror` 가 earth 대표 입력에서 `> 0`.
- ⚠️ 계약 D7 문면은 「GLSL 미러 단위 테스트」 다. 미러는 GLSL 과 별개로 작성되므로 **GLSL 에 rim 이 새는 결함을 미러가 잡지 못한다** → 정적 분석으로 보강한다 (§A12.17 제안 C2).

**D4 · D6 (iii) — `verify:756` · `verify:773` 확장**

- `verify:756` `SURFACE_BODIES` 에 `{ id: 'uranus', type: 'ice-giant' }` · `{ id: 'neptune', type: 'ice-giant' }`. 판정식 · `HF_ENTROPY_MARGIN 0.15` 무변경 (새 임계 `0`).
- 두 스크립트 `PLAIN_BODIES` 에서 neptune 제거 → **대체 body 선정 기준**: (a) `SURFACE_TYPE_BY_BODY` 미등록 (b) 로드맵 Cratered 후보 (mercury · callisto · rhea · titania · oberon · ceres) **밖** — 다음 표면 확장에서 대조군이 다시 사라지지 않게 (c) 첫 실행 로그 `area > 0`. (a)~(c) 미충족 시 다음 후보. 결과 body 는 dev 가 정하고 로그로 박제한다 (`773` 의 기존 mercury 는 유지 — 선정 기준은 대체분에만 적용).
- 두 스크립트에 **`PLAIN_BODIES.length >= 1` · `SURFACE_BODIES.length >= 1` fail-fast** (exit ≠ 0).
- R2 (밤면 휘도 임계) 는 해당하지 않는다 — 두 가드의 배경 배제가 기하이고 `PLAIN_BODIES` 는 판정에 들어가지 않는다 (§A12.1 #7 · #8).

**D6 (ii)**: `solar-system-scene-display-toggles.test.ts` 의 NullEngine fixture 에서 전 body high mesh 에 대해 `isProceduralPlanetMaterial(material) === (id ∈ SURFACE_TYPE_BY_BODY)`. 참 · 거짓 각각 `≥ 1` 건을 함께 단언 (한쪽 공집합의 공허 통과 차단).

**D5 변이 — 술어 도달 판정 [추론 — 실행은 dev]**

| 변이 | 기대 FAIL 지점 | 도달 경로 |
| --- | --- | --- |
| M1 `IceGiant` 분기 본문 제거 | `verify:756` 갭 `< 0.15` · D7 (밴드 uniform 참조 N 집합 ≠ `BAND_SURFACE_TYPES`) | 분기 출력 = `baseColor` → 셰이더 ≈ StandardMaterial. ⚠️ 셰이더 · StandardMaterial 의 광원 재현 오차가 갭 `≥ 0.15` 를 낼 가능성은 미측정 — M1 이 `exit 0` 이면 가드 결함으로 보고 |
| M2 테이블 줄 삭제 (uranus) | 갭 ≈ `0` · D3 집합 단언 · D1 불변식 (밴드 행만 남음) | 미등록 → StandardMaterial — ON · OFF 경로가 같다 |
| M3 대상 id 오타 | 가드 측: `measureDisk` 가 `{ error }` → `failures` (`browser-verify-756-surface.mjs:525-528`) / 테이블 측: 「등록 키 ⊂ body id」 단위 테스트 | mesh 부재를 측정 실패로 판정 — 빈 표본 통과 없음 |
| M4 신규 body 파라미터 `0` 바인딩 | 갭 ≈ `0` | `amplitude 0` → 변조 `0` |

각 변이의 `git diff` · 실행 로그 · exit code 를 PR 코멘트에 박제한다 (계약 D5).

### A12.10 결정 7 — D13 프리뷰 (PR2, 머지 전 삭제)

#1226 D1 선례 (`docs/reports/1226-night-lights/d1-candidates/README.md`) 의 형식을 따른다.

- **URL 플래그 `?iceGiantCandidate=<id>`** — web 파서 (`parse-*-mode.ts` 동형: 미지 값 → 테이블 값 + `console.warn`) → core 옵션 `iceGiantCandidate?: string` → `createProceduralPlanetMaterial` 이 uranus · neptune 의 밴드 파라미터를 후보 표 `ICE_GIANT_CANDIDATES` 에서 읽는다. **후보 표 · 플래그 · 파서는 D13 승인 후 같은 PR 에서 삭제**하고 `git grep -c iceGiantCandidate` `0` 을 PR 본문에 박제한다.
- **1차 후보 3개 (밴드 uniform 3축만 — uniform 증분 `0`)**. 값은 jupiter `(0.28, 9, 0.12)` 대비 축소에서 출발하는 미학 파라미터이며 임계가 아니다:

  | id | 의도 | uranus `(amp, count, turb)` | neptune `(amp, count, turb)` |
  | --- | --- | --- | --- |
  | `a` | 저대비 기준 | `(0.06, 4, 0.04)` | `(0.10, 6, 0.06)` |
  | `b` | 매끈한 넓은 띠 (난류 `0`) | `(0.06, 3, 0)` | `(0.10, 4, 0)` |
  | `c` | 중대비 | `(0.12, 6, 0.06)` | `(0.18, 8, 0.10)` |

  neptune 을 더 높게 둔 것은 실제 두 행성의 대비 차이 (neptune 의 띠가 더 뚜렷) 를 반영한 출발점이다 — 승인은 육안이 정한다.
- **프레임 (후보 × body)**: (1) 제품 프레임 — 실 Chrome GUI · `channel:chrome` · WebGPU · `rotate` ON · JD 고정 (`jumpToJulianDate` + pause) / (2) `verify:756` 프레임 (`rotate=off`) / (3) `&surface=off` 대조. 저장 `docs/reports/1274-ice-giant/d13-candidates/` + `README.md` + `capture-meta.json`.
- **후보별 수치 동봉 (판정 아님 — 정보)**: `verify:756` 갭 (ON−OFF) · disk 표본 중 **3채널 포화 (`≥ 254`) 비율**. 사용자가 「보이는 것」 과 「D4 통과 여부」 를 같은 표에서 본다. ⚠️ 갭으로 후보를 거르지 않는다 — 가드 통과 값으로 파라미터를 고르는 것은 계약이 막는 방향이다. 승인 후보의 갭이 `< 0.15` 면 R1 경로 (보고 → 재합의).
- 2차 이후 (미승인 시) 의 축 변경 · 형태 축 추가는 사용자 코멘트의 방향을 따른다 (§A12.5 마지막 항).

### A12.11 결정 8 — D15: `?rotate=off` 와의 관계 · #1230 처분 술어

- **`verify:756` 판정량은 「존재」 를 잰다** [구조]: disk 표본의 라플라시안 크기 히스토그램 엔트로피 차 (ON − OFF) 이며 화면 좌표 항이 없다. 「밴드가 화면 어디에 있는가」 는 판정하지 않는다.
- **그러나 「얼마나 보이는가」 는 기하에 종속된다** [추론]: §A12.12 의 포화 때문에 uranus 의 디테일은 비포화 영역 (terminator · 밤면 · limb) 에만 남고, 그 영역을 가로지르는 띠의 개수는 자전축과 태양 방향의 상대 각도에 달려 있다. `rotate=off` (기울기 `0°`, 띠 = 화면 수평) 와 제품 (기울기 `97.77°`) 은 그 각도가 다르다 → `rotate=off` 가 제품보다 디테일을 **과대 또는 과소** 측정할 수 있다. 이것이 #1230 이 묻는 축이다.
- **처분 술어** (PR2 에서 1회 측정 — 가드 아님, 로그): `verify:756` 의 측정 함수로 uranus · neptune 의 갭을 `rotate` ON · JD 고정 · `speed=0` 프레임에서 한 번 더 잰다.

  | `rotate=off` 갭 | `rotate` ON 갭 | 처분 |
  | --- | --- | --- |
  | `≥ 0.15` | `≥ 0.15` | 두 기하의 판정이 같다 → #1230 실피해 `0` → **`wontfix` close** (CLAUDE.md §`deferred:no-incident` 수명주기) |
  | `≥ 0.15` | `< 0.15` | 가드가 제품에 없는 기하를 통과시킨다 → **#1230 승격** (deferred 해제, 실피해 사례 1) |
  | `< 0.15` | — | D4 자체가 FAIL → R1 경로가 먼저다. D15 처분은 그 재합의 뒤 |

- 결과는 #1230 과 #1274 양쪽에 코멘트로 박제한다 (계약 D15). 이 술어에 새 임계는 없다 (`0.15` 재사용).

### A12.12 위험 R5 (신규) — **uranus 낮면 휘도 포화가 저대비 밴드를 지운다**

- **기전 [도출]**: 광원 감쇠가 없어 낮면 중심 라이팅 계수가 `(2.67, 2.55, 2.18)` 이다 (§A12.1 #9). uranus `colorHint #B5E3EC` = `(0.710, 0.890, 0.925)` 에 곱하면 `(1.90, 2.27, 2.02)` — **세 채널 모두 `1` 을 넘어 clamp 된다** (`:963`). 변조 `(1 + m)` 이 R 채널을 `1` 아래로 내리려면 `m < −0.47` 이 필요하다 → **진폭 `< 0.47` 인 밴드는 낮면 중심에서 픽셀 변화 `0`**.
- **비교 [도출]**: jupiter `(0.788, 0.647, 0.455)` 는 B 채널이 `0.99` 로 비포화라 낮면에서도 밴드가 B 채널에 남는다 (현행 D4 통과의 근거). neptune `(0.247, 0.427, 0.659)` 은 R 채널 `0.66` 이 비포화다. **세 채널이 모두 포화하는 것은 uranus 뿐**이다.
- **현행 화면 [실측 — 기존 캡처 재분석, 기하 근사]**: `docs/reports/1130-rotation-axis/ringDefault-uranus.png` (2026-08-19, WebGPU, `rotate` ON, JD `2451545`, 단색 uranus) 에서 disk 중심 `(640, 360)` · 반경 `88 px` (상단 경계 `y = 274` 에서 추정) 의 `0.95R` 표본 `21953 px` 중 **3채널 `≥ 254` = `6023 px` (`27.4%`)**, 1채널 이상 `≥ 254` = `7377 px` (`33.6%`). 표본에 고리가 일부 겹친다. ⇒ 위 기전과 부합하나, **이 수치는 그 한 프레임 · 근사 기하의 값이다** — `verify:756` 프레임의 값이 아니다 (§A12.15).
- **함의**: uranus 의 D4 신호는 비포화 영역에서만 나온다. 이 영역의 크기는 위상각에 달려 있고 `verify:756` 프레임의 위상각은 미측정이다 → **R1 이 「사실성 vs 디테일」 이전에 「포화」 로 먼저 발현할 수 있다.**
- **처분 — PR2 Phase 0 (프리뷰 전)**: `verify:756` 프레임에서 uranus · neptune 의 단색 (`surface=off`) disk 표본 3채널 포화 비율을 잰다 (로그). 이 값이 프리뷰 표 (§A12.10) 의 기준선이 된다.
- **U1 — 사용자 결정 필요 (architect 는 정하지 않는다)**: uranus 낮면이 흰색으로 남는 것을 (a) 수용 — 디테일은 비포화 영역에만 (계약 문면 그대로) / (b) `IceGiant` 전용 **albedo 배율** 축 추가 (uniform `+1`) — 낮면을 비포화로 끌어내리나 uranus 전체 밝기가 `colorHint` 보다 어두워진다 (Visual Fidelity 의 rendering 시점 왜곡 — 데이터 불변이나 「저대비 위도 밴드」 범위를 넘는다) / (c) 전역 광원 세기 변경 — 전 body 가 바뀌므로 **본 이슈 범위 밖**. 1차 프리뷰는 (a) 전제로 만들고 포화 비율을 함께 보여 사용자가 (b) 필요 여부를 판단하게 한다.

> ⏩ **사용자 결정 (2026-10-02, 메인 수령)**: U1 = 위 권고 그대로 — **1차 프리뷰는 (a) 현행 조명 (낮면 흰색 수용) 전제**로 만들고 포화 비율을 함께 제시한다. **(b) albedo 배율은 프리뷰를 본 뒤 사용자가 결정**한다 (그때까지 미채택 — uniform 증분 `0` 유지). **(c) 는 범위 밖**으로 확정.

> ⚠️ **부기 (2026-10-04, PR2 결과 — §A12.20)**: 위 「현행 화면」 의 `27.4%` 는 **단색 (`StandardMaterial`) 경로** 값이다. 절차 표면 경로의 uranus 3채널 포화는 `55.5 ~ 55.9%` 로 실측됐다 (D13 1차, albedo `1`). 기준선이 경로마다 다르다. U1 은 2차에서 (b) 로 결정됐다 (albedo `0.45` → 제품 프레임 `0.96%`).

### A12.13 Concrete Prediction (구현 후 `git diff --stat` 재현)

| 영역 | PR1 | PR2 |
| --- | --- | --- |
| `procedural-planet-shader.ts` | `+40 ~ +80` (타입 · 집합 · 테이블 · 해석 함수 · 바인딩 · 미러 인자) / **`FRAGMENT_SHADER` 변경 `0`** | `+30 ~ +70` (enum · 테이블 2+2행 · GLSL 분기 · 미러 분기 · 주석) |
| 단위 테스트 | `+40 ~ +90` | `+60 ~ +130` (D3 · D7 정적 분석 · D6 (ii) fixture) |
| `browser-verify-1274-surface-invariance.mjs` | 신규 `+250 ~ +450` | 시나리오 2 body 추가 `+2 ~ +10` |
| `browser-verify-756` · `-773` | `0` | `+5 ~ +40` |
| `solar-system.json` | **`0`** | **`0`** |
| `float fbm(` 사본 | `4` | **`4`** |
| uniform 배열 항목 | `54` | `54` (파라미터 축만 승인 시) |
| 카메라 · picking · LOD · tier | `0` | `0` |

**핵심 예측**: (1) PR1 의 4 body 픽셀 diff `0` (D2) 은 「3종을 읽는 GLSL 이 분기 2 뿐」 이라는 구조 판독의 예측이다 — 반증되면 결정 1-5 의 `0` 바인딩이 틀렸다. (2) 데이터 `0` 줄이 깨지면 SSoT 누수다. (3) uniform 증분이 `0` 이 아니면 승인 후보가 형태 축을 요구했다는 뜻이고 §A12.6 을 갱신한다.

> ⚠️ **부기 (2026-10-03, PR2 착수 보정 — §A12.19.9)**: 위 표 `browser-verify-1274-surface-invariance.mjs` 행의 PR2 예측 (「시나리오 2 body 추가 `+2 ~ +10`」) 은 전제가 거짓이어서 철회했다 — base 캡처의 미등록 uranus · neptune 이 전제 위반 (exit `2`) 이라 시나리오 추가만으로는 재사용되지 않는다. 증분 범위 대신 구조 예측 (바뀌는 함수 · 무변경 함수 집합) 으로 대체했다.

### A12.14 Visual Fidelity §의무 체크리스트 4항목

- [x] **데이터 SSoT 보존** — 밴드 파라미터는 rendering-only 코드 상수. `colorHint.hex` 는 read-only `baseColor`. `solar-system.json` 변경 `0` (D9).
- [x] **rendering 시점 분리** — 셰이더 레이어 단독. physics · 좌표 계약 무접촉.
- [x] **사용자 D-T2 가이드** — 밴드는 시각 표현이며 Info 패널 표기 대상이 아니다 (§결정 5 동형).
- [ ] **점유율 · 사실 비율** — mesh 기하 무변경이라 영향 `0` [구조]. 단 U1 (b) 채택 시 uranus 전체 밝기가 바뀌므로 그때 이 항목을 다시 판정한다.

### A12.15 미확인 (실행되지 않은 것 — 근거로 인용 금지)

- `verify:756` 프레임 (`rotate=off`) 에서 uranus · neptune 의 위상각 · 포화 비율 · 단색 OFF 엔트로피
- 같은 빌드 독립 page load 2회 캡처의 disk 픽셀 동일성 (D2 하네스 자기 대조 전제가 처음 실행한다)
- 셰이더 · StandardMaterial 광원 재현 오차만으로 생기는 갭 크기 (M1 의 도달 여부)
- `rotate` ON 프레임의 uranus · neptune 갭 (D15 술어의 입력)
- 고리가 disk 표본에 겹치는 비율 (uranus 는 `rotate=off` 에서 본체 · 고리 기울기가 다르다 — §A12.1 #6). PR2 Phase 0 로그에 함께 기록한다 (판정 아님 — §A12.18 F1)
- §A12.10 후보 값의 시각 결과 · 갭
- 대체 `PLAIN_BODIES` body 의 focus disk 면적

### A12.16 재검토 조건 (신규)

1. **D2 자기 대조가 `0` 이 아님** — 하네스가 `exit 2` 를 낸다. 비결정성의 축 (페이지 로드 · fade · 마스크 로드) 을 먼저 찾는다. 기대치를 완화하지 않는다.
2. **D13 승인 후보가 밴드 3축 밖을 요구** — 전용 uniform 추가, §A12.6 비용 표 갱신. 형태 변경은 분기 4 안에서만 (결정 2).
3. **U1 (b) 채택** — albedo 배율 축의 Visual Fidelity 4항목 재판정 (§A12.14 4항).
4. **다른 body 가 `BAND_SURFACE_TYPES` 타입으로 등록** (예: saturn) — 밴드 테이블 행 추가가 불변식으로 강제된다. 코드 변경은 행 1개 + 타입 테이블 1줄이어야 하고, 넘으면 결정 1 의 추상화를 재검토한다.
5. **본 ADR 에 Amendment 13 이 필요해짐** — 「표면 타입 카탈로그」 (타입 · body · 파라미터 테이블의 결정) 를 별도 ADR 로 분리할지 판정한다 (§A12.2 비용).
   > ⏩ **결과 (2026-10-30, #1419)**: Amendment 13 (#1362 — 지구 자전축) 은 카탈로그와 무관해 이 판정을 하지 않았다. 카탈로그를 바꾸는 첫 변경인 #1419 에서 **분리**로 판정 — [ADR 20261030-1419](20261030-1419-body-surface-catalog.md) §0. 위 원문은 소급 수정하지 않는다.
6. **`fbm` 사본이 5벌째가 됨** — §A10.14 조건 6 동형 재판단.

### A12.17 계약 조정 — **C1~C5 전건 수용 (사용자 2026-10-02)**

> ⏩ **사용자 결정 (2026-10-02, 메인 수령)**: 아래 C1~C5 를 **전건 수용**했다. 수치 완화는 없다. 이슈 #1274 본문 「계약 조정 (2026-10-02)」 절에 반영했고 DoD ID (D1~D17) 는 재구조화하지 않았다. 아래 항목은 제안 당시 문면이다.

- **C1 — D1 의 키 집합**: 문면 「`SURFACE_TYPE_BY_BODY` 키 집합 ↔ 파라미터 테이블 키 집합 양방향 일치」 를 그대로 따르면 earth · mars · moon 이 **아무 분기도 읽지 않는 행**을 가져야 한다 (§A8.9 결정 5 와 충돌). 제안: 「`SURFACE_TYPE_BY_BODY` 중 **밴드 타입 (`BAND_SURFACE_TYPES`) 키 부분집합** ↔ 파라미터 테이블 키 집합 양방향 일치」. 「누락 시 throw」 · 「변이 (행 1개 삭제) FAIL」 은 그대로 성립한다 (§A12.4 계약 4·5).
- **C2 — D7 의 수단**: 「GLSL 미러 단위 테스트」 → 「`FRAGMENT_SHADER` 정적 블록 분석 (rim · lights 대입이 N = `0` 블록에만 존재 + 양성 대조) + 기존 `nightLightTermMirror` earth `> 0`」. 미러는 GLSL 누수를 볼 수 없다 (§A12.9).
- **C3 — R4 의 전제**: 「현재 `45`」 → `54`. 「한도」 는 저장소에 수치가 없다 — 판정 대신 증분 기록 (§A12.6).
- **C4 — R2 의 전제**: 휘도 임계 `8` 은 현행 두 가드에 없고 `PLAIN_BODIES` 는 판정에 쓰이지 않는다 (§A12.1 #7 · #8). R2 는 대체 body 선정 기준 (§A12.9) 으로 대체를 제안한다.
- **C5 — 위험 R5 추가 + U1**: uranus 낮면 포화 (§A12.12). 계약 수치는 바꾸지 않는다. U1 결정이 프리뷰 전에 필요할 수 있다.

### A12.18 교차검증 반영 사항 — **반영 완료** (agy 2026-10-02, Accepted 전이)

- **호출**: 메인 수행 (agy, 2026-10-02). 로그 `.claude/logs/cross-validate-architecture-20261002-194606.log`. 결과는 메인이 재분석했고, 아래 처분은 그 재분석을 따른다.

**합의** — 질문 5축 전부 동의: (1) 별도 테이블과 §A8.9 결정 5 의 정합 (소비자 jupiter · uranus · neptune 이 실재) (2) `IceGiant` 별도 분기 + uniform 공유가 jupiter diff `0` 을 구조로 보장 (3) D2 exit `2` 전제 (대체로 동의 — 보강은 아래 F2 · F3) (4) R5 도출 (5) D15 처분 술어.

**이견 수용 (원안 수정)**

- **F2 — disk 표본 하한**: agy 는 `> 0` 을 `≥ 500 px` 로 올리자고 했다. `500` 은 새 임계라 **값은 기각**하고, 취지 (작은 표본의 무판별 diff `0`) 는 기존 상수 `SURFACE_MASK_MIN_DISK_PX` 를 전 시나리오 disk 반경 하한 (위반 = exit `2`) 으로 재사용해 **수정 수용**했다 — §A12.8 전제 표.
- **F3 — 시나리오 집합 단언**: 「캡처된 시나리오 집합 == `EXPECT_ZERO` ∪ `EXPECT_NONZERO`」 를 **수용**했다 (위반 = exit `2`, 새 임계 `0`) — §A12.8 전제 표.

**Claude 재분석으로 기각한 외부 모델 제안**

- **F1 — 「uranus 고리가 `0.95R` 표본을 오염 → 거짓 통과, `&ring=off` 강제」**: **기각.** ① 처방이 동작하지 않는다 — `ring` 파라미터는 `fallback` · `placeholder` 외 값을 조용히 `shader` 로 돌린다 (`apps/web/src/components/sim-canvas.tsx:586-588`). 즉 `ring=off` 는 silent no-op 이다. ② 고리는 ON · OFF (그리고 base · feature) 양 프레임에 같이 그려져 차분에서 상쇄되고, 디스크를 가리는 것은 신호를 **줄이는** 방향 (FAIL 쪽) 이라 fail-open 이 아니다. 잔여 조치: PR2 Phase 0 로그에 uranus disk 표본 중 고리 겹침 비율을 기록한다 (판정 아님 — §A12.15).
- **F4 — 「D7 정적 분석이 취약하다」**: 변경 없음. 양성 대조 (N = `0` 블록에 `rim =` · `lights =` 존재 단언) 가 이미 설계에 있다 (§A12.9).

**메인 발견 정정 (2건)**

- §A12.1 #9 의 `DEFAULT_PLANET_LIGHTING` (`:1049-1056`) 이 `solar-system-scene.ts` 로 읽힐 수 있었다 — 실제 파일은 `procedural-planet-shader.ts` 다. 귀속을 명시했다.
- D2 판정 표본이 `0.95R` 안쪽이라 가장자리 띠 (rim 대역 포함) 의 변화가 판정 밖이다 — §A12.8 에 한계로 기록했다.

**고유 발견 (후속 분리)**: 없음 — F1~F4 는 위에서 처분했다.

**Claude 편향 셀프 체크 (호출 후)**

- agy 가 R5 를 「일치」 로 검산한 것은 이 ADR 이 준 계수를 입력으로 썼으므로 **독립 검증이 아니다**. 메인이 계수를 `procedural-planet-shader.ts:1049-1056` `DEFAULT_PLANET_LIGHTING` 에서 따로 도출해 일치를 확인했다.
- 5축 전부 동의는 근거 검증이 아니다 (본 프로젝트에서 반복된 패턴). 최종 판별은 구현 단계의 변이 주입 (D2 양성 대조 · D5 M1~M4) 이다.

- **호출 전 편향 셀프 체크 (architect 기록)**: 낙관적 일정 — PR2 가 Phase 0 → 프리뷰 → 승인 → 가드 순이라 승인 라운드 수 (#1226 은 3회) 를 예측하지 않았다 ✓ / 결합 간과 — 고리 기울기 · 포화 · 마스크 로드를 하네스 전제와 R5 로 명시했다, 단 **고리 겹침 비율은 미측정** (질문 후보) / 폐기 프레이밍 — 해당 없음 / 순수주의 — GLSL 식 사본 (~5행) 을 수용했다, 사본 수용이 과한지 질문 후보.
- **cross-validate 질문 후보**: (1) R5 의 포화 기전이 D4 를 구조적으로 막는가 (2) 결정 2 (다) 의 사본 수용 대 (나) 의 분기 공유 (3) D2 하네스 전제 표에 빠진 비결정 축 (4) D15 처분 술어의 2행 (「승격」) 이 #1230 의 범위 판단으로 타당한가.

### A12.19 PR2 착수 보정 — 하네스 전제에 「미등록 선언」 추가 · D6 (i) 양성 대조 분리 (개정 1, 2026-10-03) — **Accepted** (cross-validate 2026-10-03 — §A12.19.11 4축 반영 완료)

- **입력**: #1274 메인 인계 코멘트 [`5966279713`](https://github.com/coseo12/astro-simulator/issues/1274#issuecomment-5966279713) (PR #1276 라운드 2 리뷰 중점 5) · [`5966324798`](https://github.com/coseo12/astro-simulator/issues/1274#issuecomment-5966324798) (라운드 3 권고). 대상 = `apps/web/scripts/browser-verify-1274-surface-invariance.mjs`. 줄 번호는 develop `a270ae55` 기준이다. 전제 이름은 **하네스 실물** (P1 ~ P10 · C1 ~ C7) 을 따른다 — §A12.8 전제 표는 행에 이름이 없다.
- **ADR 변경 판정 — 결정 변경이다** (이슈 코멘트로 끝내지 않는 이유): ① 결정 5 (§A12.8) 의 전제 집합에 전제가 더해진다. ② §A12.8 마지막 항 「`:on` 의 비-0 이 같은 실행의 양성 대조를 겸한다」 가 성립하지 않아 D6 (i) 의 양성 대조 수단이 바뀐다 (§A12.19.4 · §A12.19.5). ③ §A12.13 PR2 하네스 행의 예측은 전제가 거짓이다 — Concrete Prediction 반증은 이 ADR 이 Amendment 안에 기록해 왔다 (§A11.18 선례).
- 원문 (§A12.8 · §A12.13) 은 고치지 않았다. 두 자리에 ⚠️ dated 부기만 더했다.

#### A12.19.1 성립하지 않는 것

- 하네스는 **캡처한 모든 body** 에 P8 (`:on` = `ShaderMaterial`, `:371-374`) 과 P10 (`:on` ↔ `:off` disk diff `> 0`, `baseSignal` `:422-449`) 을 건다.
- base (develop) 에서 uranus · neptune 은 `SURFACE_TYPE_BY_BODY` 미등록이다 → `createProceduralPlanetMaterial` 이 `null` 을 돌려준다 (`procedural-planet-shader.ts:1248-1249`) → `StandardMaterial` [구조]. 그래서 base 캡처의 `uranus:on` 은 P8 위반이다 [실측 — PR #1276 라운드 1 F8 로그, 리뷰 중점 5]. on · off 가 같은 머티리얼 경로라 P10 도 위반으로 예상된다 [구조 — 미실행].
- ⇒ base 캡처가 exit `2` 이므로 §A12.8 「한 번의 compare」 는 현 하네스로 실행되지 않는다. §A12.13 PR2 하네스 행 (「시나리오 2 body 추가」) 은 전제부터 틀렸다.

#### A12.19.2 후보 비교

| 축 | (a) compare 2회 분리 | (b) 목록 body 의 P8 · P10 **건너뛰기** | **(c) 목록 = 검증되는 선언 — 목록 body 에서 P8 · P10 을 반대 방향 술어로 대체 (채택)** |
| --- | --- | --- | --- |
| 전제 변경 필요 | **여전히 필요** — base 에서 `uranus:off` 만 캡처해도 P10 이 「`:on` · `:off` 쌍 없음」 으로 위반한다 (`:430-433`) | 필요 | 필요 |
| 등록된 body 를 목록에 잘못 적음 | — | 통과 (그 body 에 대해 확인하는 것이 없다) | exit `2` (P12) |
| 미등록 body 를 목록에 안 적음 | exit `2` (P8) | exit `2` (P8) | exit `2` (P8 — 기본 경로 무변경) |
| 목록 body 의 base `:on` ≡ `:off` | 확인 안 함 | 확인 안 함 | 확인 (P13) — §A12.19.4 함의 논증의 입력 |
| compare 실행 (D6 (i) · D8) | 2 | 1 | 1 (+ D6 (i) 양성 대조 1 — §A12.19.5) |

→ (a) 는 전제 변경을 없애지 못하고 compare 만 늘린다. (b) 는 범위를 좁혔어도 **완화**다 — 목록 자체를 아무것도 확인하지 않아 오기가 조용히 통과한다. **(c) 채택**: 목록은 「이 빌드에서 이 body 는 미등록이다」 라는 **주장**이고 하네스가 그 주장을 확인한다. 목록 body 에서 P8 · P10 을 끄는 것이 아니라 반대 방향 술어로 바꾼다.

#### A12.19.3 결정 — `EXPECT_UNREGISTERED` (capture 전용 env, 기본 = 빈 집합)

| 이름 | 술어 (위반 = exit `2`) | 위치 |
| --- | --- | --- |
| **P11** | (i) 항목 형식 `<body>` (`:on` 등 접미 금지) · 중복 없음 (ii) 각 항목이 캡처 시나리오에 `:on` · `:off` 둘 다 있다 (iii) 목록 **밖** 캡처 body `≥ 1` — 그 캡처의 P10 이 적어도 한 body 에서 실행된다 | env · 시나리오 목록만으로 판정 → **브라우저 기동 전** fail-fast |
| **P12** | 목록 body 의 host 머티리얼 = `StandardMaterial` (`:on` · `:off` 모두). 목록 body 에 한해 P8 을 **대체** | `loadPremiseFailures` |
| **P13** | 목록 body 의 `:on` ↔ `:off` disk diff `=== 0` 이고 표본 `> 0`. 목록 body 에 한해 P10 을 **대체** | `baseSignal` (목록 인자 추가) |
| **C8** | A · B meta 에 `expectUnregistered` 가 배열로 존재 (부재 = 구판 캡처 → 비교 불가) | compare, C2 직후 |
| **C9** | A 목록 ∩ B 목록 `= ∅` — 같은 body 가 양쪽에서 미등록이면 그 body 의 비교에 신호원이 없다. **+ B 목록 `= ∅`** — 미등록 선언은 A (= base) 쪽에서만 한다 (cross-validate G1 수용, §A12.19.11). B 목록이 비면 앞 조건은 자동으로 성립한다 | compare, C8 직후 (C5 ~ C7 보다 먼저) |
| C7 (갱신) | 파일에서 재계산할 때 **meta 의 목록**으로 P10 / P13 을 가른다 (env 를 다시 읽지 않는다) | compare |

- 목록 밖 body 의 코드 경로는 P8 · P10 그대로다. **env 미지정이면 판정은 PR1 하네스와 같다.** P8 · P10 의 전역 완화 없음, 새 임계 없음.
- `BODIES` 에 uranus · neptune 을 더한다 (§A12.8 시나리오). 그래서 base 서버에서 env 없이 기본 캡처하면 exit `2` 다 — 이것이 fail-closed 기본값이다.

#### A12.19.4 술어 단위 논증 — 새 공허 통과 경로가 없는가

| 경로 | 결과 | 막는 술어 (§A12.19.7 케이스) |
| --- | --- | --- |
| 목록 밖 body | PR1 과 같은 판정 | 코드 경로 무변경 (V10) |
| 미등록인데 목록에 없음 | exit `2` | P8 (V4) |
| 등록된 body 를 목록에 적음 (예: feature 캡처에 목록 전달) | exit `2` | P12 (V5) |
| 오타 · 미캡처 body 를 목록에 적음 | exit `2` | P11 (ii) (V2) |
| 캡처 body 전부를 목록에 적음 — 그 캡처에 `?surface` 효과 증거가 없다 | exit `2` | P11 (iii) (V3) |
| A · B 양쪽에서 같은 body 를 미등록 선언 | exit `2` | C9 (V8) |
| A · B 방향 역전 입력 (`A = feature` · `B = base`) — diff 는 대칭이라 판정이 거짓 통과하지는 않지만, compare 의 서빙 값 A → B 로그와 D8 의 「B 의 P8」 해석이 뒤집힌다 | exit `2` | C9 의 B 목록 `= ∅` (V11) |
| 목록 body 가 base 에서 on · off 모두 **그려지지 않음** (배경) | P13 은 통과 → compare 의 `:off` 행이 B (그려진 `StandardMaterial`) 와 달라 **exit `1`** | FAIL 방향 — 공허 통과가 아니다 |

**함의 — 목록 body 의 `:on` 행** [구조 — 술어에서 도출]: 목록 body X 에 대해 A 는 P13 으로 `on_A ≡ off_A` 이고, B 는 C9 로 목록 밖이므로 P10 으로 `on_B ≢ off_B` 다. 표본 영역은 C4 (A · B 기하 동일) 와 `baseSignal` 의 `sameDisk` (on · off 기하 동일) 로 하나다. 이때 `X:off` 가 `EXPECT_ZERO` 를 통과하면 (`off_A ≡ off_B`) `on_A ≡ off_A ≡ off_B ≢ on_B` 이므로 `X:on` 의 diff 는 **반드시 `> 0`** 이다.

- ⇒ `X:on` 을 `EXPECT_ZERO` 에 잘못 넣어도 통과할 수 없다 — 별도 술어가 필요 없다.
- ⇒ 같은 이유로 **`X:on` 의 비-0 은 독립 증거가 아니다.** §A12.8 마지막 항 「`:on` 의 비-0 이 같은 실행의 양성 대조를 겸한다」 는 성립하지 않는다 — 다른 전제가 이미 그 값을 정한다. 그 비-0 은 밴드 진폭이 `0` 이어도 셰이더 · `StandardMaterial` 의 광원 차이만으로 날 수 있다 [추론 — §A12.9 M1 주의와 같은 미측정 축].

#### A12.19.5 결정 — D6 (i) 양성 대조를 별도 compare 로

- **compare 1 (D6 (i) · D8)**: `A = base` (`EXPECT_UNREGISTERED=uranus,neptune`) · `B = feature` (목록 없음). `EXPECT_ZERO` = earth · mars · jupiter · moon × {on, off} + `uranus:off` · `neptune:off`. `EXPECT_NONZERO` = `uranus:on` · `neptune:on`. 기대 exit `0`.
  - D8 의 직접 증거는 B 의 P8 (`:off` = `StandardMaterial`) 과 `:off` 행 diff `0` 이다. 계약 D8 의 양성 대조 (같은 body `:on` diff `> 0`) 는 이 compare 가 출력하지만, §A12.19.4 의 함의에 따라 **독립 증거로 세지 않는다**고 PR 코멘트에 함께 적는다.
- **compare 2 (D6 (i) 양성 대조)**: §A12.8 양성 대조 레시피를 PR2 feature 에서 다시 실행한다 — `A = feature` · `B = feature + 미커밋 변이` (`GAS_BAND_AMPLITUDE` 만 변경), 양쪽 목록 없음. `EXPECT_NONZERO` = 변이 상수를 참조하는 밴드 테이블 행의 body `:on`, 나머지 전부 `EXPECT_ZERO`. develop `a270ae55` 에서 그 행은 jupiter 다 (`procedural-planet-shader.ts:244`) — PR2 에서 `git grep -n GAS_BAND_AMPLITUDE -- packages/core/src` 로 다시 확정한다. 변이의 `git diff` 를 로그와 함께 박제한다 (§A11.20 후속 권고).
  - 이 compare 가 PR2 하네스의 **목록 없는 기본 경로**가 PR1 과 같은 판별력을 갖는지도 함께 보인다 (V10).

#### A12.19.6 Phase 0 · D13 순서 — **변경 없음** (+ base 캡처 시점 추가)

- §A12.7 · §A12.12 의 순서 — Phase 0 (R5 포화 비율 + F1 고리 겹침 비율 로그) → `?iceGiantCandidate=a|b|c` 프리뷰 → D13 승인 → 수치 확정 · 후보 삭제 → 가드 · M1 ~ M4 — 는 그대로다. Phase 0 과 프리뷰는 `verify:756` 프레임과 제품 프레임을 쓰고 이 하네스를 쓰지 않으므로, 하네스 보정이 그 입력을 바꾸지 않는다.
- **추가 (순서 변경 아님)**: 하네스 보정 커밋과 **base 캡처를 Phase 0 에 둔다**. 이 구간에서는 브랜치의 `packages` · `apps/web/src` 가 develop 과 같아 base 를 따로 체크아웃할 필요가 없다. 그 캡처가 uranus · neptune 에 대한 P3 · P7 · P13 의 첫 실행이 되어 (§A12.19.8), 실패가 프리뷰 전에 드러난다.
  - 캡처 직전 `git diff --quiet <분기 시점 develop sha> -- packages apps/web/src` 의 exit `0` 을 같은 로그에 남긴다 (provenance 의 `coreSrcDirty` 는 `packages/core/src` 의 **커밋되지 않은** 변경만 본다).
  - 이후 하네스 파일이 바뀌면 base 를 다시 캡처한다 — 두 캡처가 다른 전제 판본에서 나오지 않게.
  - **Phase 0 의 첫 하네스 실행 = P13 성립 판정** (cross-validate G3 부분 수용, §A12.19.11): develop 빌드를 서빙한 상태 (하네스 보정 커밋 직후, 위 `git diff --quiet` exit `0`) 에서 `MODE=capture SCENARIOS=uranus:on,uranus:off,neptune:on,neptune:off,earth:on,earth:off EXPECT_UNREGISTERED=uranus,neptune` 를 1회 실행한다. 목록 밖 earth 가 P11 (iii) 을 채운다. P13 이 깨지면 술어를 완화하지 않고 architect 에 회부한다 (§A12.19.8). 사전 대책 (`?surface=off` 에서 항성 분기 분리 등) 은 이 측정 전에 만들지 않는다.

#### A12.19.7 신규 분기별 위반 유도 케이스 (dev 실행 — 명령 · 로그 · exit 를 PR 코멘트에 박제)

| # | 분기 | 유도 | 기대 |
| --- | --- | --- | --- |
| V1 | P11 (i) | `MODE=capture EXPECT_UNREGISTERED=uranus:on` | exit `2` · P11 · 브라우저 기동 전 |
| V2 | P11 (ii) | `EXPECT_UNREGISTERED=uranos` (기본 시나리오) | exit `2` · P11 · 브라우저 기동 전 |
| V3 | P11 (iii) | `SCENARIOS=uranus:on,uranus:off EXPECT_UNREGISTERED=uranus` | exit `2` · P11 · 브라우저 기동 전 |
| V4 | 목록 누락 = 기본 fail-closed | base 서버 · env 없이 기본 캡처 | exit `2` · `uranus:on` P8 |
| V5 | P12 | feature 서버 · `EXPECT_UNREGISTERED=uranus` | exit `2` · `uranus:on` P12 |
| V6 | P13 (격리 — `baseSignal` import, 합성 PNG) | ① 목록 body on ≢ off ② 목록 body on ≡ off ③ 목록 body 표본 `0` (화면 밖 disk) ④ **목록 밖** body on ≡ off | ① 위반 ② 위반 없음 ③ 위반 ④ 위반 (P10 유지) |
| V7 | C8 | B 캡처 디렉터리 **사본**의 meta 에서 `expectUnregistered` 삭제 → compare 1 | exit `2` · C8 |
| V8 | C9 | B 사본 meta 의 `expectUnregistered` 를 `["uranus"]` 로 → compare 1 | exit `2` · **C9** (C7 이 아니다 — 순서 확인) |
| V9 | C7 갱신 | A 사본 meta 의 `expectUnregistered` 를 `["neptune"]` 로 → compare 1 | exit `2` · C7 (A 의 `uranus` 를 P10 으로 재계산) |
| V10 | 기본 경로 무변경 | compare 2 (§A12.19.5) | exit `0` · 변이 행만 `> 0` |
| V11 | C9 (B 목록 `= ∅`) | compare 1 의 A · B 를 맞바꿔 입력 (`A = feature 캡처` · `B = base 캡처`) | exit `2` · C9 |

- V7 ~ V9 는 원본 캡처 디렉터리를 건드리지 않는다 (사본에서만 편집).
- 통과 경로의 실 브라우저 실행은 base 캡처 자체 (P11 ~ P13 충족) 와 compare 1 이다.

#### A12.19.8 미확인 (실행되지 않은 것 — 근거로 인용 금지)

- base 하네스 프레임에서 uranus · neptune 의 `:on` ≡ `:off` (P13). `?surface=off` 는 항성 머티리얼도 바꾼다 (`body-mesh-factory.ts:75-78`). 그 변화가 uranus · neptune disk 표본에 닿는지는 미측정이다. 닿으면 P13 이 exit `2` 를 내고, 그때 술어를 완화하지 않고 architect 에 회부한다. 첫 판정 시점은 Phase 0 이다 (§A12.19.6).
- 하네스 프레임에서 uranus · neptune 의 disk 반경 (P3) · LOD level (P7)
- compare 1 의 jupiter `:on` diff `0` — 셰이더 문자열에 분기를 더한 뒤의 동일성 (D6 (i) 가 처음 잰다)

#### A12.19.9 §A12.13 정정 — PR2 하네스 행

- 원 예측 「시나리오 2 body 추가 `+2 ~ +10`」 은 **철회**한다 — 전제 (시나리오만 더하면 재사용된다) 가 거짓이었다 (§A12.19.1). 새 증분 범위는 적지 않는다. 구현 전에 검산할 수단이 없다.
- **대신 구조 예측** (PR2 머지 후 diff 로 재현): 하네스 변경은 `BODIES` · env 파싱 (P11) · `loadPremiseFailures` (P12) · `baseSignal` (P13) · `runCapture` (meta 기록 · P11 호출) · `runCompare` (C8 · C9 · C7 인자) · 헤더 주석에 한정된다. `diffCount` · `diskSampleIndices` · `selfComparison` · `loadScenario` · `readSceneState` · `servedSummary` 는 **무변경**이다. 무변경 함수가 바뀌었으면 이 보정의 범위를 넘었다는 뜻이다.
- §A12.13 의 나머지 행과 핵심 예측 (1) ~ (3) 은 이 보정과 무관하다.

#### A12.19.10 PR2 dev 작업 목록에 포함 (설계 결정 아님)

- 하네스 헤더 `:17-18` 「각 캡처가 실제로 서빙한 **빌드**는 C6 의 서빙 지문이 기록한다」 를 「서빙한 **표면 uniform · fragment 소스**」 로 좁힌다 (#1274 코멘트 `5966324798` — 지문은 표면 머티리얼 `_floats` · `_ints` 와 fragment 소스만 담는다).
- 헤더 전제 목록에 P11 ~ P13 · C8 · C9 를 더하고, `BODIES` 주석 「PR2 에서 uranus · neptune 을 더한다」 를 갱신한다.

#### A12.19.11 교차검증 반영 사항 — **반영 완료** (agy 2026-10-03, Accepted 전이)

- **호출**: 메인 수행 (agy, 2026-10-03). 로그 `.claude/logs/cross-validate-architecture-20261003-181907.log`. 결과는 메인이 재분석했고, 아래 처분은 그 재분석을 따른다.

**합의** — agy 가 동의한 축: (a) · (b) 기각 근거 (§A12.19.2) / 목록 body `:on > 0` 필연 논증과 그에 따른 D6 (i) 양성 대조의 compare 2 분리 (§A12.19.4 · §A12.19.5) / 과잉 설계가 아니라는 판정.

**이견 수용 (원안 수정)**

- **G1 — compare 방향 역전** (`A = feature` · `B = base`) 이 C8 · C9 를 통과한다: **최소 형태로 수용**. C9 에 「B 목록 `= ∅`」 를 더했다 — 미등록 선언은 A (= base) 쪽에서만 한다. 위반 = exit `2`, 새 임계 없음 (§A12.19.3). 근거: diff 는 대칭이라 판정 자체가 거짓 통과하지는 않는다. 그러나 compare 가 남기는 서빙 값 A → B 로그와 D8 의 해석 (「B 의 P8」) 이 뒤집힌다 — 해석 증거의 방향을 보존한다. compare 2 (양쪽 목록 ∅) 는 영향이 없다. 위반 유도 케이스 V11 추가 (§A12.19.7).
- **G3 — `?surface=off` 의 항성 머티리얼 변경이 P13 을 깨는 단일 실패점** (`?starSurface=off` 분리 등 사전 대책 권고): **부분 수용**. 사전 대책 구현은 기각한다 — 측정 전에 추정으로 대책을 만드는 것은 measurement-first 위반이다. 대신 Phase 0 의 첫 하네스 실행을 P13 성립 판정으로 명시했다 (§A12.19.6). 메인 판독: `body-mesh-factory.ts:75-78` 의 분기는 항성 **머티리얼**만 바꾸고 조명은 별도 PointLight 라 disk 표본에 닿을 가능성은 낮지만 미측정이다. 깨지면 기존 규약대로 술어를 완화하지 않고 architect 에 회부한다.

**Claude 재분석으로 기각한 외부 모델 제안**

- **G2 — base 에서 uranus 암전 시 P13 공허 통과**: **기각**. agy 스스로 같은 결론을 적었다 — B 가 정상이면 `:off` 행이 exit `1`, B 도 암전이면 B 의 P10 이 exit `2` 다. 최종 exit `0` 경로가 없다 (§A12.19.4 표의 「그려지지 않음」 행과 같은 논거).
- **G4 — P11 (iii) 의도 설명 강조**: 반영 불요. 문서 가독성 제안이며 판정에 영향이 없다.

**고유 발견 (후속 분리)**: 없음 — G1 ~ G4 는 위에서 처분했다.

**Claude 편향 셀프 체크 (호출 후)**

- agy 는 도구를 실행하지 않은 정적 판독이다. 「수학적」 · 「탁월」 같은 평가는 근거 검증이 아니다 — 판별력은 dev 의 V1 ~ V11 실행으로만 확정된다.
- agy 의 대안 분석 (P13 을 빼는 안) 은 비교용이며 채택하지 않는다.

**전이**: 위 반영 (C9 보강 · V11 · Phase 0 첫 실행 명시) 후 **Provisional → Accepted (cross-validate 2026-10-03)**.


- **호출 전 Claude 편향 셀프 체크 (architect 기록, 초판)**: 낙관적 일정 — 설계 보정만이라 일정 주장 없음 ✓ / 결합 간과 — 목록 선언이 compare 판정에 미치는 결합을 C9 와 함의 논증으로 적었다. 단 **P13 의 전제 (`?surface=off` 가 목록 body 표본에 무영향) 는 미측정**이다 (§A12.19.8) / 폐기 프레이밍 — §A12.8 「양성 대조 겸용」 을 무효로 판정했다. 폐기 쪽으로 기운 판단일 수 있다 → 질문 (2) / 순수주의 — 신규 술어 5개 (P11 ~ P13 · C8 · C9). 줄일 여지 → 질문 (3).
- **cross-validate 질문 후보**: (1) (c) 의 반대 방향 술어에 남는 공허 통과 경로가 있는가 (2) §A12.19.4 함의 — 목록 body `:on` 비-0 이 독립 증거가 아니라는 판정이 옳은가, compare 2 가 D6 (i) 양성 대조로 충분한가 (3) P11 (iii) · C9 가 다른 술어에 함의되어 불필요한가 (4) P13 이 항성 머티리얼 변화로 거짓 exit `2` 를 낼 가능성.

### A12.20 결과 기록 — PR2 (#1278) 구현 · D13 2라운드 · 계약 대조 (2026-10-04)

- **근거 자료**: PR [#1278](https://github.com/coseo12/astro-simulator/pull/1278) 코멘트 (Phase 0 · V1~V11 · compare 1·2 · M1~M4 실행 로그) · `docs/reports/1274-ice-giant/d13-candidates/` (1차) · `docs/reports/1274-ice-giant/d13-candidates-r2/` (2차). 아래 수치는 전부 그 실행 로그의 값이다. 원문 (§A12.1 ~ §A12.19) 은 소급 수정하지 않았고, §A12.6 · §A12.12 에 dated 부기만 더했다.

#### A12.20.1 D13 육안 승인 — 2라운드

| 라운드 | 자료 | 결정 (사용자) |
| --- | --- | --- |
| 1차 (2026-10-04) | 후보 a · b · c (§A12.10 표 그대로, 밴드 3축만) | neptune = **a** `(0.10, 6, 0.06)` 승인. uranus = 미승인 — 낮면이 평평한 흰 원반 (3채널 포화 `55.5%`), `verify:756` 갭 최대 `0.129` (< `0.15`). ⇒ U1 (b) 채택 ([#1274 코멘트 `5970959022`](https://github.com/coseo12/astro-simulator/issues/1274#issuecomment-5970959022)) |
| 2차 (2026-10-04) | uranus 밴드 = 1차 c 고정, albedo `0.36` · `0.45` · `0.60` | uranus = **r2b** — 밴드 `(0.12, 6, 0.06)` + albedo `0.45` 승인 ([#1274 코멘트 `5976286725`](https://github.com/coseo12/astro-simulator/issues/1274#issuecomment-5976286725)) |

- 승인값의 유일한 출처는 `SURFACE_BAND_PARAMS_BY_BODY` · `ICE_GIANT_ALBEDO_BY_BODY` 행이다 (단위 테스트가 박제값을 단언한다). 프리뷰 코드 (후보 표 · URL 플래그 · web 파서 · core 옵션) 는 삭제했다. 코드 범위 `git grep -c iceGiantCandidate -- packages apps` 는 `0` 이다. 리포트 README 의 언급은 과거 프리뷰 기록이다.
- 승인값 빌드의 제품 프레임 PNG 는 프리뷰 `r2b` · neptune `a` 캡처와 disk `0.95R` 표본 diff `0` 이다. 이미지 전체로는 `20 px` 이 다르고 전부 네 모서리다. 단색 (`surface=off`) 쌍에서도 같은 `20 px` 이 나와 빌드 축이 아니다.

#### A12.20.2 U1 (b) — `IceGiant` 전용 albedo 배율 (결정 2 의 「3축 밖」 경로 발동)

- §A12.5 마지막 항 · §A12.16 조건 2 의 경로다. **uniform `iceGiantAlbedo` (+1)** 를 `uSurfaceType == 4` 분기 안에서만 `baseColor` 에 곱한다. 광원식은 바꾸지 않았다 — 낮면 그라데이션 부재는 범위 밖이고 사용자에게 고지됐다.
- 값 위치는 **별도 테이블 `ICE_GIANT_ALBEDO_BY_BODY`** 로 두고 IceGiant body 만 행을 가진다. 밴드 테이블을 확장하면 jupiter 가 아무도 읽지 않는 필드를 갖게 된다 (§A8.9 결정 5). 또 결정 1 이 그 테이블의 축을 밴드 3종으로 한정했다. 해석 함수는 행 누락 · 초과 시 throw 하고, 비-IceGiant 에는 `1` 을 바인딩한다.
- 비-IceGiant 바인딩 값이 픽셀에 영향이 없음을 변이로 실증했다. 미커밋 변이로 그 값을 `1 → 0.5` 로 바꿨다.
  - 서빙 `_floats` 해시는 4 body 에서 바뀌었다.
  - 그래도 `verify:1274-invariance` 12 시나리오 전부 diff `0` 이었다.
- uranus 2차 후보의 배율 도출식은 `d13-candidates-r2/README.md` 에 있다. 출발점은 `DEFAULT_PLANET_LIGHTING` 계수 × colorHint 이고, 밴드 정점까지 비포화인 조건은 `albedo < 0.375` 다.

#### A12.20.3 R5 기준선 정정 (§A12.12)

| 경로 · 프레임 | uranus 3채널 포화 (`≥ 254`, disk `0.95R`) | 출처 |
| --- | ---: | --- |
| 단색 (`StandardMaterial`) — §A12.12 원문 근사 | `27.4%` | 기존 캡처 재분석 |
| 단색 — `verify:756` 프레임 실측 | `27.61%` (WebGPU) / `27.62%` (swiftshader) | Phase 0 |
| 절차 표면 albedo `1` (D13 1차 a · b · c) | `55.5 ~ 55.9%` | D13 1차 |
| 절차 표면 승인값 (albedo `0.45`) | 제품 `0.96%` · `verify:756` `0.00%` | D13 2차 · 최종 빌드 |

- 절차 표면의 광원식은 `smoothstep(0, SOFT_TERMINATOR_WIDTH = 0.12, ndl)` 이라 `ndl ≥ 0.12` 인 낮면 전체가 최대 세기를 받는다 [구조]. 단색 경로와의 포화 차가 이것 때문인지는 분해 실행하지 않았다 [추론].
- §A12.12 의 「진폭 `< 0.47` 인 밴드는 낮면 중심에서 픽셀 변화 `0`」 은 albedo `1` 전제의 도출이었다. 승인값에서는 낮면 직하점 픽셀이 `(240, 255, 255)` 이고 R 은 비포화다 (제품 프레임).

#### A12.20.4 Concrete Prediction 대조 (§A12.13 · §A12.19.9 — `git diff --numstat f77e37dd..5bda16b4`)

| 영역 | 예측 (PR2) | 실측 | 판정 |
| --- | --- | --- | --- |
| `procedural-planet-shader.ts` | `+30 ~ +70` | `+111 / −7` | **초과** — albedo 축 (U1 (b) — 예측 시점 미채택: 테이블 · 해석 함수 · 미러 인자 · 주석) 이 예측 밖이었다 |
| 단위 테스트 | `+60 ~ +130` | `+343 / −29` (4 파일) | **초과** — D7 정적 분석 · 추출기 변이 판별 · albedo 불변식 · 승인값 박제 · D6 (ii) |
| 하네스 (§A12.19.9 구조 예측) | 무변경 6 함수 | `diffCount` · `diskSampleIndices` · `selfComparison` · `loadScenario` · `readSceneState` · `servedSummary` **동일** (`f77e37dd` ↔ HEAD 함수 본문 비교). 변경은 `loadPremiseFailures` · `baseSignal` · `runCapture` · `runCompare` · 신규 `parseExpectUnregistered` · `BODIES` · 헤더 | **일치** |
| `browser-verify-756` · `-773` | `+5 ~ +40` | `+37 / −4` | 일치 |
| `solar-system.json` | `0` | `0` | 일치 (D9) |
| `float fbm(` 사본 | `4` | `4` | 일치 (D10). planet 셰이더의 `fbm(` 호출 문자열은 `5 → 6` 이다 (분기 2 · 4 각 1, draw 당 1회 불변) |
| uniform 배열 항목 | `54` (파라미터 축만 승인 시) | **`55`** | 조건 불성립 — U1 (b) 채택 (§A12.6 부기) |
| 카메라 · picking · LOD · tier | `0` | `0` | 일치 |

#### A12.20.5 가드 · 판별력

- **D4** — `verify:756` `SURFACE_BODIES` 에 uranus · neptune 을 넣었다. `HF_ENTROPY_MARGIN 0.15` 는 무변경이다.

  | body | 갭 swiftshader | 갭 실 Chrome WebGPU |
  | --- | ---: | ---: |
  | uranus | `0.668` | `0.670` |
  | neptune | `0.169` | `0.168` |

  neptune 의 여유는 `+0.018 ~ +0.019` 다 (관측 — 판정 아님).
- **D5 변이** — 전부 `verify:756` (swiftshader) exit `1` 이었다.

  | 변이 | 결과 |
  | --- | --- |
  | M1 분기 본문 제거 | uranus 갭 `−0.024` · neptune `0.023`. §A12.9 경고의 「광원 재현 오차만으로 `≥ 0.15`」 는 관측되지 않았다 |
  | M2 테이블 줄 삭제 | uranus 갭 `0.004` |
  | M3 가드 id 오타 | `mesh/scene 부재` → 측정 실패 FAIL |
  | M4 밴드 파라미터 `0` | uranus 갭 `0.118` — albedo `0.45` 만으로 생기는 갭이고 여유는 `−0.032` |

  같은 변이에서 단위 테스트도 FAIL 했다 (M1 `4` · M2 `5` · M3 테이블 측 `3` · M4 `2` 건).
  - ⚠️ **재측정 트리거 (PR #1278 리뷰 R2)**: IceGiant 의 albedo · 밴드 값을 바꾸면 M4 를 다시 실행한다. uranus M4 갭 `0.118` 은 albedo `0.45` 에 종속된 값이고 임계까지 여유가 `−0.032` 다 — albedo 를 더 낮추면 「밴드가 사라진」 회귀가 `verify:756` 을 통과할 수 있다.
- **D6** — 세 축 모두 통과했다.
  - (i) compare 1 exit `0` · compare 2 (양성 대조 — 변이 상수 참조 행 jupiter) exit `0`.
  - (ii) NullEngine 전 body: 절차 표면 ⇔ 등록 여부.
  - (iii) `PLAIN_BODIES` 의 neptune 을 `triton` 으로 바꿨다. 선정 기준은 미등록 · Cratered 후보 밖 · area `1700 > 0` 이다. 두 가드의 `length ≥ 1` fail-fast 는 빈 목록 사본 4종 모두에서 exit `1` 이었다.
- **D15** — 처분 술어 결과는 `wontfix` 다 (#1230 판정 코멘트).

  | body | `rotate=off` 갭 (sw / WebGPU) | `rotate` ON 갭 |
  | --- | ---: | ---: |
  | uranus | `0.668` / `0.670` | `0.884` |
  | neptune | `0.169` / `0.168` | `0.513` |

  close 는 메인이 한다.

#### A12.20.6 재검토 조건 결과

- §A12.16 조건 2 (3축 밖 요구) — **발동**. albedo 축 +1 을 넣고 §A12.6 에 부기했다.
- §A12.16 조건 3 (U1 (b) 채택) — **발동**. §A12.14 4항 「점유율 · 사실 비율」 을 재판정한다.
  - mesh 기하는 무변경이라 점유율 영향은 `0` 이다 [구조].
  - albedo 는 colorHint × `0.45` 이고 광원식은 그대로다. 낮면 평균 휘도는 단색 렌더의 `1.110` 배로 실측됐다 (제품 프레임, 2차 README) — 이 지표로는 단색보다 어둡지 않다. 사실 비율 항목은 이 rendering 시점 왜곡의 크기로 기록한다.
- 조건 1 · 4 · 5 · 6 — 미발화. `fbm` 사본 `4` 를 유지했고, Amendment 13 은 아직 필요하지 않다.

## Amendment 13 (2026-10-18) — 지구 자전축 방향 · 실제 시각 자전 위상 (ERA) (#1362)

- **날짜**: 2026-10-18
- **상태**: Accepted (claude-only analysis 2026-10-18 — cross-validate 응답 없음 #1363, §A13.6) — 사용자 결정 (범위 (a) 지구만 · 허용오차 `±0.2°`) 을 구현으로 옮기는 단순 결정
- **이슈**: [#1362](https://github.com/coseo12/astro-simulator/issues/1362) (bug, priority:medium) — Phase 0 실측 + 사용자 결정은 [코멘트 6245464331](https://github.com/coseo12/astro-simulator/issues/1362#issuecomment-6245464331)
- **선행**: §Amendment 2 (#782 자전) · §Amendment 5 (#1130 기준면). 다른 8천체 · 고리의 결정은 **불변**이다.

### A13.1 무엇이 틀렸나

일반 식 `tilt(π/2 + ε) ∘ spin(+θ)` 를 지구에 쓰면 한 결함이 두 증상으로 나온다 (Phase 0 실측, 기준 `13a7e507`).

- **계절 반전** — 2024-06-20 하지 장면 태양 직하 위도 `−23.44°` (실제 `+23.44°`). 극관 · biome · 야간 불빛 · 구름 등 위도 의존 표현이 계절 반대로 보였다.
- **자전 방향 반전** — 양의 spin 이 지표를 동→서로 돌려 직하점 경도가 `+15.003°/h` 로 움직였다 (실제 `−15°/h`). 태양이 서쪽에서 떴다.
- 원인은 하나다 — 현재 방향 = 올바른 방향 ∘ `RotX(π)`. `π/2 − ε` 로만 바꾸면 위도는 맞지만 자전 방향이 남는다 (다른 날짜 잔차 최대 `122°` — 기각).
- **자전 위상**도 실제 시각과 무관했다 (`(jd − epoch) × ω`, 경도 기준 없음).

### A13.2 결정

1. **지구 전용 방향** `Q = tilt(ε − π/2) ∘ spin(−ERA(jd))` (`self-rotation.ts` `computeEarthOrientationQuaternion`). 분기 표지는 `computeRotationState` 가 `body.id === EARTH_ORIENTATION_BODY_ID` 일 때만 붙이는 `orientation` 필드다 (`cloud-layer.ts` `CLOUD_LAYER_BODY_ID` 와 같은 「body id 상수」 규약). 다른 body 의 state 는 필드가 없어 객체 모양과 값이 #1362 이전과 같다.
2. **ERA** = `2π(0.7790572732640 + 1.00273781191135448·(jd − 2451545.0))` — IERS Conventions (2010) 식 5.15. 상수는 `@astro-simulator/shared` `constants/astronomy.ts` (J2000 · 일반세차 옆). 장면 jd 는 UTC 기반이라 UT1 근사로 쓴다 (`|UT1 − UTC| < 0.9 s` → `< 0.004°`). **경도 0 오프셋은 `0`** — 마스크 규약 (local `+X` = 경도 0°, `+Z` = 경도 90°E) 그대로다.
3. **구름 drift 부호** — `computeCloudDriftOmega` 가 host spin 부호 상수 `EARTH_SPIN_SIGN (= −1)` 를 곱한다. 구름 local 회전은 host spin 뒤에 곱해지므로 (`tilt ∘ spin(−ERA) ∘ spin(Δθ)`) 지표 기준 동쪽 (순행) 은 `Δθ` 가 host spin 과 같은 부호일 때다. 이전에는 구름도 지표 기준 **서쪽**으로 흘렀다 (같은 결함 계열). 1215 C7b 는 `computeCloudDriftOmega` 를 읽어 기대값을 자동으로 따른다.

### A13.3 규약 차이 — 지구만 local `+Y` 가 실제 북극이다 (화면 기준)

> **2027-01-01 부기 (#1512)** — 명왕성 · 카론은 자전식을 쓰지 않고 서로 마주 보는 방향을 쓰며, 둘 다 local `+Y` 가 북극이다 ([ADR 20270101-1512](20270101-1512-pluto-surface.md)).
>
> **2027-01-01 부기 (#1517)** — 화성 (`Desert`) · 목성 (`GasBands`) · 달 (`Cratered`) 의 무늬는 경위도로 놓은 지형으로 바뀌었고, 달은 자전식 대신 지구를 향하는 방향을 쓴다. 고유 지형은 천체마다 따로 컴파일한다 ([ADR 20270101-1517](20270101-1517-mars-jupiter-moon-surface.md)).
>
> **2027-01-02 부기 (#1522)** — 지구의 육지 색 · 바다 깊이 · 밤 불빛의 분포와 구름 무늬 (Amendment 3 · 7 · 10 · 11) 는 경위도로 놓은 지역과 미리 만든 지도로 바뀌었다. 합성 순서와 uniform 의 뜻은 그대로다 ([ADR 20270102-1522](20270102-1522-earth-mercury-surface.md)).

- 장면 좌표 = 데이터 (오른손 황도) 좌표의 z 반전 `S_z = diag(1, 1, −1)` 이다 (#1366 — ADR [`20261018-1366`](20261018-1366-scene-handedness.md), 장면 경계 z 반전). #1366 이전에는 데이터 성분을 Babylon 왼손계에 그대로 넣어 화면 전체가 황도면 기준 **거울상**이었다. 아래 벡터는 전부 **장면 좌표**다 (quaternion 이 장면 공간 값이라 #1366 전후 성분이 같다).
- 지구의 local `+Y` (마스크 북극) 는 장면 좌표 `(0, sin ε, −cos ε)` 를 가리킨다 — 데이터 좌표로는 `(0, sin ε, cos ε)` 로 실제 천구 북극이다. 장면 궤도 법선 `+Z` 에서 재면 `180° − ε` 다.
  - #1366 이전 (거울상 화면) 에는 같은 성분을 「data 좌표」 로 적었다. 성분이 같고 해석만 바뀌었다 — 지구 식은 재유도하지 않았다 (§A13.6 (c)).
- 자전 **각속도** 축은 장면 좌표 `(0, −sin ε, cos ε)` 로 일반 식의 pole 과 같은 방향이다 (장면 `+Z` 에서 `ε`). 감기 방향이 다른 순행 행성과 같다는 뜻이다. 각속도는 축벡터라 데이터 좌표로는 `−S_z` 를 곱한 `(0, sin ε, cos ε)` — 천구 북극 쪽 (순행) 이다.
- **다른 천체는 local `+Y` 가 반대 극이다.** 절차 표면이라 관측되는 피해가 없어 범위 밖이다 (사용자 결정 (a)). 극 방위 근사 오차 (화성 `36.8°` · 해왕성 `51.4°`) 도 같은 이유로 범위 밖이다.
- 가드 판정축 — `browser-verify-782-rotation.mjs` DoD 2 · 3 은 local `+Y` 가 아니라 **각속도 축**으로 obliquity · 감기 방향을 잰다. 다른 body 는 두 축이 같은 방향이라 판정값이 그대로다. 대신 local `+Y` 와 각속도 축의 관계 (`textureNorth`) 를 행마다 단언한다 — 지구 `anti`, 나머지 `along`.

### A13.4 검증 (실측)

태양 직하점 — 단위 테스트 (`self-rotation.test.ts` #1362 블록) 가 장면 mesh 없이 quaternion 과 태양 방향 (`heliocentricPositionAt`) 으로 계산한다. 기준값은 Meeus 25장 + 식 12.4 + 22장 (Phase 0, 2017-08-21 적위는 NASA `11.862°` 와 교차 확인).

| 시각 (UT) | 기준 (위도, 경도) | 장면 (위도, 경도) | Δ위도 / Δ경도 |
| --- | --- | --- | --- |
| 2024-06-20 20:51 | `+23.439`, `−132.302` | `+23.439`, `−132.410` | `+0.000` / `−0.108` |
| 2024-12-21 09:20 | `−23.439`, `39.565` | `−23.439`, `39.456` | `−0.000` / `−0.109` |
| 2017-08-21 18:26:40 | `+11.860`, `−95.910` | `+11.959`, `−95.950` | `+0.099` / `−0.040` |
| 2024-04-08 18:17:16 | `+7.593`, `−93.905` | `+7.449`, `−93.951` | `−0.144` / `−0.046` |

- 직하점 경도 율: `−14.995 ~ −15.003°/h` (4시각, 허용 `−15 ± 0.02`).
- 다른 천체: 실제 데이터 8 body × 4 시각에서 #1362 이전 식과 quaternion 성분이 **비트 동일**하다.
- 변이 (단위 테스트 판별력): 지구 분기 비활성 `6` FAIL · spin 부호 반전 `6` · 화면 북극 보정 제거 `7` · ERA `+0.01 rad` `5` · `EARTH_SPIN_SIGN = +1` 시 구름 테스트 `2` FAIL.

### A13.5 비-범위 · 재검토 조건

- 비-범위: 세차 · 장동 (J2000 고정 극 — 잔차는 §A13.6 (b)), 다른 천체의 극 방위, 좌수계 거울상 (#1366 — ADR [`20261018-1366`](20261018-1366-scene-handedness.md) 에서 교정, 본 식 불변).
- 재검토 1: `EARTH_SCREEN_NORTH_FLIP` 과 `EARTH_SPIN_SIGN` 은 **Babylon 좌수계 (`useRightHandedSystem` 미사용) + 마스크 경도 규약 (`lon = atan2(z, x)` — local `+X` = 경도 0°, `+Z` = 경도 90°E)** 을 전제로 한다. 둘 중 하나를 바꾸면 두 상수를 함께 재유도한다.
  - #1366 은 사용자 결정 (2026-10-18, [#1366 코멘트 6245686624](https://github.com/coseo12/astro-simulator/issues/1366#issuecomment-6245686624)) 으로 (ii) 장면 경계 z 반전을 택했다. architect 분석상 (ii) 에서는 이 식이 그대로이고 재유도 대상이 아니다 (§A13.6 (c)).
  - ⚠️ 초판의 「두 상수는 거울상 화면을 전제」 는 부정확했다 — 거울상 자체가 아니라 위 두 규약이 전제다 (PR #1367 리뷰 권고 2).
- 재검토 2: 2030년 이후 시각을 정확도 요구 대상으로 다루면 세차 (IAU 2006) 를 넣는다 — 직하점 위도 잔차가 2031년에 `0.2°` 를 넘는다 (§A13.6 (b)).

### A13.6 교차검증 반영 사항

**교차검증: 미수행 — `cross_validate.sh` 의 agy 단계가 3회 연속 응답 없이 멈췄다 (#1363). claude-only analysis completed — 단일 모델 편향 노출 미확보.** 경량 모델 폴백은 하지 않았다. 아래는 Claude 단독 분석 요지다 (메인 작성 3줄, 수치는 developer 실측으로 대체).

- **(a) 규약 고지** — 지구만 local `+Y` 규약이 다르다는 점을 코드 주석 (`self-rotation.ts` 섹션 주석 · `computeRotationState` / `computeSpinQuaternion` JSDoc) 과 본 Amendment §A13.3 에 고지했다.
- **(b) J2000 고정 극 잔차** — 세차를 넣지 않아 직하점 잔차가 해마다 커진다. 실측 결과는 아래와 같다.
  - 실측 방법: 장면 식 (단위 테스트와 같은 경로 — quaternion + `heliocentricPositionAt`) 을 Meeus 25장 + 식 12.4 + 22장 (장동 주요 4항) 기준식과 비교했다. 표본은 각 해 365일 × UT 3시각 (`0.00` · `0.37` · `0.71` 일) 이고, 기준식은 Phase 0 기준값 4개를 `±0.001°` 로 재현한다.
  - 연도별 최대 위도 잔차는 2000년 `0.002°` · 2024년 `0.155°` · 2030년 `0.196°` · **2031년 `0.202°`** · 2040년 `0.256°` 이고, 경도 잔차는 2030년 `0.136°` 이고 2045년 `0.203°` 에서 처음 `0.2°` 를 넘는다. 위도 기준 증가율은 연 `≈ 0.0066°` 다.
  - ⇒ **2031년부터 위도 `±0.2°` 를 넘는다.** 기준식 자체의 정밀도 (Meeus 25장 저정밀 식 `≈ 0.01°` — 위 증가율로 약 1.5년) 만큼 경계 연도가 흔들릴 수 있다.
  - ⚠️ Phase 0 이 적은 「2000~2030 최대 `0.16°`」 는 이 조밀 표본으로는 재현되지 않는다 (2030년 `0.196°`). 그래도 2030년까지 `±0.2°` 안이라는 결론은 그대로이고, 사용자 결정 (허용오차 `±0.2°`) 의 근거도 유지된다. 대신 본 Amendment 와 코드 주석의 `0.16°` 서술은 위 실측값으로 바꿨다.
- **(c) #1366 (ii) 와의 호환** — (ii) 장면 경계 z 반전 `S_z = diag(1, 1, −1)` 에서 본 식은 대수적으로 호환된다 (architect `Qᵀ·S_z` 실측). 재유도가 필요한 경우는 §A13.5 재검토 1 의 두 규약을 바꿀 때뿐이다.
