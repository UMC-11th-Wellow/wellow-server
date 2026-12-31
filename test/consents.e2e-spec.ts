import { Logger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { and, eq } from 'drizzle-orm';
import request from 'supertest';
import type { Db } from '../src/db/db.module.js';
import { CONSENT_TYPES, consentDocuments, userConsents } from '../src/db/schema/index.js';
import type { ConsentType } from '../src/db/schema/consents.js';
import { ConsentsSchema } from '../src/me/consents.schema.js';
import type { Consent } from '../src/me/consents.schema.js';
import { ConsentsService } from '../src/me/consents.service.js';
import { createTestApp } from './app.js';
import { createTestDb } from './db.js';

const DRAFT = '2026-12-29-draft';

describe('동의', () => {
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
      .send({ provider: 'kakao', accessToken: `user-${count}` })
      .expect(200);
    const { accessToken, user } = body.result as { accessToken: string; user: { id: string } };
    return { id: user.id, headers: { Authorization: `Bearer ${accessToken}` } };
  }
  type User = Awaited<ReturnType<typeof join>>;

  const list = async (user: User): Promise<Consent[]> =>
    (await request(app.getHttpServer()).get('/v1/me/consents').set(user.headers).expect(200)).body.result.items;
  const stateOf = async (user: User, consentType: ConsentType) =>
    (await list(user)).find((item) => item.consentType === consentType);
  const record = (user: User, consentType: ConsentType, granted: boolean, actedAt: string) =>
    db
      .insert(userConsents)
      .values({ userId: user.id, consentType, documentVersion: DRAFT, granted, actedAt: new Date(actedAt) });

  describe('조회', () => {
    it('한 번도 고르지 않았어도 7개 항목이 모두 나온다', async () => {
      const items = await list(await join());
      expect(items.map((item) => item.consentType)).toEqual(CONSENT_TYPES);
      expect(items[0]).toEqual({
        consentType: 'terms',
        required: true,
        granted: false,
        agreedVersion: null,
        currentVersion: DRAFT,
        needsReconsent: false,
        grantedAt: null,
        revokedAt: null,
      });
    });

    it('항목마다 가장 최근 기록이 지금 상태다', async () => {
      const user = await join();
      await record(user, 'marketing_push', false, '2027-01-02T00:00:00Z');
      await record(user, 'marketing_push', true, '2027-01-01T00:00:00Z');
      await record(user, 'memory_storage', true, '2027-01-01T00:00:00Z');
      expect(await stateOf(user, 'marketing_push')).toMatchObject({
        granted: false,
        agreedVersion: DRAFT,
        grantedAt: null,
        revokedAt: '2027-01-02T00:00:00.000Z',
      });
      expect(await stateOf(user, 'memory_storage')).toMatchObject({
        granted: true,
        grantedAt: '2027-01-01T00:00:00.000Z',
        revokedAt: null,
      });
    });

    it('새 버전이 나와도 이전 버전을 끝내야 다시 동의를 받는다', async () => {
      const draft = and(eq(consentDocuments.consentType, 'voice_processing'), eq(consentDocuments.version, DRAFT));
      const next = {
        consentType: 'voice_processing',
        version: '2026-12-30',
        title: '음성 처리',
        required: false,
      } as const;
      vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 2 * 24 * 60 * 60 * 1000 });
      try {
        const later = await join();
        await record(later, 'voice_processing', true, '2027-01-01T00:00:00Z');
        await db.insert(consentDocuments).values({ ...next, effectiveFrom: '2026-12-30' });
        expect(await stateOf(later, 'voice_processing')).toMatchObject({
          granted: true,
          currentVersion: '2026-12-30',
          needsReconsent: false,
        });
        await db.update(consentDocuments).set({ retiredAt: new Date() }).where(draft);
        expect(await stateOf(later, 'voice_processing')).toMatchObject({
          granted: true,
          agreedVersion: DRAFT,
          needsReconsent: true,
        });
      } finally {
        vi.useRealTimers();
        await db.update(consentDocuments).set({ retiredAt: null }).where(draft);
        await db.delete(consentDocuments).where(eq(consentDocuments.version, '2026-12-30'));
      }
    });

    it('이전 버전을 끝냈어도 다음 버전이 시행되기 전에는 이전 동의가 유효하다', async () => {
      const user = await join();
      await record(user, 'terms', true, '2027-01-01T00:00:00Z');
      const draft = and(eq(consentDocuments.consentType, 'terms'), eq(consentDocuments.version, DRAFT));
      const next = { consentType: 'terms', version: 'next', title: '이용약관', required: true } as const;
      await db.insert(consentDocuments).values({ ...next, effectiveFrom: '2099-01-01' });
      await db.update(consentDocuments).set({ retiredAt: new Date() }).where(draft);
      try {
        const valid = () => app.get(ConsentsService).validTypes(user.id, new Date());
        expect(await list(user)).toHaveLength(7);
        expect(await stateOf(user, 'terms')).toMatchObject({ currentVersion: DRAFT, needsReconsent: false });
        expect(await valid()).toContain('terms');

        await db
          .update(consentDocuments)
          .set({ effectiveFrom: '2026-12-30' })
          .where(eq(consentDocuments.version, 'next'));
        expect(await stateOf(user, 'terms')).toMatchObject({ currentVersion: 'next', needsReconsent: true });
        expect(await valid()).not.toContain('terms');
      } finally {
        await db.update(consentDocuments).set({ retiredAt: null }).where(draft);
        await db.delete(consentDocuments).where(eq(consentDocuments.version, 'next'));
      }
    });

    it('API 문서의 응답 예시에 7개 항목이 모두 있다', () => {
      const { example } = ConsentsSchema.shape.items.meta() ?? {};
      expect(ConsentsSchema.parse({ items: example }).items.map((item) => item.consentType)).toEqual(CONSENT_TYPES);
    });

    it('다른 사용자의 동의는 섞이지 않고, 로그인하지 않으면 401을 준다', async () => {
      const [mine, other] = [await join(), await join()];
      await record(other, 'terms', true, '2027-01-01T00:00:00Z');
      expect(await stateOf(mine, 'terms')).toMatchObject({ granted: false });
      await request(app.getHttpServer()).get('/v1/me/consents').expect(401);
    });
  });
});
