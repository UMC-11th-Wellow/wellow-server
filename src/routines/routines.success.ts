import type { SuccessSpec } from '../common/common.success.js';

export const ROUTINE_SUCCESSES = {
  ROUTINE_CREATE_SUCCESS: { status: 201, message: '루틴을 만들었어요.' },
} as const satisfies Record<string, SuccessSpec>;
