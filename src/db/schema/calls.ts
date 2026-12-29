import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  smallint,
  text,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { createdAt, id, oneOf, timestamptz, updatedAt } from './columns.js';
import { PLANS, PLATFORMS, TONES, users } from './users.js';

export const CALL_STATUSES = ['created', 'connected', 'ended', 'failed'] as const;
export const CALL_END_REASONS = [
  'completed',
  'limit',
  'no_response',
  'user_hangup',
  'switch_to_text',
  'error',
] as const;
export const POST_CALL_STATUSES = ['pending', 'processing', 'done', 'failed', 'skipped'] as const;
export const SPEAKERS = ['welly', 'user'] as const;

/** 통화 세션 메타데이터 및 원가 */
export const calls = pgTable(
  'calls',
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    serviceDate: date().notNull(),
    planSnapshot: varchar({ length: 16, enum: PLANS }).notNull(),
    toneEffective: varchar({ length: 16, enum: TONES }).notNull(),
    clientPlatform: varchar({ length: 16, enum: PLATFORMS }),
    clientOsVersion: varchar({ length: 32 }),
    clientDeviceModel: varchar({ length: 64 }),
    clientAppVersion: varchar({ length: 32 }),
    dialogModel: varchar({ length: 64 }),
    transcribeModel: varchar({ length: 64 }),
    ttsModel: varchar({ length: 64 }),
    status: varchar({ length: 24, enum: CALL_STATUSES }).notNull().default('created'),
    endReason: varchar({ length: 24, enum: CALL_END_REASONS }),
    normalCompletion: boolean().notNull().default(false),
    connectedSec: integer().notNull().default(0),
    limitSec: integer().notNull(),
    crisisDetected: boolean().notNull().default(false),
    reconnectCount: smallint().notNull().default(0),
    /** 서버가 만든 대화 순서(루틴 이름, 약속 등). 대화 내용은 넣지 않습니다. */
    agendaJson: jsonb().notNull(),
    /** 민감정보를 뺀 요약. 탈퇴할 때까지 두고, 메모리 저장에 동의하지 않은 사용자의 것은 기준일이 지나면 비웁니다. */
    summary: text(),
    suggestCalendarConnect: boolean().notNull().default(false),
    /**
     * 통화 후 처리(요약, 기억, 조정 제안) 상태.
     * 시작할 때 이 값을 조건으로 `processing`으로 바꾼 작업 하나만 처리하고, 결과 저장과 `done`은 한 트랜잭션으로 묶습니다.
     * 그래야 다시 시도하거나 동시에 돌아도 기억과 제안이 두 번 저장되지 않습니다.
     */
    postCallStatus: varchar({ length: 16, enum: POST_CALL_STATUSES }).notNull().default('pending'),
    /** 마지막으로 `processing`이 된 시각. 오래 지났으면 멈춘 것으로 보고 다시 시도합니다. */
    postCallStartedAt: timestamptz(),
    postCallAttemptCount: smallint().notNull().default(0),
    /** 오류 이름이나 코드만 적습니다. 대화 내용과 AI 응답은 적지 않습니다. */
    postCallLastError: varchar({ length: 255 }),
    usageJson: jsonb(),
    costUsd: numeric({ precision: 10, scale: 6 }).notNull().default('0'),
    /** 걸린 금지 표현 규칙만 적습니다. 걸린 문장과 대화 내용은 넣지 않습니다. */
    violationsJson: jsonb(),
    startedAt: timestamptz(),
    endedAt: timestamptz(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    // 통화에 딸린 기록이 (call_id, user_id)로 연결해, 다른 사용자의 통화를 가리키지 못하게 합니다.
    unique('uq_calls_id_user').on(t.id, t.userId),
    // 서버가 통화 중에 멈춰 남은 `created`·`connected`는 1분마다 도는 `call-cleanup` 작업이 `failed`나 `ended`로 정리합니다.
    // 정리하지 않으면 그 사용자는 새 통화를 만들 수 없으므로, 이 작업은 통화 API와 함께 만듭니다.
    uniqueIndex('uq_calls_user_in_progress')
      .on(t.userId)
      .where(sql`${t.status} IN ('created','connected')`),
    index('idx_calls_user_service_date').on(t.userId, t.serviceDate.desc().nullsFirst()),
    index('idx_calls_user_created').on(t.userId, t.createdAt.desc().nullsFirst()),
    oneOf('ck_calls_plan_snapshot', t.planSnapshot, PLANS),
    oneOf('ck_calls_tone_effective', t.toneEffective, TONES),
    oneOf('ck_calls_client_platform', t.clientPlatform, PLATFORMS),
    oneOf('ck_calls_status', t.status, CALL_STATUSES),
    oneOf('ck_calls_end_reason', t.endReason, CALL_END_REASONS),
    check('ck_calls_connected_sec', sql`${t.connectedSec} >= 0`),
    check('ck_calls_limit_sec', sql`${t.limitSec} > 0`),
    check('ck_calls_reconnect_count', sql`${t.reconnectCount} BETWEEN 0 AND 1`),
    oneOf('ck_calls_post_call_status', t.postCallStatus, POST_CALL_STATUSES),
    check('ck_calls_post_call_attempt_count', sql`${t.postCallAttemptCount} >= 0`),
    check('ck_calls_post_call_started', sql`${t.postCallStatus} <> 'processing' OR ${t.postCallStartedAt} IS NOT NULL`),
  ],
);

