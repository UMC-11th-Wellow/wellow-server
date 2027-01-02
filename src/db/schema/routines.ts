import { sql } from 'drizzle-orm';
import {
  boolean,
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
import { createdAt, id, oneOf, quoted, timestamptz, updatedAt } from './columns.js';
import { users } from './users.js';

export const ROUTINE_CATEGORIES = ['body', 'mind', 'sleep', 'relationship', 'hobby', 'space', 'uncategorized'] as const;
export const ROUTINE_UNITS = ['time', 'count', 'check', 'amount', 'start'] as const;
export const TIME_SLOTS = ['morning', 'afternoon', 'evening', 'night', 'any'] as const;
export const ROUTINE_STATUSES = ['active', 'paused', 'deleted'] as const;
export const REFLECTION_TYPES = ['none', 'call', 'text'] as const;
export const WELLY_POSES = [
  'welly_01_front',
  'welly_02_greet',
  'welly_03_cheer',
  'welly_04_meditate',
  'welly_05_sleep',
  'welly_06_tilt',
  'welly_07_listen',
  'welly_08_read',
  'welly_09_stretch',
] as const;
export const CHECKIN_STATUSES = [
  'done',
  'partial',
  'missed',
  'planned',
  'unsubmitted',
  'unconfirmed',
  'paused',
] as const;
export const EFFORTS = ['easy', 'ok', 'hard'] as const;
export const MISS_REASONS = [
  'no_time',
  'tired',
  'forgot',
  'unmotivated',
  'schedule_changed',
  'too_high',
  'unknown',
  'custom',
] as const;
export const CHECKIN_SOURCES = ['app', 'call', 'text', 'backfill'] as const;
export const ROUTINE_EVENT_KINDS = [
  'created',
  'target_changed',
  'days_changed',
  'category_changed',
  'paused',
  'resumed',
] as const;

/** 온보딩과 루틴 만들기에서 고르는 추천 루틴 */
export const routineCatalog = pgTable(
  'routine_catalog',
  {
    id: id(),
    catalogCode: varchar({ length: 64 }).notNull().unique(),
    category: varchar({ length: 16, enum: ROUTINE_CATEGORIES }).notNull(),
    shortName: varchar({ length: 32 }).notNull(),
    fullName: varchar({ length: 32 }).notNull(),
    unit: varchar({ length: 16, enum: ROUTINE_UNITS }).notNull(),
    unitLabel: varchar({ length: 16 }),
    defaultTarget: integer().notNull(),
    minTarget: integer().notNull(),
    suggestedTimeSlot: varchar({ length: 16, enum: TIME_SLOTS }).notNull(),
    isMedicationLike: boolean().notNull().default(false),
  },
  (t) => [
    oneOf('ck_routine_catalog_category', t.category, ROUTINE_CATEGORIES),
    oneOf('ck_routine_catalog_unit', t.unit, ROUTINE_UNITS),
    oneOf('ck_routine_catalog_time_slot', t.suggestedTimeSlot, TIME_SLOTS),
    check('ck_routine_catalog_targets', sql`${t.minTarget} >= 1 AND ${t.defaultTarget} >= ${t.minTarget}`),
    check('ck_routine_catalog_unit_label', sql`(${t.unit} = 'check') = (${t.unitLabel} IS NULL)`),
    check('ck_routine_catalog_check_target', sql`${t.unit} <> 'check' OR ${t.defaultTarget} = 1`),
  ],
);

/** 사용자 루틴 */
export const routines = pgTable(
  'routines',
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    catalogCode: varchar({ length: 64 }).references(() => routineCatalog.catalogCode),
    name: varchar({ length: 32 }).notNull(),
    category: varchar({ length: 16, enum: ROUTINE_CATEGORIES }).notNull().default('uncategorized'),
    unit: varchar({ length: 16, enum: ROUTINE_UNITS }).notNull(),
    unitLabel: varchar({ length: 16 }),
    originalTarget: integer().notNull(),
    currentTarget: integer().notNull(),
    pendingTarget: integer(),
    pendingEffectiveDate: date(),
    atFloorSince: date(),
    daysOfWeek: smallint().notNull().default(127),
    pendingDaysOfWeek: smallint(),
    timeSlot: varchar({ length: 16, enum: TIME_SLOTS }).notNull(),
    cue: varchar({ length: 32 }),
    isMedicationLike: boolean().notNull().default(false),
    status: varchar({ length: 16, enum: ROUTINE_STATUSES }).notNull().default('active'),
    pausedUntilServiceDate: date(),
    createdServiceDate: date().notNull(),
    deletedAt: timestamptz(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    // 루틴에 딸린 기록이 (routine_id, user_id)로 연결해, 다른 사용자의 루틴을 가리키지 못하게 합니다.
    unique('uq_routines_id_user').on(t.id, t.userId),
    index('idx_routines_user_status').on(t.userId, t.status, t.createdAt),
    oneOf('ck_routines_category', t.category, ROUTINE_CATEGORIES),
    oneOf('ck_routines_unit', t.unit, ROUTINE_UNITS),
    check('ck_routines_original_target', sql`${t.originalTarget} >= 1`),
    check('ck_routines_current_target', sql`${t.currentTarget} >= 1`),
    check('ck_routines_pending_target', sql`${t.pendingTarget} >= 1`),
    check('ck_routines_days_of_week', sql`${t.daysOfWeek} >= 1 AND ${t.daysOfWeek} <= 127`),
    check('ck_routines_pending_days_of_week', sql`${t.pendingDaysOfWeek} >= 1 AND ${t.pendingDaysOfWeek} <= 127`),
    oneOf('ck_routines_time_slot', t.timeSlot, TIME_SLOTS),
    oneOf('ck_routines_status', t.status, ROUTINE_STATUSES),
    check('ck_routines_unit_label', sql`(${t.unit} = 'check') = (${t.unitLabel} IS NULL)`),
    check(
      'ck_routines_check_target',
      sql`${t.unit} <> 'check' OR (${t.originalTarget} = 1 AND ${t.currentTarget} = 1 AND ${t.pendingTarget} IS NULL)`,
    ),
    check(
      'ck_routines_target_floor',
      sql`${t.unit} <> 'time' OR ${t.catalogCode} IS NOT NULL OR (${t.originalTarget} >= 2 AND ${t.currentTarget} >= 2 AND (${t.pendingTarget} IS NULL OR ${t.pendingTarget} >= 2))`,
    ),
    check(
      'ck_routines_pending',
      sql`(${t.pendingEffectiveDate} IS NULL) = (${t.pendingTarget} IS NULL AND ${t.pendingDaysOfWeek} IS NULL)`,
    ),
    check('ck_routines_paused', sql`(${t.status} = 'paused') = (${t.pausedUntilServiceDate} IS NOT NULL)`),
    check('ck_routines_deleted', sql`(${t.status} = 'deleted') = (${t.deletedAt} IS NOT NULL)`),
  ],
);

/** 기준일별 제출·회고·오늘의 웰리 */
export const dailySubmissions = pgTable(
  'daily_submissions',
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    serviceDate: date().notNull(),
    submittedAt: timestamptz(),
    reflectionType: varchar({ length: 16, enum: REFLECTION_TYPES }).notNull().default('none'),
    reflectedAt: timestamptz(),
    conditionScore: smallint(),
    conditionWord: varchar({ length: 32 }),
    /** AI가 만든 한 줄. 60자를 넘거나 민감정보가 있으면 정해 둔 문장을 씁니다. */
    wellyLine: varchar({ length: 60 }),
    wellyPoseCode: varchar({ length: 24, enum: WELLY_POSES }),
    /** AI가 뽑은 키워드. 8자를 넘거나 민감정보가 있으면 비워 둡니다. */
    sceneKeyword: varchar({ length: 8 }),
    calendarBusyTomorrow: boolean(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('uq_daily_submissions_user_date').on(t.userId, t.serviceDate),
    oneOf('ck_daily_submissions_reflection_type', t.reflectionType, REFLECTION_TYPES),
    check('ck_daily_submissions_condition_score', sql`${t.conditionScore} BETWEEN 1 AND 5`),
    oneOf('ck_daily_submissions_welly_pose_code', t.wellyPoseCode, WELLY_POSES),
    check('ck_daily_submissions_reflected', sql`(${t.reflectionType} = 'none') = (${t.reflectedAt} IS NULL)`),
  ],
);

/** 기준일×루틴별 이행 결과 */
export const routineCheckins = pgTable(
  'routine_checkins',
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    routineId: uuid().notNull(),
    serviceDate: date().notNull(),
    status: varchar({ length: 16, enum: CHECKIN_STATUSES }).notNull(),
    targetSnapshot: integer().notNull(),
    effort: varchar({ length: 8, enum: EFFORTS }),
    reasons: varchar({ length: 32, enum: MISS_REASONS }).array(),
    reasonText: varchar({ length: 30 }),
    source: varchar({ length: 16, enum: CHECKIN_SOURCES }).notNull().default('app'),
    isExtra: boolean().notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    foreignKey({
      name: 'fk_routine_checkins_routine',
      columns: [t.routineId, t.userId],
      foreignColumns: [routines.id, routines.userId],
    }),
    uniqueIndex('uq_routine_checkins_user_routine_date').on(t.userId, t.routineId, t.serviceDate),
    index('idx_routine_checkins_routine_date').on(t.routineId, t.serviceDate.desc().nullsFirst()),
    index('idx_routine_checkins_user_date').on(t.userId, t.serviceDate.desc().nullsFirst()),
    index('idx_routine_checkins_planned_date')
      .on(t.serviceDate)
      .where(sql`${t.status} = 'planned'`),
    oneOf('ck_routine_checkins_status', t.status, CHECKIN_STATUSES),
    check('ck_routine_checkins_target_snapshot', sql`${t.targetSnapshot} >= 1`),
    oneOf('ck_routine_checkins_effort', t.effort, EFFORTS),
    // 들어 있는 이유의 종류 수와 배열 길이가 같아야 하므로, 목록에 없는 이유와 같은 이유 두 번을 함께 막습니다.
    check(
      'ck_routine_checkins_reasons',
      sql`cardinality(${t.reasons}) >= 1 and cardinality(${t.reasons}) = ${sql.join(
        MISS_REASONS.map((reason) => sql`(${t.reasons} @> array[${quoted([reason])}]::varchar[])::int`),
        sql` + `,
      )}`,
    ),
    oneOf('ck_routine_checkins_source', t.source, CHECKIN_SOURCES),
    check('ck_checkins_effort', sql`${t.effort} IS NULL OR ${t.status} = 'done'`),
    check(
      'ck_checkins_reasons',
      sql`(${t.reasons} IS NULL AND ${t.reasonText} IS NULL) OR ${t.status} IN ('partial','missed')`,
    ),
  ],
);

