import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  foreignKey,
  index,
  pgTable,
  primaryKey,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { createdAt, id, oneOf, timestamptz, updatedAt } from './columns.js';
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

/** 항목별 현재 동의 상태 */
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
    grantedAt: timestamptz(),
    revokedAt: timestamptz(),
    updatedAt: updatedAt(),
  },
  (t) => [
    foreignKey({
      name: 'fk_user_consents_document',
      columns: [t.consentType, t.documentVersion],
      foreignColumns: [consentDocuments.consentType, consentDocuments.version],
    }),
    uniqueIndex('uq_user_consents_user_type').on(t.userId, t.consentType),
    oneOf('ck_user_consents_consent_type', t.consentType, CONSENT_TYPES),
    check('ck_user_consents_granted_at', sql`NOT ${t.granted} OR ${t.grantedAt} IS NOT NULL`),
  ],
);

/** 동의·철회 이력(추가만 함) */
export const userConsentHistories = pgTable(
  'user_consent_histories',
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    consentType: varchar({ length: 32, enum: CONSENT_TYPES }).notNull(),
    documentVersion: varchar({ length: 32 }).notNull(),
    granted: boolean().notNull(),
    actedAt: timestamptz().notNull().defaultNow(),
    ipHash: varchar({ length: 64 }),
    userAgent: varchar({ length: 255 }),
  },
  (t) => [
    foreignKey({
      name: 'fk_consent_histories_document',
      columns: [t.consentType, t.documentVersion],
      foreignColumns: [consentDocuments.consentType, consentDocuments.version],
    }),
    index('idx_consent_histories_user_acted').on(t.userId, t.actedAt.desc().nullsFirst()),
  ],
);
