import { Logger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { and, eq, sql } from 'drizzle-orm';
import request from 'supertest';
import type { Db } from '../src/db/db.module.js';
import { routineCatalog, routineCheckins, routineEvents, routines } from '../src/db/schema/routines.js';
import { REQUIRED_CONSENT_TYPES, users } from '../src/db/schema/index.js';
import { SAVE_EXAMPLES } from '../src/me/consents.schema.js';
import { CATALOG_EXAMPLE } from '../src/routines/routines.catalog-example.js';
import { CREATE_ROUTINE_EXAMPLES, CreatedRoutineSchema, RoutineListSchema } from '../src/routines/routines.schema.js';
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

  describe('내 루틴 목록 조회', () => {
    const MONDAY = '2027-01-04';
    const path = '/v1/routines';
    const routineDefaults = {
      unit: 'check',
      originalTarget: 1,
      currentTarget: 1,
      daysOfWeek: 2,
      timeSlot: 'any',
      createdServiceDate: '2027-01-02',
    } as const;

    beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${MONDAY}T09:00:00+09:00`) }));
    afterEach(() => vi.useRealTimers());

    async function getList(headers: { Authorization: string }) {
      const { body } = await request(app.getHttpServer()).get(path).set(headers).expect(200);
      return RoutineListSchema.parse(body.result);
    }

    it('로그인이 필요하고 필수 동의가 빠지면 403을 준다', async () => {
      for (const authorization of ['', 'Bearer invalid']) {
        const response = request(app.getHttpServer()).get(path);
        if (authorization) response.set('Authorization', authorization);
        expect((await response.expect(401)).body.code).toBe('UNAUTHORIZED');
      }

      const user = await join(false);
      const { body } = await request(app.getHttpServer()).get(path).set(user.headers).expect(403);
      expect(body).toMatchObject({ code: 'CONSENT_REQUIRED', result: { requiredConsents: REQUIRED_CONSENT_TYPES } });
    });

    it('루틴이 없으면 빈 목록과 0건 집계를 준다', async () => {
      const user = await join();
      const { body } = await request(app.getHttpServer()).get(path).set(user.headers).expect(200);
      expect(body).toEqual({
        isSuccess: true,
        code: 'OK',
        message: '요청에 성공했어요.',
        result: {
          serviceDate: MONDAY,
          activeCount: 0,
          maxActiveCount: 5,
          today: { totalCount: 0, practicedCount: 0 },
          items: [],
        },
      });
    });

    it('추천 루틴을 만들면 생성 응답과 같은 오늘 상태로 목록에 표시한다', async () => {
      const { headers } = await join();
      const { body } = await request(app.getHttpServer())
        .post(path)
        .set(headers)
        .send({ ...catalogRoutine, daysOfWeek: 2 })
        .expect(201);
      const created = CreatedRoutineSchema.parse(body.result);
      const list = await getList(headers);
      expect(list).toMatchObject({
        activeCount: 1,
        today: { totalCount: 1, practicedCount: 0 },
        items: [
          {
            id: created.id,
            catalogCode: created.catalogCode,
            name: created.name,
            isScheduledToday: true,
            todayGroup: created.todayGroup,
            todayStatus: created.todayStatus,
          },
        ],
      });
    });

    it('오늘 할 루틴을 생성 순서대로 먼저 보여 주고 그중 완료와 부분 완료를 센다', async () => {
      const user = await join();
      const mine = { ...routineDefaults, userId: user.id };
      const [off, done, paused, extra, missed] = await db
        .insert(routines)
        .values([
          { ...mine, name: '화요일 루틴', daysOfWeek: 4, createdAt: new Date('2027-01-02T00:00:00Z') },
          { ...mine, name: '완료한 루틴', createdAt: new Date('2027-01-02T00:01:00Z') },
          {
            ...mine,
            name: '쉬는 루틴',
            status: 'paused',
            pausedUntilServiceDate: MONDAY,
            createdAt: new Date('2027-01-02T00:02:00Z'),
          },
          { ...mine, name: '오늘 하기로 올린 루틴', daysOfWeek: 4, createdAt: new Date('2027-01-02T00:03:00Z') },
          { ...mine, name: '못 한 루틴', createdAt: new Date('2027-01-02T00:04:00Z') },
        ])
        .returning({ id: routines.id });
      const checkin = { userId: user.id, serviceDate: MONDAY, targetSnapshot: 1 } as const;
      await db.insert(routineCheckins).values([
        { ...checkin, routineId: done.id, status: 'done' },
        { ...checkin, routineId: extra.id, status: 'planned', isExtra: true },
        { ...checkin, routineId: missed.id, status: 'missed' },
        { ...checkin, routineId: paused.id, status: 'done', isExtra: true },
      ]);

      const list = await getList(user.headers);
      expect(list).toMatchObject({
        serviceDate: MONDAY,
        activeCount: 4,
        maxActiveCount: 5,
        today: { totalCount: 3, practicedCount: 1 },
        items: [
          { id: done.id, isScheduledToday: true, todayGroup: 'today', offReason: null, todayStatus: 'done' },
          { id: extra.id, isScheduledToday: false, todayGroup: 'today', offReason: null, todayStatus: 'planned' },
          { id: missed.id, isScheduledToday: true, todayGroup: 'today', offReason: null, todayStatus: 'missed' },
          { id: off.id, isScheduledToday: false, todayGroup: 'off', offReason: 'not_scheduled', todayStatus: null },
          {
            id: paused.id,
            status: 'paused',
            isScheduledToday: true,
            todayGroup: 'off',
            offReason: 'paused',
            pausedUntilServiceDate: MONDAY,
          },
        ],
      });

      await db
        .update(routineCheckins)
        .set({ status: 'partial' })
        .where(and(eq(routineCheckins.userId, user.id), eq(routineCheckins.routineId, extra.id)));
      const afterPractice = await getList(user.headers);
      expect(afterPractice.today).toEqual({ totalCount: 3, practicedCount: 2 });
      expect(afterPractice.items[1]).toMatchObject({ id: extra.id, todayGroup: 'today', todayStatus: 'partial' });
    });

    it('삭제한 루틴과 다른 사용자의 루틴 및 체크인을 목록과 집계에서 뺀다', async () => {
      const mine = await join();
      const other = await join();
      const [visible, deleted, foreign] = await db
        .insert(routines)
        .values([
          { ...routineDefaults, userId: mine.id, name: '가방 챙기기', cue: '저녁 먹고 나면' },
          { ...routineDefaults, userId: mine.id, name: '삭제한 루틴', status: 'deleted', deletedAt: new Date() },
          { ...routineDefaults, userId: other.id, name: '다른 사용자의 루틴' },
        ])
        .returning({ id: routines.id });
      const checkin = { serviceDate: MONDAY, targetSnapshot: 1, status: 'done' } as const;
      await db.insert(routineCheckins).values([
        { ...checkin, userId: mine.id, routineId: deleted.id },
        { ...checkin, userId: other.id, routineId: foreign.id },
      ]);

      const { body } = await request(app.getHttpServer()).get(path).set(mine.headers).expect(200);
      expect(body.result).toEqual({
        serviceDate: MONDAY,
        activeCount: 1,
        maxActiveCount: 5,
        today: { totalCount: 1, practicedCount: 0 },
        items: [
          {
            id: visible.id,
            catalogCode: null,
            name: '가방 챙기기',
            category: 'uncategorized',
            unit: 'check',
            unitLabel: null,
            currentTarget: 1,
            originalTarget: 1,
            daysOfWeek: 2,
            timeSlot: 'any',
            cue: '저녁 먹고 나면',
            status: 'active',
            isScheduledToday: true,
            todayGroup: 'today',
            offReason: null,
            pausedUntilServiceDate: null,
            todayStatus: 'planned',
            activeAdjustmentLabel: null,
            continuity14d: null,
          },
        ],
      });
    });

    it('사용자 시간대의 오전 4시에 조회 요일과 당일 체크인이 바뀌고 예약 수정이 반영된다', async () => {
      vi.setSystemTime(new Date(`${MONDAY}T03:59:59-05:00`));
      const user = await join();
      await db.update(users).set({ timezone: 'America/New_York' }).where(eq(users.id, user.id));
      const [routine] = await db
        .insert(routines)
        .values({
          ...routineDefaults,
          userId: user.id,
          name: '산책',
          unit: 'time',
          unitLabel: '분',
          originalTarget: 10,
          currentTarget: 10,
          pendingTarget: 15,
          daysOfWeek: 1,
          pendingDaysOfWeek: 2,
          pendingEffectiveDate: MONDAY,
        })
        .returning({ id: routines.id });
      const checkin = { userId: user.id, routineId: routine.id, targetSnapshot: 10 } as const;
      await db.insert(routineCheckins).values([
        { ...checkin, serviceDate: '2027-01-03', status: 'done' },
        { ...checkin, serviceDate: MONDAY, status: 'missed', targetSnapshot: 15 },
      ]);

      expect(await getList(user.headers)).toMatchObject({
        serviceDate: '2027-01-03',
        today: { totalCount: 1, practicedCount: 1 },
        items: [{ id: routine.id, daysOfWeek: 1, currentTarget: 10, isScheduledToday: true, todayStatus: 'done' }],
      });
      vi.setSystemTime(new Date(`${MONDAY}T04:00:00-05:00`));
      expect(await getList(user.headers)).toMatchObject({
        serviceDate: MONDAY,
        today: { totalCount: 1, practicedCount: 0 },
        items: [{ id: routine.id, daysOfWeek: 2, currentTarget: 15, isScheduledToday: true, todayStatus: 'missed' }],
      });
    });
  });
});
