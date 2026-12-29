/**
 * 모든 오류의 HTTP 상태, 코드, 문구. 오류는 여기에만 정의하고 `new AppError('NOT_FOUND')`처럼 이름으로 씁니다.
 * `resultExample`은 `result`에 들어가는 값의 예시이고 API 문서(`/docs`)에만 씁니다.
 * 앱은 코드로 분기하므로 배포한 코드는 바꾸지 않습니다. 문구는 사용자가 읽는 해요체로 쓰고 내부 정보를 넣지 않습니다.
 */
export const ERRORS = {
  /** 요청이 스키마와 다름. result에 틀린 위치가 들어갑니다. */
  VALIDATION_ERROR: {
    status: 400,
    message: '입력한 값을 확인해 주세요.',
    resultExample: [{ path: 'items.0.name', message: 'Too small: expected string to have >=1 characters' }],
  },
  /** 없거나 끝난 문서 버전. result에 지금 버전이 들어갑니다. */
  CONSENT_VERSION_NOT_SUPPORTED: {
    status: 400,
    message: '약관이 바뀌었어요. 다시 확인해 주세요.',
    resultExample: { consentType: 'terms', currentVersion: '2026-12-29-draft' },
  },
  REQUIRED_CONSENT_NOT_REVOCABLE: {
    status: 400,
    message: '필수 동의는 철회할 수 없어요. 탈퇴하면 철회돼요.',
    resultExample: { consentType: 'terms' },
  },
  UNAUTHORIZED: { status: 401, message: '로그인이 필요해요.' },
  AUTH_INVALID_SOCIAL_TOKEN: { status: 401, message: '로그인 정보를 확인하지 못했어요. 다시 시도해 주세요.' },
  AUTH_INVALID_REFRESH_TOKEN: { status: 401, message: '다시 로그인해 주세요.' },
  /** 앱은 토큰을 재발급하지 않고 로그인 화면으로 보냅니다. */
  AUTH_LOGGED_IN_ELSEWHERE: { status: 401, message: '다른 기기에서 로그인해서 로그아웃됐어요.' },
  FORBIDDEN: { status: 403, message: '권한이 없어요.' },
  /** result에 받아야 할 동의가 들어갑니다. */
  CONSENT_REQUIRED: {
    status: 403,
    message: '필수 동의가 필요해요.',
    resultExample: { requiredConsents: ['terms', 'privacy', 'age_19_plus'] },
  },
  PLAN_PLUS_REQUIRED: { status: 403, message: '플러스에서 쓸 수 있어요.' },
  ACCOUNT_DELETING: { status: 403, message: '탈퇴를 처리하고 있는 계정이에요.' },
  NOT_FOUND: { status: 404, message: '찾을 수 없어요.' },
  CONFLICT: { status: 409, message: '지금 상태에서는 할 수 없어요.' },
  PAYLOAD_TOO_LARGE: { status: 413, message: '보낸 내용이 너무 커요.' },
  RATE_LIMITED: { status: 429, message: '잠시 뒤에 다시 시도해 주세요.' },
  /** 위에 없는 4xx */
  REQUEST_FAILED: { status: 400, message: '요청을 처리할 수 없어요.' },
  /** 예상 못 한 오류 */
  INTERNAL_ERROR: { status: 500, message: '서버에 문제가 생겼어요.' },
  /** 점검 중. 앱은 점검 화면(F9-S)을 띄웁니다. */
  MAINTENANCE: { status: 503, message: '지금은 점검 중이에요. 잠시 뒤에 다시 와 주세요.' },
  SERVICE_UNAVAILABLE: { status: 503, message: '지금은 이용할 수 없어요. 잠시 뒤에 다시 시도해 주세요.' },
} as const satisfies Record<string, ErrorSpec>;

export interface ErrorSpec {
  status: number;
  message: string;
  resultExample?: unknown;
}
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
