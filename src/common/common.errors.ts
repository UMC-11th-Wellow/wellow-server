export interface ErrorSpec {
  status: number;
  message: string;
  /** `result`에 들어가는 값의 예시. API 문서(`/docs`)에만 씁니다. */
  resultExample?: unknown;
}

/** 여러 기능이 함께 쓰는 오류 */
export const COMMON_ERRORS = {
  /** 요청이 스키마와 다름. result에 틀린 위치가 들어갑니다. */
  VALIDATION_ERROR: {
    status: 400,
    message: '입력한 값을 확인해 주세요.',
    resultExample: [{ path: 'items.0.name', message: 'Too small: expected string to have >=1 characters' }],
  },
  UNAUTHORIZED: { status: 401, message: '로그인이 필요해요.' },
  FORBIDDEN: { status: 403, message: '권한이 없어요.' },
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