/**
 * 루틴 변경 이력. 지난 날의 목표량, 반복 요일, 영역은 지금 값이 아니라 이 이력으로 되짚습니다.
 * `fromValue`와 `toValue`는 `created`·`target_changed`에서는 목표량, `days_changed`에서는 요일 비트마스크입니다.
 * 영역은 `category_changed`의 `fromCategory`와 `toCategory`에 적습니다. 기록이 없는 예정일도 영역별로 세므로 체크인이 아니라 여기에 둡니다.
 */
export const routineEvents = pgTable(
  'routine_events',
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    routineId: uuid().notNull(),
    kind: varchar({ length: 16, enum: ROUTINE_EVENT_KINDS }).notNull(),
    fromValue: integer(),
    toValue: integer(),
    fromCategory: varchar({ length: 16, enum: ROUTINE_CATEGORIES }),
    toCategory: varchar({ length: 16, enum: ROUTINE_CATEGORIES }),
    serviceDate: date().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({
      name: 'fk_routine_events_routine',
      columns: [t.routineId, t.userId],
      foreignColumns: [routines.id, routines.userId],
    }).onDelete('cascade'),
    index('idx_routine_events_user_routine_date').on(t.userId, t.routineId, t.serviceDate),
    index('idx_routine_events_routine').on(t.routineId),
    oneOf('ck_routine_events_kind', t.kind, ROUTINE_EVENT_KINDS),
    oneOf('ck_routine_events_from_category', t.fromCategory, ROUTINE_CATEGORIES),
    oneOf('ck_routine_events_to_category', t.toCategory, ROUTINE_CATEGORIES),
    // 값이 빠지면 지난 날을 되짚을 수 없습니다. CHECK는 결과가 NULL이면 통과시키므로 coalesce로 막습니다.
    check(
      'ck_routine_events_value',
      sql`case ${t.kind}
        when 'created' then ${t.fromValue} is null and coalesce(${t.toValue} >= 1, false)
        when 'target_changed' then coalesce(${t.fromValue} >= 1 and ${t.toValue} >= 1 and ${t.fromValue} <> ${t.toValue}, false)
        when 'days_changed' then coalesce(${t.fromValue} between 1 and 127 and ${t.toValue} between 1 and 127 and ${t.fromValue} <> ${t.toValue}, false)
        else ${t.fromValue} is null and ${t.toValue} is null end`,
    ),
    check(
      'ck_routine_events_category',
      sql`case when ${t.kind} = 'category_changed' then coalesce(${t.fromCategory} <> ${t.toCategory}, false)
        else ${t.fromCategory} is null and ${t.toCategory} is null end`,
    ),
  ],
);
