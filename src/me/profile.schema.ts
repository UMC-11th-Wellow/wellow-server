import { z } from 'zod';
import { PLANS, TONES } from '../db/schema/users.js';

/** 함께한 날이 이만큼 쌓이면 그 단계가 됩니다. 낮은 단계부터 적습니다. */
export const RELATIONSHIP_STAGES = [
  { stage: 'first_met', fromDays: 0 },
  { stage: 'getting_to_know', fromDays: 7 },
  { stage: 'getting_close', fromDays: 21 },
  { stage: 'close', fromDays: 50 },
  { stage: 'best_friend', fromDays: 100 },
] as const;

export const UserProfileSchema = z.object({
  id: z.uuid().describe('사용자 ID'),
  callName: z
    .string()
    .nullable()
    .meta({ description: '웰리가 부르는 이름. 아직 정하지 않았으면 null', example: '웰리' }),
  tone: z.enum(TONES).describe('웰리의 말투. `gentle` 다정한, `friendly` 친근한, `strict` 엄격한'),
  timezone: z.string().meta({ description: '날짜와 통화 시간을 정하는 시간대', example: 'Asia/Seoul' }),
  callMinute: z.number().int().meta({ description: '통화 시간. 자정부터 센 분(360~1440)', example: 1320 }),
  weeklyGoalDays: z.number().int().meta({ description: '일주일에 회고할 목표 일수(3~5)', example: 5 }),
  plan: z.enum(PLANS).describe('`free` 무료, `trial` 7일 체험, `plus` 플러스'),
  trialEndsServiceDate: z.iso.date().nullable().describe('7일 체험의 마지막 날. 체험한 적이 없으면 null'),
  totalReflectedDays: z.number().int().meta({ description: '함께한 날', example: 7 }),
  relationshipStage: z
    .enum(RELATIONSHIP_STAGES.map(({ stage }) => stage))
    .describe(
      '함께한 날로 정해지는 관계. `first_met` 처음 만난 사이(0일부터), `getting_to_know` 알아가는 사이(7일), `getting_close` 친해지는 사이(21일), `close` 가까운 사이(50일), `best_friend` 단짝 사이(100일)',
    ),
  onboardingCompletedAt: z.iso.datetime().nullable().describe('온보딩을 마친 시각. 아직이면 null'),
  voiceConsentGranted: z.boolean().describe('음성 처리에 동의했는지'),
  memoryConsentGranted: z.boolean().describe('메모리 저장에 동의했는지'),
  calendarConsentGranted: z.boolean().describe('캘린더 읽기에 동의했는지'),
  souvenirCount: z.number().int().meta({ description: '모은 기념품 수', example: 1 }),
  nextBillingAt: z.iso.datetime().nullable().describe('다음 결제일. 해지 예정이거나 구독이 없으면 null'),
});

export type UserProfile = z.infer<typeof UserProfileSchema>;
