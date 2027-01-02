import { Inject, Injectable } from '@nestjs/common';
import { and, count, desc, eq, gt, sql } from 'drizzle-orm';
import { AppError } from '../common/errors.js';
import { DB } from '../db/db.module.js';
import type { Db } from '../db/db.module.js';
import type { ConsentType } from '../db/schema/consents.js';
import { souvenirs } from '../db/schema/records.js';
import { subscriptions } from '../db/schema/subscriptions.js';
import { users } from '../db/schema/users.js';
import { RELATIONSHIP_STAGES } from './profile.schema.js';
import type { UpdateProfile, UserProfile } from './profile.schema.js';

@Injectable()
export class ProfileService {
  constructor(@Inject(DB) private readonly db: Db) {}

  async get(
    userId: string,
    consents: ReadonlySet<ConsentType>,
    now: Date,
    db: Pick<Db, 'select'> = this.db,
  ): Promise<UserProfile> {
    const [[user], [souvenir], [renewing]] = await Promise.all([
      db.select().from(users).where(eq(users.id, userId)),
      db.select({ count: count() }).from(souvenirs).where(eq(souvenirs.userId, userId)),
      db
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
    if (user.status === 'deleting') throw new AppError('ACCOUNT_DELETING');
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

  update(userId: string, patch: UpdateProfile, consents: ReadonlySet<ConsentType>, now: Date): Promise<UserProfile> {
    const { completeOnboarding, ...settings } = patch;
    if (!completeOnboarding && Object.keys(settings).length === 0) return this.get(userId, consents, now);

    return this.db.transaction(async (tx) => {
      if (settings.timezone !== undefined) {
        // Intl이 추가로 해석하는 'PST' 같은 약어는 IANA 이름 목록에 없습니다.
        const { rows } = await tx.execute<{ valid: boolean }>(sql`
          select exists (
            select 1 from pg_timezone_names where lower(name) = ${settings.timezone.toLowerCase()}
          ) as valid
        `);
        if (!rows[0]?.valid) {
          throw new AppError('VALIDATION_ERROR', [{ path: 'timezone', message: '올바른 IANA 시간대를 보내 주세요.' }]);
        }
      }

      await tx
        .update(users)
        .set({
          ...settings,
          // 행 잠금을 기다린 요청도 먼저 저장된 완료 시각을 유지합니다.
          onboardingCompletedAt: completeOnboarding
            ? sql`coalesce(${users.onboardingCompletedAt}, ${now.toISOString()}::timestamptz)`
            : undefined,
        })
        .where(eq(users.id, userId));
      return this.get(userId, consents, now, tx);
    });
  }
}

export function relationshipStageOf(totalReflectedDays: number): UserProfile['relationshipStage'] {
  const reached = RELATIONSHIP_STAGES.filter(({ fromDays }) => totalReflectedDays >= fromDays);
  return (reached.at(-1) ?? RELATIONSHIP_STAGES[0]).stage;
}
