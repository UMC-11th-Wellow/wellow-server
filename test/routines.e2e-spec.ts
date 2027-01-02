import { Logger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { eq, sql } from 'drizzle-orm';
import request from 'supertest';
import type { Db } from '../src/db/db.module.js';
import { routineCatalog, routineEvents, routines } from '../src/db/schema/routines.js';
import { SAVE_EXAMPLES } from '../src/me/consents.schema.js';
import { CATALOG_EXAMPLE } from '../src/routines/routines.catalog-example.js';
import { CREATE_ROUTINE_EXAMPLES, CreatedRoutineSchema } from '../src/routines/routines.schema.js';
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

  const catalogRoutine = CREATE_ROUTINE_EXAMPLES['추천 루틴'];
  const customRoutine = CREATE_ROUTINE_EXAMPLES['직접 입력 루틴'];
  const checkRoutine = CREATE_ROUTINE_EXAMPLES['체크형 루틴'];

  it('카탈로그 조회에서 받은 코드로 루틴과 최초 이력을 저장한다', async () => {
    const serviceDate = '2027-01-01';
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-01T18:00:00Z') }); // 서울 토요일 03시
    try {
      const { id: userId, headers } = await join();
      const catalog = await request(app.getHttpServer()).get('/v1/routines/catalog').set(headers).expect(200);
      const items = catalog.body.result.items as typeof CATALOG_EXAMPLE;
      const item = items.find(({ catalogCode }) => catalogCode === 'body_supplement');
      expect(item).toBeDefined();
      if (!item) throw new Error('영양제 추천 루틴이 없습니다.');

      const { body } = await request(app.getHttpServer())
        .post('/v1/routines')
        .set(headers)
        .send({ catalogCode: item.catalogCode, target: 1, daysOfWeek: 32, timeSlot: 'evening', cue: '저녁 먹고 나서' })
        .expect(201);
      expect(body).toMatchObject({ isSuccess: true, code: 'ROUTINE_CREATE_SUCCESS', message: '루틴을 만들었어요.' });
      const result = CreatedRoutineSchema.parse(body.result);
      expect(result).toMatchObject({
        catalogCode: item.catalogCode,
        name: item.fullName,
        category: item.category,
        unit: item.unit,
        unitLabel: item.unitLabel,
        isMedicationLike: true,
        timeSlot: 'evening',
        cue: '저녁 먹고 나서',
        daysOfWeek: 32,
        originalTarget: 1,
        currentTarget: 1,
        isScheduledToday: true,
        todayGroup: 'today',
        offReason: null,
        todayStatus: 'planned',
        history: [{ kind: 'created', toValue: 1, serviceDate }],
        recent14Days: [],
      });
      const [stored] = await db.select().from(routines).where(eq(routines.userId, userId));
      const [event] = await db.select().from(routineEvents).where(eq(routineEvents.userId, userId));
      expect(stored).toMatchObject({ id: result.id, name: item.fullName, createdServiceDate: serviceDate });
      expect(event).toMatchObject({ ...result.history[0], routineId: result.id });

      await db
        .update(routineCatalog)
        .set({ fullName: '영양제 먹기', defaultTarget: 2 })
        .where(eq(routineCatalog.catalogCode, item.catalogCode));
      try {
        expect(await db.select().from(routines).where(eq(routines.userId, userId))).toEqual([stored]);
      } finally {
        await db
          .update(routineCatalog)
          .set({ fullName: item.fullName, defaultTarget: item.defaultTarget })
          .where(eq(routineCatalog.catalogCode, item.catalogCode));
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it('직접 입력의 시간·횟수·체크 단위와 미분류 기본값을 저장한다', async () => {
    const { id: userId, headers } = await join();
    const send = (input: object) => request(app.getHttpServer()).post('/v1/routines').set(headers).send(input);
    const cases = [
      [
        { ...customRoutine, name: '  계단 오르기  ', target: 2 },
        { name: '계단 오르기', unit: 'time', unitLabel: '분', currentTarget: 2 },
      ],
      [
        { ...customRoutine, name: '비타민 챙기기', unit: 'count', target: 3 },
        { unit: 'count', unitLabel: '회', currentTarget: 3, isMedicationLike: true },
      ],
      [
        { ...checkRoutine, name: '👍🏽'.repeat(16) },
        { unit: 'check', unitLabel: null, currentTarget: 1 },
      ],
    ] as const;
    for (const [input, expected] of cases) {
      const { body } = await send(input).expect(201);
      expect(body.result).toMatchObject({ ...expected, catalogCode: null, category: 'uncategorized' });
    }
    expect(await db.select().from(routines).where(eq(routines.userId, userId))).toHaveLength(3);
  });

  it('추천 루틴은 카탈로그 하한을 쓰고 직접 입력 시간형은 2분부터 받는다', async () => {
    const { headers } = await join();
    const send = (input: object) => request(app.getHttpServer()).post('/v1/routines').set(headers).send(input);
    for (const [input, code, result] of [
      [{ ...catalogRoutine, catalogCode: 'space_desk', target: 1 }, 'TARGET_BELOW_FLOOR', { floor: 2 }],
      [{ ...customRoutine, target: 1 }, 'TARGET_BELOW_FLOOR', { floor: 2 }],
    ] as const) {
      expect((await send(input).expect(422)).body).toMatchObject({ code, result });
    }
    await send({ ...catalogRoutine, catalogCode: 'mind_breath', target: 1 }).expect(201);
    await send({ ...catalogRoutine, catalogCode: 'space_desk', target: 2 }).expect(201);
  });

  it('인증과 필수 동의가 필요하고 잘못된 생성 요청을 거절한다', async () => {
    const { headers: beforeConsent } = await join(false);
    const { headers, id: userId } = await join();
    const create = () => request(app.getHttpServer()).post('/v1/routines');
    expect((await create().send(checkRoutine).expect(401)).body.code).toBe('UNAUTHORIZED');
    expect((await create().set(beforeConsent).send(checkRoutine).expect(403)).body.code).toBe('CONSENT_REQUIRED');

    for (const input of [
      { ...catalogRoutine, catalogCode: 'missing_catalog_code' },
      { ...catalogRoutine, category: 'sleep' },
      { ...checkRoutine, target: 1 },
      { ...customRoutine, target: undefined },
      { ...customRoutine, target: 2 ** 31 },
      { ...customRoutine, unit: 'amount' },
      { ...customRoutine, daysOfWeek: 128 },
      { ...customRoutine, name: '👍'.repeat(17) },
      { ...customRoutine, name: '👍🏽'.repeat(16) + '\u0301' },
      { ...customRoutine, cue: '잠들기 전에 가방 챙기면' },
    ]) {
      expect((await create().set(headers).send(input).expect(400)).body.code).toBe('VALIDATION_ERROR');
    }
    expect(await db.select().from(routines).where(eq(routines.userId, userId))).toEqual([]);
  });

  it('일반 단어의 끝 음절을 위기 표현의 시작으로 판단하지 않는다', async () => {
    const { headers } = await join();
    for (const input of [
      { ...checkRoutine, name: '혼자 해보기' },
      { ...checkRoutine, name: '혼자해보기' },
      { ...checkRoutine, name: '감자 해 먹기' },
      { ...checkRoutine, name: '피자 살 안 사기' },
      { ...catalogRoutine, cue: '일어나자 해' },
    ]) {
      await request(app.getHttpServer()).post('/v1/routines').set(headers).send(input).expect(201);
    }
  });

  it('단어 첫머리의 약 복용 표현만 복용류로 표시한다', async () => {
    const { headers } = await join();
    for (const [name, isMedicationLike] of [
      ['기차 예약 챙기기', false],
      ['예약챙기기', false],
      ['약 챙기기', true],
      ['비타민 챙기기', true],
    ] as const) {
      const { body } = await request(app.getHttpServer())
        .post('/v1/routines')
        .set(headers)
        .send({ ...checkRoutine, name })
        .expect(201);
      expect(body.result.isMedicationLike).toBe(isMedicationLike);
    }
  });

  it('이름과 단서의 민감정보 및 위기 표현을 저장하기 전에 거절한다', async () => {
    const { id: userId, headers } = await join();
    const create = () => request(app.getHttpServer()).post('/v1/routines').set(headers);
    const cases = [
      [{ ...customRoutine, name: '010-0000-0000' }, 'SENSITIVE_CONTENT_REJECTED'],
      [{ ...customRoutine, name: 'a@example.com' }, 'SENSITIVE_CONTENT_REJECTED'],
      [{ ...catalogRoutine, cue: '우울증 치료 후' }, 'SENSITIVE_CONTENT_REJECTED'],
      [{ ...customRoutine, name: '죽고 싶어요', cue: '병원 다녀와서' }, 'CRISIS_CONTENT_DETECTED'],
      [{ ...checkRoutine, name: '자해' }, 'CRISIS_CONTENT_DETECTED'],
      [{ ...checkRoutine, name: '자살' }, 'CRISIS_CONTENT_DETECTED'],
      [{ ...catalogRoutine, cue: '자 해 충동' }, 'CRISIS_CONTENT_DETECTED'],
    ] as const;
    for (const [input, code] of cases) {
      const { body } = await create().send(input).expect(422);
      expect(body).toMatchObject({ code, result: null });
    }
    expect(await db.select().from(routines).where(eq(routines.userId, userId))).toEqual([]);
    expect(await db.select().from(routineEvents).where(eq(routineEvents.userId, userId))).toEqual([]);
  });

  it('동시 요청에서도 한 사용자에게 활성 루틴 5개까지만 만들고 쉬는 루틴은 세지 않는다', async () => {
    const user = await join();
    const other = await join();
    const create = (headers: typeof user.headers) =>
      request(app.getHttpServer()).post('/v1/routines').set(headers).send(checkRoutine);
    await db.insert(routines).values({
      userId: user.id,
      name: '정리하기',
      unit: 'check',
      originalTarget: 1,
      currentTarget: 1,
      timeSlot: 'any',
      status: 'paused',
      pausedUntilServiceDate: '2027-01-09',
      createdServiceDate: '2027-01-02',
    });

    const responses = await Promise.all(Array.from({ length: 7 }, () => create(user.headers)));
    expect(responses.map(({ status }) => status).sort((a, b) => a - b)).toEqual([201, 201, 201, 201, 201, 409, 409]);
    for (const { body } of responses.filter(({ status }) => status === 409)) {
      expect(body).toMatchObject({ code: 'ROUTINE_LIMIT_EXCEEDED', result: { maxActive: 5 } });
    }
    await create(other.headers).expect(201);
    const saved = await db.select().from(routines).where(eq(routines.userId, user.id));
    expect(saved.filter(({ status }) => status === 'active')).toHaveLength(5);
    expect(saved.filter(({ status }) => status === 'paused')).toHaveLength(1);
    expect(await db.select().from(routineEvents).where(eq(routineEvents.userId, user.id))).toHaveLength(5);
  });

  it('최초 이력 저장에 실패하면 루틴도 저장하지 않는다', async () => {
    const { headers, id: userId } = await join();
    await db.execute(sql`
      ALTER TABLE routine_events
      ADD CONSTRAINT test_reject_routine_event CHECK (kind <> 'created') NOT VALID
    `);
    const logError = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    try {
      await request(app.getHttpServer()).post('/v1/routines').set(headers).send(checkRoutine).expect(500);
      expect(await db.select().from(routines).where(eq(routines.userId, userId))).toEqual([]);
    } finally {
      await db.execute(sql`ALTER TABLE routine_events DROP CONSTRAINT test_reject_routine_event`);
      logError.mockRestore();
    }
  });
});
