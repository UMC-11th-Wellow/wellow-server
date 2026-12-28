import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  smallint,
  text,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { createdAt, id, oneOf, timestamptz, updatedAt } from './columns.js';
import { PLANS, PLATFORMS, TONES, users } from './users.js';

export const AUDIO_ENCODINGS = ['opus', 'pcm_s16le'] as const;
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
    toneRequested: varchar({ length: 16, enum: TONES }).notNull(),
    toneEffective: varchar({ length: 16, enum: TONES }).notNull(),
    clientPlatform: varchar({ length: 16, enum: PLATFORMS }),
    clientOsVersion: varchar({ length: 32 }),
    clientDeviceModel: varchar({ length: 64 }),
    clientAppVersion: varchar({ length: 32 }),
    audioEncoding: varchar({ length: 16, enum: AUDIO_ENCODINGS }),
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
    agendaJson: jsonb().notNull(),
    proposalsOfferedJson: jsonb().notNull().default([]),
    summary: text(),
    suggestCalendarConnect: boolean().notNull().default(false),
    postCallStatus: varchar({ length: 16, enum: POST_CALL_STATUSES }).notNull().default('pending'),
    usageJson: jsonb(),
    costUsd: numeric({ precision: 10, scale: 6 }).notNull().default('0'),
    costKrw: numeric({ precision: 10, scale: 2 }).notNull().default('0'),
    violationsJson: jsonb(),
    startedAt: timestamptz(),
    endedAt: timestamptz(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('uq_calls_user_in_progress')
      .on(t.userId)
      .where(sql`${t.status} IN ('created','connected')`),
    index('idx_calls_user_service_date').on(t.userId, t.serviceDate.desc().nullsFirst()),
    index('idx_calls_user_created').on(t.userId, t.createdAt.desc().nullsFirst()),
    oneOf('ck_calls_plan_snapshot', t.planSnapshot, PLANS),
    oneOf('ck_calls_tone_requested', t.toneRequested, TONES),
    oneOf('ck_calls_tone_effective', t.toneEffective, TONES),
    oneOf('ck_calls_client_platform', t.clientPlatform, PLATFORMS),
    oneOf('ck_calls_audio_encoding', t.audioEncoding, AUDIO_ENCODINGS),
    oneOf('ck_calls_status', t.status, CALL_STATUSES),
    oneOf('ck_calls_end_reason', t.endReason, CALL_END_REASONS),
    check('ck_calls_connected_sec', sql`${t.connectedSec} >= 0`),
    check('ck_calls_limit_sec', sql`${t.limitSec} > 0`),
    check('ck_calls_reconnect_count', sql`${t.reconnectCount} BETWEEN 0 AND 1`),
    oneOf('ck_calls_post_call_status', t.postCallStatus, POST_CALL_STATUSES),
  ],
);

/** 통화 대화 글 (90일 TTL) */
export const callTranscripts = pgTable(
  'call_transcripts',
  {
    id: id(),
    callId: uuid()
      .notNull()
      .references(() => calls.id, { onDelete: 'cascade' }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    seq: integer().notNull(),
    turnNo: integer().notNull(),
    speaker: varchar({ length: 16, enum: SPEAKERS }).notNull(),
    text: text().notNull(),
    interrupted: boolean().notNull().default(false),
    atSec: numeric({ precision: 6, scale: 1 }).notNull(),
    expiresAt: timestamptz().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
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
    callId: uuid()
      .notNull()
      .references(() => calls.id, { onDelete: 'cascade' }),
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
    index('idx_call_turns_created').on(t.createdAt),
    index('idx_call_turns_user').on(t.userId),
    check('ck_call_turns_turn_no', sql`${t.turnNo} >= 0`),
    check('ck_call_turns_speech_ms', sql`${t.speechMs} >= 0`),
    check('ck_call_turns_ai_first_sentence_ms', sql`${t.aiFirstSentenceMs} >= 0`),
    check('ck_call_turns_tts_first_audio_ms', sql`${t.ttsFirstAudioMs} >= 0`),
    check('ck_call_turns_audio_in_tokens', sql`${t.audioInTokens} >= 0`),
    check('ck_call_turns_cached_tokens', sql`${t.cachedTokens} >= 0`),
    check('ck_call_turns_text_in_tokens', sql`${t.textInTokens} >= 0`),
    check('ck_call_turns_text_out_tokens', sql`${t.textOutTokens} >= 0`),
    check('ck_call_turns_tts_chars', sql`${t.ttsChars} >= 0`),
  ],
);

/** 하루 누적 통화 사용량 (서버 한도 관리) */
export const dailyCallUsages = pgTable(
  'daily_call_usages',
  {
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    serviceDate: date().notNull(),
    usedSec: integer().notNull().default(0),
    completedCount: smallint().notNull().default(0),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.serviceDate] }),
    check('ck_daily_call_usages_used_sec', sql`${t.usedSec} >= 0`),
    check('ck_daily_call_usages_completed_count', sql`${t.completedCount} >= 0`),
  ],
);
