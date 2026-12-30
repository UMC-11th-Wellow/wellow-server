export interface SuccessSpec {
  status: number;
  message: string;
}

/** 따로 알릴 것이 없는 성공. 조회 API가 씁니다. */
export const COMMON_SUCCESSES = {
  OK: { status: 200, message: '요청에 성공했어요.' },
} as const satisfies Record<string, SuccessSpec>;
