import { Controller, Get, Logger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { setupApp } from '../src/app.setup.js';
import { secondsUntilAllowed } from '../src/common/rate-limit.js';
import { ENV } from '../src/config/config.module.js';
import { parseEnv } from '../src/config/env.js';
import { DB } from '../src/db/db.module.js';
import { REDIS } from '../src/redis/redis.module.js';
import type { Redis } from '../src/redis/redis.module.js';
import { createTestRedis } from './redis.js';

@Controller('echo')
class EchoController {
  @Get()
  echo(): void {}
}

let app: NestExpressApplication;
const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);

async function start(env: NodeJS.ProcessEnv = {}, redis = createTestRedis()) {
  const module = await Test.createTestingModule({ imports: [AppModule], controllers: [EchoController] })
    .overrideProvider(ENV)
    .useValue(parseEnv({ ...process.env, ...env }))
    .overrideProvider(DB)
    .useValue({ execute: vi.fn().mockResolvedValue({ rows: [] }), $client: { end: vi.fn() } })
    .overrideProvider(REDIS)
    .useValue(redis)
    .compile();
  app = module.createNestApplication<NestExpressApplication>();
  setupApp(app, { devTools: false });
  await app.init();
}
const get = (appVersion = '1.0.0', ip = '203.0.113.1') =>
  request(app.getHttpServer()).get('/v1/app/status').query({ platform: 'ios', appVersion }).set('X-Forwarded-For', ip);

describe('앱 상태 조회', () => {
  afterEach(() => app.close());

  it('아무것도 정하지 않았으면 업데이트도 점검도 없고, 정해지지 않은 값은 null이다', async () => {
    await start();
    const { body } = await get().expect(200);
    expect(body.result).toEqual({
      updateRequired: false,
      minimumVersion: '0.0.0',
      storeUrl: null,
      maintenance: null,
      support: { email: null, helpUrl: null },
    });
  });

  it('고객지원 연락처와 스토어 주소는 환경 변수에 적은 값이 나온다', async () => {
    const env = { SUPPORT_EMAIL: 'help@example.com', APP_STORE_URL: 'https://apps.apple.com/app/id1' };
    await start(env);
    const { body } = await get().expect(200);
    expect(body.result).toMatchObject({
      storeUrl: env.APP_STORE_URL,
      support: { email: env.SUPPORT_EMAIL, helpUrl: null },
    });
  });

  it('최소 버전보다 낮을 때만 업데이트가 필요하다고 답한다', async () => {
    await start({ APP_MINIMUM_VERSION: '1.10.0' });
    const updateRequired = async (version: string) => (await get(version).expect(200)).body.result.updateRequired;
    expect(await updateRequired('1.9.9')).toBe(true);
    expect(await updateRequired('0.20.0')).toBe(true);
    expect(await updateRequired('1.10.0')).toBe(false);
    expect(await updateRequired('1.10.1')).toBe(false);
    expect(await updateRequired('2.0.0')).toBe(false);
  });

  it('점검 중에는 앱 상태와 서버 상태만 답하고 나머지는 503 MAINTENANCE를 준다', async () => {
    await start({ MAINTENANCE_MESSAGE: '새벽 5시까지 점검해요.', MAINTENANCE_ENDS_AT: '2027-01-02T20:00:00Z' });
    const { body } = await get().expect(200);
    expect(body.result.maintenance).toEqual({ message: '새벽 5시까지 점검해요.', endsAt: '2027-01-02T20:00:00Z' });
    await request(app.getHttpServer()).get('/v1/health').expect(200);
    const blocked = await request(app.getHttpServer()).get('/v1/echo').expect(503);
    expect(blocked.body).toMatchObject({ isSuccess: false, code: 'MAINTENANCE', result: null });
  });

  it('플랫폼이나 버전이 틀리면 400을 준다', async () => {
    await start();
    for (const version of ['', '1.0', '1.0.0-beta', 'latest']) await get(version).expect(400);
    await request(app.getHttpServer()).get('/v1/app/status?appVersion=1.0.0').expect(400);
  });

  it('같은 IP에서 1분에 60번을 넘으면 429와 다시 해도 되는 시간을 준다', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-29T00:00:10Z') });
    try {
      await start();
      for (let i = 0; i < 60; i++) await get().expect(200);
      const { body, headers } = await get().expect(429);
      expect(body.code).toBe('RATE_LIMITED');
      expect(headers['retry-after']).toBe('50');
      await get('1.0.0', '203.0.113.2').expect(200);
      vi.setSystemTime(new Date('2026-12-29T00:01:00Z'));
      await get().expect(200);
    } finally {
      vi.useRealTimers();
    }
  });

  it('요청 수를 셀 수 없으면 막지 않고 경고를 남긴다', async () => {
    const broken = {
      multi: () => {
        throw new Error('secret');
      },
      destroy: vi.fn(),
    } as unknown as Redis;
    await start({}, broken);
    await get().expect(200);
    expect(warn.mock.calls.flat().join()).toContain('요청 수를 세지 못했습니다.');
    expect(warn.mock.calls.flat().join()).not.toContain('secret');
    expect(await secondsUntilAllowed(broken, 'key', 1, new Date())).toBe(0);
  });
});
