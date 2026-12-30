import { boolean, date, foreignKey, pgTable, primaryKey, text, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';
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
export type ConsentType = (typeof CONSENT_TYPES)[number];
/** 이 동의를 모두 마쳐야 서비스를 쓸 수 있습니다. 철회는 탈퇴로만 합니다. */
export const REQUIRED_CONSENT_TYPES = ['terms', 'privacy', 'age_19_plus'] as const satisfies ConsentType[];

/** 약관·동의 문서 버전 */
export const consentDocuments = pgTable(
  'consent_documents',
  {
    consentType: varchar({ length: 32, enum: CONSENT_TYPES }).notNull(),
    version: varchar({ length: 32 }).notNull(),
    title: varchar({ length: 60 }).notNull(),
    /** 앱에서 보여 줄 전문. 어떤 글에 동의했는지 남도록 버전마다 저장하고, 넣은 뒤에는 고치지 않습니다. */
    content: text(),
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
    // 같은 항목을 같은 시각에 두 번 저장할 수 없으므로, 처리 시각만으로 지금 상태가 하나로 정해집니다.
    // 저장할 때는 사용자 행을 잠근 뒤 처리 시각을 정합니다. 기본값 now()는 트랜잭션 시작 시각이라, 잠금을 기다린 요청의 순서가 뒤집힐 수 있습니다.
    uniqueIndex('uq_user_consents_latest').on(t.userId, t.consentType, t.actedAt.desc().nullsFirst()),
  ],
);
