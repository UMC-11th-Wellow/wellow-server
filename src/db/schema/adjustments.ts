import { sql } from 'drizzle-orm';
import {
  check,
  date,
  foreignKey,
  index,
  integer,
  pgTable,
  smallint,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { createdAt, id, oneOf, timestamptz, updatedAt } from './columns.js';
import { calls } from './calls.js';
import { MISS_REASONS, routines } from './routines.js';
import { users } from './users.js';

export const PROPOSAL_TYPES = ['down', 'up', 'cue', 'rest', 'method'] as const;
export const PROPOSAL_PATHS = [
  'immediate',
  'cumulative',
  'repeated_reason',
  'direct_too_high',
  'floor_method',
  'calendar_tomorrow',
  'raise',
] as const;
export const DURATION_KINDS = ['tomorrow_only', 'this_week', 'custom_date', 'permanent'] as const;
export const PROPOSAL_STATUSES = ['pending', 'accepted', 'modified', 'rejected', 'expired'] as const;
export const ADJUSTMENT_TYPES = [
  'immediate',
  'cumulative',
  'repeated_reason',
  'direct_too_high',
  'calendar_tomorrow',
  'manual',
  'raise',
] as const;
export const ADJUSTMENT_STATUSES = ['scheduled', 'active', 'completed', 'reverted', 'extended'] as const;

/** 조정 제안 및 수락·수정·거절 이력 */
export const adjustmentProposals = pgTable(
  'adjustment_proposals',
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    routineId: uuid().notNull(),
    sourceCallId: uuid(),
    serviceDate: date().notNull(),
    proposalType: varchar({ length: 16, enum: PROPOSAL_TYPES }).notNull(),
    path: varchar({ length: 24, enum: PROPOSAL_PATHS }).notNull(),
    fromTarget: integer(),
    toTarget: integer(),
    defaultDurationKind: varchar({ length: 16, enum: DURATION_KINDS }).notNull().default('this_week'),
    suggestedUntilDate: date(),
    evidenceWindowDays: smallint(),
    evidenceCount: smallint(),
    evidenceReason: varchar({ length: 32, enum: MISS_REASONS }),
    status: varchar({ length: 16, enum: PROPOSAL_STATUSES }).notNull().default('pending'),
    decidedServiceDate: date(),
    expiresAt: timestamptz().notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    foreignKey({
      name: 'fk_adjustment_proposals_routine',
      columns: [t.routineId, t.userId],
      foreignColumns: [routines.id, routines.userId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'fk_adjustment_proposals_source_call',
      columns: [t.sourceCallId, t.userId],
      foreignColumns: [calls.id, calls.userId],
    }),
    // 조정이 (proposal_id, user_id)로 연결해, 다른 사용자의 제안을 가리키지 못하게 합니다.
    unique('uq_adjustment_proposals_id_user').on(t.id, t.userId),
    index('idx_proposals_user_status').on(t.userId, t.status, t.expiresAt),
    index('idx_proposals_cooldown')
      .on(t.userId, t.routineId, t.proposalType, t.decidedServiceDate.desc().nullsFirst())
      .where(sql`${t.status} = 'rejected'`),
    index('idx_proposals_routine').on(t.routineId),
    index('idx_proposals_source_call').on(t.sourceCallId),
    oneOf('ck_adjustment_proposals_proposal_type', t.proposalType, PROPOSAL_TYPES),
    oneOf('ck_adjustment_proposals_path', t.path, PROPOSAL_PATHS),
    oneOf('ck_adjustment_proposals_default_duration_kind', t.defaultDurationKind, DURATION_KINDS),
    oneOf('ck_adjustment_proposals_status', t.status, PROPOSAL_STATUSES),
    // 목표량은 줄이기와 늘리기 제안에만 있습니다. CHECK는 결과가 NULL이면 통과시키므로 coalesce로 막습니다.
    check(
      'ck_adjustment_proposals_targets',
      sql`case ${t.proposalType}
        when 'down' then coalesce(${t.toTarget} >= 1 and ${t.toTarget} < ${t.fromTarget}, false)
        when 'up' then coalesce(${t.fromTarget} >= 1 and ${t.toTarget} > ${t.fromTarget}, false)
        else ${t.fromTarget} is null and ${t.toTarget} is null end`,
    ),
    check('ck_adjustment_proposals_evidence_window_days', sql`${t.evidenceWindowDays} >= 1`),
    check('ck_adjustment_proposals_evidence_count', sql`${t.evidenceCount} >= 1`),
    oneOf('ck_adjustment_proposals_evidence_reason', t.evidenceReason, MISS_REASONS),
    check(
      'ck_adjustment_proposals_evidence',
      sql`(${t.evidenceWindowDays} IS NULL) = (${t.evidenceCount} IS NULL) AND (${t.path} = 'repeated_reason') = (${t.evidenceReason} IS NOT NULL)`,
    ),
  ],
);

/** 승인되어 적용 중·완료된 루틴 조정 기록 */
export const routineAdjustments = pgTable(
  'routine_adjustments',
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    routineId: uuid().notNull(),
    proposalId: uuid(),
    adjustmentType: varchar({ length: 24, enum: ADJUSTMENT_TYPES }).notNull(),
    durationKind: varchar({ length: 16, enum: DURATION_KINDS }).notNull(),
    fromTarget: integer().notNull(),
    toTarget: integer().notNull(),
    reasonSummary: varchar({ length: 120 }),
    promiseText: varchar({ length: 80 }).notNull(),
    startsOn: date().notNull(),
    endsOn: date(),
    status: varchar({ length: 16, enum: ADJUSTMENT_STATUSES }).notNull().default('scheduled'),
    endNoticeShownOn: date(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    foreignKey({
      name: 'fk_routine_adjustments_routine',
      columns: [t.routineId, t.userId],
      foreignColumns: [routines.id, routines.userId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'fk_routine_adjustments_proposal',
      columns: [t.proposalId, t.userId],
      foreignColumns: [adjustmentProposals.id, adjustmentProposals.userId],
    }),
    uniqueIndex('uq_routine_adjustments_proposal')
      .on(t.proposalId)
      .where(sql`${t.proposalId} IS NOT NULL`),
    index('idx_routine_adjustments_active').on(t.userId, t.status, t.startsOn, t.endsOn),
    index('idx_routine_adjustments_schedule').on(t.status, t.startsOn, t.endsOn),
    index('idx_routine_adjustments_routine').on(t.routineId),
    oneOf('ck_routine_adjustments_adjustment_type', t.adjustmentType, ADJUSTMENT_TYPES),
    oneOf('ck_routine_adjustments_duration_kind', t.durationKind, DURATION_KINDS),
    check('ck_routine_adjustments_from_target', sql`${t.fromTarget} >= 1`),
    check('ck_routine_adjustments_to_target', sql`${t.toTarget} >= 1`),
    oneOf('ck_routine_adjustments_status', t.status, ADJUSTMENT_STATUSES),
    check(
      'ck_routine_adjustments_ends_on',
      sql`(${t.durationKind} = 'permanent') = (${t.endsOn} IS NULL) AND (${t.endsOn} IS NULL OR ${t.endsOn} >= ${t.startsOn})`,
    ),
  ],
);
