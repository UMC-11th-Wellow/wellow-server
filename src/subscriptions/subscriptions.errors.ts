import type { ErrorSpec } from '../common/common.errors.js';

export const SUBSCRIPTION_ERRORS = {
  PLAN_PLUS_REQUIRED: { status: 403, message: '플러스에서 쓸 수 있어요.' },
} as const satisfies Record<string, ErrorSpec>;