/** 통화 대화 글 (90일 TTL) */
export const callTranscripts = pgTable(
  'call_transcripts',
  {
    id: id(),
    callId: uuid().notNull(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    seq: integer().notNull(),
    turnNo: integer().notNull(),
    speaker: varchar({ length: 16, enum: SPEAKERS }).notNull(),
    text: text().notNull(),
    atSec: numeric({ precision: 6, scale: 1 }).notNull(),
    expiresAt: timestamptz().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({
      name: 'fk_call_transcripts_call',
      columns: [t.callId, t.userId],
      foreignColumns: [calls.id, calls.userId],
    }).onDelete('cascade'),
    uniqueIndex('uq_call_transcripts_call_seq').on(t.callId, t.seq),
    index('idx_call_transcripts_expires').on(t.expiresAt),
    index('idx_call_transcripts_user').on(t.userId),
    check('ck_call_transcripts_seq', sql`${t.seq} >= 0`),
    check('ck_call_transcripts_turn_no', sql`${t.turnNo} >= 0`),
    oneOf('ck_call_transcripts_speaker', t.speaker, SPEAKERS),
    check('ck_call_transcripts_at_sec', sql`${t.atSec} >= 0`),
  ],
);

/** 차례별 딜레이와 사용량 (90일) */
export const callTurns = pgTable(
  'call_turns',
  {
    callId: uuid().notNull(),
    turnNo: integer().notNull(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    speechMs: integer(),
    clipDelayMs: integer(),
    replyDelayMs: integer(),
    aiFirstSentenceMs: integer(),
    ttsFirstAudioMs: integer(),
    bargeIn: boolean().notNull().default(false),
    audioInTokens: integer().notNull().default(0),
    cachedTokens: integer().notNull().default(0),
    textInTokens: integer().notNull().default(0),
    textOutTokens: integer().notNull().default(0),
    ttsChars: integer().notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.callId, t.turnNo] }),
    foreignKey({
      name: 'fk_call_turns_call',
      columns: [t.callId, t.userId],
      foreignColumns: [calls.id, calls.userId],
    }).onDelete('cascade'),
    index('idx_call_turns_created').on(t.createdAt),
    index('idx_call_turns_user').on(t.userId),
    check('ck_call_turns_turn_no', sql`${t.turnNo} >= 0`),
    check('ck_call_turns_speech_ms', sql`${t.speechMs} >= 0`),
    check('ck_call_turns_clip_delay_ms', sql`${t.clipDelayMs} >= 0`),
    check('ck_call_turns_reply_delay_ms', sql`${t.replyDelayMs} >= 0`),
    check('ck_call_turns_ai_first_sentence_ms', sql`${t.aiFirstSentenceMs} >= 0`),
    check('ck_call_turns_tts_first_audio_ms', sql`${t.ttsFirstAudioMs} >= 0`),
    check('ck_call_turns_audio_in_tokens', sql`${t.audioInTokens} >= 0`),
    check('ck_call_turns_cached_tokens', sql`${t.cachedTokens} >= 0`),
    check('ck_call_turns_text_in_tokens', sql`${t.textInTokens} >= 0`),
    check('ck_call_turns_text_out_tokens', sql`${t.textOutTokens} >= 0`),
    check('ck_call_turns_tts_chars', sql`${t.ttsChars} >= 0`),
  ],
);
