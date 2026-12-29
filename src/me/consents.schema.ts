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

/** 철회하면 바로 지우는 데이터 */
export const PURGED_DATA_SCOPES = ['memories', 'call_transcripts', 'calendar_summaries'] as const;
export const SavedConsentsSchema = ConsentsSchema.extend({
  purgedDataScopes: z
    .array(z.enum(PURGED_DATA_SCOPES))
    .describe(
      '철회로 바로 지운 데이터. 없으면 빈 배열. `memories` 기억, `call_transcripts` 대화 글, `calendar_summaries` 바쁜 날 여부',
    ),
});

const documentVersion = z.string().min(1).max(32).meta({ example: '2026-12-29-draft' });
export const SaveConsentsSchema = z.object({
  items: z
    .array(
      z.discriminatedUnion('granted', [
        z.object({
          consentType: ConsentTypeSchema,
          granted: z.literal(true).describe('동의함'),
          documentVersion: documentVersion.describe('화면에 보여 준 문서의 버전'),
        }),
        z.object({
          consentType: ConsentTypeSchema,
          granted: z.literal(false).describe('동의하지 않거나 철회함'),
          documentVersion: documentVersion
            .optional()
            .describe('보내지 않아도 됩니다. 마지막으로 동의한 버전으로 적습니다.'),
        }),
      ]),
    )
    .min(1)
    .max(CONSENT_TYPES.length)
    .refine((items) => new Set(items.map((item) => item.consentType)).size === items.length, {
      message: '같은 항목을 두 번 보낼 수 없어요.',
    })
    .describe('바꿀 항목'),
});

/** API 문서에서 골라 보낼 수 있는 요청 */
export const SAVE_EXAMPLES: Record<string, SaveConsents> = {
  '필수 동의': {
    items: REQUIRED_CONSENT_TYPES.map((consentType) => ({
      consentType,
      granted: true,
      documentVersion: '2026-12-29-draft',
    })),
  },
  '메모리 저장 동의': {
    items: [{ consentType: 'memory_storage', granted: true, documentVersion: '2026-12-29-draft' }],
  },
  '메모리 저장 철회': { items: [{ consentType: 'memory_storage', granted: false }] },
};

export type SaveConsents = z.infer<typeof SaveConsentsSchema>;
export type Consent = z.infer<typeof ConsentSchema>;
export type Consents = z.infer<typeof ConsentsSchema>;
export type SavedConsents = z.infer<typeof SavedConsentsSchema>;
export type PurgedDataScope = (typeof PURGED_DATA_SCOPES)[number];
