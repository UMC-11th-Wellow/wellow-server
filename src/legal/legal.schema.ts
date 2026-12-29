import { z } from 'zod';
import { CONSENT_TYPES } from '../db/schema/consents.js';

export const ConsentTypeSchema = z
  .enum(CONSENT_TYPES)
  .describe(
    '`terms` 서비스 이용약관, `privacy` 개인정보 수집·이용, `age_19_plus` 만 19세 이상, `voice_processing` 음성 처리, `memory_storage` 메모리 저장, `calendar_read` 캘린더 읽기, `marketing_push` 마케팅 정보 수신',
  );

export const LegalDocumentSchema = z.object({
  consentType: ConsentTypeSchema,
  version: z.string().meta({ description: '동의를 저장할 때 그대로 보내는 문서 버전', example: '2026-12-29-draft' }),
  title: z.string().meta({ description: '화면에 보여 줄 이름', example: '서비스 이용약관' }),
  required: z.boolean().describe('동의해야 앱을 쓸 수 있는 항목인지'),
  url: z.url().nullable().meta({ description: '전문 웹페이지. 문서가 없는 항목은 null', example: null }),
  effectiveFrom: z.iso.date().describe('이 버전을 쓰기 시작한 날'),
});
export const LegalDocumentsSchema = z.object({ items: z.array(LegalDocumentSchema).describe('동의 항목 7개') });

export type LegalDocument = z.infer<typeof LegalDocumentSchema>;
export type LegalDocuments = z.infer<typeof LegalDocumentsSchema>;
