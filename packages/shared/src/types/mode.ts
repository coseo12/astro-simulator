/**
 * 시뮬레이터 인터랙션 모드.
 */
export const SimMode = {
  Observe: 'observe',
  Research: 'research',
  Education: 'education',
  Sandbox: 'sandbox',
} as const;

export type SimMode = (typeof SimMode)[keyof typeof SimMode];
