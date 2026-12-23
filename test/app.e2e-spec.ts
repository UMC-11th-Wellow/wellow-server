import { Body, Controller, Logger, Post } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { z } from 'zod';
import { AppModule } from '../src/app.module.js';
import { setupApp } from '../src/app.setup.js';
import { DB } from '../src/db/db.module.js';

const EchoSchema = z.strictObject({ name: z.string().min(1) });

@Controller('echo')
class EchoController {
  @Post()
  echo(@Body({ schema: EchoSchema }) body: z.infer<typeof EchoSchema>) {
    return body;
  }
}

describe('앱 공통 설정', () => {
  const execute = vi.fn();
  let app: INestApplication<App>;

  beforeAll(async () => {
    const db = { execute, $client: { end: vi.fn() } };
    const module = await Test.createTestingModule({ imports: [AppModule], controllers: [EchoController] })
      .overrideProvider(DB)
      .useValue(db)
      .compile();
    app = module.createNestApplication<INestApplication<App>>();
    setupApp(app, { docs: true });
    await app.init();
  });

  afterAll(() => app.close());

  it('DB가 살아 있으면 health가 200을 준다', async () => {
    execute.mockResolvedValueOnce({ rows: [] });
    await request(app.getHttpServer()).get('/v1/health').expect(200, { status: 'ok' });
  });

  it('DB에 연결할 수 없으면 health가 500을 준다', async () => {
    vi.spyOn(Logger.prototype, 'error').mockImplementationOnce(() => undefined);
    execute.mockRejectedValueOnce(new Error('connection refused'));
    const { body } = await request(app.getHttpServer()).get('/v1/health').expect(500);
    expect(body).toMatchObject({ error: { code: 'INTERNAL_ERROR' } });
  });

  it('없는 경로도 같은 오류 형식으로 답한다', async () => {
    const { body } = await request(app.getHttpServer()).get('/v1/nope').expect(404);
    expect(body).toEqual({
      error: { code: 'NOT_FOUND', message: '찾을 수 없어요.', requestId: expect.any(String) },
    });
  });

  it('스키마에 맞지 않는 요청은 어디가 틀렸는지 알려 준다', async () => {
    const { body } = await request(app.getHttpServer()).post('/v1/echo').send({ name: '' }).expect(400);
    expect(body).toMatchObject({ error: { code: 'VALIDATION_ERROR', details: [{ path: 'name' }] } });
  });

  it('API 문서에 요청과 응답 모양이 나온다', async () => {
    const { body } = await request(app.getHttpServer()).get('/docs-json').expect(200);
    expect(JSON.stringify(body.paths['/v1/health'])).toContain('"status"');
    expect(JSON.stringify(body.paths['/v1/echo'])).toContain('"name"');
  });
});
