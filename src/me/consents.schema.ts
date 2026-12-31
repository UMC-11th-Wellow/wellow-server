import { z } from 'zod';
import { CONSENT_TYPES, REQUIRED_CONSENT_TYPES } from '../db/schema/consents.js';
import { ConsentTypeSchema } from '../legal/legal.schema.js';

export const ConsentSchema = z.object({
  consentType: ConsentTypeSchema,
  required: z.boolean().describe('동의해야 앱을 쓸 수 있는 항목인지'),
  granted: z.boolean().describe('지금 동의한 상태인지'),
  agreedVersion: z.string().nullable().describe('마지막으로 동의하거나 철회한 문서 버전'),
  currentVersion: z.string().describe('지금 보여 줄 문서 버전. /v1/legal/documents와 같습니다.'),
  needsReconsent: z.boolean().describe('동의했지만 그 문서가 끝나 다시 동의해야 하는지'),
  grantedAt: z.iso.datetime().nullable().describe('지금 동의한 상태일 때만'),
  revokedAt: z.iso.datetime().nullable().describe('지금 철회한 상태일 때만'),
});
/** 필수 동의만 마친 사용자 */
const EXAMPLE: Consent[] = CONSENT_TYPES.map((consentType) => {
  const required = REQUIRED_CONSENT_TYPES.some((type) => type === consentType);
  return {
    consentType,
    required,
    granted: required,
    agreedVersion: required ? '2026-12-29-draft' : null,
    currentVersion: '2026-12-29-draft',
    needsReconsent: false,
    grantedAt: required ? '2026-12-29T03:04:05.000Z' : null,
    revokedAt: null,
  };
});
export const ConsentsSchema = z.object({
  items: z.array(ConsentSchema).meta({ description: '동의 항목 7개', example: EXAMPLE }),
});

export type Consent = z.infer<typeof ConsentSchema>;
export type Consents = z.infer<typeof ConsentsSchema>;
