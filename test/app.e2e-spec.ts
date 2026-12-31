import { Body, Controller, Delete, Logger, Post } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { z } from 'zod';
import { AppModule } from '../src/app.module.js';
import { setupApp } from '../src/app.setup.js';
import { Public } from '../src/auth/auth.guard.js';
import { DB } from '../src/db/db.module.js';
import { REDIS } from '../src/redis/redis.module.js';
import { createTestRedis } from './redis.js';

const EchoSchema = z.strictObject({ name: z.string().min(1) });

@Controller('echo')
class EchoController {
  @Post()
  @Public()
  echo(@Body({ schema: EchoSchema }) body: z.infer<typeof EchoSchema>) {
    return body;
  }

  @Delete()
  @Public()
  remove(): void {}
}

describe('앱 공통 설정', () => {
  const execute = vi.fn();
  const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  let app: NestExpressApplication;

  beforeAll(async () => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const db = { execute, $client: { end: vi.fn() } };
    const module = await Test.createTestingModule({ imports: [AppModule], controllers: [EchoController] })
      .overrideProvider(DB)
      .useValue(db)
      .overrideProvider(REDIS)
      .useValue(createTestRedis())
      .compile();
    app = module.createNestApplication<NestExpressApplication>();
    setupApp(app, { devTools: true });
    await app.init();
  });

  afterAll(() => app.close());

  it('DB가 살아 있으면 health가 200을 준다', async () => {
    execute.mockResolvedValueOnce({ rows: [] });
    await request(app.getHttpServer())
      .get('/v1/health')
      .expect(200, { isSuccess: true, code: 'OK', message: '요청에 성공했어요.', result: { status: 'ok' } });
  });

  it('돌려줄 내용이 없는 성공도 필드가 같고 result는 null이다', async () => {
    await request(app.getHttpServer())
      .delete('/v1/echo')
      .expect(200, { isSuccess: true, code: 'OK', message: '요청에 성공했어요.', result: null });
  });

  it('DB에 연결할 수 없으면 health가 503을 준다', async () => {
    execute.mockRejectedValueOnce(new Error('connection refused'));
    const { body } = await request(app.getHttpServer()).get('/v1/health').expect(503);
    expect(body).toMatchObject({ isSuccess: false, code: 'SERVICE_UNAVAILABLE', result: null });
  });

  it('없는 경로도 같은 오류 형식으로 답하고, 헤더의 requestId로 로그를 찾을 수 있다', async () => {
    const { body, headers } = await request(app.getHttpServer()).get('/v1/nope?q=secret').expect(404);
    expect(body).toEqual({ isSuccess: false, code: 'NOT_FOUND', message: '찾을 수 없어요.', result: null });
    expect(headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    expect(headers['x-powered-by']).toBeUndefined();
    expect(warn).toHaveBeenLastCalledWith(`${headers['x-request-id']} GET /v1/nope 404 NOT_FOUND`);
  });

  it('깨진 JSON도 같은 오류 형식으로 답한다', async () => {
    const { body } = await request(app.getHttpServer()).post('/v1/echo').type('json').send('{bad').expect(400);
    expect(body).toMatchObject({ isSuccess: false, code: 'VALIDATION_ERROR', result: null });
  });

  it('JSON 본문은 64KB까지만 받는다', async () => {
    const send = (bytes: number) =>
      request(app.getHttpServer())
        .post('/v1/echo')
        .send({ name: 'a'.repeat(bytes - '{"name":""}'.length) });
    await send(64 * 1024).expect(201);
    expect((await send(64 * 1024 + 1).expect(413)).body.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('스키마에 맞지 않는 요청은 어디가 틀렸는지 알려 준다', async () => {
    const { body } = await request(app.getHttpServer()).post('/v1/echo').send({ name: '' }).expect(400);
    expect(body).toMatchObject({ isSuccess: false, code: 'VALIDATION_ERROR', result: [{ path: 'name' }] });
  });

  it('API 문서에 요청과 응답 모양이 나온다', async () => {
    const { body } = await request(app.getHttpServer()).get('/docs-json').expect(200);
    const health = body.paths['/v1/health'].get.responses['200'].content['application/json'].schema;
    expect(Object.keys(health.properties)).toEqual(['isSuccess', 'code', 'message', 'result']);
    expect(health.properties.result.properties).toHaveProperty('status');
    expect(JSON.stringify(body.paths['/v1/echo'])).toContain('"name"');
  });

  it('API 문서의 모든 API에 공통 오류 모양이 나온다', async () => {
    const { body } = await request(app.getHttpServer()).get('/docs-json').expect(200);
    const { responses } = body.paths['/v1/echo'].post;
    expect(Object.keys(responses)).toEqual(['201', '400', '413', '500', '503']);
    expect(responses['400'].content['application/json'].schema.$ref).toBe('#/components/schemas/ErrorResponse');
    const { properties } = body.components.schemas.ErrorResponse;
    expect(Object.keys(properties)).toEqual(['isSuccess', 'code', 'message', 'result']);
    expect(properties.code.enum).toContain('NOT_FOUND');
  });

  it('개발 도구를 켜면 내 컴퓨터의 웹 화면에서만 호출할 수 있다', async () => {
    const origin = async (value: string) =>
      (await request(app.getHttpServer()).get('/docs-json').set('Origin', value)).headers[
        'access-control-allow-origin'
      ];
    expect(await origin('http://localhost:5123')).toBe('http://localhost:5123');
    expect(await origin('http://localhost')).toBe('http://localhost');
    expect(await origin('http://localhost.evil.com')).toBeUndefined();
  });
});

it('개발 도구를 끄면 API 문서도, 다른 사이트의 호출도 막힌다', async () => {
  const module = await Test.createTestingModule({ controllers: [EchoController] }).compile();
  const app = module.createNestApplication<NestExpressApplication>();
  setupApp(app, { devTools: false });
  await app.init();
  const { headers } = await request(app.getHttpServer())
    .get('/docs')
    .set('Origin', 'http://localhost:5123')
    .expect(404);
  expect(headers['access-control-allow-origin']).toBeUndefined();
  await app.close();
});
