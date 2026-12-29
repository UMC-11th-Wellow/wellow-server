import { z } from 'zod';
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
export const ConsentsSchema = z.object({
  items: z.array(ConsentSchema).meta({ description: '동의 항목 7개', example: EXAMPLE }),
});

export type Consent = z.infer<typeof ConsentSchema>;
export type Consents = z.infer<typeof ConsentsSchema>;
