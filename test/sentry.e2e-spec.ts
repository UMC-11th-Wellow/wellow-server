import { Controller, Get, Logger, Param, Post } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { captureException, close, createTransport, flush, getClient } from '@sentry/node';
import { DrizzleQueryError } from 'drizzle-orm';
import request from 'supertest';
import { setupApp } from '../src/app.setup.js';
import { AppError } from '../src/common/errors.js';
import { startSentry } from '../src/common/sentry.js';
import { DB } from '../src/db/db.module.js';
import { HealthController } from '../src/health/health.controller.js';
import { HealthService } from '../src/health/health.service.js';

const DSN = 'http://key@localhost/1';

@Controller('fail')
class FailController {
  @Post('db/:id')
  db() {
    const cause = Object.assign(new Error('Key (email)=(secret) already exists'), { code: '23505', detail: 'secret' });
    throw new DrizzleQueryError(
      'insert into users values ($1)',
      ['meet at secret\n    at secret (/secret.js:1:2)'],
      cause,
    );
  }

  @Get('known/:kind')
  known(@Param('kind') kind: string) {
    throw new AppError(kind === 'conflict' ? 'CONFLICT' : 'MAINTENANCE');
  }

  @Get('outage')
  outage() {
    throw new AppError('SERVICE_UNAVAILABLE');
  }
}

it('DSN이 없으면 Sentry를 켜지 않는다', () => {
  startSentry({ dsn: '' });
  expect(getClient()).toBeUndefined();
});

describe('Sentry로 보내는 오류', () => {
  // 실제로 보내지 않고, 보내려던 내용 전체를 모읍니다.
  const sent: string[] = [];
  let app: NestExpressApplication;

  beforeAll(async () => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    startSentry({
      dsn: DSN,
      environment: 'test',
      transport: (options) =>
        createTransport(options, ({ body }) => {
          sent.push(typeof body === 'string' ? body : new TextDecoder().decode(body));
          return Promise.resolve({ statusCode: 200 });
        }),
    });
    const cause = Object.assign(new Error('connect ECONNREFUSED secret'), { code: 'ECONNREFUSED' });
    const module = await Test.createTestingModule({
      controllers: [FailController, HealthController],
      providers: [HealthService, { provide: DB, useValue: { execute: () => Promise.reject(cause) } }],
    }).compile();
    app = module.createNestApplication<NestExpressApplication>();
    setupApp(app, { devTools: false });
    await app.init();
  });
  beforeEach(() => void (sent.length = 0));
  afterAll(async () => {
    await app.close();
    await close();
  });

  it('예상 못 한 오류는 요청 번호로 찾을 수 있고, 요청 내용과 오류 메시지는 담기지 않는다', async () => {
    const { headers } = await request(app.getHttpServer())
      .post('/v1/fail/db/secret?q=secret')
      .set({ Authorization: 'Bearer secret', Cookie: 'session=secret', 'X-Forwarded-For': '203.0.113.7' })
      .send({ callName: 'secret' })
      .expect(500);
    await flush();

    expect(sent).toHaveLength(1);
    expect(sent[0]).not.toMatch(/secret|203\.0\.113\.7|insert into|authorization|cookie/i);
    const event = JSON.parse(sent[0].split('\n')[2]) as Record<string, unknown>;
    // Sentry가 새 항목을 덧붙이기 시작하면 여기서 알 수 있습니다.
    expect(Object.keys(event).sort()).toEqual([
      'environment',
      'event_id',
      'exception',
      'level',
      'platform',
      'sdk',
      'tags',
      'timestamp',
    ]);
    expect(event).toMatchObject({
      environment: 'test',
      tags: { requestId: headers['x-request-id'] },
      exception: { values: [{ value: 'Error(DrizzleQueryError) 23505' }] },
    });
    expect(sent[0]).toContain('sentry.e2e-spec');
  });

  it('요청 밖에서 직접 보낸 오류는 붙인 태그로 찾을 수 있고, 메시지는 담기지 않는다', async () => {
    class ApiError extends Error {
      override name = 'ApiError';
      status = 429;
    }
    captureException(new ApiError('secret'), { tags: { callId: 'call-1' } });
    await flush();

    expect(sent).toHaveLength(1);
    expect(sent[0]).not.toContain('secret');
    expect(JSON.parse(sent[0].split('\n')[2])).toMatchObject({
      tags: { callId: 'call-1' },
      exception: { values: [{ value: 'ApiError status=429' }] },
    });
  });

  it.each([
    ['/v1/fail/outage', 'AppError SERVICE_UNAVAILABLE status=503'],
    ['/v1/health', 'AppError ECONNREFUSED status=503'],
  ])('외부 서비스나 DB·Redis 장애로 던진 503은 보내고, 원인의 메시지는 담기지 않는다: %s', async (path, value) => {
    const { headers } = await request(app.getHttpServer()).get(path).expect(503);
    await flush();

    expect(sent).toHaveLength(1);
    expect(sent[0]).not.toContain('secret');
    expect(JSON.parse(sent[0].split('\n')[2])).toMatchObject({
      tags: { requestId: headers['x-request-id'] },
      exception: { values: [{ value }] },
    });
  });

  it.each(['/v1/nope', '/v1/fail/known/conflict', '/v1/fail/known/maintenance'])(
    '이미 아는 오류는 보내지 않는다: %s',
    async (path) => {
      await request(app.getHttpServer()).get(path);
      await flush();
      expect(sent).toEqual([]);
    },
  );
});
