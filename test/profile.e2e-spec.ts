import { Logger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { and, eq } from 'drizzle-orm';
import request from 'supertest';
import type { Db } from '../src/db/db.module.js';
import { consentDocuments, souvenirs, subscriptions, userConsents, users } from '../src/db/schema/index.js';
import { UserProfileSchema } from '../src/me/profile.schema.js';
import { createTestApp } from './app.js';
import { createTestDb } from './db.js';

const DRAFT = '2026-12-29-draft';

describe('내 정보', () => {
  let app: NestExpressApplication;
  let db: Db;
  let count = 0;

  beforeAll(async () => {
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    db = await createTestDb();
    app = await createTestApp({ db });
  });
  afterAll(() => app.close());

  async function join() {
    const { body } = await request(app.getHttpServer())
      .post('/v1/auth/social')
      .set('X-Forwarded-For', `203.0.113.${++count}`)
      .send({ provider: 'kakao', accessToken: `profile-user-${count}` })
      .expect(200);
    const { accessToken, user } = body.result as { accessToken: string; user: { id: string } };
    return { id: user.id, headers: { Authorization: `Bearer ${accessToken}` } };
  }
  type User = Awaited<ReturnType<typeof join>>;
  const get = (user: User) => request(app.getHttpServer()).get('/v1/me').set(user.headers);

  describe('조회', () => {
    it('필수 동의 전에도 로그인한 사용자의 프로필을 돌려준다', async () => {
      const user = await join();
      const { body } = await get(user).expect(200);
      expect(body).toEqual({
        isSuccess: true,
        code: 'OK',
        message: '요청에 성공했어요.',
        result: {
          id: user.id,
          callName: null,
          tone: 'friendly',
          timezone: 'Asia/Seoul',
          callMinute: 1320,
          weeklyGoalDays: 4,
          plan: 'free',
          trialEndsServiceDate: null,
          totalReflectedDays: 0,
          relationshipStage: 'first_met',
          onboardingCompletedAt: null,
          voiceConsentGranted: false,
          memoryConsentGranted: false,
          calendarConsentGranted: false,
          souvenirCount: 0,
          nextBillingAt: null,
        },
      });
      expect(UserProfileSchema.safeParse(body.result).success).toBe(true);
    });

    it('토큰이 없거나 잘못되면 401을 준다', async () => {
      for (const authorization of ['', 'Bearer invalid']) {
        const response = request(app.getHttpServer()).get('/v1/me');
        if (authorization) response.set('Authorization', authorization);
        const { body } = await response.expect(401);
        expect(body.code).toBe('UNAUTHORIZED');
      }
    });

    it('본인의 회고 일수로 관계를 계산하고 배치한 기념품과 배치하지 않은 기념품을 모두 센다', async () => {
      const [mine, other] = [await join(), await join()];
      await db.update(users).set({ callName: '웰리', totalReflectedDays: 21 }).where(eq(users.id, mine.id));
      const keepsake = { itemCode: 'test-item', triggerKind: 'first_7_days', wellyMessage: '함께한 날' } as const;
      await db.insert(souvenirs).values([
        { ...keepsake, userId: mine.id, awardedServiceDate: '2027-01-01', placedSlot: 1 },
        { ...keepsake, userId: mine.id, awardedServiceDate: '2027-01-02' },
        { ...keepsake, userId: other.id, awardedServiceDate: '2027-01-01' },
      ]);
      await db.insert(userConsents).values([
        { userId: mine.id, consentType: 'memory_storage', documentVersion: DRAFT, granted: true },
        { userId: other.id, consentType: 'calendar_read', documentVersion: DRAFT, granted: true },
      ]);

      const { body } = await get(mine).expect(200);
      expect(body.result).toMatchObject({
        id: mine.id,
        callName: '웰리',
        totalReflectedDays: 21,
        relationshipStage: 'getting_close',
        souvenirCount: 2,
        memoryConsentGranted: true,
        calendarConsentGranted: false,
      });
    });

    it('음성 동의는 대체 문서 시행 전까지 유효하고 시행되면 다시 받아야 한다', async () => {
      const user = await join();
      await db
        .insert(userConsents)
        .values({ userId: user.id, consentType: 'voice_processing', documentVersion: DRAFT, granted: true });
      const voiceDraft = and(eq(consentDocuments.consentType, 'voice_processing'), eq(consentDocuments.version, DRAFT));
      const next = and(eq(consentDocuments.consentType, 'voice_processing'), eq(consentDocuments.version, 'next'));
      await db.insert(consentDocuments).values({
        consentType: 'voice_processing',
        version: 'next',
        title: '음성 처리',
        required: false,
        effectiveFrom: '2099-01-01',
      });
      await db.update(consentDocuments).set({ retiredAt: new Date() }).where(voiceDraft);
      try {
        expect((await get(user).expect(200)).body.result.voiceConsentGranted).toBe(true);
        await db.update(consentDocuments).set({ effectiveFrom: '2026-12-30' }).where(next);
        expect((await get(user).expect(200)).body.result.voiceConsentGranted).toBe(false);
      } finally {
        await db.update(consentDocuments).set({ retiredAt: null }).where(voiceDraft);
        await db.delete(consentDocuments).where(next);
      }
    });

    it('본인의 자동 갱신 중인 활성 구독에서 조회 시각보다 미래인 결제일만 돌려준다', async () => {
      const [mine, other] = [await join(), await join()];
      const now = new Date();
      const future = new Date(now.getTime() + 60_000);
      const subscription = { productId: 'wellow.plus', currentPeriodEndAt: future } as const;
      await db.insert(subscriptions).values([
        { ...subscription, userId: mine.id, originalTransactionId: 'mine', status: 'active' },
        { ...subscription, userId: mine.id, originalTransactionId: 'off', status: 'active', autoRenewEnabled: false },
        { ...subscription, userId: mine.id, originalTransactionId: 'cancel', status: 'canceled_pending_expiry' },
        { ...subscription, userId: other.id, originalTransactionId: 'other', status: 'active' },
      ]);
      const renewing = eq(subscriptions.originalTransactionId, 'mine');
      const billingAt = async () => (await get(mine).expect(200)).body.result.nextBillingAt;

      vi.useFakeTimers({ toFake: ['Date'], now });
      try {
        expect(await billingAt()).toBe(future.toISOString());
        await db.update(subscriptions).set({ currentPeriodEndAt: now }).where(renewing);
        expect(await billingAt()).toBeNull();
        await db
          .update(subscriptions)
          .set({ currentPeriodEndAt: new Date(now.getTime() - 1) })
          .where(renewing);
        expect(await billingAt()).toBeNull();
      } finally {
        vi.useRealTimers();
      }
    });
  });
});
