import type { ErrorSpec } from '../common/common.errors.js';

export const CONSENT_ERRORS = {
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
  /** result에 받아야 할 동의가 들어갑니다. */
  CONSENT_REQUIRED: {
    status: 403,
    message: '필수 동의가 필요해요.',
    resultExample: { requiredConsents: ['terms', 'privacy', 'age_19_plus'] },
  },
} as const satisfies Record<string, ErrorSpec>;
