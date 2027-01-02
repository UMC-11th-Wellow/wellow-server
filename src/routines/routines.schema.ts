import { z } from 'zod';
import {
  CHECKIN_STATUSES,
  ROUTINE_CATEGORIES,
  ROUTINE_EVENT_KINDS,
  ROUTINE_UNITS,
  TIME_SLOTS,
} from '../db/schema/routines.js';
import { CATALOG_EXAMPLE } from './routines.catalog-example.js';
import { MAX_ACTIVE_ROUTINES } from './routines.errors.js';
import { fitsRoutineText } from './routines.text.js';

export const CatalogCodeSchema = z.string().min(1).max(64).meta({
  description: '추천 루틴 코드',
  example: 'body_walk',
});
export const RoutineCategorySchema = z.enum(ROUTINE_CATEGORIES).describe('웰니스 영역');
export const RoutineUnitSchema = z.enum(ROUTINE_UNITS).describe('하루 목표 방식');
export const RoutineUnitLabelSchema = z.string().max(16).nullable().meta({
  description: '목표량 뒤에 붙는 단위 글자. 체크형은 null',
  example: '분',
});
export const TimeSlotSchema = z
  .enum(TIME_SLOTS)
  .describe('아침(morning), 점심(afternoon), 저녁(evening), 밤(night), 상관없어요(any)');
export const IsMedicationLikeSchema = z.boolean().describe('영양제·약 복용류인지');

const CatalogItemSchema = z.object({
  catalogCode: CatalogCodeSchema,
  category: RoutineCategorySchema,
  shortName: z.string().meta({ description: '선택 화면에 표시하는 짧은 이름', example: '영양제' }),
  fullName: z.string().meta({ description: '루틴을 저장할 때 쓰는 전체 이름', example: '영양제 챙기기' }),
  unit: RoutineUnitSchema,
  unitLabel: RoutineUnitLabelSchema,
  defaultTarget: z.int().meta({ description: '목표량 설정 화면에서 처음 제시하는 값', example: 20 }),
  suggestedTimeSlot: TimeSlotSchema,
  isMedicationLike: IsMedicationLikeSchema,
});
export const RoutineCatalogSchema = z.object({
  items: z.array(CatalogItemSchema).meta({
    description: '몸, 마음, 수면, 관계, 취미, 공간 순서의 추천 루틴 24개',
    example: CATALOG_EXAMPLE,
  }),
});
export type RoutineCatalog = z.infer<typeof RoutineCatalogSchema>;

const TargetSchema = z.int32().min(1).meta({ description: '하루 목표량', example: 20 });
const DaysOfWeekSchema = z.int().min(1).max(127).meta({
  description: '요일 비트마스크. 일 1, 월 2, 화 4, 수 8, 목 16, 금 32, 토 64. 매일 127, 평일 62, 주말 65',
  example: 127,
});
const RoutineNameSchema = z
  .string()
  .trim()
  .min(1)
  .refine((value) => fitsRoutineText(value, 16), '루틴 이름은 화면 글자 16자, 코드 포인트 32자까지 쓸 수 있어요.')
  .meta({ description: '직접 입력한 루틴 이름. 화면 글자 16자와 코드 포인트 32자까지', example: '계단 오르기' });
const CueSchema = z
  .string()
  .trim()
  .refine((value) => fitsRoutineText(value, 10), '앞 행동 단서는 화면 글자 10자, 코드 포인트 32자까지 쓸 수 있어요.')
  .nullable()
  .meta({ description: '앞 행동 단서. 화면 글자 10자와 코드 포인트 32자까지', example: '저녁 먹고 나서' });

const scheduleFields = {
  daysOfWeek: DaysOfWeekSchema,
  timeSlot: TimeSlotSchema,
  cue: CueSchema.optional(),
};
const customFields = {
  ...scheduleFields,
  name: RoutineNameSchema,
  category: RoutineCategorySchema.optional().describe('직접 고른 웰니스 영역. 생략하면 uncategorized'),
};
export const CreateRoutineSchema = z.union([
  z.strictObject({ ...scheduleFields, catalogCode: CatalogCodeSchema, target: TargetSchema }).describe('추천 루틴'),
  z
    .strictObject({
      ...customFields,
      unit: z.enum(['time', 'count']).describe('시간(분) 또는 횟수(회)'),
      target: TargetSchema,
    })
    .describe('시간·횟수형 직접 입력 루틴'),
  z
    .strictObject({
      ...customFields,
      unit: z.literal('check').describe('했는지 체크하는 루틴. 목표량은 서버가 1로 저장'),
    })
    .describe('체크형 직접 입력 루틴'),
]);
export type CreateRoutine = z.infer<typeof CreateRoutineSchema>;

export const CREATE_ROUTINE_EXAMPLES = {
  '추천 루틴': { catalogCode: 'body_walk', target: 20, daysOfWeek: 127, timeSlot: 'evening' },
  '직접 입력 루틴': { name: '계단 오르기', unit: 'time', target: 5, daysOfWeek: 62, timeSlot: 'afternoon' },
  '체크형 루틴': { name: '가방 챙기기', unit: 'check', daysOfWeek: 127, timeSlot: 'night' },
} satisfies Record<string, CreateRoutine>;

