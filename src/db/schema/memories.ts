import { sql } from 'drizzle-orm';
import { check, date, foreignKey, index, pgTable, smallint, uuid, varchar } from 'drizzle-orm/pg-core';
import { createdAt, id, oneOf, updatedAt } from './columns.js';
import { calls } from './calls.js';
import { users } from './users.js';

export const MEMORY_LAYERS = ['daily', 'pattern', 'change'] as const;

/** 일일 기록·반복 패턴·목표 변경 이력 */
export const memories = pgTable(
  'memories',
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    layer: varchar({ length: 16, enum: MEMORY_LAYERS }).notNull(),
    text: varchar({ length: 80 }).notNull(),
    createdOn: date().notNull(),
    updatedOn: date().notNull(),
    sourceCallId: uuid(),
    mentionCount: smallint().notNull().default(1),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    foreignKey({
      name: 'fk_memories_source_call',
      columns: [t.sourceCallId, t.userId],
      foreignColumns: [calls.id, calls.userId],
    }),
    index('idx_memories_user_layer_updated').on(t.userId, t.layer, t.updatedOn.desc().nullsFirst()),
    index('idx_memories_source_call').on(t.sourceCallId),
    oneOf('ck_memories_layer', t.layer, MEMORY_LAYERS),
    check('ck_memories_text', sql`char_length(${t.text}) >= 1`),
    check('ck_memories_mention_count', sql`${t.mentionCount} >= 1`),
  ],
);
