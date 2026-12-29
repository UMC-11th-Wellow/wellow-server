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
  id: z.uuid(),
  callName: z.string().nullable(),
  tone: z.enum(TONES),
  timezone: z.string(),
  callMinute: z.number().int().describe('통화 시간. 자정부터 센 분(360~1440)'),
  weeklyGoalDays: z.number().int(),
  plan: z.enum(PLANS),
  trialEndsServiceDate: z.iso.date().nullable(),
  totalReflectedDays: z.number().int(),
  relationshipStage: z.enum(RELATIONSHIP_STAGES.map(({ stage }) => stage)),
  onboardingCompletedAt: z.iso.datetime().nullable(),
  voiceConsentGranted: z.boolean(),
  memoryConsentGranted: z.boolean(),
  calendarConsentGranted: z.boolean(),
  souvenirCount: z.number().int(),
  nextBillingAt: z.iso.datetime().nullable().describe('다음 결제일. 해지 예정이거나 구독이 없으면 null'),
});

export type UserProfile = z.infer<typeof UserProfileSchema>;
