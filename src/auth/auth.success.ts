import type { SuccessSpec } from '../common/common.success.js';

export const AUTH_SUCCESSES = {
  /** 가입도 포함합니다. 처음 온 사용자인지는 `result.isNewUser`로 구분합니다. */
  AUTH_LOGIN_SUCCESS: { status: 200, message: '로그인했어요.' },
  AUTH_REFRESH_SUCCESS: { status: 200, message: '로그인을 연장했어요.' },
} as const satisfies Record<string, SuccessSpec>;
