CREATE TABLE "device_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"device_id" varchar(128) NOT NULL,
	"platform" varchar(16) DEFAULT 'ios' NOT NULL,
	"token_type" varchar(16) NOT NULL,
	"token" varchar(512) NOT NULL,
	"environment" varchar(16) DEFAULT 'production' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ck_device_tokens_platform" CHECK ("device_tokens"."platform" in ('ios', 'android')),
	CONSTRAINT "ck_device_tokens_token_type" CHECK ("device_tokens"."token_type" in ('apns', 'voip_pushkit')),
	CONSTRAINT "ck_device_tokens_environment" CHECK ("device_tokens"."environment" in ('production', 'sandbox'))
);
--> statement-breakpoint
CREATE TABLE "user_identities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"provider" varchar(16) NOT NULL,
	"provider_user_id" varchar(255) NOT NULL,
	"email_hash" varchar(64),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ck_user_identities_provider" CHECK ("user_identities"."provider" in ('apple', 'kakao', 'google'))
);
--> statement-breakpoint
CREATE TABLE "user_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"token_hash" varchar(64) NOT NULL,
	"device_id" varchar(128),
	"expires_at" timestamp with time zone NOT NULL,
	"last_used_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_user_sessions_token_hash" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"call_name" varchar(10),
	"tone" varchar(16) DEFAULT 'friendly' NOT NULL,
	"pending_tone" varchar(16),
	"pending_tone_effective_date" date,
	"timezone" varchar(64) DEFAULT 'Asia/Seoul' NOT NULL,
	"call_minute" smallint DEFAULT 1320 NOT NULL,
	"weekly_goal_days" smallint DEFAULT 4 NOT NULL,
	"signup_service_date" date NOT NULL,
	"onboarding_completed_at" timestamp with time zone,
	"tone_check_prompted_at" timestamp with time zone,
	"plan" varchar(16) DEFAULT 'free' NOT NULL,
	"trial_started_service_date" date,
	"trial_ends_service_date" date,
	"trial_end_notice_shown_at" timestamp with time zone,
	"consecutive_unsubmitted_days" smallint DEFAULT 0 NOT NULL,
	"comeback_sent_in_streak" boolean DEFAULT false NOT NULL,
	"last_reflected_service_date" date,
	"total_reflected_days" integer DEFAULT 0 NOT NULL,
	"restart_decided_on" date,
	"call_time_suggested_on" date,
	"status" varchar(16) DEFAULT 'active' NOT NULL,
	"deletion_requested_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ck_users_tone" CHECK ("users"."tone" in ('gentle', 'friendly', 'strict')),
	CONSTRAINT "ck_users_pending_tone_value" CHECK ("users"."pending_tone" in ('gentle', 'friendly', 'strict')),
	CONSTRAINT "ck_users_call_minute" CHECK ("users"."call_minute" BETWEEN 360 AND 1440 AND "users"."call_minute" % 10 = 0),
	CONSTRAINT "ck_users_weekly_goal_days" CHECK ("users"."weekly_goal_days" IN (3, 4, 5)),
	CONSTRAINT "ck_users_plan" CHECK ("users"."plan" in ('free', 'trial', 'plus')),
	CONSTRAINT "ck_users_consecutive_unsubmitted_days" CHECK ("users"."consecutive_unsubmitted_days" >= 0),
	CONSTRAINT "ck_users_total_reflected_days" CHECK ("users"."total_reflected_days" >= 0),
	CONSTRAINT "ck_users_status" CHECK ("users"."status" in ('active', 'deleting')),
	CONSTRAINT "ck_users_pending_tone" CHECK (("users"."pending_tone" IS NULL) = ("users"."pending_tone_effective_date" IS NULL)),
	CONSTRAINT "ck_users_trial" CHECK (("users"."trial_started_service_date" IS NULL) = ("users"."trial_ends_service_date" IS NULL)),
	CONSTRAINT "ck_users_deleting" CHECK (("users"."status" = 'deleting') = ("users"."deletion_requested_at" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "consent_documents" (
	"consent_type" varchar(32) NOT NULL,
	"version" varchar(32) NOT NULL,
	"title" varchar(60) NOT NULL,
	"url" varchar(500),
	"required" boolean NOT NULL,
	"effective_from" date NOT NULL,
	"retired_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "consent_documents_consent_type_version_pk" PRIMARY KEY("consent_type","version"),
	CONSTRAINT "ck_consent_documents_consent_type" CHECK ("consent_documents"."consent_type" in ('terms', 'privacy', 'age_19_plus', 'voice_processing', 'memory_storage', 'calendar_read', 'marketing_push'))
);
--> statement-breakpoint
CREATE TABLE "user_consent_histories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"consent_type" varchar(32) NOT NULL,
	"document_version" varchar(32) NOT NULL,
	"granted" boolean NOT NULL,
	"acted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ip_hash" varchar(64),
	"user_agent" varchar(255)
);
--> statement-breakpoint
CREATE TABLE "user_consents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"consent_type" varchar(32) NOT NULL,
	"document_version" varchar(32) NOT NULL,
	"granted" boolean NOT NULL,
	"granted_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ck_user_consents_consent_type" CHECK ("user_consents"."consent_type" in ('terms', 'privacy', 'age_19_plus', 'voice_processing', 'memory_storage', 'calendar_read', 'marketing_push')),
	CONSTRAINT "ck_user_consents_granted_at" CHECK (NOT "user_consents"."granted" OR "user_consents"."granted_at" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "daily_submissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"service_date" date NOT NULL,
	"submitted_at" timestamp with time zone,
	"client_recorded_at" timestamp with time zone,
	"reflection_type" varchar(16) DEFAULT 'none' NOT NULL,
	"reflected_at" timestamp with time zone,
	"condition_score" smallint,
	"condition_word" varchar(32),
	"welly_line" varchar(60),
	"welly_pose_code" varchar(24),
	"scene_keyword" varchar(8),
	"calendar_busy_tomorrow" boolean,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ck_daily_submissions_reflection_type" CHECK ("daily_submissions"."reflection_type" in ('none', 'call', 'text')),
	CONSTRAINT "ck_daily_submissions_condition_score" CHECK ("daily_submissions"."condition_score" BETWEEN 1 AND 5),
	CONSTRAINT "ck_daily_submissions_welly_pose_code" CHECK ("daily_submissions"."welly_pose_code" in ('welly_01_front', 'welly_02_greet', 'welly_03_cheer', 'welly_04_meditate', 'welly_05_sleep', 'welly_06_tilt')),
	CONSTRAINT "ck_daily_submissions_reflected" CHECK (("daily_submissions"."reflection_type" = 'none') = ("daily_submissions"."reflected_at" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "routine_checkins" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"routine_id" uuid NOT NULL,
	"service_date" date NOT NULL,
	"status" varchar(16) NOT NULL,
	"target_snapshot" integer NOT NULL,
	"effort" varchar(8),
	"reasons" varchar(32)[],
	"reason_text" varchar(30),
	"source" varchar(16) DEFAULT 'app' NOT NULL,
	"is_extra" boolean DEFAULT false NOT NULL,
	"client_recorded_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ck_routine_checkins_status" CHECK ("routine_checkins"."status" in ('done', 'partial', 'missed', 'planned', 'unsubmitted', 'unconfirmed', 'paused')),
	CONSTRAINT "ck_routine_checkins_target_snapshot" CHECK ("routine_checkins"."target_snapshot" >= 1),
	CONSTRAINT "ck_routine_checkins_effort" CHECK ("routine_checkins"."effort" in ('easy', 'ok', 'hard')),
	CONSTRAINT "ck_routine_checkins_reasons" CHECK (cardinality("routine_checkins"."reasons") between 1 and 7 and "routine_checkins"."reasons" <@ array['no_time', 'tired', 'forgot', 'unmotivated', 'schedule_changed', 'unknown', 'custom']::varchar[]),
	CONSTRAINT "ck_routine_checkins_source" CHECK ("routine_checkins"."source" in ('app', 'call', 'text', 'backfill')),
	CONSTRAINT "ck_checkins_effort" CHECK ("routine_checkins"."effort" IS NULL OR "routine_checkins"."status" = 'done'),
	CONSTRAINT "ck_checkins_reasons" CHECK (("routine_checkins"."reasons" IS NULL AND "routine_checkins"."reason_text" IS NULL) OR "routine_checkins"."status" IN ('partial','missed'))
);
--> statement-breakpoint
CREATE TABLE "routine_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"routine_id" uuid NOT NULL,
	"kind" varchar(16) NOT NULL,
	"from_value" integer,
	"to_value" integer,
	"service_date" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ck_routine_events_kind" CHECK ("routine_events"."kind" in ('created', 'target_changed', 'paused', 'resumed'))
);
--> statement-breakpoint
CREATE TABLE "routines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"catalog_code" varchar(64),
	"name" varchar(32) NOT NULL,
	"category" varchar(16) DEFAULT 'uncategorized' NOT NULL,
	"unit" varchar(16) NOT NULL,
	"unit_label" varchar(16),
	"original_target" integer NOT NULL,
	"current_target" integer NOT NULL,
	"pending_target" integer,
	"pending_effective_date" date,
	"at_floor_since" date,
	"days_of_week" smallint DEFAULT 127 NOT NULL,
	"times_per_week" smallint DEFAULT 7 NOT NULL,
	"pending_days_of_week" smallint,
	"time_slot" varchar(16) NOT NULL,
	"cue" varchar(32),
	"why_line" varchar(30),
	"is_medication_like" boolean DEFAULT false NOT NULL,
	"status" varchar(16) DEFAULT 'active' NOT NULL,
	"paused_until_service_date" date,
	"sort_order" smallint DEFAULT 0 NOT NULL,
	"created_service_date" date NOT NULL,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ck_routines_category" CHECK ("routines"."category" in ('body', 'mind', 'sleep', 'relationship', 'hobby', 'space', 'uncategorized')),
	CONSTRAINT "ck_routines_unit" CHECK ("routines"."unit" in ('time', 'count', 'check', 'amount', 'start')),
	CONSTRAINT "ck_routines_original_target" CHECK ("routines"."original_target" >= 1),
	CONSTRAINT "ck_routines_current_target" CHECK ("routines"."current_target" >= 1),
	CONSTRAINT "ck_routines_pending_target" CHECK ("routines"."pending_target" >= 1),
	CONSTRAINT "ck_routines_days_of_week" CHECK ("routines"."days_of_week" >= 1 AND "routines"."days_of_week" <= 127),
	CONSTRAINT "ck_routines_times_per_week" CHECK ("routines"."times_per_week" >= 1 AND "routines"."times_per_week" <= 7),
	CONSTRAINT "ck_routines_pending_days_of_week" CHECK ("routines"."pending_days_of_week" >= 1 AND "routines"."pending_days_of_week" <= 127),
	CONSTRAINT "ck_routines_time_slot" CHECK ("routines"."time_slot" in ('morning', 'afternoon', 'evening', 'night', 'any')),
	CONSTRAINT "ck_routines_status" CHECK ("routines"."status" in ('active', 'paused', 'deleted')),
	CONSTRAINT "ck_routines_unit_label" CHECK (("routines"."unit" = 'check') = ("routines"."unit_label" IS NULL)),
	CONSTRAINT "ck_routines_check_target" CHECK ("routines"."unit" <> 'check' OR ("routines"."original_target" = 1 AND "routines"."current_target" = 1 AND "routines"."pending_target" IS NULL)),
	CONSTRAINT "ck_routines_target_floor" CHECK ("routines"."unit" <> 'time' OR ("routines"."original_target" >= 2 AND "routines"."current_target" >= 2 AND ("routines"."pending_target" IS NULL OR "routines"."pending_target" >= 2))),
	CONSTRAINT "ck_routines_pending" CHECK (("routines"."pending_effective_date" IS NULL) = ("routines"."pending_target" IS NULL AND "routines"."pending_days_of_week" IS NULL)),
	CONSTRAINT "ck_routines_paused" CHECK (("routines"."status" = 'paused') = ("routines"."paused_until_service_date" IS NOT NULL)),
	CONSTRAINT "ck_routines_deleted" CHECK (("routines"."status" = 'deleted') = ("routines"."deleted_at" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "call_transcripts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"call_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"seq" integer NOT NULL,
	"turn_no" integer NOT NULL,
	"speaker" varchar(16) NOT NULL,
	"text" text NOT NULL,
	"interrupted" boolean DEFAULT false NOT NULL,
	"at_sec" numeric(6, 1) NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ck_call_transcripts_seq" CHECK ("call_transcripts"."seq" >= 0),
	CONSTRAINT "ck_call_transcripts_turn_no" CHECK ("call_transcripts"."turn_no" >= 0),
	CONSTRAINT "ck_call_transcripts_speaker" CHECK ("call_transcripts"."speaker" in ('welly', 'user')),
	CONSTRAINT "ck_call_transcripts_at_sec" CHECK ("call_transcripts"."at_sec" >= 0)
);
--> statement-breakpoint
CREATE TABLE "call_turns" (
	"call_id" uuid NOT NULL,
	"turn_no" integer NOT NULL,
	"user_id" uuid NOT NULL,
	"speech_ms" integer,
	"clip_delay_ms" integer,
	"reply_delay_ms" integer,
	"ai_first_sentence_ms" integer,
	"tts_first_audio_ms" integer,
	"barge_in" boolean DEFAULT false NOT NULL,
	"audio_in_tokens" integer DEFAULT 0 NOT NULL,
	"cached_tokens" integer DEFAULT 0 NOT NULL,
	"text_in_tokens" integer DEFAULT 0 NOT NULL,
	"text_out_tokens" integer DEFAULT 0 NOT NULL,
	"tts_chars" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "call_turns_call_id_turn_no_pk" PRIMARY KEY("call_id","turn_no"),
	CONSTRAINT "ck_call_turns_turn_no" CHECK ("call_turns"."turn_no" >= 0),
	CONSTRAINT "ck_call_turns_speech_ms" CHECK ("call_turns"."speech_ms" >= 0),
	CONSTRAINT "ck_call_turns_ai_first_sentence_ms" CHECK ("call_turns"."ai_first_sentence_ms" >= 0),
	CONSTRAINT "ck_call_turns_tts_first_audio_ms" CHECK ("call_turns"."tts_first_audio_ms" >= 0),
	CONSTRAINT "ck_call_turns_audio_in_tokens" CHECK ("call_turns"."audio_in_tokens" >= 0),
	CONSTRAINT "ck_call_turns_cached_tokens" CHECK ("call_turns"."cached_tokens" >= 0),
	CONSTRAINT "ck_call_turns_text_in_tokens" CHECK ("call_turns"."text_in_tokens" >= 0),
	CONSTRAINT "ck_call_turns_text_out_tokens" CHECK ("call_turns"."text_out_tokens" >= 0),
	CONSTRAINT "ck_call_turns_tts_chars" CHECK ("call_turns"."tts_chars" >= 0)
);
--> statement-breakpoint
CREATE TABLE "calls" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"service_date" date NOT NULL,
	"plan_snapshot" varchar(16) NOT NULL,
	"tone_requested" varchar(16) NOT NULL,
	"tone_effective" varchar(16) NOT NULL,
	"client_platform" varchar(16),
	"client_os_version" varchar(32),
	"client_device_model" varchar(64),
	"client_app_version" varchar(32),
	"audio_encoding" varchar(16),
	"dialog_model" varchar(64),
	"transcribe_model" varchar(64),
	"tts_model" varchar(64),
	"status" varchar(24) DEFAULT 'created' NOT NULL,
	"end_reason" varchar(24),
	"normal_completion" boolean DEFAULT false NOT NULL,
	"connected_sec" integer DEFAULT 0 NOT NULL,
	"limit_sec" integer NOT NULL,
	"crisis_detected" boolean DEFAULT false NOT NULL,
	"reconnect_count" smallint DEFAULT 0 NOT NULL,
	"agenda_json" jsonb NOT NULL,
	"proposals_offered_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"summary" text,
	"suggest_calendar_connect" boolean DEFAULT false NOT NULL,
	"post_call_status" varchar(16) DEFAULT 'pending' NOT NULL,
	"usage_json" jsonb,
	"cost_usd" numeric(10, 6) DEFAULT '0' NOT NULL,
	"cost_krw" numeric(10, 2) DEFAULT '0' NOT NULL,
	"violations_json" jsonb,
	"started_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ck_calls_plan_snapshot" CHECK ("calls"."plan_snapshot" in ('free', 'trial', 'plus')),
	CONSTRAINT "ck_calls_tone_requested" CHECK ("calls"."tone_requested" in ('gentle', 'friendly', 'strict')),
	CONSTRAINT "ck_calls_tone_effective" CHECK ("calls"."tone_effective" in ('gentle', 'friendly', 'strict')),
	CONSTRAINT "ck_calls_client_platform" CHECK ("calls"."client_platform" in ('ios', 'android')),
	CONSTRAINT "ck_calls_audio_encoding" CHECK ("calls"."audio_encoding" in ('opus', 'pcm_s16le')),
	CONSTRAINT "ck_calls_status" CHECK ("calls"."status" in ('created', 'connected', 'ended', 'failed')),
	CONSTRAINT "ck_calls_end_reason" CHECK ("calls"."end_reason" in ('completed', 'limit', 'no_response', 'user_hangup', 'switch_to_text', 'error')),
	CONSTRAINT "ck_calls_connected_sec" CHECK ("calls"."connected_sec" >= 0),
	CONSTRAINT "ck_calls_limit_sec" CHECK ("calls"."limit_sec" > 0),
	CONSTRAINT "ck_calls_reconnect_count" CHECK ("calls"."reconnect_count" BETWEEN 0 AND 1),
	CONSTRAINT "ck_calls_post_call_status" CHECK ("calls"."post_call_status" in ('pending', 'processing', 'done', 'failed', 'skipped'))
);
--> statement-breakpoint
CREATE TABLE "daily_call_usages" (
	"user_id" uuid NOT NULL,
	"service_date" date NOT NULL,
	"used_sec" integer DEFAULT 0 NOT NULL,
	"completed_count" smallint DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "daily_call_usages_user_id_service_date_pk" PRIMARY KEY("user_id","service_date"),
	CONSTRAINT "ck_daily_call_usages_used_sec" CHECK ("daily_call_usages"."used_sec" >= 0),
	CONSTRAINT "ck_daily_call_usages_completed_count" CHECK ("daily_call_usages"."completed_count" >= 0)
);
--> statement-breakpoint
CREATE TABLE "memories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"layer" varchar(16) NOT NULL,
	"text" varchar(80) NOT NULL,
	"created_on" date NOT NULL,
	"updated_on" date NOT NULL,
	"source_call_id" uuid,
	"mention_count" smallint DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ck_memories_layer" CHECK ("memories"."layer" in ('daily', 'pattern', 'change')),
	CONSTRAINT "ck_memories_text" CHECK (char_length("memories"."text") >= 1),
	CONSTRAINT "ck_memories_mention_count" CHECK ("memories"."mention_count" >= 1)
);
--> statement-breakpoint
CREATE TABLE "adjustment_proposals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"routine_id" uuid NOT NULL,
	"source_call_id" uuid,
	"service_date" date NOT NULL,
	"proposal_type" varchar(16) NOT NULL,
	"path" varchar(24) NOT NULL,
	"from_target" integer,
	"to_target" integer,
	"default_duration_kind" varchar(16) DEFAULT 'this_week' NOT NULL,
	"suggested_until_date" date,
	"evidence_json" jsonb NOT NULL,
	"status" varchar(16) DEFAULT 'pending' NOT NULL,
	"decided_at" timestamp with time zone,
	"decided_service_date" date,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ck_adjustment_proposals_proposal_type" CHECK ("adjustment_proposals"."proposal_type" in ('down', 'up', 'cue', 'rest', 'method')),
	CONSTRAINT "ck_adjustment_proposals_path" CHECK ("adjustment_proposals"."path" in ('immediate', 'cumulative', 'repeated_reason', 'direct_too_high', 'floor_method', 'calendar_tomorrow', 'raise')),
	CONSTRAINT "ck_adjustment_proposals_default_duration_kind" CHECK ("adjustment_proposals"."default_duration_kind" in ('tomorrow_only', 'this_week', 'custom_date', 'permanent')),
	CONSTRAINT "ck_adjustment_proposals_status" CHECK ("adjustment_proposals"."status" in ('pending', 'accepted', 'modified', 'rejected', 'expired'))
);
--> statement-breakpoint
CREATE TABLE "routine_adjustments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"routine_id" uuid NOT NULL,
	"proposal_id" uuid,
	"adjustment_type" varchar(24) NOT NULL,
	"duration_kind" varchar(16) NOT NULL,
	"from_target" integer NOT NULL,
	"to_target" integer NOT NULL,
	"reason_summary" varchar(120),
	"promise_text" varchar(80) NOT NULL,
	"starts_on" date NOT NULL,
	"ends_on" date,
	"status" varchar(16) DEFAULT 'scheduled' NOT NULL,
	"end_notice_shown_on" date,
	"effect_checked_at" timestamp with time zone,
	"reverted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ck_routine_adjustments_adjustment_type" CHECK ("routine_adjustments"."adjustment_type" in ('immediate', 'cumulative', 'repeated_reason', 'direct_too_high', 'calendar_tomorrow', 'manual', 'raise')),
	CONSTRAINT "ck_routine_adjustments_duration_kind" CHECK ("routine_adjustments"."duration_kind" in ('tomorrow_only', 'this_week', 'custom_date', 'permanent')),
	CONSTRAINT "ck_routine_adjustments_from_target" CHECK ("routine_adjustments"."from_target" >= 1),
	CONSTRAINT "ck_routine_adjustments_to_target" CHECK ("routine_adjustments"."to_target" >= 1),
	CONSTRAINT "ck_routine_adjustments_status" CHECK ("routine_adjustments"."status" in ('scheduled', 'active', 'completed', 'reverted', 'extended')),
	CONSTRAINT "ck_routine_adjustments_ends_on" CHECK (("routine_adjustments"."duration_kind" = 'permanent') = ("routine_adjustments"."ends_on" IS NULL) AND ("routine_adjustments"."ends_on" IS NULL OR "routine_adjustments"."ends_on" >= "routine_adjustments"."starts_on"))
);
--> statement-breakpoint
CREATE TABLE "notification_day_states" (
	"user_id" uuid NOT NULL,
	"service_date" date NOT NULL,
	"snooze_chosen_at_min" smallint,
	"call_sent_at" timestamp with time zone,
	"reminder_sent_at" timestamp with time zone,
	"snooze_sent_at" timestamp with time zone,
	"comeback_sent_at" timestamp with time zone,
	"morning_sent_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notification_day_states_user_id_service_date_pk" PRIMARY KEY("user_id","service_date"),
	CONSTRAINT "ck_notification_day_states_snooze_chosen_at_min" CHECK ("notification_day_states"."snooze_chosen_at_min" BETWEEN 0 AND 1439)
);
--> statement-breakpoint
CREATE TABLE "notification_settings" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"all_enabled" boolean DEFAULT true NOT NULL,
	"morning_briefing_enabled" boolean DEFAULT true NOT NULL,
	"evening_call_enabled" boolean DEFAULT true NOT NULL,
	"monthly_album_enabled" boolean DEFAULT true NOT NULL,
	"news_enabled" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"service_date" date NOT NULL,
	"kind" varchar(24) NOT NULL,
	"title" varchar(120) NOT NULL,
	"body" varchar(255) NOT NULL,
	"payload_json" jsonb,
	"read_at" timestamp with time zone,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ck_notifications_kind" CHECK ("notifications"."kind" in ('call', 'reminder', 'snooze', 'comeback', 'morning_briefing', 'monthly_album', 'trial_ending', 'system'))
);
--> statement-breakpoint
CREATE TABLE "monthly_albums" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"year_month" char(7) NOT NULL,
	"reflected_days" smallint DEFAULT 0 NOT NULL,
	"entries_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"notified_at" timestamp with time zone,
	"generated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ck_monthly_albums_reflected_days" CHECK ("monthly_albums"."reflected_days" BETWEEN 0 AND 31)
);
--> statement-breakpoint
CREATE TABLE "souvenirs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"item_code" varchar(32) NOT NULL,
	"trigger_kind" varchar(24) NOT NULL,
	"routine_id" uuid,
	"welly_message" varchar(120) NOT NULL,
	"awarded_service_date" date NOT NULL,
	"awarded_month" char(7) NOT NULL,
	"placed_slot" smallint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ck_souvenirs_trigger_kind" CHECK ("souvenirs"."trigger_kind" in ('first_7_days', 'raised_target', 'returned_after_7d', 'resumed_routine')),
	CONSTRAINT "ck_souvenirs_placed_slot" CHECK ("souvenirs"."placed_slot" BETWEEN 1 AND 6)
);
--> statement-breakpoint
CREATE TABLE "weekly_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"week_start_date" date NOT NULL,
	"week_end_date" date NOT NULL,
	"reflected_days" smallint DEFAULT 0 NOT NULL,
	"category_stats_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"top_reasons_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"adjustments_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"welly_comment" varchar(200),
	"generated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ck_weekly_reports_reflected_days" CHECK ("weekly_reports"."reflected_days" BETWEEN 0 AND 7)
);
--> statement-breakpoint
CREATE TABLE "billing_records_archive" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"anonymized_user_hash" varchar(64) NOT NULL,
	"store" varchar(16) NOT NULL,
	"original_transaction_id" varchar(128) NOT NULL,
	"transaction_id" varchar(128) NOT NULL,
	"product_id" varchar(128) NOT NULL,
	"billing_period" varchar(8) NOT NULL,
	"amount" numeric(12, 2) NOT NULL,
	"currency" char(3) NOT NULL,
	"kind" varchar(16) NOT NULL,
	"purchased_at" timestamp with time zone NOT NULL,
	"refunded_at" timestamp with time zone,
	"retain_until" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_billing_records_archive_transaction_id" UNIQUE("transaction_id"),
	CONSTRAINT "ck_billing_records_archive_store" CHECK ("billing_records_archive"."store" in ('apple', 'google')),
	CONSTRAINT "ck_billing_records_archive_billing_period" CHECK ("billing_records_archive"."billing_period" in ('monthly', 'yearly')),
	CONSTRAINT "ck_billing_records_archive_amount" CHECK ("billing_records_archive"."amount" >= 0),
	CONSTRAINT "ck_billing_records_archive_kind" CHECK ("billing_records_archive"."kind" in ('purchase', 'renewal'))
);
--> statement-breakpoint
CREATE TABLE "subscription_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"notification_uuid" varchar(128) NOT NULL,
	"original_transaction_id" varchar(128) NOT NULL,
	"notification_type" varchar(64) NOT NULL,
	"subtype" varchar(64),
	"signed_date" timestamp with time zone NOT NULL,
	"payload_json" jsonb NOT NULL,
	"processed_at" timestamp with time zone,
	"attempt_count" smallint DEFAULT 0 NOT NULL,
	"last_error" varchar(255),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_subscription_events_notification_uuid" UNIQUE("notification_uuid"),
	CONSTRAINT "ck_subscription_events_attempt_count" CHECK ("subscription_events"."attempt_count" >= 0)
);
--> statement-breakpoint
CREATE TABLE "subscription_transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"subscription_id" uuid NOT NULL,
	"transaction_id" varchar(128) NOT NULL,
	"product_id" varchar(128) NOT NULL,
	"billing_period" varchar(8) NOT NULL,
	"kind" varchar(16) NOT NULL,
	"amount" numeric(12, 2) NOT NULL,
	"currency" char(3) NOT NULL,
	"purchased_at" timestamp with time zone NOT NULL,
	"period_end_at" timestamp with time zone NOT NULL,
	"refunded_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_subscription_transactions_transaction_id" UNIQUE("transaction_id"),
	CONSTRAINT "ck_subscription_transactions_billing_period" CHECK ("subscription_transactions"."billing_period" in ('monthly', 'yearly')),
	CONSTRAINT "ck_subscription_transactions_kind" CHECK ("subscription_transactions"."kind" in ('purchase', 'renewal')),
	CONSTRAINT "ck_subscription_transactions_amount" CHECK ("subscription_transactions"."amount" >= 0)
);
--> statement-breakpoint
CREATE TABLE "subscriptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"store" varchar(16) DEFAULT 'apple' NOT NULL,
	"original_transaction_id" varchar(128) NOT NULL,
	"latest_transaction_id" varchar(128) NOT NULL,
	"last_event_signed_at" timestamp with time zone,
	"product_id" varchar(128) NOT NULL,
	"billing_period" varchar(8) NOT NULL,
	"pending_product_id" varchar(128),
	"status" varchar(24) NOT NULL,
	"auto_renew_enabled" boolean DEFAULT true NOT NULL,
	"current_period_start_at" timestamp with time zone NOT NULL,
	"current_period_end_at" timestamp with time zone NOT NULL,
	"canceled_at" timestamp with time zone,
	"billing_failed_at" timestamp with time zone,
	"grace_period_ends_at" timestamp with time zone,
	"refunded_at" timestamp with time zone,
	"end_notice_shown_at" timestamp with time zone,
	"environment" varchar(16) DEFAULT 'Production' NOT NULL,
	"last_verified_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_subscriptions_original_transaction_id" UNIQUE("original_transaction_id"),
	CONSTRAINT "ck_subscriptions_store" CHECK ("subscriptions"."store" in ('apple', 'google')),
	CONSTRAINT "ck_subscriptions_billing_period" CHECK ("subscriptions"."billing_period" in ('monthly', 'yearly')),
	CONSTRAINT "ck_subscriptions_status" CHECK ("subscriptions"."status" in ('active', 'canceled_pending_expiry', 'expired', 'billing_retry', 'grace_period', 'revoked')),
	CONSTRAINT "ck_subscriptions_environment" CHECK ("subscriptions"."environment" in ('Production', 'Sandbox')),
	CONSTRAINT "ck_subscriptions_grace" CHECK ("subscriptions"."status" <> 'grace_period' OR "subscriptions"."grace_period_ends_at" IS NOT NULL),
	CONSTRAINT "ck_subscriptions_revoked" CHECK (("subscriptions"."status" = 'revoked') = ("subscriptions"."refunded_at" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "device_tokens" ADD CONSTRAINT "device_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_identities" ADD CONSTRAINT "user_identities_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_sessions" ADD CONSTRAINT "user_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_consent_histories" ADD CONSTRAINT "user_consent_histories_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_consent_histories" ADD CONSTRAINT "fk_consent_histories_document" FOREIGN KEY ("consent_type","document_version") REFERENCES "public"."consent_documents"("consent_type","version") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_consents" ADD CONSTRAINT "user_consents_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_consents" ADD CONSTRAINT "fk_user_consents_document" FOREIGN KEY ("consent_type","document_version") REFERENCES "public"."consent_documents"("consent_type","version") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "daily_submissions" ADD CONSTRAINT "daily_submissions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routine_checkins" ADD CONSTRAINT "routine_checkins_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routine_checkins" ADD CONSTRAINT "routine_checkins_routine_id_routines_id_fk" FOREIGN KEY ("routine_id") REFERENCES "public"."routines"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routine_events" ADD CONSTRAINT "routine_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routine_events" ADD CONSTRAINT "routine_events_routine_id_routines_id_fk" FOREIGN KEY ("routine_id") REFERENCES "public"."routines"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routines" ADD CONSTRAINT "routines_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "call_transcripts" ADD CONSTRAINT "call_transcripts_call_id_calls_id_fk" FOREIGN KEY ("call_id") REFERENCES "public"."calls"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "call_transcripts" ADD CONSTRAINT "call_transcripts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "call_turns" ADD CONSTRAINT "call_turns_call_id_calls_id_fk" FOREIGN KEY ("call_id") REFERENCES "public"."calls"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "call_turns" ADD CONSTRAINT "call_turns_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calls" ADD CONSTRAINT "calls_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "daily_call_usages" ADD CONSTRAINT "daily_call_usages_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memories" ADD CONSTRAINT "memories_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memories" ADD CONSTRAINT "memories_source_call_id_calls_id_fk" FOREIGN KEY ("source_call_id") REFERENCES "public"."calls"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "adjustment_proposals" ADD CONSTRAINT "adjustment_proposals_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "adjustment_proposals" ADD CONSTRAINT "adjustment_proposals_routine_id_routines_id_fk" FOREIGN KEY ("routine_id") REFERENCES "public"."routines"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "adjustment_proposals" ADD CONSTRAINT "adjustment_proposals_source_call_id_calls_id_fk" FOREIGN KEY ("source_call_id") REFERENCES "public"."calls"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routine_adjustments" ADD CONSTRAINT "routine_adjustments_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routine_adjustments" ADD CONSTRAINT "routine_adjustments_routine_id_routines_id_fk" FOREIGN KEY ("routine_id") REFERENCES "public"."routines"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routine_adjustments" ADD CONSTRAINT "routine_adjustments_proposal_id_adjustment_proposals_id_fk" FOREIGN KEY ("proposal_id") REFERENCES "public"."adjustment_proposals"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_day_states" ADD CONSTRAINT "notification_day_states_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_settings" ADD CONSTRAINT "notification_settings_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "monthly_albums" ADD CONSTRAINT "monthly_albums_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "souvenirs" ADD CONSTRAINT "souvenirs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "souvenirs" ADD CONSTRAINT "souvenirs_routine_id_routines_id_fk" FOREIGN KEY ("routine_id") REFERENCES "public"."routines"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "weekly_reports" ADD CONSTRAINT "weekly_reports_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_transactions" ADD CONSTRAINT "subscription_transactions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_transactions" ADD CONSTRAINT "subscription_transactions_subscription_id_subscriptions_id_fk" FOREIGN KEY ("subscription_id") REFERENCES "public"."subscriptions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_device_tokens_active_token" ON "device_tokens" USING btree ("token_type","token") WHERE "device_tokens"."is_active" = true;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_device_tokens_user_device_type" ON "device_tokens" USING btree ("user_id","device_id","token_type");--> statement-breakpoint
CREATE INDEX "idx_device_tokens_user_active" ON "device_tokens" USING btree ("user_id","token_type") WHERE "device_tokens"."is_active" = true;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_user_identities_provider_sub" ON "user_identities" USING btree ("provider","provider_user_id");--> statement-breakpoint
CREATE INDEX "idx_user_identities_user_id" ON "user_identities" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_user_sessions_user" ON "user_sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_user_sessions_expires" ON "user_sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "idx_users_active_call_minute" ON "users" USING btree ("call_minute") WHERE "users"."status" = 'active';--> statement-breakpoint
CREATE INDEX "idx_users_trial_ends" ON "users" USING btree ("trial_ends_service_date") WHERE "users"."plan" = 'trial';--> statement-breakpoint
CREATE INDEX "idx_consent_histories_user_acted" ON "user_consent_histories" USING btree ("user_id","acted_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE UNIQUE INDEX "uq_user_consents_user_type" ON "user_consents" USING btree ("user_id","consent_type");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_daily_submissions_user_date" ON "daily_submissions" USING btree ("user_id","service_date");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_routine_checkins_user_routine_date" ON "routine_checkins" USING btree ("user_id","routine_id","service_date");--> statement-breakpoint
CREATE INDEX "idx_routine_checkins_routine_date" ON "routine_checkins" USING btree ("routine_id","service_date" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "idx_routine_checkins_user_date" ON "routine_checkins" USING btree ("user_id","service_date" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "idx_routine_checkins_planned_date" ON "routine_checkins" USING btree ("service_date") WHERE "routine_checkins"."status" = 'planned';--> statement-breakpoint
CREATE INDEX "idx_routine_events_user_routine_date" ON "routine_events" USING btree ("user_id","routine_id","service_date");--> statement-breakpoint
CREATE INDEX "idx_routine_events_routine" ON "routine_events" USING btree ("routine_id");--> statement-breakpoint
CREATE INDEX "idx_routines_user_status" ON "routines" USING btree ("user_id","status","sort_order");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_call_transcripts_call_seq" ON "call_transcripts" USING btree ("call_id","seq");--> statement-breakpoint
CREATE INDEX "idx_call_transcripts_expires" ON "call_transcripts" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "idx_call_transcripts_user" ON "call_transcripts" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_call_turns_created" ON "call_turns" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "idx_call_turns_user" ON "call_turns" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_calls_user_in_progress" ON "calls" USING btree ("user_id") WHERE "calls"."status" IN ('created','connected');--> statement-breakpoint
CREATE INDEX "idx_calls_user_service_date" ON "calls" USING btree ("user_id","service_date" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "idx_calls_user_created" ON "calls" USING btree ("user_id","created_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "idx_memories_user_layer_updated" ON "memories" USING btree ("user_id","layer","updated_on" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "idx_memories_source_call" ON "memories" USING btree ("source_call_id");--> statement-breakpoint
CREATE INDEX "idx_proposals_user_status" ON "adjustment_proposals" USING btree ("user_id","status","expires_at");--> statement-breakpoint
CREATE INDEX "idx_proposals_cooldown" ON "adjustment_proposals" USING btree ("user_id","routine_id","proposal_type","decided_service_date" DESC NULLS FIRST) WHERE "adjustment_proposals"."status" = 'rejected';--> statement-breakpoint
CREATE INDEX "idx_proposals_routine" ON "adjustment_proposals" USING btree ("routine_id");--> statement-breakpoint
CREATE INDEX "idx_proposals_source_call" ON "adjustment_proposals" USING btree ("source_call_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_routine_adjustments_proposal" ON "routine_adjustments" USING btree ("proposal_id") WHERE "routine_adjustments"."proposal_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_routine_adjustments_active" ON "routine_adjustments" USING btree ("user_id","status","starts_on","ends_on");--> statement-breakpoint
CREATE INDEX "idx_routine_adjustments_schedule" ON "routine_adjustments" USING btree ("status","starts_on","ends_on");--> statement-breakpoint
CREATE INDEX "idx_routine_adjustments_routine" ON "routine_adjustments" USING btree ("routine_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_notifications_trial_ending" ON "notifications" USING btree ("user_id") WHERE "notifications"."kind" = 'trial_ending';--> statement-breakpoint
CREATE UNIQUE INDEX "uq_notifications_morning" ON "notifications" USING btree ("user_id","service_date") WHERE "notifications"."kind" = 'morning_briefing';--> statement-breakpoint
CREATE INDEX "idx_notifications_user_sent" ON "notifications" USING btree ("user_id","sent_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "idx_notifications_user_unread" ON "notifications" USING btree ("user_id") WHERE "notifications"."read_at" IS NULL;--> statement-breakpoint
CREATE INDEX "idx_notifications_sent" ON "notifications" USING btree ("sent_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_monthly_albums_user_ym" ON "monthly_albums" USING btree ("user_id","year_month");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_souvenirs_user_day" ON "souvenirs" USING btree ("user_id","awarded_service_date");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_souvenirs_user_slot" ON "souvenirs" USING btree ("user_id","placed_slot") WHERE "souvenirs"."placed_slot" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_souvenirs_user_month" ON "souvenirs" USING btree ("user_id","awarded_month");--> statement-breakpoint
CREATE INDEX "idx_souvenirs_cooldown" ON "souvenirs" USING btree ("user_id","trigger_kind","routine_id","awarded_service_date" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "idx_souvenirs_routine" ON "souvenirs" USING btree ("routine_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_weekly_reports_user_week" ON "weekly_reports" USING btree ("user_id","week_start_date");--> statement-breakpoint
CREATE INDEX "idx_billing_archive_retain_until" ON "billing_records_archive" USING btree ("retain_until");--> statement-breakpoint
CREATE INDEX "idx_sub_events_orig_tx" ON "subscription_events" USING btree ("original_transaction_id","signed_date" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "idx_sub_events_unprocessed" ON "subscription_events" USING btree ("created_at") WHERE "subscription_events"."processed_at" IS NULL;--> statement-breakpoint
CREATE INDEX "idx_sub_transactions_user" ON "subscription_transactions" USING btree ("user_id","purchased_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "idx_sub_transactions_subscription" ON "subscription_transactions" USING btree ("subscription_id","purchased_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "idx_subscriptions_user_status" ON "subscriptions" USING btree ("user_id","status","current_period_end_at" DESC NULLS FIRST);