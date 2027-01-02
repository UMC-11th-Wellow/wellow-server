CREATE TABLE "routine_catalog" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"catalog_code" varchar(64) NOT NULL,
	"category" varchar(16) NOT NULL,
	"short_name" varchar(32) NOT NULL,
	"full_name" varchar(32) NOT NULL,
	"unit" varchar(16) NOT NULL,
	"unit_label" varchar(16),
	"default_target" integer NOT NULL,
	"min_target" integer NOT NULL,
	"suggested_time_slot" varchar(16) NOT NULL,
	"is_medication_like" boolean DEFAULT false NOT NULL,
	CONSTRAINT "routine_catalog_catalogCode_unique" UNIQUE("catalog_code"),
	CONSTRAINT "ck_routine_catalog_category" CHECK ("routine_catalog"."category" in ('body', 'mind', 'sleep', 'relationship', 'hobby', 'space', 'uncategorized')),
	CONSTRAINT "ck_routine_catalog_unit" CHECK ("routine_catalog"."unit" in ('time', 'count', 'check', 'amount', 'start')),
	CONSTRAINT "ck_routine_catalog_time_slot" CHECK ("routine_catalog"."suggested_time_slot" in ('morning', 'afternoon', 'evening', 'night', 'any')),
	CONSTRAINT "ck_routine_catalog_targets" CHECK ("routine_catalog"."min_target" >= 1 AND "routine_catalog"."default_target" >= "routine_catalog"."min_target"),
	CONSTRAINT "ck_routine_catalog_unit_label" CHECK (("routine_catalog"."unit" = 'check') = ("routine_catalog"."unit_label" IS NULL)),
	CONSTRAINT "ck_routine_catalog_check_target" CHECK ("routine_catalog"."unit" <> 'check' OR "routine_catalog"."default_target" = 1)
);
--> statement-breakpoint
-- 코드와 이름, 시간대는 API 명세 2.4.1, 기본 목표와 하한은 POL-03 및 이슈 #23 기준입니다.
INSERT INTO "routine_catalog" (
  "catalog_code", "category", "short_name", "full_name", "unit", "unit_label",
  "default_target", "min_target", "suggested_time_slot", "is_medication_like"
) VALUES
  ('body_walk', 'body', '산책', '산책', 'time', '분', 20, 2, 'evening', false),
  ('body_stretch', 'body', '스트레칭', '스트레칭', 'time', '분', 10, 2, 'morning', false),
  ('body_water', 'body', '물 마시기', '물 마시기', 'count', '컵', 1, 1, 'any', false),
  ('body_supplement', 'body', '영양제', '영양제 챙기기', 'count', '회', 1, 1, 'morning', true),
  ('mind_meditation', 'mind', '명상', '명상', 'time', '분', 10, 2, 'night', false),
  ('mind_breath', 'mind', '호흡', '호흡', 'time', '분', 3, 1, 'any', false),
  ('mind_journal', 'mind', '일기 쓰기', '일기 쓰기', 'start', '줄', 1, 1, 'night', false),
  ('mind_tea', 'mind', '차 한 잔', '차 한 잔 천천히', 'count', '잔', 1, 1, 'afternoon', false),
  ('sleep_dim_lights', 'sleep', '조명 낮추기', '자기 전 조명 낮추기', 'count', '회', 1, 1, 'night', false),
  ('sleep_no_phone', 'sleep', '휴대폰 내려놓기', '자기 전 휴대폰 내려놓기', 'time', '분', 20, 2, 'night', false),
  ('sleep_warm_wash', 'sleep', '따뜻하게 씻기', '자기 전 따뜻하게 씻기', 'count', '회', 1, 1, 'night', false),
  ('sleep_prepare_bed', 'sleep', '잠자리 준비', '잠자리 준비', 'count', '회', 1, 1, 'night', false),
  ('rel_family', 'relationship', '가족 연락', '가족에게 연락', 'count', '회', 1, 1, 'evening', false),
  ('rel_friend', 'relationship', '친구 안부', '친구에게 안부', 'count', '회', 1, 1, 'evening', false),
  ('rel_thanks', 'relationship', '고마움 전하기', '고마움 전하기', 'count', '회', 1, 1, 'any', false),
  ('rel_compliment', 'relationship', '칭찬 한마디', '칭찬 한마디 건네기', 'count', '회', 1, 1, 'any', false),
  ('hobby_reading', 'hobby', '책 읽기', '책 읽기', 'amount', '쪽', 10, 1, 'night', false),
  ('hobby_music', 'hobby', '음악 듣기', '음악 듣기', 'time', '분', 15, 2, 'evening', false),
  ('hobby_movie', 'hobby', '영화 보기', '영화 보기', 'count', '편', 1, 1, 'night', false),
  ('hobby_drawing', 'hobby', '그림 그리기', '그림 그리기', 'time', '분', 15, 2, 'evening', false),
  ('space_ventilate', 'space', '환기', '환기', 'time', '분', 10, 2, 'morning', false),
  ('space_desk', 'space', '책상 정리', '책상 정리', 'time', '분', 5, 2, 'evening', false),
  ('space_bedding', 'space', '침구 정리', '침구 정리', 'count', '회', 1, 1, 'morning', false),
  ('space_plant', 'space', '식물 돌보기', '식물 돌보기', 'count', '회', 1, 1, 'morning', false);
--> statement-breakpoint
ALTER TABLE "routines" DROP CONSTRAINT "ck_routines_target_floor";--> statement-breakpoint
ALTER TABLE "routines" ADD CONSTRAINT "routines_catalog_code_routine_catalog_catalog_code_fk" FOREIGN KEY ("catalog_code") REFERENCES "public"."routine_catalog"("catalog_code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routines" ADD CONSTRAINT "ck_routines_target_floor" CHECK ("routines"."unit" <> 'time' OR "routines"."catalog_code" IS NOT NULL OR ("routines"."original_target" >= 2 AND "routines"."current_target" >= 2 AND ("routines"."pending_target" IS NULL OR "routines"."pending_target" >= 2)));
