import { Logger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { and, eq } from 'drizzle-orm';
import request from 'supertest';
import type { Db } from '../src/db/db.module.js';
import {
  consentDocuments,
  REQUIRED_CONSENT_TYPES,
  souvenirs,
  subscriptions,
  userConsents,
  users,
} from '../src/db/schema/index.js';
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

  describe('수정', () => {
    const patch = (user: User, settings: object) =>
      request(app.getHttpServer()).patch('/v1/me').set(user.headers).send(settings);

    async function joinWithConsent() {
      const user = await join();
      const items = REQUIRED_CONSENT_TYPES.map((consentType) => ({
        consentType,
        documentVersion: DRAFT,
        granted: true,
      }));
      await request(app.getHttpServer()).put('/v1/me/consents').set(user.headers).send({ items }).expect(200);
      return user;
    }

    it('토큰이 없거나 잘못되면 401을 준다', async () => {
      for (const authorization of ['', 'Bearer invalid']) {
        const response = request(app.getHttpServer()).patch('/v1/me').send({ tone: 'gentle' });
        if (authorization) response.set('Authorization', authorization);
        const { body } = await response.expect(401);
        expect(body.code).toBe('UNAUTHORIZED');
      }
    });

    it('로그인했어도 필수 동의를 마치지 않으면 403을 주고 저장하지 않는다', async () => {
      const user = await join();
      const { body } = await patch(user, { callName: '웰리' }).expect(403);
      expect(body).toMatchObject({
        code: 'CONSENT_REQUIRED',
        result: { requiredConsents: REQUIRED_CONSENT_TYPES },
      });
      expect((await get(user).expect(200)).body.result.callName).toBeNull();
    });

    it('본인의 보낸 설정만 저장하고 재조회해도 수정한 프로필과 같다', async () => {
      const [mine, other] = [await joinWithConsent(), await joinWithConsent()];
      const beforeOther = (await get(other).expect(200)).body;
      const settings = {
        callName: '😀'.repeat(10),
        tone: 'strict',
        callMinute: 1440,
        timezone: 'US/Eastern',
        weeklyGoalDays: 3,
      };

      const { body } = await patch(mine, { ...settings, callName: `  ${settings.callName}\n` }).expect(200);
      expect(body).toMatchObject({ isSuccess: true, code: 'OK', result: { id: mine.id, ...settings } });
      expect((await get(mine).expect(200)).body).toEqual(body);
      const { body: changed } = await patch(mine, { callName: null, callMinute: 360, timezone: 'UTC' }).expect(200);
      expect(changed.result).toEqual({ ...body.result, callName: null, callMinute: 360, timezone: 'UTC' });
      expect((await get(other).expect(200)).body).toEqual(beforeOther);
    });

    it('잘못된 값이 섞이면 보낸 다른 설정과 온보딩 시각도 저장하지 않는다', async () => {
      const user = await joinWithConsent();
      const before = (await get(user).expect(200)).body;
      const invalid = [
        { callName: '' },
        { callName: '   ' },
        { callName: '\n\t' },
        { callName: '가'.repeat(11) },
        { callName: '👨‍👩‍👧‍👦👨‍👩‍👧‍👦' },
        { callName: '웰리\0' },
        { callName: '\uD800' },
        { callName: 10 },
        { tone: 'polite' },
        { callMinute: 350 },
        { callMinute: 1441 },
        { callMinute: 361 },
        { callMinute: '360' },
        { timezone: 'Mars/Olympus' },
        { timezone: '+09:00' },
        { timezone: 'PST' },
        { weeklyGoalDays: 2 },
        { weeklyGoalDays: 3.5 },
        { weeklyGoalDays: 6 },
        { completeOnboarding: 'true' },
        { id: user.id },
      ];
      for (const field of invalid) {
        const { body } = await patch(user, { tone: 'strict', completeOnboarding: true, ...field }).expect(400);
        expect(body.code, JSON.stringify(field)).toBe('VALIDATION_ERROR');
      }
      const { body } = await request(app.getHttpServer())
        .patch('/v1/me')
        .set(user.headers)
        .type('json')
        .send('{"tone":')
        .expect(400);
      expect(body.code).toBe('VALIDATION_ERROR');
      expect((await get(user).expect(200)).body).toEqual(before);
    });

    it('온보딩을 다시 완료하거나 false를 보내도 처음 완료한 시각을 유지하며 다른 설정은 저장한다', async () => {
      const user = await joinWithConsent();
      const first = new Date();
      vi.useFakeTimers({ toFake: ['Date'], now: first });
      try {
        const notCompleted = await patch(user, { completeOnboarding: false }).expect(200);
        expect(notCompleted.body.result.onboardingCompletedAt).toBeNull();

        const completed = await patch(user, { completeOnboarding: true, callName: '웰리' }).expect(200);
        const onboardingCompletedAt = first.toISOString();
        expect(completed.body.result).toMatchObject({ onboardingCompletedAt, callName: '웰리' });

        vi.setSystemTime(new Date(first.getTime() + 1000));
        const repeated = await patch(user, { completeOnboarding: true, tone: 'gentle' }).expect(200);
        expect(repeated.body.result).toMatchObject({ onboardingCompletedAt, tone: 'gentle' });
        const unchanged = await patch(user, { completeOnboarding: false }).expect(200);
        expect(unchanged.body).toEqual(repeated.body);
        const omitted = await patch(user, {}).expect(200);
        expect(omitted.body).toEqual(repeated.body);
        expect((await get(user).expect(200)).body).toEqual(omitted.body);
      } finally {
        vi.useRealTimers();
      }
    });
  });
});
