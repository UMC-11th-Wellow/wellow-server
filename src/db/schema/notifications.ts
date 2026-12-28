import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  index,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { id, oneOf, timestamptz, updatedAt } from './columns.js';
import { users } from './users.js';

export const NOTIFICATION_KINDS = [
  'call',
  'reminder',
  'snooze',
  'comeback',
  'morning_briefing',
  'monthly_album',
  'trial_ending',
  'system',
] as const;

/** 사용자 알림 설정 */
export const notificationSettings = pgTable('notification_settings', {
  userId: uuid()
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  allEnabled: boolean().notNull().default(true),
  morningBriefingEnabled: boolean().notNull().default(true),
  eveningCallEnabled: boolean().notNull().default(true),
  monthlyAlbumEnabled: boolean().notNull().default(true),
  newsEnabled: boolean().notNull().default(false),
  updatedAt: updatedAt(),
});

/** 기준일별 알림 발송·미루기 상태 */
export const notificationDayStates = pgTable(
  'notification_day_states',
  {
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    serviceDate: date().notNull(),
    snoozeChosenAtMin: smallint(),
    callSentAt: timestamptz(),
    reminderSentAt: timestamptz(),
    snoozeSentAt: timestamptz(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.serviceDate] }),
    check('ck_notification_day_states_snooze_chosen_at_min', sql`${t.snoozeChosenAtMin} BETWEEN 0 AND 1439`),
  ],
);

/** 알림함 이력 및 아침 브리핑 콘텐츠 */
export const notifications = pgTable(
  'notifications',
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    serviceDate: date().notNull(),
    kind: varchar({ length: 24, enum: NOTIFICATION_KINDS }).notNull(),
    title: varchar({ length: 120 }).notNull(),
    body: varchar({ length: 255 }).notNull(),
    payloadJson: jsonb(),
    readAt: timestamptz(),
    sentAt: timestamptz().notNull().defaultNow(),
    expiresAt: timestamptz(),
  },
  (t) => [
    uniqueIndex('uq_notifications_trial_ending')
      .on(t.userId)
      .where(sql`${t.kind} = 'trial_ending'`),
    uniqueIndex('uq_notifications_morning')
      .on(t.userId, t.serviceDate)
      .where(sql`${t.kind} = 'morning_briefing'`),
    uniqueIndex('uq_notifications_monthly_album')
      .on(t.userId, t.serviceDate)
      .where(sql`${t.kind} = 'monthly_album'`),
    index('idx_notifications_user_sent').on(t.userId, t.sentAt.desc().nullsFirst()),
    index('idx_notifications_user_unread')
      .on(t.userId)
      .where(sql`${t.readAt} IS NULL`),
    index('idx_notifications_sent').on(t.sentAt),
    oneOf('ck_notifications_kind', t.kind, NOTIFICATION_KINDS),
  ],
);
