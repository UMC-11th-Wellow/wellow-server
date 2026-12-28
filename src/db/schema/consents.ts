import { boolean, date, foreignKey, index, pgTable, primaryKey, uuid, varchar } from 'drizzle-orm/pg-core';
import { createdAt, id, oneOf, timestamptz } from './columns.js';
import { users } from './users.js';

export const CONSENT_TYPES = [
  'terms',
  'privacy',
  'age_19_plus',
  'voice_processing',
  'memory_storage',
  'calendar_read',
  'marketing_push',
] as const;

/** 약관·동의 문서 버전 */
export const consentDocuments = pgTable(
  'consent_documents',
  {
    consentType: varchar({ length: 32, enum: CONSENT_TYPES }).notNull(),
    version: varchar({ length: 32 }).notNull(),
    title: varchar({ length: 60 }).notNull(),
    url: varchar({ length: 500 }),
    required: boolean().notNull(),
    effectiveFrom: date().notNull(),
    retiredAt: timestamptz(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.consentType, t.version] }),
    oneOf('ck_consent_documents_consent_type', t.consentType, CONSENT_TYPES),
  ],
);

/** 동의와 철회 기록. 추가만 하고 고치지 않습니다. 지금 상태는 항목마다 가장 최근 줄입니다. */
export const userConsents = pgTable(
  'user_consents',
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    consentType: varchar({ length: 32, enum: CONSENT_TYPES }).notNull(),
    documentVersion: varchar({ length: 32 }).notNull(),
    granted: boolean().notNull(),
    actedAt: timestamptz().notNull().defaultNow(),
    userAgent: varchar({ length: 255 }),
  },
  (t) => [
    foreignKey({
      name: 'fk_user_consents_document',
      columns: [t.consentType, t.documentVersion],
      foreignColumns: [consentDocuments.consentType, consentDocuments.version],
    }),
    // 처리 시각까지 같으면 id가 큰 줄을 고릅니다. 나중에 만든 줄의 id가 크다는 보장은 같은 DB 연결 안에서만 있으므로,
    // 동의를 저장할 때는 같은 사용자의 요청을 한 번에 하나씩 처리하고 처리 시각이 이전 줄보다 늦게 해야 합니다.
    index('idx_user_consents_latest').on(
      t.userId,
      t.consentType,
      t.actedAt.desc().nullsFirst(),
      t.id.desc().nullsFirst(),
    ),
  ],
);
