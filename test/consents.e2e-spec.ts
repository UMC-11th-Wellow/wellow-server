import { Controller, Get, Logger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { and, eq } from 'drizzle-orm';
import request from 'supertest';
import type { Db } from '../src/db/db.module.js';
import * as schema from '../src/db/schema/index.js';
import type { ConsentType } from '../src/db/schema/consents.js';
import type { Consent } from '../src/me/consents.schema.js';
import { createTestApp } from './app.js';
import { createTestDb } from './db.js';

@Controller('anything')
class AnythingController {
  @Get()
  get(): void {}
}

const { CONSENT_TYPES, consentDocuments, userConsents, users } = schema;
const DRAFT = '2026-12-29-draft';

describe('동의', () => {
  let app: NestExpressApplication;
  let db: Db;
  let count = 0;

  beforeAll(async () => {
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    db = await createTestDb();
    app = await createTestApp({ db, controllers: [AnythingController] });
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

    it('다른 사용자의 동의는 섞이지 않고, 로그인하지 않으면 401을 준다', async () => {
      const [mine, other] = [await join(), await join()];
      await record(other, 'terms', true, '2027-01-01T00:00:00Z');
      expect(await stateOf(mine, 'terms')).toMatchObject({ granted: false });
      await request(app.getHttpServer()).get('/v1/me/consents').expect(401);
    });
  });

  describe('저장', () => {
    const put = (user: User, items: object[]) =>
      request(app.getHttpServer()).put('/v1/me/consents').set(user.headers).send({ items });
    const agree = (consentType: ConsentType, documentVersion = DRAFT) => ({
      consentType,
      granted: true,
      documentVersion,
    });
    const revoke = (consentType: ConsentType) => ({ consentType, granted: false });
    const REQUIRED = [agree('terms'), agree('privacy'), agree('age_19_plus')];
    const recordsOf = (user: User) => db.select().from(userConsents).where(eq(userConsents.userId, user.id));

    it('필수 동의를 모두 마쳐야 다른 API를 쓸 수 있다', async () => {
      const user = await join();
      const anything = () => request(app.getHttpServer()).get('/v1/anything').set(user.headers);
      await put(user, REQUIRED.slice(0, 2)).expect(200);
      const { body } = await anything().expect(403);
      expect(body).toMatchObject({ code: 'CONSENT_REQUIRED', result: { requiredConsents: ['age_19_plus'] } });
      await put(user, REQUIRED.slice(2)).expect(200);
      await anything().expect(200);
    });

    it('저장하면 바뀐 상태를 돌려주고 기록은 한 줄씩 쌓인다', async () => {
      const user = await join();
      const { body } = await put(user, [agree('marketing_push')])
        .set('User-Agent', 'a'.repeat(300))
        .expect(200);
      expect(body.result.items).toHaveLength(7);
      expect(await stateOf(user, 'marketing_push')).toMatchObject({ granted: true, agreedVersion: DRAFT });
      await put(user, [revoke('marketing_push')]).expect(200);
      expect(await stateOf(user, 'marketing_push')).toMatchObject({ granted: false, agreedVersion: DRAFT });
      const records = await recordsOf(user);
      expect(records).toHaveLength(2);
      expect(records.map((item) => item.userAgent?.length)).toContain(255);
    });

    it('하나라도 받을 수 없으면 아무것도 저장하지 않는다', async () => {
      const user = await join();
      const cases = [
        [agree('memory_storage', 'nope'), 400, 'CONSENT_VERSION_NOT_SUPPORTED'],
        [revoke('terms'), 400, 'REQUIRED_CONSENT_NOT_REVOCABLE'],
        [agree('calendar_read'), 403, 'PLAN_PLUS_REQUIRED'],
      ] as const;
      for (const [item, status, code] of cases) {
        const { body } = await put(user, [agree('marketing_push'), item]).expect(status);
        expect(body.code).toBe(code);
      }
      expect(await recordsOf(user)).toEqual([]);
    });

    it('아직 시행하지 않았거나 끝난 문서로는 동의할 수 없고, 지금 버전을 알려 준다', async () => {
      const user = await join();
      const base = { consentType: 'memory_storage', title: '메모리 저장', required: false } as const;
      await db.insert(consentDocuments).values([
        { ...base, version: 'future', effectiveFrom: '2099-01-01' },
        { ...base, version: 'ended', effectiveFrom: '2026-01-01', retiredAt: new Date('2026-06-01') },
      ]);
      for (const version of ['future', 'ended']) {
        const { body } = await put(user, [agree('memory_storage', version)]).expect(400);
        expect(body.result).toEqual({ consentType: 'memory_storage', currentVersion: DRAFT });
      }
    });

    it('체험이나 플러스면 캘린더 읽기에 동의할 수 있다', async () => {
      const user = await join();
      await db.update(users).set({ plan: 'plus' }).where(eq(users.id, user.id));
      await put(user, [agree('calendar_read')]).expect(200);
    });

    it('메모리 저장을 철회하면 내 기억만 지운다', async () => {
      const [user, other] = [await join(), await join()];
      for (const { id: userId } of [user, other]) {
        await db.insert(schema.memories).values({
          userId,
          layer: schema.MEMORY_LAYERS[0],
          text: '산책을 좋아한다',
          createdOn: '2027-01-01',
          updatedOn: '2027-01-01',
        });
      }
      const agreed = await put(user, [agree('memory_storage')]).expect(200);
      expect(agreed.body.result.purgedDataScopes).toEqual([]);
      const revoked = await put(user, [revoke('memory_storage')]).expect(200);
      expect(revoked.body.result.purgedDataScopes).toEqual(['memories', 'call_transcripts']);
      const left = await db.select().from(schema.memories);
      expect(left.map((memory) => memory.userId)).toEqual([other.id]);
    });

    it('마케팅 수신을 철회하면 새 소식 알림도 꺼진다', async () => {
      const user = await join();
      const mine = eq(schema.notificationSettings.userId, user.id);
      await db.update(schema.notificationSettings).set({ newsEnabled: true }).where(mine);
      await put(user, [revoke('marketing_push')]).expect(200);
      const [settings] = await db.select().from(schema.notificationSettings).where(mine);
      expect(settings.newsEnabled).toBe(false);
    });

    it('형식이 틀리면 400, 로그인하지 않으면 401을 준다', async () => {
      const user = await join();
      const { documentVersion: _, ...withoutVersion } = agree('terms');
      const wrong = [[], [withoutVersion], [agree('terms'), agree('terms')], [{ consentType: 'x', granted: false }]];
      for (const items of wrong) await put(user, items).expect(400);
      await request(app.getHttpServer()).put('/v1/me/consents').send({ items: REQUIRED }).expect(401);
    });
  });
});
