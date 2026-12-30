import { describe, expect, it } from 'vitest';
import { sandboxDistanceAu } from './framing';

const FOV = 0.8;
const WIDE = 1.6;
const PHONE = 375 / 812;

describe('sandboxDistanceAu', () => {
  it('지구가 제자리면 시작 거리, 멀어지면 따라 물러나고, 떠나면 상한에서 멈춘다', () => {
    const at = (r: number) => sandboxDistanceAu(r, 0, WIDE, FOV);
    expect(at(1)).toBeCloseTo(4.6);
    expect(at(4)).toBeCloseTo(10.4);
    expect(at(500)).toBeCloseTo(33.8);
    expect(sandboxDistanceAu(500, 0, PHONE, FOV)).toBe(60);
  });

  it('휴대폰 세로 화면에서도 주인공이 화면 폭 안에 들어온다', () => {
    const halfWidth = Math.tan(FOV / 2) * PHONE;
    for (const r of [1, 2, 4, 9]) {
      expect(r / (sandboxDistanceAu(r, 0, PHONE, FOV) * halfWidth)).toBeLessThanOrEqual(0.85);
    }
  });

  it('함께 담을 천체가 더 멀면 거기에 맞춘다', () => {
    expect(sandboxDistanceAu(1.5, 5.2, WIDE, FOV)).toBeCloseTo(13.52);
  });
});
