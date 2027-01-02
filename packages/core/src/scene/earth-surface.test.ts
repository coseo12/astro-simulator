/** #1522 — 지구의 사막 · 숲 · 도시 · 소용돌이 구름이 실제 지도의 자리에 놓이는가 (남북 · 동서가 뒤집히면 여기서 걸린다). */
import { describe, expect, it } from 'vitest';
import {
  CLOUD_FIELD_SIZE,
  CLOUD_LATITUDE_STRETCH,
  CLOUD_STORMS,
  buildCloudField,
  cloudFlowAt,
} from './cloud-field.js';
import {
  EARTH_BRANCH_GLSL,
  EARTH_REGION_CHANNELS,
  EARTH_REGION_MAP_SIZE,
  EARTH_SURFACE_FUNCTIONS_GLSL,
  buildEarthRegionMap,
} from './earth-surface.js';

const { width, height } = EARTH_REGION_MAP_SIZE;
const map = buildEarthRegionMap();
/** 그 자리의 [사막, 초원, 숲, 도시] ∈ [0, 1]. */
const at = (lon: number, lat: number): number[] => {
  const col = Math.floor(((lon + 180) / 360) * width);
  const row = Math.floor(((90 - lat) / 180) * height);
  return [...map.slice((row * width + col) * 4, (row * width + col) * 4 + 4)].map((v) => v / 255);
};

describe('지역 지도', () => {
  it.each([
    ['사하라', 10, 23, 0],
    ['아라비아', 46, 23, 0],
    ['오스트레일리아 안쪽', 129, -25, 0],
    ['사헬', 10, 13, 1],
    ['아마존', -62, -4, 2],
    ['콩고', 20, 0, 2],
    ['도쿄', 139, 35.5, 3],
    ['서울', 127, 37, 3],
    ['파리', 2.5, 49, 3],
    ['뉴욕 · 워싱턴', -77, 39, 3],
  ])('%s', (_name, lon, lat, channel) => {
    expect(at(lon, lat)[channel]).toBeGreaterThan(0.6);
    // 남북 · 동서를 뒤집은 자리는 비어 있다 — 표에서 우연히 겹치는 콩고 (적도) 의 남북만 뺀다.
    if (Math.abs(lat) > 10) expect(at(lon, -lat)[channel]).toBeLessThan(0.35);
  });

  it('태평양 한가운데는 네 채널 모두 비어 있다', () => {
    expect(at(-150, 5)).toEqual([0, 0, 0, 0]);
  });

  it('GLSL 은 채널 순서와 좌표를 지도와 같이 읽는다', () => {
    expect(EARTH_REGION_CHANNELS).toHaveLength(4);
    expect(EARTH_SURFACE_FUNCTIONS_GLSL).toContain('lonLat.x / 360.0 + 0.5');
    expect(EARTH_SURFACE_FUNCTIONS_GLSL).toContain('0.5 - lonLat.y / 180.0');
    // 지구는 local +X = 경도 0°, +Z = 동경 90°, +Y = 북극.
    expect(EARTH_BRANCH_GLSL).toContain('vec2(atan(p.z, p.x) * 57.29578, lat)');
    for (const read of ['desert = region.r', 'steppe = region.g', 'forest = region.b']) {
      expect(EARTH_BRANCH_GLSL).toContain(read);
    }
    expect(EARTH_BRANCH_GLSL).toContain('earthRegions(lonLat + edge * 0.5).a');
  });

  it('대륙 마스크가 없으면 남극 둘레가 해안선과 무관하게 언다', () => {
    expect(EARTH_BRANCH_GLSL).toMatch(/southShore = mix\(1\.0, .*, uMaskEnabled\);/);
  });
});

describe('구름의 흐름 지도', () => {
  it('저기압은 북반구에서 반시계 · 남반구에서 시계 방향으로 감겨 들어간다', () => {
    for (const [lon, lat, radius] of CLOUD_STORMS) {
      const a = (lon * Math.PI) / 180;
      const b = (lat * Math.PI) / 180;
      const center = [Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b)] as const;
      const north = [-Math.cos(a) * Math.sin(b), Math.cos(b), -Math.sin(a) * Math.sin(b)] as const;
      const east = [-Math.sin(a), 0, Math.cos(a)] as const;
      const r = ((radius / 2) * Math.PI) / 180;
      // 중심 둘레를 한 바퀴 돌며, 무늬를 읽는 자리가 북 → 동 (시계) 쪽으로 얼마나 밀렸는지 더한다.
      // 안쪽일수록 시계 쪽으로 더 밀어 읽으면, 그려진 팔은 안으로 갈수록 반시계로 감긴다.
      let clockwise = 0;
      for (let i = 0; i < 12; i++) {
        const t = (i * Math.PI) / 6;
        const [px, py, pz] = [0, 1, 2].map(
          (k) =>
            center[k]! * Math.cos(r) +
            (north[k]! * Math.cos(t) + east[k]! * Math.sin(t)) * Math.sin(r),
        ) as [number, number, number];
        const { shift } = cloudFlowAt(px, py, pz);
        const moved = [shift[0], shift[1] / CLOUD_LATITUDE_STRETCH, shift[2]];
        for (const k of [0, 1, 2]) {
          clockwise += moved[k]! * (east[k]! * Math.cos(t) - north[k]! * Math.sin(t));
        }
      }
      expect(Math.sign(clockwise)).toBe(Math.sign(lat));
      expect(Math.abs(clockwise / 12)).toBeGreaterThan(r / 2);
    }
  });

  it('소용돌이 세기는 중심에서 가장 크고 먼 바다에서 0 이다', () => {
    const point = (lon: number, lat: number) => {
      const a = (lon * Math.PI) / 180;
      const b = (lat * Math.PI) / 180;
      return cloudFlowAt(Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b));
    };
    for (const [lon, lat] of CLOUD_STORMS) expect(point(lon, lat).storm).toBeGreaterThan(0.69);
    expect(point(-120, 0).storm).toBe(0);
  });

  it('지도의 크기가 맞고 이음매 (경도 ±180°) 에서 값이 이어진다', () => {
    const field = buildCloudField();
    const texels = CLOUD_FIELD_SIZE.width * CLOUD_FIELD_SIZE.height;
    expect(field.flow).toHaveLength(texels * 4);
    expect(field.storm).toHaveLength(texels);
    const west = cloudFlowAt(-1, 0.2, -1e-6);
    const east = cloudFlowAt(-1, 0.2, 1e-6);
    expect(west.big).toBeCloseTo(east.big, 4);
    for (const i of [0, 1, 2] as const) expect(west.shift[i]).toBeCloseTo(east.shift[i], 4);
  });
});
