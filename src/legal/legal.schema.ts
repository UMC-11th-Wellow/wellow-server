import { z } from 'zod';
import { CONSENT_TYPES } from '../db/schema/consents.js';

export const LegalDocumentSchema = z.object({
  consentType: z.enum(CONSENT_TYPES),
  version: z.string().meta({ example: '2026-12-29-draft' }),
  title: z.string().meta({ example: '서비스 이용약관' }),
  required: z.boolean(),
  url: z.url().nullable().meta({ description: '전문 웹페이지. 문서가 없는 항목은 null', example: null }),
  effectiveFrom: z.iso.date(),
});
export const LegalDocumentsSchema = z.object({ items: z.array(LegalDocumentSchema) });

export type LegalDocument = z.infer<typeof LegalDocumentSchema>;
export type LegalDocuments = z.infer<typeof LegalDocumentsSchema>;
