/** #1522 — `quickNoise` 가 기존 `valueNoise` 와 같은 값을 내는가 (같지 않으면 지구 · 구름의 무늬가 조용히 달라진다). */
import { describe, expect, it } from 'vitest';
import { fbmMirror } from './procedural-planet-shader.js';
import { QUICK_NOISE_GLSL, quickFbmAt, quickNoiseAt } from './quick-noise.js';

describe('quickNoise', () => {
  it('quickFbm 의 JS 판 = 기존 fbm 미러', () => {
    for (let i = 0; i < 400; i++) {
      const p = [i * 0.37 - 60, 40 - i * 0.53, i * 0.71 - 100] as const;
      expect(quickFbmAt(...p)).toBeCloseTo(fbmMirror(...p), 9);
    }
  });

  it('값은 0 과 1 사이이고 격자를 넘을 때 끊기지 않는다', () => {
    for (let i = 0; i < 200; i++) {
      const x = i - 100;
      const before = quickNoiseAt(x - 1e-7, 0.3, 0.7);
      expect(before).toBeGreaterThanOrEqual(0);
      expect(before).toBeLessThanOrEqual(1);
      expect(quickNoiseAt(x + 1e-7, 0.3, 0.7)).toBeCloseTo(before, 5);
    }
  });

  it('GLSL 은 JS 판과 같은 해시 상수를 쓴다', () => {
    for (const constant of ['0.1031', '0.1030', '0.0973', '33.33']) {
      expect(QUICK_NOISE_GLSL).toContain(constant);
    }
  });
});
