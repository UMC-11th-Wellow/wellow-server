import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  index,
  integer,
  pgTable,
  smallint,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { createdAt, id, oneOf, timestamptz, updatedAt } from './columns.js';

export const TONES = ['gentle', 'friendly', 'strict'] as const;
export const PLANS = ['free', 'trial', 'plus'] as const;
export const USER_STATUSES = ['active', 'deleting'] as const;
export const AUTH_PROVIDERS = ['apple', 'kakao', 'google'] as const;
export const PLATFORMS = ['ios', 'android'] as const;
export const PUSH_TOKEN_TYPES = ['apns', 'voip_pushkit'] as const;
export const PUSH_ENVIRONMENTS = ['production', 'sandbox'] as const;

/** 사용자 계정 및 기본 설정 */
export const users = pgTable(
  'users',
  {
    id: id(),
    callName: varchar({ length: 10 }),
    tone: varchar({ length: 16, enum: TONES }).notNull().default('friendly'),
    pendingTone: varchar({ length: 16, enum: TONES }),
    pendingToneEffectiveDate: date(),
    timezone: varchar({ length: 64 }).notNull().default('Asia/Seoul'),
    callMinute: smallint().notNull().default(1320),
    weeklyGoalDays: smallint().notNull().default(4),
    signupServiceDate: date().notNull(),
    onboardingCompletedAt: timestamptz(),
    toneCheckPromptedAt: timestamptz(),
    plan: varchar({ length: 16, enum: PLANS }).notNull().default('free'),
    trialStartedServiceDate: date(),
    trialEndsServiceDate: date(),
    trialEndNoticeShownAt: timestamptz(),
    consecutiveUnsubmittedDays: smallint().notNull().default(0),
    comebackSentInStreak: boolean().notNull().default(false),
    lastReflectedServiceDate: date(),
    totalReflectedDays: integer().notNull().default(0),
    restartDecidedOn: date(),
    callTimeSuggestedOn: date(),
    status: varchar({ length: 16, enum: USER_STATUSES }).notNull().default('active'),
    deletionRequestedAt: timestamptz(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('idx_users_active_call_minute')
      .on(t.callMinute)
      .where(sql`${t.status} = 'active'`),
    index('idx_users_trial_ends')
      .on(t.trialEndsServiceDate)
      .where(sql`${t.plan} = 'trial'`),
    oneOf('ck_users_tone', t.tone, TONES),
    oneOf('ck_users_pending_tone_value', t.pendingTone, TONES),
    check('ck_users_call_minute', sql`${t.callMinute} BETWEEN 360 AND 1440 AND ${t.callMinute} % 10 = 0`),
    check('ck_users_weekly_goal_days', sql`${t.weeklyGoalDays} IN (3, 4, 5)`),
    oneOf('ck_users_plan', t.plan, PLANS),
    check('ck_users_consecutive_unsubmitted_days', sql`${t.consecutiveUnsubmittedDays} >= 0`),
    check('ck_users_total_reflected_days', sql`${t.totalReflectedDays} >= 0`),
    oneOf('ck_users_status', t.status, USER_STATUSES),
    check('ck_users_pending_tone', sql`(${t.pendingTone} IS NULL) = (${t.pendingToneEffectiveDate} IS NULL)`),
    check('ck_users_trial', sql`(${t.trialStartedServiceDate} IS NULL) = (${t.trialEndsServiceDate} IS NULL)`),
    check('ck_users_deleting', sql`(${t.status} = 'deleting') = (${t.deletionRequestedAt} IS NOT NULL)`),
  ],
);

/** 소셜 로그인 연동 계정 */
export const userIdentities = pgTable(
  'user_identities',
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    provider: varchar({ length: 16, enum: AUTH_PROVIDERS }).notNull(),
    providerUserId: varchar({ length: 255 }).notNull(),
    emailHash: varchar({ length: 64 }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('uq_user_identities_provider_sub').on(t.provider, t.providerUserId),
    index('idx_user_identities_user_id').on(t.userId),
    oneOf('ck_user_identities_provider', t.provider, AUTH_PROVIDERS),
  ],
);

/** 로그인 세션 */
export const userSessions = pgTable(
  'user_sessions',
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: varchar({ length: 64 }).notNull().unique('uq_user_sessions_token_hash'),
    deviceId: varchar({ length: 128 }),
    expiresAt: timestamptz().notNull(),
    lastUsedAt: timestamptz().notNull().defaultNow(),
    createdAt: createdAt(),
  },
  (t) => [index('idx_user_sessions_user').on(t.userId), index('idx_user_sessions_expires').on(t.expiresAt)],
);

/** 푸시·VoIP 토큰 저장 */
export const deviceTokens = pgTable(
  'device_tokens',
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    deviceId: varchar({ length: 128 }).notNull(),
    platform: varchar({ length: 16, enum: PLATFORMS }).notNull().default('ios'),
    tokenType: varchar({ length: 16, enum: PUSH_TOKEN_TYPES }).notNull(),
    token: varchar({ length: 512 }).notNull(),
    environment: varchar({ length: 16, enum: PUSH_ENVIRONMENTS }).notNull().default('production'),
    isActive: boolean().notNull().default(true),
    lastSeenAt: timestamptz().notNull().defaultNow(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    // 한 휴대폰에서 계정을 바꿔도 이전 계정의 알림이 가지 않게, 켜진 토큰은 한 계정에만 둡니다.
    uniqueIndex('uq_device_tokens_active_token')
      .on(t.tokenType, t.token)
      .where(sql`${t.isActive} = true`),
    uniqueIndex('uq_device_tokens_user_device_type').on(t.userId, t.deviceId, t.tokenType),
    index('idx_device_tokens_user_active')
      .on(t.userId, t.tokenType)
      .where(sql`${t.isActive} = true`),
    oneOf('ck_device_tokens_platform', t.platform, PLATFORMS),
    oneOf('ck_device_tokens_token_type', t.tokenType, PUSH_TOKEN_TYPES),
    oneOf('ck_device_tokens_environment', t.environment, PUSH_ENVIRONMENTS),
  ],
);
