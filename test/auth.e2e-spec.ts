import { Controller, Get, Logger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { CurrentUser } from '../src/auth/auth.guard.js';
import type { LoginUser } from '../src/auth/auth.guard.js';
import { toCallName } from '../src/auth/auth.service.js';
import type { Db } from '../src/db/db.module.js';
import * as schema from '../src/db/schema/index.js';
import { AllowWithoutConsent } from '../src/me/consent.guard.js';
import { relationshipStageOf } from '../src/me/profile.service.js';
import type { Redis } from '../src/redis/redis.module.js';
import { createTestApp } from './app.js';
import { createTestDb } from './db.js';
import { createTestRedis } from './redis.js';

@Controller('whoami')
class WhoAmIController {
  @Get()
  @AllowWithoutConsent()
  get(@CurrentUser() user: LoginUser) {
    return user;
  }
}

describe('소셜 로그인', () => {
  let app: NestExpressApplication;
  let db: Db;
  let redis: Redis;
  let ip = 0;
  const logs = [
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined),
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined),
  ];

  beforeAll(async () => {
    db = await createTestDb();
    redis = createTestRedis();
    app = await createTestApp({ db, redis, controllers: [WhoAmIController] });
  });
  afterAll(() => app.close());
  afterEach(() => vi.useRealTimers());

  // 속도 제한에 걸리지 않게 요청마다 다른 IP에서 온 것으로 합니다.
  const post = (body: object) =>
    request(app.getHttpServer()).post('/v1/auth/social').set('X-Forwarded-For', `203.0.113.${++ip}`).send(body);
  const login = async (accessToken: string, body: object = {}) =>
    (await post({ provider: 'kakao', accessToken, ...body }).expect(200)).body.result;
  const whoAmI = (token?: string) => {
    const call = request(app.getHttpServer()).get('/v1/whoami');
    return token === undefined ? call : call.set('Authorization', `Bearer ${token}`);
  };

  it('처음이면 가입하고, 다시 로그인하면 같은 사용자다', async () => {
    const first = await login('signup');
    expect(first).toMatchObject({
      isNewUser: true,
      requiresConsents: true,
      user: { callName: null, tone: 'friendly', callMinute: 1320, plan: 'free', relationshipStage: 'first_met' },
    });
    const again = await login('signup');
    expect(again).toMatchObject({ isNewUser: false, user: { id: first.user.id } });
    const settings = await db
      .select()
      .from(schema.notificationSettings)
      .where(eq(schema.notificationSettings.userId, first.user.id));
    expect(settings).toHaveLength(1);
  });

  it('같은 계정이 동시에 처음 로그인해도 한 명만 만든다', async () => {
    const results = await Promise.all([1, 2, 3].map(() => login('signup-race')));
    expect(new Set(results.map((result) => result.user.id)).size).toBe(1);
    expect(results.filter((result) => result.isNewUser)).toHaveLength(1);
  });

  it('제공자가 다르면 ID가 같아도 다른 사용자다', async () => {
    const kakao = await login('same-id');
    const { body } = await post({ provider: 'google', idToken: 'same-id' }).expect(200);
    expect(body.result.user.id).not.toBe(kakao.user.id);
  });

  it('소셜 이름은 저장하지 않고 10자까지만 돌려준다', async () => {
    const { user, suggestedCallName } = await login('name', { suggestedName: '웰로우를사랑하는사람들' });
    expect(suggestedCallName).toBe('웰로우를사랑하는사람');
    expect(user.callName).toBeNull();
    expect((await login('name')).suggestedCallName).toBeNull();
  });

  it.each([
    ['NUL', '웰리\0'],
    ['단독 서러게이트', '웰리\uD800'],
  ])('저장할 수 없는 문자가 있는 소셜 이름으로도 온보딩을 건너뛸 수 있다 (%s)', async (label, suggestedName) => {
    const { accessToken, suggestedCallName } = await login(`invalid-suggested-name-${label}`, { suggestedName });
    expect(suggestedCallName).toBeNull();

    const authorization = `Bearer ${accessToken}`;
    const items = schema.REQUIRED_CONSENT_TYPES.map((consentType) => ({
      consentType,
      granted: true,
      documentVersion: '2026-12-29-draft',
    }));
    await request(app.getHttpServer())
      .put('/v1/me/consents')
      .set('Authorization', authorization)
      .send({ items })
      .expect(200);

    const { body } = await request(app.getHttpServer())
      .patch('/v1/me')
      .set('Authorization', authorization)
      .send({ completeOnboarding: true })
      .expect(200);
    expect(body.result).toMatchObject({ callName: null, onboardingCompletedAt: expect.any(String) });
  });

  it('필수 동의를 마친 뒤에도 이름을 정하거나 온보딩을 마칠 때까지 소셜 이름을 돌려준다', async () => {
    const { user } = await login('name-until');
    const documents = await db.select().from(schema.consentDocuments).where(eq(schema.consentDocuments.required, true));
    await db.insert(schema.userConsents).values(
      documents.map(({ consentType, version }) => ({
        userId: user.id,
        consentType,
        documentVersion: version,
        granted: true,
      })),
    );
    const loginAfter = async (values: { callName: string | null; onboardingCompletedAt: Date | null }) => {
      await db.update(schema.users).set(values).where(eq(schema.users.id, user.id));
      return login('name-until', { suggestedName: '웰리' });
    };
    expect(await loginAfter({ callName: null, onboardingCompletedAt: null })).toMatchObject({
      requiresConsents: false,
      suggestedCallName: '웰리',
    });
    expect((await loginAfter({ callName: '조이', onboardingCompletedAt: null })).suggestedCallName).toBeNull();
    expect((await loginAfter({ callName: null, onboardingCompletedAt: new Date() })).suggestedCallName).toBeNull();
  });

  it('성공하면 이 API의 코드와 문구로 답한다', async () => {
    const { body } = await post({ provider: 'kakao', accessToken: 'success-code' }).expect(200);
    expect(body).toMatchObject({ isSuccess: true, code: 'AUTH_LOGIN_SUCCESS', message: '로그인했어요.' });
  });

  it('로그인한 토큰으로 내 요청임을 확인한다', async () => {
    const { accessToken, user } = await login('me');
    const { body } = await whoAmI(accessToken).expect(200);
    expect(body.result).toEqual({ id: user.id, plan: 'free', timezone: 'Asia/Seoul' });
  });

  it('토큰이 없거나 틀리거나, 리프레시 토큰이거나, 30분이 지났으면 401 UNAUTHORIZED를 준다', async () => {
    const { accessToken, refreshToken } = await login('bad-token');
    for (const token of [undefined, 'x', `${accessToken}x`, refreshToken]) {
      expect((await whoAmI(token).expect(401)).body.code).toBe('UNAUTHORIZED');
    }
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 31 * 60 * 1000 });
    expect((await whoAmI(accessToken).expect(401)).body.code).toBe('UNAUTHORIZED');
  });

  it('다른 기기에서 로그인하면 이전 기기는 바로 로그아웃되고 푸시도 꺼진다', async () => {
    const old = await login('device', { deviceId: 'old' });
    const add = (deviceId: string) =>
      db.insert(schema.deviceTokens).values({ userId: old.user.id, deviceId, tokenType: 'apns', token: deviceId });
    await add('old');
    await add('new');
    const current = await login('device', { deviceId: 'new' });

    expect((await whoAmI(old.accessToken).expect(401)).body.code).toBe('AUTH_LOGGED_IN_ELSEWHERE');
    await whoAmI(current.accessToken).expect(200);
    const tokens = await db.select().from(schema.deviceTokens).where(eq(schema.deviceTokens.userId, old.user.id));
    expect(Object.fromEntries(tokens.map((token) => [token.deviceId, token.isActive]))).toEqual({
      old: false,
      new: true,
    });
  });

  it('로그인을 저장하지 못하면 503을 주고 이전 기기는 로그인도 푸시도 그대로다', async () => {
    const old = await login('start-fails', { deviceId: 'old' });
    const mine = eq(schema.deviceTokens.userId, old.user.id);
    await db
      .insert(schema.deviceTokens)
      .values({ userId: old.user.id, deviceId: 'old', tokenType: 'apns', token: 'start-fails' });
    const set = vi.spyOn(redis, 'set').mockRejectedValueOnce(new Error('down'));
    await post({ provider: 'kakao', accessToken: 'start-fails', deviceId: 'new' }).expect(503);
    set.mockRestore();
    await whoAmI(old.accessToken).expect(200);
    expect(await db.select().from(schema.deviceTokens).where(mine)).toMatchObject([{ isActive: true }]);
  });

  it('한 사용자가 1분에 300번을 넘으면 429를 준다', async () => {
    const now = new Date('2027-01-03T00:00:00Z');
    vi.useFakeTimers({ toFake: ['Date'], now });
    const { accessToken, user } = await login('user-limit');
    await redis.set(`rateLimit:user:${user.id}:${now.getTime() / 60_000}`, '299');
    await whoAmI(accessToken).expect(200);
    const { body, headers } = await whoAmI(accessToken).expect(429);
    expect(body.code).toBe('RATE_LIMITED');
    expect(headers['retry-after']).toBe('60');
  });

  it('탈퇴 처리 중이면 로그인도 요청도 403을 준다', async () => {
    const { accessToken, user } = await login('deleting');
    await db
      .update(schema.users)
      .set({ status: 'deleting', deletionRequestedAt: new Date() })
      .where(eq(schema.users.id, user.id));
    expect((await whoAmI(accessToken).expect(403)).body.code).toBe('ACCOUNT_DELETING');
    expect((await post({ provider: 'kakao', accessToken: 'deleting' }).expect(403)).body.code).toBe('ACCOUNT_DELETING');
  });

  describe('토큰 재발급', () => {
    const refresh = (refreshToken: string) =>
      request(app.getHttpServer()).post('/v1/auth/refresh').send({ refreshToken });
    const codeOf = async (refreshToken: string) => (await refresh(refreshToken).expect(401)).body.code;

    it('두 토큰을 새로 주고 이전 리프레시 토큰은 못 쓰게 한다', async () => {
      const old = await login('refresh');
      const { body } = await refresh(old.refreshToken).expect(200);
      expect(body.code).toBe('AUTH_REFRESH_SUCCESS');
      expect(Object.keys(body.result).sort()).toEqual(['accessToken', 'refreshToken']);
      await whoAmI(body.result.accessToken).expect(200);
      expect(await codeOf(old.refreshToken)).toBe('AUTH_INVALID_REFRESH_TOKEN');
      // 이미 바꾼 토큰을 다시 보내도 지금 로그인은 그대로입니다.
      await refresh(body.result.refreshToken).expect(200);
    });

    it('바꾼 지 1분이 지난 토큰이 다시 오면, 그 뒤에 또 재발급받았어도 액세스 토큰까지 바로 끊는다', async () => {
      const start = new Date('2027-01-04T00:00:00Z').getTime();
      vi.useFakeTimers({ toFake: ['Date'], now: start });
      const next = async (token: string) => (await refresh(token).expect(200)).body.result.refreshToken as string;
      const first = (await login('refresh-reuse')).refreshToken as string;
      const second = await next(first);
      vi.setSystemTime(start + 50_000);
      const third = await next(second);
      // 1분 안에 다시 온 토큰은 앱이 겹쳐 보낸 것일 수 있어 거절만 합니다.
      expect(await codeOf(first)).toBe('AUTH_INVALID_REFRESH_TOKEN');
      const fourth = (await refresh(third).expect(200)).body.result;
      await whoAmI(fourth.accessToken).expect(200);

      vi.setSystemTime(start + 61_000);
      expect(await codeOf(first)).toBe('AUTH_INVALID_REFRESH_TOKEN');
      expect(await codeOf(fourth.refreshToken)).toBe('AUTH_INVALID_REFRESH_TOKEN');
      await whoAmI(fourth.accessToken).expect(401);
    });

    it('재발급받으면 그때부터 다시 30일 동안 쓸 수 있다', async () => {
      const day = 24 * 60 * 60 * 1000;
      const start = new Date('2027-01-05T00:00:00Z').getTime();
      vi.useFakeTimers({ toFake: ['Date'], now: start });
      const { refreshToken } = await login('refresh-extend');
      vi.setSystemTime(start + 20 * day);
      const { body } = await refresh(refreshToken).expect(200);
      vi.setSystemTime(start + 40 * day);
      await refresh(body.result.refreshToken).expect(200);
    });

    it('같은 토큰으로 동시에 요청하면 하나만 성공한다', async () => {
      const { refreshToken } = await login('refresh-race');
      const responses = await Promise.all([1, 2, 3].map(() => refresh(refreshToken)));
      expect(responses.filter((response) => response.status === 200)).toHaveLength(1);
    });

    it('다른 기기에서 로그인했으면 그렇게 알려 준다', async () => {
      const old = await login('refresh-elsewhere');
      await login('refresh-elsewhere');
      expect(await codeOf(old.refreshToken)).toBe('AUTH_LOGGED_IN_ELSEWHERE');
    });

    it('탈퇴 처리 중이면 403을, 이미 지워진 계정이면 401을 준다', async () => {
      const { refreshToken, user } = await login('refresh-deleting');
      const mine = eq(schema.users.id, user.id);
      await db.update(schema.users).set({ status: 'deleting', deletionRequestedAt: new Date() }).where(mine);
      expect((await refresh(refreshToken).expect(403)).body.code).toBe('ACCOUNT_DELETING');
      await db.delete(schema.users).where(mine);
      expect(await codeOf(refreshToken)).toBe('AUTH_INVALID_REFRESH_TOKEN');
    });

    it('액세스 토큰, 틀린 토큰, 로그아웃한 토큰, 30일이 지난 토큰은 거절한다', async () => {
      const { accessToken, refreshToken, user } = await login('refresh-bad');
      expect(await codeOf(accessToken)).toBe('AUTH_INVALID_REFRESH_TOKEN');
      expect(await codeOf('x')).toBe('AUTH_INVALID_REFRESH_TOKEN');
      vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 31 * 24 * 60 * 60 * 1000 });
      expect(await codeOf(refreshToken)).toBe('AUTH_INVALID_REFRESH_TOKEN');
      vi.useRealTimers();
      await redis.del(`refreshToken:${user.id}`);
      expect(await codeOf(refreshToken)).toBe('AUTH_INVALID_REFRESH_TOKEN');
    });
  });

  it('Redis에는 토큰 원문을 두지 않고, 로그에도 토큰을 남기지 않는다', async () => {
    const { user, accessToken, refreshToken } = await login('secret-token');
    const saved = String(await redis.get(`refreshToken:${user.id}`));
    expect(saved).toMatch(/^[0-9a-f-]{36}:[0-9a-f]{64}$/);
    await whoAmI(`${accessToken}x`).expect(401);
    const logged = JSON.stringify(logs.map((log) => log.mock.calls));
    for (const token of [accessToken, refreshToken, 'secret-token']) expect(logged).not.toContain(token);
  });

  it('Redis가 답하지 않으면 통과시키지 않고 503을 준다', async () => {
    const { accessToken } = await login('redis-down');
    const get = vi.spyOn(redis, 'get').mockRejectedValue(new Error('down'));
    await whoAmI(accessToken).expect(503);
    get.mockRestore();
  });

  it('재발급은 같은 IP에서 1분에 60번까지만 받는다', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-02T00:00:00Z') });
    const attempt = () => request(app.getHttpServer()).post('/v1/auth/refresh').send({ refreshToken: 'x' });
    for (let i = 0; i < 60; i++) await attempt().expect(401);
    await attempt().expect(429);
  });

  it('제공자마다 필요한 값이 없으면 400을 준다', async () => {
    for (const body of [{}, { provider: 'naver', idToken: 'x' }, { provider: 'kakao', idToken: 'x' }]) {
      await post(body).expect(400);
    }
  });

  it('같은 IP에서 1분에 10번을 넘으면 429를 준다', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-01T00:00:00Z') });
    const attempt = () => request(app.getHttpServer()).post('/v1/auth/social').send({});
    for (let i = 0; i < 10; i++) await attempt();
    await attempt().expect(429);
  });
});

it('부르는 이름은 글자가 깨지지 않게 10자로 줄인다', () => {
  expect(toCallName(undefined)).toBeNull();
  expect(toCallName('  ')).toBeNull();
  expect(toCallName(' 웰리 ')).toBe('웰리');
  expect(toCallName('가나다라마바사👨‍👩‍👧')).toBe('가나다라마바사');
});

it('함께한 날로 웰리와의 사이를 정한다', () => {
  const stages = [0, 6, 7, 21, 50, 99, 100].map(relationshipStageOf);
  expect(stages).toEqual([
    'first_met',
    'first_met',
    'getting_to_know',
    'getting_close',
    'close',
    'close',
    'best_friend',
  ]);
});
