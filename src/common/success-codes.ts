import { AUTH_SUCCESSES } from '../auth/auth.success.js';
import { CONSENT_SUCCESSES } from '../me/consents.success.js';
import { ROUTINE_SUCCESSES } from '../routines/routines.success.js';
import { COMMON_SUCCESSES } from './common.success.js';

/**
 * 모든 성공의 HTTP 상태, 코드, 문구. `@ApiSuccess('OK', …)`처럼 이름으로 씁니다.
 * 함께 쓰는 성공은 `common.success.ts`에, 한 기능의 성공은 그 폴더의 `*.success.ts`에 정의하고 여기서 합칩니다.
 */
export const SUCCESSES = {
  ...COMMON_SUCCESSES,
  ...AUTH_SUCCESSES,
  ...CONSENT_SUCCESSES,
  ...ROUTINE_SUCCESSES,
} as const;

export type SuccessCode = keyof typeof SUCCESSES;
