import type { ErrorSpec } from '../common/common.errors.js';

export const AUTH_ERRORS = {
  AUTH_INVALID_SOCIAL_TOKEN: { status: 401, message: '로그인 정보를 확인하지 못했어요. 다시 시도해 주세요.' },
  AUTH_INVALID_REFRESH_TOKEN: { status: 401, message: '다시 로그인해 주세요.' },
  /** 앱은 토큰을 재발급하지 않고 로그인 화면으로 보냅니다. */
  AUTH_LOGGED_IN_ELSEWHERE: { status: 401, message: '다른 기기에서 로그인해서 로그아웃됐어요.' },
  ACCOUNT_DELETING: { status: 403, message: '탈퇴를 처리하고 있는 계정이에요.' },
} as const satisfies Record<string, ErrorSpec>;
