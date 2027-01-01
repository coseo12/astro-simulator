# 로드맵 트랙 A/B — v3 완주 이후 작업 축

> **Status**: Active — 샌드박스 「행성 던지기」 (v0.118.0) · 샌드박스 모드 「만약에 실험」 (v0.117.0) · 휴대폰 세로 화면의 지구 이탈 수정 (v0.116.1) · 관찰 · 교육 모드 화면 정리 (v0.116.0) · 첫 화면 시점 · 링크 공유 미리보기 · 글꼴 크기 (v0.115.0) · 천체 이동 · 자유 시점 줌아웃 때 화면이 어긋나던 결함 수정 (v0.114.1) · 오늘 날짜에서 시작 · 위성 실종과 질량 조절 결함 수정 (v0.114.0) · 전체 보기 · 카메라 거리 표시 · 거리 슬라이더 수정 (v0.113.0) · 천체 선택 시 햇빛 쪽 시점 (트랙 A) 완료 (v0.112.0) · 천체 낮 면 포화 해소 (트랙 A) 완료 (v0.111.0) · 의존성 보안 업데이트 · WebGPU 셰이더 변환기 직접 제공 (v0.110.1) · WebGPU 미지원 하드웨어 GPU 의 tier 판정 수정 (v0.110.0) · 태양 홍염 · 플레어 (트랙 A) 완료 (v0.109.0) · WebGL2 위성 근접 표면 구멍 수정 (v0.108.1) · 지구 밖 6 body 절차 표면 (트랙 A) 완료 (v0.108.0) · 태양 흑점 (트랙 A) 완료 (v0.107.0) · 달 위치 Meeus 47 전 항 + 8행성 궤도 요소 율 (일식 그림자 NASA 경로 안) (v0.106.0) · 천체 위치 계산 ΔT (역학시) 적용 (v0.105.1) · 교육 모드 가이드 투어 4종 (일식 · 태양계 · 계절 · 별자리, 트랙 C) 완료 (v0.105.0) · 사건 선택 시각 URL 복원 · 팝업 자동 닫힘 · 상단 바 흔들림 수정 + fps 가드 정지 보장 (v0.104.0) · 실측 별 카탈로그 + 별자리 선 · 이름 (트랙 C 첫 착수) · 시간 사건 사전 계산 (fps 회귀 해소) 완료 (v0.103.0) · 달 위상 · 월식 · 일식 그림자 + 지구 자전 방향 · 장면 손잡이성 교정 완료 (v0.102.0) · 달 궤도 세차 + 일식 · 월식 마커 완료 (v0.101.0) · 트랙 D 시간 이벤트 마커 완료 (v0.100.0) · 트랙 D 궤적 trail · 거리 측정 완료 (v0.99.0) · 태양 코로나 완료 (v0.98.0) · 혜성 꼬리 · 코마 완료 (v0.97.0) · 소행성대 대표 천체 · 띠 입자 (주 띠 · 힐다 · 트로이 · 카이퍼) 완료 (v0.96.0) · 명왕성 위성 카론 완료 (v0.95.0) · 트랙 B 천체 검색 · 3D 이름 라벨 완료 (v0.94.0) · 시간 UX (「지금」 · 스크러버) 완료 (v0.93.0) · 트랙 B 관찰 모드 정보 카드 · 천체 메뉴 완료 (v0.92.0) · 트랙 A 천왕성 · 해왕성 표면 완료 (v0.91.0) · 트랙 B 2라운드 완료 (v0.90.0) / 트랙 A 후보 백로그 잔여 / 트랙 C·D 방향 결정 대기
> **최종 갱신**: 2027-01-01 (v0.118.0 릴리스 준비 — [#1509](https://github.com/coseo12/astro-simulator/issues/1509) §완료 추가)
> **박제일**: 2026-07-06 ([#794](https://github.com/coseo12/astro-simulator/issues/794) — 2026-07-04 프로젝트 회고 후속)
> **선행 로드맵**: [`roadmap-v3-incremental.md`](roadmap-v3-incremental.md) — **완주** (2026-06-12, R10b [#664](https://github.com/coseo12/astro-simulator/issues/664) / PR [#670](https://github.com/coseo12/astro-simulator/pull/670), 전 27 body 시각화)
> **출처**: 방향성 기획 (2026-06-22, 세션 단위 — 저장소 문서 부재). 본 문서가 그 기획의 **저장소 SSoT 승격본**이다.

---

## 배경

v3 완주 직후 진단 (2026-06-22 방향성 기획): **"엔진·콘텐츠는 완성, 경험 레이어 미착수"** — 배경 단색 / 표면 텍스처 0 / 오디오 0 (grep 실측). "감상/탐험형" 정체성인데 도표형에 머묾. 이에 5 트랙을 도출했다:

| 트랙  | 테마                                  | 상태                                                                                                                                                                                        |
| ----- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A** | 몰입 (별 배경 / 표면 디테일 / 사운드) | **진행 중** (본 문서 §완료/§후보)                                                                                                                                                           |
| **B** | 온보딩 (discoverability, no-regret)   | 1라운드 (#737, #740+#749) · **2라운드 (#1265, v0.90.0)** 완료                                                                                                                               |
| C     | 교육 깊이                             | **진행** — 실측 별 카탈로그 + 별자리 선 · 이름 (#1373, v0.103.0). 나머지 C 후보 (교육 모드 가이드 투어) 는 §후보                                                                            |
| D     | 관측 실용                             | **진행** — 궤적 trail · 거리 측정 (#1341, v0.99.0) · 시간 이벤트 마커 (#1347, v0.100.0) · 일식 · 월식 마커 (#1354, v0.101.0) · 달 위상 · 식 그림자 (#1360, v0.102.0). 나머지 D 후보는 §후보 |
| E     | 폴리시                                | 미착수                                                                                                                                                                                      |

추천 시퀀스 = **B (no-regret) → A → 방향 결정 후 C/D**. 실제 진행도 이 순서를 따랐다 (#737 온보딩 → 트랙 A 연속 라운드).

이 기획이 이슈·세션 메모리에만 존재해 **신규 세션이 "지금 어디쯤"을 문서로 회수 불가**하던 공백 (2026-07-04 회고 실측 — `roadmap-v3-incremental.md` 마지막 갱신이 v3 완주 선언, 이후 8+ feature 문서 공백) 을 본 문서가 해소한다.

---

## 완료 (2026-06-24 ~ 2026-10-31)

| 이슈                                                                                                                              | 트랙       | 1줄 요약                                                                                                                                                                                      | 릴리스            |
| --------------------------------------------------------------------------------------------------------------------------------- | ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| [#737](https://github.com/coseo12/astro-simulator/issues/737)                                                                     | B          | 첫 진입 온보딩 모달 + 조작 가이드 재호출 + free-fly 키 힌트 (discoverability)                                                                                                                 | v0.35.0           |
| [#738](https://github.com/coseo12/astro-simulator/issues/738)                                                                     | A1         | 별 배경 + 은하수 — 절차적 starfield (에셋 0, infiniteDistance). tier-c 과잉 비활성 회귀는 [#745](https://github.com/coseo12/astro-simulator/issues/745) 로 정정                               | v0.35.0 / v0.35.1 |
| [#740](https://github.com/coseo12/astro-simulator/issues/740)+[#749](https://github.com/coseo12/astro-simulator/issues/749)       | B 연계     | a11y 대비 AA — fg-tertiary 전수 교체 + 동적 canvas 위 hud-chip backing (#737 qa 발견 후속)                                                                                                    | v0.36.0           |
| [#756](https://github.com/coseo12/astro-simulator/issues/756)                                                                     | A          | 절차적 행성 표면 셰이더 1차 — rocky/desert/gas-bands/cratered 4종 (지구·화성·목성·달, 에셋 0)                                                                                                 | v0.37.0           |
| [#762](https://github.com/coseo12/astro-simulator/issues/762)                                                                     | A 연계     | 천체 표시 크기 비율 단조성 회복 — sqrt 압축 곡선 (co-visible 역전 해소)                                                                                                                       | v0.38.0           |
| [#773](https://github.com/coseo12/astro-simulator/issues/773)+[#775](https://github.com/coseo12/astro-simulator/issues/775)       | A          | 표면 셰이더 광원 일관성 회복 (사용자 발견 회귀) + 지구 대륙 육지색 mix                                                                                                                        | v0.40.0           |
| [#782](https://github.com/coseo12/astro-simulator/issues/782)                                                                     | A          | 행성 self-rotation (자전) — 9 body + 달, 광원 world normal 옵션 e 전환                                                                                                                        | v0.42.0           |
| [#774](https://github.com/coseo12/astro-simulator/issues/774)                                                                     | A          | 태양 emissive 절차 셰이더 — granulation + limb darkening + 색온도                                                                                                                             | v0.43.0           |
| [#783](https://github.com/coseo12/astro-simulator/issues/783)                                                                     | A          | 지구 극관 + biome 위도 색 변화 (#775 후속 Tier 1)                                                                                                                                             | v0.44.0           |
| [#1197](https://github.com/coseo12/astro-simulator/issues/1197)                                                                   | A          | 지구 바다 깊이 색 — `baseColor` 파생 감쇠 (ADR `20260628-756` Amendment 7)                                                                                                                    | v0.86.0           |
| [#1202](https://github.com/coseo12/astro-simulator/issues/1202)                                                                   | A          | 지구 대기 산란 rim — 공유 셰이더 혼입 (ADR `20260628-756` Amendment 8)                                                                                                                        | v0.87.0           |
| [#1215](https://github.com/coseo12/astro-simulator/issues/1215)                                                                   | A          | 지구 구름 레이어 — host 자식 shell · ALPHABLEND · 정렬 키 치환 (ADR `20260628-756` Amendment 10)                                                                                              | v0.88.0           |
| [#1226](https://github.com/coseo12/astro-simulator/issues/1226)                                                                   | A          | 지구 야간 도시 불빛 — 표면 셰이더 혼입, 대륙 노이즈 임계 재사용 (ADR `20260628-756` Amendment 11)                                                                                             | v0.89.0           |
| [#1265](https://github.com/coseo12/astro-simulator/issues/1265)                                                                   | B          | 런타임 표시 토글 패널 — 상단 바 「표시」 에서 궤도선 · 별 배경 · 구름 · 야간 불빛 토글, URL 반영 (ADR `20260927-1265`, PR #1267 core + #1268 web)                                             | v0.90.0           |
| [#1274](https://github.com/coseo12/astro-simulator/issues/1274)                                                                   | A          | 천왕성 · 해왕성 절차 표면 — `IceGiant` 저대비 위도 밴드 + uranus albedo 배율 (ADR `20260628-756` Amendment 12, PR #1276 테이블 이관 + #1278 표면)                                             | v0.91.0           |
| [#1281](https://github.com/coseo12/astro-simulator/issues/1281)                                                                   | B          | 관찰 모드 천체 정보 카드 + 상단 바 「천체 ▾」 메뉴 + 모바일 레이아웃 결함 (`ui-architecture.md` §2.3 · §2.6 · §3.1, PR #1282 카드 + #1283 메뉴·모바일)                                        | v0.92.0           |
| [#1288](https://github.com/coseo12/astro-simulator/issues/1288)                                                                   | D          | 시간 UX — 「지금」 버튼 · `100y` 프리셋 · 1900~2100 스크러버 · 날짜 입력 UTC 해석 (PR #1289 + #1290). 이벤트 마커는 §후보 잔류                                                                | v0.93.0           |
| [#1293](https://github.com/coseo12/astro-simulator/issues/1293)                                                                   | B          | 천체 검색 (`/` · Ctrl/⌘+K, 32 body) + 3D 이름 라벨 DOM 오버레이 · 겹침 정리 · 「표시」 토글 (PR #1294 검색 + #1297 라벨)                                                                      | v0.94.0           |
| [#1305](https://github.com/coseo12/astro-simulator/issues/1305)                                                                   | A 연계     | 명왕성 위성 카론 — 실제 반경비 0.51 이중 천체 + 위성 공전 μ = G(M+m) (PR #1306)                                                                                                               | v0.95.0           |
| [#1318](https://github.com/coseo12/astro-simulator/issues/1318)                                                                   | A 연계     | 소행성대 대표 천체 베스타 · 팔라스 · 히기에아 + 왜소행성 · 혜성 J2000 요소 정정 (PR #1321)                                                                                                    | v0.96.0           |
| [#1319](https://github.com/coseo12/astro-simulator/issues/1319)                                                                   | A 연계     | 소행성대 · 카이퍼 띠 입자 — GPU Kepler 렌더 · 주 띠 간극 · 힐다 · 트로이 · 카이퍼 + 표시 토글 · 기본 켜짐 (PR #1322 · #1324 · #1326)                                                          | v0.96.0           |
| [#1329](https://github.com/coseo12/astro-simulator/issues/1329)                                                                   | A          | 혜성 꼬리 · 코마 — 이온 + 먼지 리본 · 활동도 a(r) · 근접 보정 + 표시 토글 (PR #1331 · #1332)                                                                                                  | v0.97.0           |
| [#1335](https://github.com/coseo12/astro-simulator/issues/1335)                                                                   | A          | 태양 코로나 — 시선 정렬 고리 셰이더 · 스트리머 + 적도 집중 · 각도 상한 페이드 + 표시 토글 (PR #1337 · #1338)                                                                                  | v0.98.0           |
| [#1341](https://github.com/coseo12/astro-simulator/issues/1341)                                                                   | D          | 궤적 trail (무상태 Kepler 샘플 · 기본 꺼짐 `?trails=on`) + 두 천체 거리 측정 (기준점 + 현재 선택 · `?ruler=`) (PR #1343 · #1344)                                                              | v0.99.0           |
| [#1349](https://github.com/coseo12/astro-simulator/issues/1349)                                                                   | A 연계     | 태양 중력 파라미터 IAU GM 교정 — 행성 위상 누적 오차 해소 (현재 지구 황경 +1.19° → −0.06°) · #1347 선행 (PR #1350)                                                                            | v0.100.0          |
| [#1347](https://github.com/coseo12/astro-simulator/issues/1347)                                                                   | D          | 타임바 시간 이벤트 마커 — 화성 · 목성 · 토성 충 · 금성 내합 · 혜성 근일점 2 · 사건 패널 · 충/내합 선택 시 거리 자 자동 (PR #1351)                                                             | v0.100.0          |
| [#1354](https://github.com/coseo12/astro-simulator/issues/1354)                                                                   | A 연계 · D | 달 궤도 세차 · 평균경도 율 · 주기 9항 (삭망 ±27 h → ±0.8 h) + 일식 · 월식 이벤트 마커 (PR #1356 · #1357)                                                                                      | v0.101.0          |
| [#1362](https://github.com/coseo12/astro-simulator/issues/1362)                                                                   | A 연계     | 지구 자전축 방향 (계절 반전 해소) · 자전 위상 ERA (태양이 동쪽에서 뜸) · 구름 흐름 방향 (PR #1367)                                                                                            | v0.102.0          |
| [#1366](https://github.com/coseo12/astro-simulator/issues/1366)                                                                   | A 연계     | 장면 좌수계 거울상 교정 — 데이터→장면 경계 z 반전 (궤도 경사 · 달 황위 · 식 그림자 위치) (PR #1368)                                                                                           | v0.102.0          |
| [#1360](https://github.com/coseo12/astro-simulator/issues/1360)                                                                   | A · D      | 달 위상 물리 기하 + 월식 그림자 (Danjon 붉은 달) + 일식 그림자 (지구 · 구름 · rim) (PR #1364 · #1365 · #1369)                                                                                 | v0.102.0          |
| [#1373](https://github.com/coseo12/astro-simulator/issues/1373)                                                                   | C          | 실측 별 카탈로그 (HYG v4.4 · V ≤ 6.5 · 8,922별) + 은하면 정렬 + 별자리 선 · 이름 (d3-celestial · 기본 꺼짐 `?constellations=on`) (PR #1375 · #1376)                                           | v0.103.0          |
| [#1377](https://github.com/coseo12/astro-simulator/issues/1377)                                                                   | E 연계     | fps 회귀 해소 — 시간 사건 1,510건 사전 계산 · public JSON fetch (mobile 60 FPS 회복 · 측정 창 사건 작업 0 ms. desktop LOCK ≥ 30 은 #1378 후 재판정) (PR #1379)                                | v0.103.0          |
| [#1381](https://github.com/coseo12/astro-simulator/issues/1381) · [#1380](https://github.com/coseo12/astro-simulator/issues/1380) | D 연계 · B | 멈춘 상태의 시각을 URL `t` 에 담아 사건 선택 · 공유 · 새로고침 복원 + 팝업 4종이 캔버스 hover 로 닫히던 결함 수정 (PR #1384)                                                                  | v0.104.0          |
| [#1385](https://github.com/coseo12/astro-simulator/issues/1385)                                                                   | E          | 북마크 아이콘 폭 고정 — 상단 바 4.875 px 흔들림과 그로 인한 표시 패널 닫힘 · 1265 가드 flake 제거 (PR #1387)                                                                                  | v0.104.0          |
| [#1378](https://github.com/coseo12/astro-simulator/issues/1378)                                                                   | E 연계     | fps 가드 측정 창 정지 보장 (fail-closed) — #1377 desktop 잔여는 회복으로 종결 (PR #1386)                                                                                                      | v0.104.0          |
| [#1390](https://github.com/coseo12/astro-simulator/issues/1390)                                                                   | C          | 교육 모드 가이드 투어 4종 (일식 · 태양계 · 계절 · 별자리) — 단계별 「다음」 · 자유 조작 + 이탈 안내 · 375 바텀시트, 시점 `ecliptic-oblique` · `from-sun` (PR #1392 · #1394 · #1396 · #1397)   | v0.105.0          |
| [#1370](https://github.com/coseo12/astro-simulator/issues/1370)                                                                   | D 연계     | 천체 위치 계산에 ΔT (역학시) 적용 — 위치는 TT · 자전 · 표시는 UTC, 일식 그림자 ΔT 축 72.6 → 0.02 km, 사건 시각 최대 약 69 s 이르게 (PR #1400 · #1401)                                         | v0.105.1          |
| [#1404](https://github.com/coseo12/astro-simulator/issues/1404)                                                                   | D 연계     | 달 위치를 Meeus 47장 전 항 + 황도 세차 회전으로 계산 — 일식 시각 오차 2024 21.5 → 3.8분 (PR #1405 · #1407)                                                                                    | v0.106.0          |
| [#1406](https://github.com/coseo12/astro-simulator/issues/1406)                                                                   | D 연계     | 8행성 궤도 요소 Standish 표 1 율 — 2024 일식 그림자 cross −122 → −0.9 km (경로 안), 충 · 내합 max 1.263 → 0.185 일 (PR #1408 · #1409)                                                         | v0.106.0          |
| [#1412](https://github.com/coseo12/astro-simulator/issues/1412)                                                                   | A          | 태양 흑점 — 위도대 흑점군 (본영 · 반영 · 필라멘트), 차등 자전 · 11년 주기, 빠른 재생 · 스크러빙 시 광과민성 감쇠, 표시 패널 토글 · `?sunspots=off` (PR #1413 · #1414 · #1415)                 | v0.107.0          |
| [#1419](https://github.com/coseo12/astro-simulator/issues/1419)                                                                   | A          | 지구 밖 6 body 절차 표면 — 수성 · 칼리스토 · 가니메데 (크레이터) · 이오 (화산) · 유로파 (얼음) · 토성 (밴드) (PR #1420 · #1421)                                                               | v0.108.0          |
| [#1422](https://github.com/coseo12/astro-simulator/issues/1422)                                                                   | A 연계     | WebGL2 폴백에서 위성 focus 후 근접 시 절차 표면 · 고리 · 태양 · 구름 폴리곤 구멍 — vertex 선형 z 보정 (`LOG_DEPTH_VERTEX_Z_GLSL`), WebGPU 픽셀 불변 (PR #1425)                                | v0.108.1          |
| [#1428](https://github.com/coseo12/astro-simulator/issues/1428)                                                                   | A          | 태양 홍염 (태양면 고정 3D 루프) · 플레어 (흑점 군 국소 섬광, 군 반영 반경 비례) · 표시 패널 「플레어 · 홍염」 토글 — jd 결정적 · 효과별 3 Hz 감쇠 (PR #1429 · #1430 · #1431 · #1432)          | v0.109.0          |
| [#1435](https://github.com/coseo12/astro-simulator/issues/1435)                                                                   | A 연계     | WebGPU 미지원 하드웨어 GPU 데스크톱을 tier b 로 판정 — 태양 · 행성이 점 (LOD low 강제) 으로 그려지던 결함 수정. 소프트웨어 렌더 · 모바일 · 판독 불가는 tier c 유지 (PR #1436 · #1440)         | v0.110.0          |
| [#1443](https://github.com/coseo12/astro-simulator/issues/1443)                                                                   | 유지보수   | Next.js 16.5.3 · zod 4.6.7 보안 업데이트 — 프로덕션 의존성 취약점 34건 → 0건 (PR #1447)                                                                                                       | v0.110.1          |
| [#1444](https://github.com/coseo12/astro-simulator/issues/1444)                                                                   | A 연계     | WebGPU 셰이더 변환기를 앱에서 직접 제공하고 로드 실패 시 WebGL2 로 전환 — 외부 CDN 이 막히면 태양이 뜨지 않던 결함 수정 (PR #1448)                                                            | v0.110.1          |
| [#1445](https://github.com/coseo12/astro-simulator/issues/1445)                                                                   | A          | 천체 낮 면 포화 해소 (톤매핑) — 태양광 노출을 낮추고 색조 보존 곡선을 붙여 무늬와 색이 보이게 했다. 단색 천체도 같은 셰이더로 통합 (PR #1446 · #1449)                                         | v0.111.0          |
| [#1459](https://github.com/coseo12/astro-simulator/issues/1459)                                                                   | A          | 천체 선택 시 햇빛 쪽 시점 — 어느 경로로 골라도 낮 면이 보이는 고정 구도로 간다. 위성은 공전 한 바퀴 동안 모행성에 가리지 않게 하고, 자유 시점의 좌우 이동 키 방향을 고쳤다 (PR #1460 · #1461) | v0.112.0          |
| [#1464](https://github.com/coseo12/astro-simulator/issues/1464)                                                                   | A 연계     | 전체 보기가 개요 거리까지 돌아가고 카메라 거리 표시가 실제 값을 보인다 (PR #1465)                                                                                                             | v0.113.0          |
| [#1466](https://github.com/coseo12/astro-simulator/issues/1466)                                                                   | A 연계     | 선택 없이도 전체 보기가 동작하고, 거리 슬라이더를 실제 거리 기준으로 바꿔 급이동을 없앴다. 범위는 고른 천체 앞 ~ 126 AU (PR #1467)                                                            | v0.113.0          |
| [#1469](https://github.com/coseo12/astro-simulator/issues/1469)                                                                   | A 연계     | 주소에 시각이 없으면 접속한 순간의 태양계에서 시작한다 (PR #1471)                                                                                                                             | v0.114.0          |
| [#1472](https://github.com/coseo12/astro-simulator/issues/1472)                                                                   | A 연계     | 정지 중 천체를 옮길 때 위성이 사라지던 것, 시나리오 중 질량을 바꾸면 행성이 튀던 것, 연말 연도 읽기 수정 (PR #1473)                                                                           | v0.114.0          |
| [#1474](https://github.com/coseo12/astro-simulator/issues/1474)                                                                   | A 연계     | 다른 천체로 옮긴 뒤 천체가 사라지거나 카론이 클릭되지 않던 것 수정 (PR #1477)                                                                                                                 | v0.114.1          |
| [#1478](https://github.com/coseo12/astro-simulator/issues/1478)                                                                   | A 연계     | 행성에 다가간 뒤 자유 시점에서 줌아웃하면 행성을 잃던 것 수정 (PR #1480)                                                                                                                      | v0.114.1          |
| [#1483](https://github.com/coseo12/astro-simulator/issues/1483)                                                                   | A 연계     | 첫 화면과 전체 보기에서 지구가 늘 앞쪽에 보이고, 링크 공유 미리보기와 12px 최소 글꼴을 넣었다 (PR #1484)                                                                                      | v0.115.0          |
| [#1488](https://github.com/coseo12/astro-simulator/issues/1488)                                                                   | A 연계     | 관찰 · 교육 모드 화면을 행성 줄 · 한 줄 시간 조절 · 「⋯」 메뉴로 줄이고, 날짜를 담은 링크가 처음부터 그 날짜에서 시작한다 (PR #1491)                                                          | v0.116.0          |
| [#1495](https://github.com/coseo12/astro-simulator/issues/1495)                                                                   | A 연계     | 휴대폰 세로 화면의 첫 화면과 전체 보기를 물려 지구가 늘 화면 안에 있고, `+` `−` 가 투어 카드에 가리지 않는다 (PR #1497)                                                                       | v0.116.1          |
| [#1501](https://github.com/coseo12/astro-simulator/issues/1501)                                                                   | A 연계     | 샌드박스 모드에서 태양 · 지구 · 지나가는 별 · 목성을 바꿔 보고, 연구 모드의 위성 이탈과 「만약에 시나리오」 설명을 고쳤다 (PR #1502)                                                          | v0.117.0          |
| [#1509](https://github.com/coseo12/astro-simulator/issues/1509)                                                                   | A 연계     | 샌드박스에서 빈 곳을 끌어 새 행성이나 작은 별을 던지고, 앞으로 갈 길과 결과를 미리 본다 (PR #1510)                                                                                            | v0.118.0          |

> 사이 릴리스 v0.39.0 (#766) / v0.41.0·v0.45.0 (#779) / v0.46.0 (#759) 은 infra (Z-패턴 allowlist / CI alert fatigue / shader-pixel-guard) — 트랙 밖.

> **§완료 행은 릴리스 확정 뒤에 추가한다 — 「미확정」 칸을 만들지 않는다.** 착수~머지 구간은 아래 §진행 중 에 둔다. 근거 ([#1224](https://github.com/coseo12/astro-simulator/issues/1224)): 이전 판은 `#1202` 칸을 「릴리스 확정 전」으로 두고 「릴리스 준비 PR 이 확정한다」고 규정했으나, v0.87.0 · v0.88.0 준비 PR 둘 다 확정하지 않았다 — 집행 주체가 없는 규정이었다.

> ⚠️ **이 규칙도 같은 결함을 재발시켰다** — #1226 은 v0.89.0 에 릴리스됐는데 v0.89.4 까지 §진행 중 에 남아 있었다 ([#1264](https://github.com/coseo12/astro-simulator/issues/1264) 에서 이동). 「릴리스 확정 뒤 옮긴다」에도 옮기는 주체가 지정돼 있지 않다.

---

## 진행 중

없음 — #1509 는 v0.118.0 으로 §완료 에 올렸다. 직전 #1501 은 v0.117.0 으로 §완료 이동했다.

---

## 후보 (백로그 — 착수 시 이슈 생성 + 해당 ADR 재검토 조건 발동)

우선순위 미확정 — 착수 시 사용자와 합의 후 이슈 박제. 2026-09-26 재구성 ([#1264](https://github.com/coseo12/astro-simulator/issues/1264)): ADR 의 재검토 조건·비-범위·후속 분리 절과 `docs/phases/` 원설계를 전수 조사해 **제품 표면**(가드·CI 제외) 후보만 올렸다. 앵커는 전부 원문 대조했다.

| 후보                                                                 | 트랙 | 앵커 (재검토 조건 / 후속 분리)                                                                                                                                      | 선행 조건·리스크                                                                                              |
| -------------------------------------------------------------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| 지구 밖 천체 표면 확장 — rocky 파라미터화 · ice giant/위성 표면 타입 | A    | [ADR 20260628-756](../decisions/20260628-756-procedural-planet-surface.md) §결과·재검토 조건 3 (표면 타입 확장) · §A1.8 재검토 조건 4 (다른 rocky body)             | earth 전용 상수 상속 — 대기 없는 body 가 rim·불빛을 상속한다 (같은 ADR §A8.9 결정 5). body 별 파라미터화 선행 |
| 사운드 (ambient)                                                     | A    | **ADR 없음** — 방향성 기획 (2026-06-22) 트랙 A 원 항목 (별배경/표면/사운드 중 유일 미착수)                                                                          | 착수 시 신규 ADR 의무. 브라우저 자동재생 정책                                                                 |
| 교육 모드 활성화 — 가이드 투어 · 설명 바                             | C    | [`ui-architecture.md`](ui-architecture.md) §3.3 교육 모드 · `apps/web/src/components/layout/mode-switcher.tsx` 의 `education` 모드 (`enabled: false`, 「P2+ 예정」) | 카메라 제어권 설계 선행 (free-fly 상태기계 — #1113 재평가와 연결)                                             |

> 제거된 행 (v0.109.0): **플레어 · 홍염 (시간 변동)** → [#1428](https://github.com/coseo12/astro-simulator/issues/1428) (v0.109.0). 정적 홍염 삭제 (ADR 1335 Amendment 1) 의 실패를 지표로 역추적해 태양면 고정 3D 루프로 재도입했다 (ADR [20261107-1428](../decisions/20261107-1428-solar-flares-prominences.md)).
> 제거된 행 (v0.100.0): **시간 스크러버 + 이벤트 마커** → [#1347](https://github.com/coseo12/astro-simulator/issues/1347) (v0.100.0). 일 · 월식 마커는 현재 달 궤도 모델 (승교점 고정) 로 날짜를 맞출 수 없어 제외했다 (ADR 20261016-1347 §1-B) — 「달 위상 / 일식·월식 그림자」 행과 함께 다룬다. 제거된 행 (v0.99.0): **측정 도구 · 궤적 trail** → [#1341](https://github.com/coseo12/astro-simulator/issues/1341) (v0.99.0). 축소된 행: **코로나 / 플레어** → 정적 코로나는 [#1335](https://github.com/coseo12/astro-simulator/issues/1335) (v0.98.0) 로 §완료, 행은 「플레어 · 홍염 (시간 변동)」 잔여로 남았다. 제거된 행: **혜성 꼬리 / 코마** → [#1329](https://github.com/coseo12/astro-simulator/issues/1329) (v0.97.0) / **천체 검색 + 3D 이름 라벨** → [#1293](https://github.com/coseo12/astro-simulator/issues/1293) (v0.94.0) / **야간 도시 불빛** → [#1226](https://github.com/coseo12/astro-simulator/issues/1226) (v0.89.0) / **바다 깊이색** → [#1197](https://github.com/coseo12/astro-simulator/issues/1197) (v0.86.0) / **대기 fresnel rim** → [#1202](https://github.com/coseo12/astro-simulator/issues/1202) (v0.87.0) / **구름 레이어** → [#1215](https://github.com/coseo12/astro-simulator/issues/1215) (v0.88.0) — 전부 위 §완료 표로 이동했다. **런타임 표시 토글 패널** → [#1265](https://github.com/coseo12/astro-simulator/issues/1265) (v0.90.0) — 위 §완료. 같은 낱말이 §완료 에 남아 있는 것은 정상이다.

> ⚠️ **부기 (2026-10-02, [#1274](https://github.com/coseo12/astro-simulator/issues/1274))**: 첫 행 「지구 밖 천체 표면 확장」 의 리스크 칸 「대기 없는 body 가 rim·불빛을 상속한다」 는 상속 범위를 잘못 적었다. 어떤 body 를 `SurfaceType.Rocky` 로 재분류하면 **biome 육지색 · 극관 · 바다 깊이 감쇠 · fbm 대륙 · rim 은 무조건** 상속되고, **불빛은 조건부**다 — 게이트가 `uMaskEnabled` 를 곱하므로 `SURFACE_MASK_BY_BODY` 등록 + 마스크 로드 완료 + 투영 disk `≥ SURFACE_MASK_MIN_DISK_PX` (`16`) 일 때만 켜진다 (코드 경로 판독 — [ADR 20260628-756 §A12.3](../decisions/20260628-756-procedural-planet-surface.md)). 원문은 소급 수정하지 않는다. 착수 범위: #1274 는 ice giant (uranus · neptune) 만 — Rocky 재분류 · Cratered 확장은 이 행에 잔류한다.

> ⚠️ **부기 (2026-10-04, [#1274](https://github.com/coseo12/astro-simulator/issues/1274) PR2)**: 첫 행의 ice giant (uranus · neptune) 부분은 #1274 로 §진행 중 에 올렸다. 행은 지우지 않는다 — 잔여 (Rocky 재분류 · Cratered 확장 · 위성 표면 타입) 가 남아 있다.

> ⚠️ **부기 (2026-10-04, v0.91.0 릴리스 준비)**: 위 부기의 ice giant 부분은 #1274 가 v0.91.0 으로 §완료 이동했다. 첫 행은 잔여 (Rocky 재분류 · Cratered 확장 · 위성 표면 타입) 로 유지한다.

> ⚠️ **부기 (2026-10-06, v0.93.0 릴리스 준비)**: 「시간 스크러버 + 이벤트 마커」 행의 스크러버 부분은 [#1288](https://github.com/coseo12/astro-simulator/issues/1288) 이 v0.93.0 으로 §완료 이동했다 (1900~2100 선형 — 로그 스크러버 아님). 행은 이벤트 마커 (근일점 · 합 · 식) 잔여로 유지한다. #1288 은 트랙 D 행에서 나왔지만 트랙 C·D 방향 결정과는 별개로 사용자 선택 (2026-10-04) 으로 착수했다.

> ⚠️ **부기 (2026-10-31, v0.108.0 릴리스 준비)**: 첫 행 「지구 밖 천체 표면 확장」 중 6 body (수성 · 칼리스토 · 가니메데 · 이오 · 유로파 · 토성) 는 [#1419](https://github.com/coseo12/astro-simulator/issues/1419) 가 v0.108.0 으로 §완료 이동했다. 행은 잔여 (명왕성 · 카론 · 기타 위성 · 달 기존 포화) 로 유지한다.

> **트랙 C·D 는 방향 결정 대기** — 위 표의 C·D 행은 후보 박제일 뿐 착수 합의가 아니다. 착수 시 트랙 표 상태와 본 문서 제목 범위(「트랙 A/B」)를 함께 재검토한다.

> **착수 시 횡단 검토 (cross-validate agy 고유 발견, 2026-07-06)**: 현행 셰이더 효과는 전부 정적 (painted-on, 시간 변동 0) 이나, **시간 변동 emissive 효과** (코로나/플레어 등) 도입 시 광과민성 감쇠 옵션 (`prefers-reduced-motion` 연동 또는 효과 토글) 을 해당 이슈 DoD 에 동반 검토한다.

---

## R11/R12 회고 갈음 (판단 박제)

**판단: 단독 회고 소급 작성은 생략하고 본 섹션 1줄 요약으로 갈음한다.** 근거: (i) 두 라운드 모두 위성 데이터 확장 소규모 (코어 .ts 0~19줄), (ii) 프로세스 교훈은 각 ADR + CHANGELOG + r10 통합 회고 ([`r10-retrospective.md`](../retrospectives/r10-retrospective.md)) 에 이미 박제, (iii) 소급 회고가 더할 신규 정보 0. CLAUDE.md 마일스톤 회고 의무 관점에서 **본 섹션이 공식 갈음**이다.

- **R11** ([#721](https://github.com/coseo12/astro-simulator/issues/721), v0.33.0, 2026-06-20) — 토성 위성 3 (Rhea/Iapetus/Enceladus). `ORBIT_VISUAL_SCALE_BY_PARENT_AND_BODY` per-body orbit 룩업 첫 발동 (a 편차 15배 양립) + JPL Horizons `REF_PLANE=ECLIPTIC` 명시 의무 교훈. [ADR 20260620-721](../decisions/20260620-721-saturn-moons-rhea-iapetus-enceladus.md)
- **R12** ([#725](https://github.com/coseo12/astro-simulator/issues/725), v0.34.0, 2026-06-21) — 거성 위성 2 (천왕성 Oberon + 해왕성 Proteus). Concrete Prediction "코어 .ts 0줄" 적중 — #721 인프라 재사용 수렴 입증. [ADR 20260621-725](../decisions/20260621-725-giant-moons-oberon-proteus.md)

> 같은 v0.34.0 의 [#728](https://github.com/coseo12/astro-simulator/issues/728) (해왕성 Adams ring arcs) 는 R9 §재검토 후속이며 R-Phase 라운드가 아님 (참고 병기).

---

## 회고 의무 (박제)

- **트랙 A 마무리 시점 회고 1회 의무** — 트랙 A 를 마무리하는 시점 (후보 백로그 소진 또는 사용자와 명시적 종료 합의) 에 `docs/retrospectives/track-a-retrospective.md` 를 작성한다. CLAUDE.md 마일스톤 회고 루틴의 고정 4섹션 (달성도 / 잘 된 것 / 어려웠던 것 / 다음 인수인계) 적용, 범위는 #738 부터 트랙 A 마지막 feature 까지 전체.
- R11/R12 소급 회고는 위 §R11/R12 회고 갈음으로 종결 (재논의 불요).

---

## 참조

- [`roadmap-v3-incremental.md`](roadmap-v3-incremental.md) — 선행 로드맵 (완주)
- [ADR 20260624-738](../decisions/20260624-738-procedural-starfield.md) — 트랙 A 첫 라운드 (별 배경)
- [ADR 20260628-756](../decisions/20260628-756-procedural-planet-surface.md) — 표면 셰이더 본체 + Amendment 1~12 (#773/#775 · #782 · #783 · #1119 · #1130 · #1157 · #1197 · #1202 · #1205 · #1215 · #1226 · #1274), §A1.8·§A3.7·§A10.14 재검토 조건 (후보 백로그 앵커)
- [ADR 20260703-774](../decisions/20260703-774-sun-emissive-shader.md) — 태양 셰이더, §결과·재검토 조건 (코로나/sunspot 앵커)
- [#794](https://github.com/coseo12/astro-simulator/issues/794) — 본 문서 신설 이슈 (2026-07-04 회고 발원, 형제 이슈 #793 산출물 수명주기 / #795 운영 마찰 박제)
- CLAUDE.md 프로젝트 고유 섹션 — "프로젝트 접근" 현행 로드맵 포인터
