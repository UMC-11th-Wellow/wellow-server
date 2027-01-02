import { AUTH_ERRORS } from '../auth/auth.errors.js';
import { CONSENT_ERRORS } from '../me/consents.errors.js';
import { SUBSCRIPTION_ERRORS } from '../subscriptions/subscriptions.errors.js';
import { ROUTINE_ERRORS } from '../routines/routines.errors.js';
import { COMMON_ERRORS } from './common.errors.js';

/**
 * 모든 오류의 HTTP 상태, 코드, 문구. `new AppError('NOT_FOUND')`처럼 이름으로 씁니다.
 * 함께 쓰는 오류는 `common.errors.ts`에, 한 기능의 오류는 그 폴더의 `*.errors.ts`에 정의하고 여기서 합칩니다.
 * 앱은 코드로 분기하므로 배포한 코드는 바꾸지 않습니다. 문구는 사용자가 읽는 해요체로 쓰고 내부 정보를 넣지 않습니다.
 */
export const ERRORS = {
  ...COMMON_ERRORS,
  ...AUTH_ERRORS,
  ...CONSENT_ERRORS,
  ...SUBSCRIPTION_ERRORS,
  ...ROUTINE_ERRORS,
} as const;

export type ErrorCode = keyof typeof ERRORS;

/** Nest가 직접 던지는 오류(없는 경로, 깨진 JSON 등)에 붙일 코드 */
export const CODE_BY_STATUS: Partial<Record<number, ErrorCode>> = {
  400: 'VALIDATION_ERROR',
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  413: 'PAYLOAD_TOO_LARGE',
  429: 'RATE_LIMITED',
  503: 'SERVICE_UNAVAILABLE',
};
