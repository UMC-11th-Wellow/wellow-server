import { sql } from 'drizzle-orm';
import { check, date, index, pgTable, smallint, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';
import { createdAt, id, oneOf } from './columns.js';
import { routines } from './routines.js';
import { users } from './users.js';

export const SOUVENIR_TRIGGERS = ['first_7_days', 'raised_target', 'returned_after_7d', 'resumed_routine'] as const;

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
    placedSlot: smallint(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('uq_souvenirs_user_day').on(t.userId, t.awardedServiceDate),
    uniqueIndex('uq_souvenirs_user_slot')
      .on(t.userId, t.placedSlot)
      .where(sql`${t.placedSlot} IS NOT NULL`),
    index('idx_souvenirs_cooldown').on(t.userId, t.triggerKind, t.routineId, t.awardedServiceDate.desc().nullsFirst()),
    index('idx_souvenirs_routine').on(t.routineId),
    oneOf('ck_souvenirs_trigger_kind', t.triggerKind, SOUVENIR_TRIGGERS),
    check('ck_souvenirs_placed_slot', sql`${t.placedSlot} BETWEEN 1 AND 6`),
  ],
);
