import { and, desc, eq, getTableName, gt, is, sql } from 'drizzle-orm';
import { getTableConfig, PgTable } from 'drizzle-orm/pg-core';
import { createTestDb } from '../../../test/db.js';
import type { Db } from '../db.module.js';
import * as schema from './index.js';

const tables = Object.values(schema).filter((value) => is(value, PgTable));
const today = '2027-01-04';

describe('DB 테이블', () => {
  let db: Db;

  beforeAll(async () => {
    db = await createTestDb();
  });
  afterAll(() => db.$client.end());

  async function addUser() {
    const [user] = await db.insert(schema.users).values({ signupServiceDate: today }).returning();
    return user;
  }

  async function addRoutine(userId: string) {
    const [routine] = await db
      .insert(schema.routines)
      .values({
        userId,
        name: '물 마시기',
        unit: 'count',
        unitLabel: '잔',
        originalTarget: 5,
        currentTarget: 5,
        timeSlot: 'any',
        createdServiceDate: today,
      })
      .returning();
    return routine;
  }

  const newCall = (userId: string) => ({
    userId,
    serviceDate: today,
    planSnapshot: 'free' as const,
    toneEffective: 'friendly' as const,
    limitSec: 90,
    agendaJson: {},
  });

  const newTranscript = (userId: string, callId: string) => ({
    userId,
    callId,
    seq: 0,
    turnNo: 0,
    speaker: 'user' as const,
    text: '물을 세 잔 마셨어',
    atSec: '1.0',
    expiresAt: new Date(),
  });

  const newMemory = (userId: string, sourceCallId: string) => ({
    userId,
    sourceCallId,
    layer: 'daily' as const,
    text: '물을 세 잔 마심',
    createdOn: today,
    updatedOn: today,
  });

  const newSubscription = (userId: string) => ({
    userId,
    originalTransactionId: userId,
    productId: 'plus',
    status: 'active' as const,
    currentPeriodEndAt: new Date(),
  });

  const newTransaction = (userId: string, subscriptionId: string) => ({
    userId,
    subscriptionId,
    transactionId: userId,
    productId: 'plus',
    kind: 'purchase' as const,
    amount: '5900',
    currency: 'KRW',
    purchasedAt: new Date(),
  });

  /** 저장이 그 제약 때문에 거부됐는지 봅니다. 다른 이유로 실패하면 테스트도 실패합니다. */
  const rejectedBy = (constraint: string) => ({ cause: expect.objectContaining({ constraint }) as unknown });

  it('마이그레이션에 코드의 모든 테이블과 컬럼이 있다', async () => {
    expect(tables).toHaveLength(23);
    for (const table of tables)
      await expect(db.select().from(table).limit(0), getTableName(table)).resolves.toEqual([]);
  });

  it('벡터를 저장하고 뜻이 가까운 순서로 찾을 수 있다', async () => {
    const { rows } = await db.execute(sql`
      select name from (values ('먼 것', '[0,1]'::vector), ('가까운 것', '[1,0.1]'::vector)) as items (name, embedding)
      order by embedding <=> '[1,0]'::vector
    `);
    expect(rows).toEqual([{ name: '가까운 것' }, { name: '먼 것' }]);
  });

  it('사용자 데이터 테이블은 모두 탈퇴할 때 함께 지워지게 연결돼 있다', () => {
    const notLinked = tables
      .filter((table) => {
        const { foreignKeys } = getTableConfig(table);
        return !foreignKeys.some((key) => key.reference().foreignTable === schema.users && key.onDelete === 'cascade');
      })
      .map(getTableName);
    // 새 테이블이 여기에 걸리면 users에 연결합니다. 사용자 데이터가 없는 테이블만 이 목록에 더합니다.
    expect(notLinked.sort()).toEqual(['billing_records_archive', 'consent_documents', 'subscription_events', 'users']);
  });

  it('사용자를 지우면 서로 연결된 기록까지 지워지고 다른 사용자의 기록은 남는다', async () => {
    const [user, other] = [await addUser(), await addUser()];
    for (const { id: userId } of [user, other]) {
      const { id: routineId } = await addRoutine(userId);
      const [call] = await db.insert(schema.calls).values(newCall(userId)).returning();
      await db.insert(schema.callTurns).values({ callId: call.id, turnNo: 1, userId });
      await db.insert(schema.callTranscripts).values(newTranscript(userId, call.id));
      await db.insert(schema.memories).values(newMemory(userId, call.id));
      const [subscription] = await db.insert(schema.subscriptions).values(newSubscription(userId)).returning();
      await db.insert(schema.subscriptionTransactions).values(newTransaction(userId, subscription.id));
      await db
        .insert(schema.routineCheckins)
        .values({ userId, routineId, serviceDate: today, status: 'done', targetSnapshot: 5 });
      const [proposal] = await db
        .insert(schema.adjustmentProposals)
        .values({
          userId,
          routineId,
          sourceCallId: call.id,
          serviceDate: today,
          proposalType: schema.PROPOSAL_TYPES[0],
          path: schema.PROPOSAL_PATHS[0],
          fromTarget: 5,
          toTarget: 3,
          expiresAt: new Date(),
        })
        .returning();
      await db.insert(schema.routineAdjustments).values({
        userId,
        routineId,
        proposalId: proposal.id,
        adjustmentType: 'manual',
        durationKind: 'permanent',
        fromTarget: 5,
        toTarget: 3,
        promiseText: '세 잔만 마시기',
        startsOn: today,
      });
    }

    await db.delete(schema.users).where(eq(schema.users.id, user.id));

    for (const table of [
      schema.routines,
      schema.calls,
      schema.callTurns,
      schema.callTranscripts,
      schema.memories,
      schema.routineCheckins,
      schema.adjustmentProposals,
      schema.routineAdjustments,
      schema.subscriptions,
      schema.subscriptionTransactions,
    ]) {
      const rows = await db.select({ userId: table.userId }).from(table);
      expect(rows, getTableName(table)).toEqual([{ userId: other.id }]);
    }
  });

  it('동의는 항목마다 가장 최근 줄이 지금 상태이고, 이전 기록도 남는다', async () => {
    const { id: userId } = await addUser();
    await db.insert(schema.consentDocuments).values(
      (['terms', 'marketing_push'] as const).map((consentType) => ({
        consentType,
        version: 'v1',
        title: consentType,
        required: consentType === 'terms',
        effectiveFrom: today,
      })),
    );
    const { userConsents } = schema;
    const [first, later] = [new Date('2027-01-04T00:00:00Z'), new Date('2027-01-04T00:00:01Z')];
    const add = (consentType: 'terms' | 'marketing_push', granted: boolean, actedAt: Date) =>
      db.insert(userConsents).values({ userId, documentVersion: 'v1', consentType, granted, actedAt });
    await add('terms', true, first);
    // 저장한 순서와 관계없이 처리 시각이 늦은 줄이 최신입니다.
    await add('marketing_push', false, later);
    await add('marketing_push', true, first);
    await expect(add('marketing_push', true, later)).rejects.toMatchObject(rejectedBy('uq_user_consents_latest'));

    const latest = await db
      .selectDistinctOn([userConsents.consentType], {
        consentType: userConsents.consentType,
        granted: userConsents.granted,
      })
      .from(userConsents)
      .where(eq(userConsents.userId, userId))
      .orderBy(userConsents.consentType, desc(userConsents.actedAt));
    expect(latest).toEqual([
      { consentType: 'marketing_push', granted: false },
      { consentType: 'terms', granted: true },
    ]);
    expect(await db.$count(userConsents, eq(userConsents.userId, userId))).toBe(3);
  });

  it('ID는 만든 순서대로 커지는 UUID v7이다', async () => {
    const ids = [(await addUser()).id, (await addUser()).id, (await addUser()).id];
    for (const id of ids) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7/);
    expect(ids).toEqual([...ids].sort());
  });

  it('정해 둔 값이 아니면 저장하지 않는다', async () => {
    const values = { signupServiceDate: today, tone: 'rude' as 'gentle' };
    await expect(db.insert(schema.users).values(values)).rejects.toMatchObject(rejectedBy('ck_users_tone'));
  });

  it('못 한 이유는 정해 둔 것만, 못 했거나 일부만 했을 때 저장한다', async () => {
    const { id: userId } = await addUser();
    const { id: routineId } = await addRoutine(userId);
    const add = (status: 'done' | 'missed', reasons: string[]) =>
      db.insert(schema.routineCheckins).values({
        userId,
        routineId,
        serviceDate: today,
        status,
        targetSnapshot: 5,
        reasons: reasons as (typeof schema.MISS_REASONS)[number][],
      });

    await expect(add('missed', ['bored'])).rejects.toMatchObject(rejectedBy('ck_routine_checkins_reasons'));
    await expect(add('missed', [])).rejects.toMatchObject(rejectedBy('ck_routine_checkins_reasons'));
    await expect(add('missed', ['tired', 'tired'])).rejects.toMatchObject(rejectedBy('ck_routine_checkins_reasons'));
    await expect(add('done', ['tired'])).rejects.toMatchObject(rejectedBy('ck_checkins_reasons'));
    await add('missed', [...schema.MISS_REASONS]);
    await expect(add('missed', ['tired'])).rejects.toMatchObject(rejectedBy('uq_routine_checkins_user_routine_date'));
  });

  it('제안 근거의 이유는 같은 이유가 반복돼서 나온 제안에만 저장한다', async () => {
    const { id: userId } = await addUser();
    const { id: routineId } = await addRoutine(userId);
    const add = (values: Partial<typeof schema.adjustmentProposals.$inferInsert>) =>
      db.insert(schema.adjustmentProposals).values({
        userId,
        routineId,
        serviceDate: today,
        proposalType: 'down',
        path: 'repeated_reason',
        fromTarget: 5,
        toTarget: 3,
        expiresAt: new Date(),
        ...values,
      });
    const evidence = { evidenceWindowDays: 7, evidenceCount: 3 };

    await add({ ...evidence, evidenceReason: 'no_time' });
    await add({ ...evidence, path: 'cumulative' });
    await add({ path: 'direct_too_high' });
    const rejected = rejectedBy('ck_adjustment_proposals_evidence');
    await expect(add(evidence)).rejects.toMatchObject(rejected);
    await expect(add({ ...evidence, path: 'cumulative', evidenceReason: 'no_time' })).rejects.toMatchObject(rejected);
    await expect(add({ path: 'cumulative', evidenceCount: 3 })).rejects.toMatchObject(rejected);
  });

  it('제안의 목표량은 줄이기와 늘리기에만, 방향에 맞게 저장한다', async () => {
    const { id: userId } = await addUser();
    const { id: routineId } = await addRoutine(userId);
    const add = (proposalType: (typeof schema.PROPOSAL_TYPES)[number], fromTarget?: number, toTarget?: number) =>
      db.insert(schema.adjustmentProposals).values({
        userId,
        routineId,
        serviceDate: today,
        proposalType,
        path: 'immediate',
        fromTarget,
        toTarget,
        expiresAt: new Date(),
      });

    await add('down', 5, 3);
    await add('up', 3, 5);
    await add('cue');
    const rejected = rejectedBy('ck_adjustment_proposals_targets');
    await expect(add('down')).rejects.toMatchObject(rejected);
    await expect(add('down', 5)).rejects.toMatchObject(rejected);
    await expect(add('down', 5, 0)).rejects.toMatchObject(rejected);
    await expect(add('down', 3, 5)).rejects.toMatchObject(rejected);
    await expect(add('up', 5, 3)).rejects.toMatchObject(rejected);
    await expect(add('rest', 5, 3)).rejects.toMatchObject(rejected);
  });

  it('월간 앨범 알림은 같은 날 한 번만 저장한다', async () => {
    const { id: userId } = await addUser();
    const add = () =>
      db
        .insert(schema.notifications)
        .values({ userId, serviceDate: today, kind: 'monthly_album', title: '앨범', body: '앨범' });
    await add();
    await expect(add()).rejects.toMatchObject(rejectedBy('uq_notifications_monthly_album'));
  });

  it('진행 중인 통화는 사용자마다 하나만 있다', async () => {
    const { id: userId } = await addUser();
    await db.insert(schema.calls).values(newCall(userId));
    await expect(db.insert(schema.calls).values(newCall(userId))).rejects.toMatchObject(
      rejectedBy('uq_calls_user_in_progress'),
    );
    await db.update(schema.calls).set({ status: 'ended' }).where(eq(schema.calls.userId, userId));
    await db.insert(schema.calls).values(newCall(userId));
  });

  it('통화 후 처리는 시작 시각이 있어야 처리 중이 된다', async () => {
    const { id: userId } = await addUser();
    const [call] = await db.insert(schema.calls).values(newCall(userId)).returning();
    expect(call).toMatchObject({ postCallStatus: 'pending', postCallAttemptCount: 0, postCallStartedAt: null });
    const update = (values: Partial<typeof schema.calls.$inferInsert>) =>
      db.update(schema.calls).set(values).where(eq(schema.calls.id, call.id));

    await expect(update({ postCallStatus: 'processing' })).rejects.toMatchObject(
      rejectedBy('ck_calls_post_call_started'),
    );
    await update({ postCallStatus: 'processing', postCallStartedAt: new Date(), postCallAttemptCount: 1 });
    await update({ postCallStatus: 'failed', postCallLastError: 'TimeoutError' });
  });

  it('통화 딜레이는 0보다 작을 수 없다', async () => {
    const { id: userId } = await addUser();
    const [{ id: callId }] = await db.insert(schema.calls).values(newCall(userId)).returning();
    const add = (values: Partial<typeof schema.callTurns.$inferInsert>) =>
      db.insert(schema.callTurns).values({ callId, userId, turnNo: 1, ...values });
    await expect(add({ clipDelayMs: -1 })).rejects.toMatchObject(rejectedBy('ck_call_turns_clip_delay_ms'));
    await expect(add({ replyDelayMs: -1 })).rejects.toMatchObject(rejectedBy('ck_call_turns_reply_delay_ms'));
    await add({ clipDelayMs: 0, replyDelayMs: 900 });
  });

  it('푸시 토큰은 한 계정에서만 켜져 있다', async () => {
    const [before, after] = [await addUser(), await addUser()];
    const token = { deviceId: 'phone', tokenType: 'apns' as const, token: 'token' };
    await db.insert(schema.deviceTokens).values({ ...token, userId: before.id });
    const register = () => db.insert(schema.deviceTokens).values({ ...token, userId: after.id });

    await expect(register()).rejects.toMatchObject(rejectedBy('uq_device_tokens_active_token'));
    await db.update(schema.deviceTokens).set({ isActive: false }).where(eq(schema.deviceTokens.userId, before.id));
    await register();
  });

  it('Apple 연결을 끊는 토큰은 Apple 로그인에만 저장한다', async () => {
    const { id: userId } = await addUser();
    const add = (provider: 'apple' | 'kakao') =>
      db
        .insert(schema.userIdentities)
        .values({ userId, provider, providerUserId: 'apple-user', appleRefreshToken: 'x' });
    await add('apple');
    await expect(add('kakao')).rejects.toMatchObject(rejectedBy('ck_user_identities_apple_refresh_token'));
  });

  it('루틴에 딸린 기록은 다른 사용자의 루틴에 연결할 수 없다', async () => {
    const [owner, other] = [await addUser(), await addUser()];
    const { id: routineId } = await addRoutine(owner.id);
    const row = { userId: other.id, routineId };

    await expect(
      db.insert(schema.routineCheckins).values({ ...row, serviceDate: today, status: 'done', targetSnapshot: 5 }),
    ).rejects.toMatchObject(rejectedBy('fk_routine_checkins_routine'));
    await expect(
      db.insert(schema.routineEvents).values({ ...row, kind: 'created', toValue: 5, serviceDate: today }),
    ).rejects.toMatchObject(rejectedBy('fk_routine_events_routine'));
    await expect(
      db.insert(schema.adjustmentProposals).values({
        ...row,
        serviceDate: today,
        proposalType: 'down',
        path: 'immediate',
        fromTarget: 5,
        toTarget: 3,
        expiresAt: new Date(),
      }),
    ).rejects.toMatchObject(rejectedBy('fk_adjustment_proposals_routine'));
    await expect(
      db.insert(schema.routineAdjustments).values({
        ...row,
        adjustmentType: 'manual',
        durationKind: 'permanent',
        fromTarget: 5,
        toTarget: 3,
        promiseText: '세 잔만 마시기',
        startsOn: today,
      }),
    ).rejects.toMatchObject(rejectedBy('fk_routine_adjustments_routine'));
  });

  it('통화·제안·구독에 딸린 기록은 다른 사용자의 것에 연결할 수 없다', async () => {
    const [owner, other] = [await addUser(), await addUser()];
    const { id: ownerRoutineId } = await addRoutine(owner.id);
    const { id: otherRoutineId } = await addRoutine(other.id);
    const [call] = await db.insert(schema.calls).values(newCall(owner.id)).returning();
    const [subscription] = await db.insert(schema.subscriptions).values(newSubscription(owner.id)).returning();
    const newProposal = (userId: string, routineId: string) => ({
      userId,
      routineId,
      serviceDate: today,
      proposalType: 'cue' as const,
      path: 'immediate' as const,
      expiresAt: new Date(),
    });
    const [proposal] = await db
      .insert(schema.adjustmentProposals)
      .values(newProposal(owner.id, ownerRoutineId))
      .returning();

    await expect(
      db.insert(schema.callTurns).values({ userId: other.id, callId: call.id, turnNo: 1 }),
    ).rejects.toMatchObject(rejectedBy('fk_call_turns_call'));
    await expect(db.insert(schema.callTranscripts).values(newTranscript(other.id, call.id))).rejects.toMatchObject(
      rejectedBy('fk_call_transcripts_call'),
    );
    await expect(db.insert(schema.memories).values(newMemory(other.id, call.id))).rejects.toMatchObject(
      rejectedBy('fk_memories_source_call'),
    );
    await expect(
      db.insert(schema.adjustmentProposals).values({ ...newProposal(other.id, otherRoutineId), sourceCallId: call.id }),
    ).rejects.toMatchObject(rejectedBy('fk_adjustment_proposals_source_call'));
    await expect(
      db.insert(schema.routineAdjustments).values({
        userId: other.id,
        routineId: otherRoutineId,
        proposalId: proposal.id,
        adjustmentType: 'manual',
        durationKind: 'permanent',
        fromTarget: 5,
        toTarget: 3,
        promiseText: '세 잔만 마시기',
        startsOn: today,
      }),
    ).rejects.toMatchObject(rejectedBy('fk_routine_adjustments_proposal'));
    await expect(
      db.insert(schema.subscriptionTransactions).values(newTransaction(other.id, subscription.id)),
    ).rejects.toMatchObject(rejectedBy('fk_subscription_transactions_subscription'));
  });

  it('루틴 변경 이력은 종류에 맞는 값이 있어야 저장한다', async () => {
    const { id: userId } = await addUser();
    const { id: routineId } = await addRoutine(userId);
    type Event = typeof schema.routineEvents.$inferInsert;
    const add = (values: Pick<Event, 'kind'> & Partial<Event>) =>
      db.insert(schema.routineEvents).values({ userId, routineId, serviceDate: today, ...values });

    await add({ kind: 'created', toValue: 5 });
    await add({ kind: 'target_changed', fromValue: 5, toValue: 3 });
    await add({ kind: 'days_changed', fromValue: 127, toValue: 62 });
    await add({ kind: 'category_changed', fromCategory: 'uncategorized', toCategory: 'body' });
    await add({ kind: 'paused' });

    const badValue = rejectedBy('ck_routine_events_value');
    await expect(add({ kind: 'created' })).rejects.toMatchObject(badValue);
    await expect(add({ kind: 'target_changed', toValue: 3 })).rejects.toMatchObject(badValue);
    await expect(add({ kind: 'days_changed' })).rejects.toMatchObject(badValue);
    await expect(add({ kind: 'days_changed', fromValue: 62, toValue: 128 })).rejects.toMatchObject(badValue);
    await expect(add({ kind: 'days_changed', fromValue: 62, toValue: 62 })).rejects.toMatchObject(badValue);
    await expect(add({ kind: 'paused', toValue: 5 })).rejects.toMatchObject(badValue);
    const badCategory = rejectedBy('ck_routine_events_category');
    await expect(add({ kind: 'category_changed', toCategory: 'body' })).rejects.toMatchObject(badCategory);
    await expect(add({ kind: 'resumed', toCategory: 'body' })).rejects.toMatchObject(badCategory);
  });

  it('영역을 바꿔도 지난 날의 영역을 이력으로 되짚을 수 있다', async () => {
    const { id: userId } = await addUser();
    const { id: routineId } = await addRoutine(userId);
    const { routineEvents } = schema;
    await db.insert(routineEvents).values({
      userId,
      routineId,
      kind: 'category_changed',
      fromCategory: 'uncategorized',
      toCategory: 'body',
      serviceDate: today,
    });

    const categoryOn = async (date: string) => {
      const [next] = await db
        .select()
        .from(routineEvents)
        .where(
          and(
            eq(routineEvents.routineId, routineId),
            eq(routineEvents.kind, 'category_changed'),
            gt(routineEvents.serviceDate, date),
          ),
        )
        .orderBy(routineEvents.serviceDate, routineEvents.createdAt)
        .limit(1);
      return next?.fromCategory ?? 'body';
    };
    expect(await categoryOn('2027-01-03')).toBe('uncategorized');
    expect(await categoryOn(today)).toBe('body');
  });

  it('반복 요일을 바꿔도 지난 날의 요일을 이력으로 되짚을 수 있다', async () => {
    const { id: userId } = await addUser();
    const { id: routineId } = await addRoutine(userId);
    const [weekdays, everyday] = [62, 127];
    const { routineEvents } = schema;
    await db.insert(routineEvents).values({
      userId,
      routineId,
      kind: 'days_changed',
      fromValue: weekdays,
      toValue: everyday,
      serviceDate: today,
    });

    // 그날 뒤에 처음 바뀐 기록의 이전 값이 그날 요일입니다. 없으면 지금 요일입니다.
    const daysOn = async (date: string) => {
      const [next] = await db
        .select()
        .from(routineEvents)
        .where(
          and(
            eq(routineEvents.routineId, routineId),
            eq(routineEvents.kind, 'days_changed'),
            gt(routineEvents.serviceDate, date),
          ),
        )
        .orderBy(routineEvents.serviceDate, routineEvents.createdAt)
        .limit(1);
      return next?.fromValue ?? everyday;
    };
    expect(await daysOn('2027-01-03')).toBe(weekdays);
    expect(await daysOn(today)).toBe(everyday);
  });

  it('고치면 수정 시각이 바뀐다', async () => {
    const { id } = await addUser();
    const old = new Date('2027-01-01T00:00:00Z');
    await db.update(schema.users).set({ updatedAt: old }).where(eq(schema.users.id, id));
    const [updated] = await db
      .update(schema.users)
      .set({ callName: '웰리' })
      .where(eq(schema.users.id, id))
      .returning();
    expect(updated.updatedAt).not.toEqual(old);
  });
});
