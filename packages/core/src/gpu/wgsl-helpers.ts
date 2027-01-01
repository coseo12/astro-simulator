/**
 * 재사용 가능한 WGSL 헬퍼 코드 스니펫 (P3-B #143).
 *
 * 컴파일된 WGSL 소스를 그대로 prepend해서 사용. 헬퍼는 namespace 충돌을 피하기 위해
 * `_bh_` 접두사 (Barnes-Hut/Babylon 약자) 사용.
 */

/**
 * softening 적용 가속도 헬퍼.
 *
 * `1/r³` 을 따로 만들지 않는다 (#1515) — 해왕성 거리 (4.5e12 m) 에서 1.1e-38 이라 f32 정규수 최솟값 (1.18e-38) 아래로
 * 내려가고, GPU 가 이를 0 으로 버려 태양의 중력이 사라진다. 방향과 크기로 나눠 곱하면 중간값이 모두 범위 안이다.
 */
export const WGSL_GRAVITY_PAIR = /* wgsl */ `
fn _bh_pair_acc(target_pos: vec3<f32>, src_pos: vec3<f32>, src_mass: f32, softening_sq: f32, g: f32) -> vec3<f32> {
  let d = src_pos - target_pos;
  let r2 = dot(d, d) + softening_sq;
  let direction = d * inverseSqrt(r2);
  return direction * (g * src_mass / r2);
}
`;
