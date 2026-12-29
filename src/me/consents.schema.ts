import { z } from 'zod';
import { CONSENT_TYPES } from '../db/schema/consents.js';

export const ConsentSchema = z.object({
  consentType: z.enum(CONSENT_TYPES),
  required: z.boolean(),
  granted: z.boolean(),
  agreedVersion: z.string().nullable().describe('마지막으로 동의하거나 철회한 문서 버전'),
  currentVersion: z.string().describe('지금 보여 줄 문서 버전. /v1/legal/documents와 같습니다.'),
  needsReconsent: z.boolean().describe('동의했지만 그 문서가 끝나 다시 동의해야 하는지'),
  grantedAt: z.iso.datetime().nullable().describe('지금 동의한 상태일 때만'),
  revokedAt: z.iso.datetime().nullable().describe('지금 철회한 상태일 때만'),
});
const EXAMPLE: Consent[] = [
  {
    consentType: 'terms',
    required: true,
    granted: true,
    agreedVersion: '2026-12-29-draft',
    currentVersion: '2026-12-29-draft',
    needsReconsent: false,
    grantedAt: '2026-12-29T03:04:05.000Z',
    revokedAt: null,
  },
  {
    consentType: 'voice_processing',
    required: false,
    granted: false,
    agreedVersion: null,
    currentVersion: '2026-12-29-draft',
    needsReconsent: false,
    grantedAt: null,
    revokedAt: null,
  },
];
export const ConsentsSchema = z.object({ items: z.array(ConsentSchema).meta({ example: EXAMPLE }) });

export type Consent = z.infer<typeof ConsentSchema>;
export type Consents = z.infer<typeof ConsentsSchema>;
