import type { ErrorSpec } from '../common/common.errors.js';

export const MAX_ACTIVE_ROUTINES = 5;

export const ROUTINE_ERRORS = {
  ROUTINE_LIMIT_EXCEEDED: {
    status: 409,
    message: `루틴은 ${MAX_ACTIVE_ROUTINES}개까지 함께할 수 있어요.`,
    resultExample: { maxActive: MAX_ACTIVE_ROUTINES },
  },
  TARGET_BELOW_FLOOR: {
    status: 422,
    message: '목표량을 최소값 이상으로 정해 주세요.',
    resultExample: { floor: 2 },
  },
  SENSITIVE_CONTENT_REJECTED: {
    status: 422,
    message: '이 내용은 저장하지 않아요. 다른 말로 적어 볼까요?',
  },
  CRISIS_CONTENT_DETECTED: {
    status: 422,
    message:
      '적어 주셔서 고마워요. 이 내용은 저장하지 않아요. 많이 힘들다면 109(자살예방상담전화)에 연락해 보세요. 위급하면 112·119에 연락해 주세요.',
  },
} as const satisfies Record<string, ErrorSpec>;
