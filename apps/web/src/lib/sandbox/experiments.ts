import type { WhatIfSetup } from '@astro-simulator/core/scene';

/** #1501 — 샌드박스 「만약에 실험」 목록. 글과 슬라이더 범위는 사용자가 고른 시안 그대로다. */
export interface Experiment {
  id: 'sun-mass' | 'earth-speed' | 'passing-star' | 'jupiter-mass';
  title: string;
  /** 목록에서 제목 아래에 붙는 한 줄. */
  summary: string;
  /** 카드 설명. */
  description: string;
  slider: { label: string; min: number; max: number; step: number; initial: number };
  formatValue: (value: number) => string;
  setup: (value: number) => WhatIfSetup;
  /** 결과 문장의 주인공. 바뀐 길을 굵게 그린다. */
  subject: { id: string; name: string };
  /** 화면이 물러나며 주인공과 함께 담아 줄 무거운 천체. `leaving` 은 태양계를 떠나는 천체인가 — 주인공이 붙잡혔을 때의 문장에 쓴다. */
  companion?: { id: string; name: string; leaving: boolean };
}

const times = (digits: number) => (value: number) => `${value.toFixed(digits)}배`;
const EARTH = { id: 'earth', name: '지구' };

export const EXPERIMENTS: readonly Experiment[] = [
  {
    id: 'sun-mass',
    title: '태양이 가벼워지면',
    summary: '태양의 무게를 바꾼다',
    description: '태양이 당기는 힘이 약해집니다. 행성들은 지금 속도 그대로 달립니다.',
    slider: { label: '태양 무게', min: 0.3, max: 2, step: 0.1, initial: 0.5 },
    formatValue: times(1),
    setup: (factor) => ({ kind: 'mass', bodyId: 'sun', factor }),
    subject: EARTH,
  },
  {
    id: 'earth-speed',
    title: '지구가 느려지면',
    summary: '지구가 달리는 빠르기를 바꾼다',
    description: '느려진 지구는 태양 쪽으로 끌려 들어갑니다. 빨라지면 멀어집니다.',
    slider: { label: '지구 빠르기', min: 0.3, max: 1.5, step: 0.1, initial: 0.6 },
    formatValue: times(1),
    setup: (factor) => ({ kind: 'speed', bodyId: 'earth', factor }),
    subject: EARTH,
  },
  {
    id: 'passing-star',
    title: '다른 별이 스쳐 가면',
    summary: '떠돌이별이 태양계를 지나간다',
    description: '태양만 한 별이 행성들 사이로 지나갑니다. 가까이 지날수록 크게 흐트러집니다.',
    slider: { label: '비껴가는 정도', min: 1.5, max: 8, step: 0.5, initial: 3 },
    formatValue: (value) => `${value.toFixed(1)} AU`,
    setup: (missDistanceAu) => ({ kind: 'passing-star', missDistanceAu }),
    subject: EARTH,
    companion: { id: 'passing-star', name: '떠돌이별', leaving: true },
  },
  {
    id: 'jupiter-mass',
    title: '목성이 별이 되면',
    summary: '목성을 500배 무겁게 만든다',
    description: '목성이 작은 별만큼 무거워집니다. 몇 년 지나면 화성의 길이 크게 흐트러집니다.',
    slider: { label: '목성 무게', min: 1, max: 1000, step: 1, initial: 500 },
    formatValue: times(0),
    setup: (factor) => ({ kind: 'mass', bodyId: 'jupiter', factor }),
    subject: { id: 'mars', name: '화성' },
    companion: { id: 'jupiter', name: '목성', leaving: false },
  },
];

export type ExperimentId = Experiment['id'];

export const getExperiment = (id: ExperimentId): Experiment =>
  EXPERIMENTS.find((e) => e.id === id)!;
