import { sql } from 'drizzle-orm';
import { char, check, date, index, jsonb, pgTable, smallint, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';
import { createdAt, id, oneOf, timestamptz } from './columns.js';
import { routines } from './routines.js';
import { users } from './users.js';

export const SOUVENIR_TRIGGERS = ['first_7_days', 'raised_target', 'returned_after_7d', 'resumed_routine'] as const;

/** 주간 리포트 (월~일) */
export const weeklyReports = pgTable(
  'weekly_reports',
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    weekStartDate: date().notNull(),
    weekEndDate: date().notNull(),
    reflectedDays: smallint().notNull().default(0),
    categoryStatsJson: jsonb().notNull().default([]),
    topReasonsJson: jsonb().notNull().default([]),
    adjustmentsJson: jsonb().notNull().default([]),
    wellyComment: varchar({ length: 200 }),
    generatedAt: timestamptz().notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('uq_weekly_reports_user_week').on(t.userId, t.weekStartDate),
    check('ck_weekly_reports_reflected_days', sql`${t.reflectedDays} BETWEEN 0 AND 7`),
  ],
);

/** 기념품 및 홈 꾸미기 */
export const souvenirs = pgTable(
  'souvenirs',
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    itemCode: varchar({ length: 32 }).notNull(),
    triggerKind: varchar({ length: 24, enum: SOUVENIR_TRIGGERS }).notNull(),
    routineId: uuid().references(() => routines.id, { onDelete: 'set null' }),
    wellyMessage: varchar({ length: 120 }).notNull(),
    awardedServiceDate: date().notNull(),
    awardedMonth: char({ length: 7 }).notNull(),
    placedSlot: smallint(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('uq_souvenirs_user_day').on(t.userId, t.awardedServiceDate),
    uniqueIndex('uq_souvenirs_user_slot')
      .on(t.userId, t.placedSlot)
      .where(sql`${t.placedSlot} IS NOT NULL`),
    index('idx_souvenirs_user_month').on(t.userId, t.awardedMonth),
    index('idx_souvenirs_cooldown').on(t.userId, t.triggerKind, t.routineId, t.awardedServiceDate.desc().nullsFirst()),
    index('idx_souvenirs_routine').on(t.routineId),
    oneOf('ck_souvenirs_trigger_kind', t.triggerKind, SOUVENIR_TRIGGERS),
    check('ck_souvenirs_placed_slot', sql`${t.placedSlot} BETWEEN 1 AND 6`),
  ],
);

/** 월간 앨범 */
export const monthlyAlbums = pgTable(
  'monthly_albums',
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    yearMonth: char({ length: 7 }).notNull(),
    reflectedDays: smallint().notNull().default(0),
    entriesJson: jsonb().notNull().default([]),
    notifiedAt: timestamptz(),
    generatedAt: timestamptz().notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('uq_monthly_albums_user_ym').on(t.userId, t.yearMonth),
    check('ck_monthly_albums_reflected_days', sql`${t.reflectedDays} BETWEEN 0 AND 31`),
  ],
);
