import { Inject, Injectable } from '@nestjs/common';
import { and, count, desc, eq, gt } from 'drizzle-orm';
import { AppError } from '../common/errors.js';
import { DB } from '../db/db.module.js';
import type { Db } from '../db/db.module.js';
import type { ConsentType } from '../db/schema/consents.js';
import { souvenirs } from '../db/schema/records.js';
import { subscriptions } from '../db/schema/subscriptions.js';
import { users } from '../db/schema/users.js';
import { RELATIONSHIP_STAGES } from './profile.schema.js';
import type { UserProfile } from './profile.schema.js';

@Injectable()
export class ProfileService {
  constructor(@Inject(DB) private readonly db: Db) {}

  async get(userId: string, consents: ReadonlySet<ConsentType>, now: Date): Promise<UserProfile> {
    const [[user], [souvenir], [renewing]] = await Promise.all([
      this.db.select().from(users).where(eq(users.id, userId)),
      this.db.select({ count: count() }).from(souvenirs).where(eq(souvenirs.userId, userId)),
      this.db
        .select({ nextBillingAt: subscriptions.currentPeriodEndAt })
        .from(subscriptions)
        .where(
          and(
            eq(subscriptions.userId, userId),
            eq(subscriptions.status, 'active'),
            eq(subscriptions.autoRenewEnabled, true),
            gt(subscriptions.currentPeriodEndAt, now),
          ),
        )
        .orderBy(desc(subscriptions.currentPeriodEndAt))
        .limit(1),
    ]);
    // 로그인 확인과 이 조회 사이에 탈퇴가 끝난 경우입니다.
    if (!user) throw new AppError('UNAUTHORIZED');
    return {
      id: user.id,
      callName: user.callName,
      tone: user.tone,
      timezone: user.timezone,
      callMinute: user.callMinute,
      weeklyGoalDays: user.weeklyGoalDays,
      plan: user.plan,
      trialEndsServiceDate: user.trialEndsServiceDate,
      totalReflectedDays: user.totalReflectedDays,
      relationshipStage: relationshipStageOf(user.totalReflectedDays),
      onboardingCompletedAt: user.onboardingCompletedAt?.toISOString() ?? null,
      voiceConsentGranted: consents.has('voice_processing'),
      memoryConsentGranted: consents.has('memory_storage'),
      calendarConsentGranted: consents.has('calendar_read'),
      souvenirCount: souvenir.count,
      nextBillingAt: renewing?.nextBillingAt.toISOString() ?? null,
    };
  }
}

export function relationshipStageOf(totalReflectedDays: number): UserProfile['relationshipStage'] {
  const reached = RELATIONSHIP_STAGES.filter(({ fromDays }) => totalReflectedDays >= fromDays);
  return (reached.at(-1) ?? RELATIONSHIP_STAGES[0]).stage;
}
