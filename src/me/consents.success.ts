import type { SuccessSpec } from '../common/common.success.js';

export const CONSENT_SUCCESSES = {
  /** 동의와 철회를 함께 보내므로 하나로 답합니다. */
  CONSENT_SAVE_SUCCESS: { status: 200, message: '동의 내용을 저장했어요.' },
} as const satisfies Record<string, SuccessSpec>;
