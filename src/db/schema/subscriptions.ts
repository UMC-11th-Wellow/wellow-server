import { sql } from 'drizzle-orm';
import {
  boolean,
  char,
  check,
  date,
  foreignKey,
  index,
  jsonb,
  numeric,
  pgTable,
  smallint,
  unique,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { createdAt, id, oneOf, timestamptz, updatedAt } from './columns.js';
import { users } from './users.js';

export const STORES = ['apple'] as const;
export const SUBSCRIPTION_STATUSES = [
  'active',
  'canceled_pending_expiry',
  'expired',
  'billing_retry',
  'grace_period',
  'revoked',
] as const;
export const STORE_ENVIRONMENTS = ['Production', 'Sandbox'] as const;
export const TRANSACTION_KINDS = ['purchase', 'renewal'] as const;

/** StoreKit 2 / App Store 구독 권한 원천 */
export const subscriptions = pgTable(
  'subscriptions',
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    store: varchar({ length: 16, enum: STORES }).notNull().default('apple'),
    originalTransactionId: varchar({ length: 128 }).notNull().unique('uq_subscriptions_original_transaction_id'),
    lastEventSignedAt: timestamptz(),
    productId: varchar({ length: 128 }).notNull(),
    pendingProductId: varchar({ length: 128 }),
    status: varchar({ length: 24, enum: SUBSCRIPTION_STATUSES }).notNull(),
    autoRenewEnabled: boolean().notNull().default(true),
    currentPeriodEndAt: timestamptz().notNull(),
    billingFailedAt: timestamptz(),
    gracePeriodEndsAt: timestamptz(),
    refundedAt: timestamptz(),
    endNoticeShownAt: timestamptz(),
    environment: varchar({ length: 16, enum: STORE_ENVIRONMENTS }).notNull().default('Production'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    // 결제 내역이 (subscription_id, user_id)로 연결해, 다른 사용자의 구독을 가리키지 못하게 합니다.
    unique('uq_subscriptions_id_user').on(t.id, t.userId),
    index('idx_subscriptions_user_status').on(t.userId, t.status, t.currentPeriodEndAt.desc().nullsFirst()),
    oneOf('ck_subscriptions_store', t.store, STORES),
    oneOf('ck_subscriptions_status', t.status, SUBSCRIPTION_STATUSES),
    oneOf('ck_subscriptions_environment', t.environment, STORE_ENVIRONMENTS),
    check('ck_subscriptions_grace', sql`${t.status} <> 'grace_period' OR ${t.gracePeriodEndsAt} IS NOT NULL`),
    check('ck_subscriptions_revoked', sql`(${t.status} = 'revoked') = (${t.refundedAt} IS NOT NULL)`),
  ],
);

/** 결제 내역 */
export const subscriptionTransactions = pgTable(
  'subscription_transactions',
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    subscriptionId: uuid().notNull(),
    transactionId: varchar({ length: 128 }).notNull().unique('uq_subscription_transactions_transaction_id'),
    productId: varchar({ length: 128 }).notNull(),
    kind: varchar({ length: 16, enum: TRANSACTION_KINDS }).notNull(),
    amount: numeric({ precision: 12, scale: 2 }).notNull(),
    currency: char({ length: 3 }).notNull(),
    purchasedAt: timestamptz().notNull(),
    refundedAt: timestamptz(),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({
      name: 'fk_subscription_transactions_subscription',
      columns: [t.subscriptionId, t.userId],
      foreignColumns: [subscriptions.id, subscriptions.userId],
    }).onDelete('cascade'),
    index('idx_sub_transactions_user').on(t.userId, t.purchasedAt.desc().nullsFirst()),
    index('idx_sub_transactions_subscription').on(t.subscriptionId, t.purchasedAt.desc().nullsFirst()),
    oneOf('ck_subscription_transactions_kind', t.kind, TRANSACTION_KINDS),
    check('ck_subscription_transactions_amount', sql`${t.amount} >= 0`),
  ],
);

/** App Store 서버 알림 기록. 사용자와 바로 이어져 있지 않아 탈퇴할 때 그 구독의 기록을 따로 지웁니다. */
export const subscriptionEvents = pgTable(
  'subscription_events',
  {
    id: id(),
    notificationUuid: varchar({ length: 128 }).notNull().unique('uq_subscription_events_notification_uuid'),
    originalTransactionId: varchar({ length: 128 }).notNull(),
    notificationType: varchar({ length: 64 }).notNull(),
    subtype: varchar({ length: 64 }),
    signedDate: timestamptz().notNull(),
    payloadJson: jsonb().notNull(),
    processedAt: timestamptz(),
    attemptCount: smallint().notNull().default(0),
    lastError: varchar({ length: 255 }),
    createdAt: createdAt(),
  },
  (t) => [
    index('idx_sub_events_orig_tx').on(t.originalTransactionId, t.signedDate.desc().nullsFirst()),
    index('idx_sub_events_unprocessed')
      .on(t.createdAt)
      .where(sql`${t.processedAt} IS NULL`),
    check('ck_subscription_events_attempt_count', sql`${t.attemptCount} >= 0`),
  ],
);

/** 탈퇴한 사람의 결제 기록(법정 보관) */
export const billingRecordsArchive = pgTable(
  'billing_records_archive',
  {
    id: id(),
    anonymizedUserHash: varchar({ length: 64 }).notNull(),
    store: varchar({ length: 16, enum: STORES }).notNull(),
    originalTransactionId: varchar({ length: 128 }).notNull(),
    transactionId: varchar({ length: 128 }).notNull().unique('uq_billing_records_archive_transaction_id'),
    productId: varchar({ length: 128 }).notNull(),
    amount: numeric({ precision: 12, scale: 2 }).notNull(),
    currency: char({ length: 3 }).notNull(),
    kind: varchar({ length: 16, enum: TRANSACTION_KINDS }).notNull(),
    purchasedAt: timestamptz().notNull(),
    refundedAt: timestamptz(),
    retainUntil: date().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index('idx_billing_archive_retain_until').on(t.retainUntil),
    oneOf('ck_billing_records_archive_store', t.store, STORES),
    check('ck_billing_records_archive_amount', sql`${t.amount} >= 0`),
    oneOf('ck_billing_records_archive_kind', t.kind, TRANSACTION_KINDS),
  ],
);
