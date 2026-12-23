# #1445 설계 시안 — 천체 낮 면 포화 해소

이슈 [#1445](https://github.com/coseo12/astro-simulator/issues/1445) 의 안 선택용 비교 이미지다. 설명과 권고는 ADR [`20261223-1445-body-tone-mapping.md`](../../decisions/20261223-1445-body-tone-mapping.md) 에 있다.

| 파일                          | 내용                                                                      |
| ----------------------------- | ------------------------------------------------------------------------- |
| `sheet-1-sunside.jpg`         | 태양 쪽 근접 — 지구 · 목성 · 화성 · 달 · 토성 × 현행과 5개 안             |
| `sheet-2-focus.jpg`           | 기본 포커스 시점 (천체 주변 확대) — 같은 구성                             |
| `sheet-3-curves.jpg`          | 곡선 후보 비교 — 광원 세기 `2.5` 고정, 마지막 열만 안 4                   |
| `fullscreen-before-after.jpg` | 전체 화면 1280×720 — 지구 · 목성, 왼쪽 현행 / 오른쪽 안 4                 |
| `measurements.json`           | 원시 수치 (`day1` = 포화 %, `day3` = 흰색 %, `daySd` = 무늬, `nightMean`) |
| `poc-patch.diff.txt`          | 측정에 쓴 임시 패치. 제품 코드에는 들어가지 않았다                        |

`measurements.json` 의 `webgpu-plain-type` 묶음에서 단색 천체의 `cur` 값은 현행 광원식을 절차 셰이더로 돌린 것이다. 단색 천체의 실제 현행 값은 `webgpu-standard-material` 에 있다. 안 이름은 `p1` – `p4` = 안 1 – 4, `p4w` = 안 4 에 현행 노란빛, `p4nc` = 안 4 에서 곡선 제거, `p4b` = 안 4 에 태양광 `1.2` 다.

## `final/` — 구현 결과 (육안 승인용)

확정 상수 (대기 림 세기 `0.35`) 의 실제 구현과 develop `4cdb1cf7` 를 같은 시각 (JD 2461398) · 같은 카메라 · 실 GPU (WebGPU, Metal) 로 찍었다. 왼쪽이 이전, 오른쪽이 이후다.

| 파일                          | 내용                                                        |
| ----------------------------- | ----------------------------------------------------------- |
| `final/sheet-bodies.jpg`      | 지구 · 목성 · 화성 · 달 · 토성 — 태양 쪽 근접과 기본 포커스 |
| `final/sheet-night-side.jpg`  | 천왕성 · 이오 — 밝아진 밤 면                                |
| `final/full-saturn-rings.jpg` | 토성 + 고리 전체 (1280×720)                                 |
| `final/full-overview.jpg`     | 개요 화면 (1280×720) — 달라진 픽셀은 수성 13개              |