const CheckinStatusSchema = z.enum(CHECKIN_STATUSES).describe('이행 상태');
const RoutineEventSchema = z.object({
  kind: z.enum(ROUTINE_EVENT_KINDS).describe('이력 종류'),
  fromValue: z.int().nullable().meta({ description: '변경 전 목표량 또는 요일 비트마스크', example: null }),
  toValue: z.int().nullable().meta({ description: '변경 후 목표량 또는 요일 비트마스크', example: 20 }),
  fromCategory: RoutineCategorySchema.nullable().describe('영역 변경 전 값. 다른 이력에는 null'),
  toCategory: RoutineCategorySchema.nullable().describe('영역 변경 후 값. 다른 이력에는 null'),
  serviceDate: z.iso.date().describe('적용이 시작된 기준일'),
});

const RoutineSummarySchema = z.object({
  id: z.uuid().describe('루틴 ID'),
  catalogCode: CatalogCodeSchema.nullable().describe('추천 루틴 코드. 직접 입력한 루틴은 null'),
  name: z.string().meta({ description: '루틴 이름', example: '산책' }),
  category: RoutineCategorySchema,
  unit: RoutineUnitSchema,
  unitLabel: RoutineUnitLabelSchema,
  currentTarget: TargetSchema.describe('현재 목표량'),
  originalTarget: TargetSchema.describe('생성할 때 정한 목표량'),
  daysOfWeek: DaysOfWeekSchema,
  timeSlot: TimeSlotSchema,
  cue: CueSchema,
  isScheduledToday: z.boolean().describe('현재 기준일이 반복 요일인지'),
  todayGroup: z.enum(['today', 'off']).describe('오늘 할 루틴인지'),
});

export const CreatedRoutineSchema = RoutineSummarySchema.extend({
  status: z.literal('active').describe('생성 직후 루틴은 활성 상태'),
  offReason: z.literal('not_scheduled').nullable().describe('오늘이 반복 요일이 아니면 not_scheduled'),
  pausedUntilServiceDate: z.iso.date().nullable().describe('다시 시작할지 물을 기준일. 생성 직후에는 null'),
  todayStatus: CheckinStatusSchema.nullable().describe('당일 이행 상태. 오늘 안 하는 루틴은 null'),
  isMedicationLike: IsMedicationLikeSchema,
  history: z.array(RoutineEventSchema).describe('루틴 이력. 생성 직후에는 created 한 건'),
  recent14Days: z
    .array(
      z.object({
        serviceDate: z.iso.date().describe('이행 기록의 기준일'),
        status: CheckinStatusSchema,
      }),
    )
    .describe('최근 14일 이행 기록. 생성 직후에는 빈 목록'),
});
export type CreatedRoutine = z.infer<typeof CreatedRoutineSchema>;

const RoutineListItemSchema = RoutineSummarySchema.extend({
  status: z.enum(['active', 'paused']).describe('활성 또는 쉬는 상태'),
  isScheduledToday: z.boolean().describe('오늘이 반복 요일인지. 반복 요일 밖의 오늘 하기는 false'),
  offReason: z.enum(['not_scheduled', 'paused']).nullable().describe('오늘 안 하는 이유. 오늘 할 루틴은 null'),
  pausedUntilServiceDate: z.iso.date().nullable().describe('쉬는 루틴을 다시 시작할지 물을 기준일'),
  todayStatus: CheckinStatusSchema.nullable().describe(
    '오늘의 이행 상태. 기록이 없으면 오늘 할 루틴은 planned, 그 외는 null',
  ),
  activeAdjustmentLabel: z.string().nullable().meta({
    description: '적용 중인 목표 조정 안내 문구. 현재는 null',
    example: null,
  }),
  continuity14d: z
    .object({
      daysSinceCreated: z.int().nonnegative().meta({ description: '루틴 생성일로부터 지난 일수', example: 6 }),
      continuedDays: z.int().min(0).max(14).meta({ description: '최근 14일 중 이어 간 날 수', example: 3 }),
      eligibleDays: z.int().min(0).max(14).meta({ description: '최근 14일 중 이어짐을 계산할 예정일 수', example: 4 }),
    })
    .nullable()
    .meta({ description: '최근 14일 이어짐 현황. 현재는 null', example: null }),
});

export const RoutineListSchema = z.object({
  serviceDate: z.iso.date().describe('사용자 시간대의 오전 4시를 기준으로 정한 날짜'),
  activeCount: z.int().nonnegative().meta({ description: '쉬는 루틴을 제외한 활성 루틴 수', example: 4 }),
  maxActiveCount: z.literal(MAX_ACTIVE_ROUTINES).describe('활성 루틴 최대 개수'),
  today: z
    .object({
      totalCount: z.int().nonnegative().meta({ description: '오늘 할 루틴 수', example: 3 }),
      practicedCount: z
        .int()
        .nonnegative()
        .meta({ description: '오늘 할 루틴 중 완료 또는 조금 했어요인 수', example: 2 }),
    })
    .describe('오늘 진행 현황'),
  items: z.array(RoutineListItemSchema).describe('오늘 할 루틴이 먼저 오며, 각 그룹 안에서는 생성 순서인 목록'),
});

export type RoutineListItem = z.infer<typeof RoutineListItemSchema>;
export type RoutineList = z.infer<typeof RoutineListSchema>;
