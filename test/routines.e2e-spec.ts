import { Logger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import type { Db } from '../src/db/db.module.js';
import { routineCatalog, routines } from '../src/db/schema/routines.js';
import { SAVE_EXAMPLES } from '../src/me/consents.schema.js';
import { CATALOG_EXAMPLE } from '../src/routines/routines.catalog-example.js';
import { createTestApp } from './app.js';
import { createTestDb } from './db.js';

describe('루틴', () => {
  let app: NestExpressApplication;
  let db: Db;
  let count = 0;

  beforeAll(async () => {
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    db = await createTestDb();
    app = await createTestApp({ db });
  });
  afterAll(() => app.close());

  async function join(consent = true) {
    const { body } = await request(app.getHttpServer())
      .post('/v1/auth/social')
      .set('X-Forwarded-For', `203.0.113.${++count}`)
      .send({ provider: 'kakao', accessToken: `routines-user-${count}` })
      .expect(200);
    const { accessToken, user } = body.result as { accessToken: string; user: { id: string } };
    const headers = { Authorization: `Bearer ${accessToken}` };
    if (consent) {
      await request(app.getHttpServer())
        .put('/v1/me/consents')
        .set(headers)
        .send(SAVE_EXAMPLES['필수 동의'])
        .expect(200);
    }
    return { id: user.id, headers };
  }

  it('추천 루틴 24개를 영역 순서대로 반환한다', async () => {
    const { headers } = await join();
    const { body } = await request(app.getHttpServer()).get('/v1/routines/catalog').set(headers).expect(200);
    expect(body).toEqual({
      isSuccess: true,
      code: 'OK',
      message: '요청에 성공했어요.',
      result: { items: CATALOG_EXAMPLE },
    });
    expect(CATALOG_EXAMPLE).toHaveLength(24);
    const categories = CATALOG_EXAMPLE.filter((_, index) => index % 4 === 0).map(({ category }) => category);
    expect(categories).toEqual(['body', 'mind', 'sleep', 'relationship', 'hobby', 'space']);
    for (const category of categories) {
      expect(CATALOG_EXAMPLE.filter((item) => item.category === category)).toHaveLength(4);
    }
  });

  it('로그인이나 필수 동의 없이 카탈로그를 볼 수 없다', async () => {
    const { headers } = await join(false);
    const catalog = () => request(app.getHttpServer()).get('/v1/routines/catalog');
    expect((await catalog().expect(401)).body.code).toBe('UNAUTHORIZED');
    expect((await catalog().set(headers).expect(403)).body.code).toBe('CONSENT_REQUIRED');
  });

  it('DB에서 중복 카탈로그 코드와 등록되지 않은 코드 참조를 막는다', async () => {
    const [first] = await db.select().from(routineCatalog).orderBy(routineCatalog.catalogCode).limit(1);
    await expect(db.insert(routineCatalog).values({ ...first, id: undefined })).rejects.toMatchObject({
      cause: { code: '23505' },
    });
    const { id: userId } = await join();
    await expect(
      db.insert(routines).values({
        userId,
        catalogCode: 'missing_catalog_code',
        name: '산책',
        unit: 'time',
        unitLabel: '분',
        originalTarget: 2,
        currentTarget: 2,
        timeSlot: 'any',
        createdServiceDate: '2027-01-02',
      }),
    ).rejects.toMatchObject({ cause: { code: '23503' } });
  });
});
