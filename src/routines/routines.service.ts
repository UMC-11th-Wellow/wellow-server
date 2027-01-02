import { Inject, Injectable } from '@nestjs/common';
import { and, count, eq, inArray, sql } from 'drizzle-orm';
import { AppError } from '../common/errors.js';
import { serviceDateOf } from '../common/service-date.js';
import { DB } from '../db/db.module.js';
import type { Db } from '../db/db.module.js';
import { ROUTINE_CATEGORIES, routineCatalog, routineCheckins, routineEvents, routines } from '../db/schema/routines.js';
import { users } from '../db/schema/users.js';
import { MAX_ACTIVE_ROUTINES } from './routines.errors.js';
import type { CreatedRoutine, CreateRoutine, RoutineCatalog, RoutineList, RoutineListItem } from './routines.schema.js';
import { isMedicationRoutineName, validateRoutineText } from './routines.text.js';

type Transaction = Parameters<Parameters<Db['transaction']>[0]>[0];

function isScheduledOn(daysOfWeek: number, serviceDate: string): boolean {
  const weekday = new Date(serviceDate).getUTCDay();
  return (daysOfWeek & (1 << weekday)) !== 0;
}

@Injectable()
export class RoutinesService {
  constructor(@Inject(DB) private readonly db: Db) {}

  async list(userId: string, timezone: string, now: Date): Promise<RoutineList> {
    const serviceDate = serviceDateOf(now, timezone);
    const rows = await this.db
      .select({
        id: routines.id,
        catalogCode: routines.catalogCode,
        name: routines.name,
        category: routines.category,
        unit: routines.unit,
        unitLabel: routines.unitLabel,
        currentTarget: routines.currentTarget,
        originalTarget: routines.originalTarget,
        daysOfWeek: routines.daysOfWeek,
        timeSlot: routines.timeSlot,
        cue: routines.cue,
        status: routines.status,
        pausedUntilServiceDate: routines.pausedUntilServiceDate,
        pendingEffectiveDate: routines.pendingEffectiveDate,
        pendingDaysOfWeek: routines.pendingDaysOfWeek,
        pendingTarget: routines.pendingTarget,
        checkinStatus: routineCheckins.status,
        isExtra: routineCheckins.isExtra,
      })
      .from(routines)
      .leftJoin(
        routineCheckins,
        and(
          eq(routineCheckins.userId, userId),
          eq(routineCheckins.routineId, routines.id),
          eq(routineCheckins.serviceDate, serviceDate),
        ),
      )
      .where(and(eq(routines.userId, userId), inArray(routines.status, ['active', 'paused'])))
      .orderBy(routines.createdAt, routines.id);

    const todayItems: RoutineListItem[] = [];
    const offItems: RoutineListItem[] = [];
    let activeCount = 0;
    let practicedCount = 0;
    for (const row of rows) {
      const { status, pendingEffectiveDate, pendingDaysOfWeek, pendingTarget, checkinStatus, isExtra, ...routine } =
        row;
      if (status === 'deleted') continue;
      const isPendingEffective = pendingEffectiveDate !== null && pendingEffectiveDate <= serviceDate;
      const daysOfWeek = (isPendingEffective ? pendingDaysOfWeek : null) ?? routine.daysOfWeek;
      const currentTarget = (isPendingEffective ? pendingTarget : null) ?? routine.currentTarget;
      const isScheduledToday = isScheduledOn(daysOfWeek, serviceDate);
      const isPaused = status === 'paused';
      const isToday = !isPaused && (isScheduledToday || isExtra === true);
      const todayStatus = checkinStatus ?? (isToday ? 'planned' : null);
      const item: RoutineListItem = {
        ...routine,
        status,
        daysOfWeek,
        currentTarget,
        isScheduledToday,
        todayGroup: isToday ? 'today' : 'off',
        offReason: isPaused ? 'paused' : isToday ? null : 'not_scheduled',
        todayStatus,
        // TODO: 목표 조정 조회와 최근 14일 이어짐 집계를 구현할 때 각 값을 채웁니다.
        activeAdjustmentLabel: null,
        continuity14d: null,
      };

      if (!isPaused) activeCount++;
      if (isToday) {
        todayItems.push(item);
        if (todayStatus === 'done' || todayStatus === 'partial') practicedCount++;
      } else {
        offItems.push(item);
      }
    }

    return {
      serviceDate,
      activeCount,
      maxActiveCount: MAX_ACTIVE_ROUTINES,
      today: { totalCount: todayItems.length, practicedCount },
      items: [...todayItems, ...offItems],
    };
  }

  async catalog(): Promise<RoutineCatalog> {
    const {
      catalogCode,
      category,
      shortName,
      fullName,
      unit,
      unitLabel,
      defaultTarget,
      suggestedTimeSlot,
      isMedicationLike,
    } = routineCatalog;
    const categoryOrder = sql.join(
      ROUTINE_CATEGORIES.map((value, index) => sql`when ${value} then ${index}::int`),
      sql` `,
    );
    const items = await this.db
      .select({
        catalogCode,
        category,
        shortName,
        fullName,
        unit,
        unitLabel,
        defaultTarget,
        suggestedTimeSlot,
        isMedicationLike,
      })
      .from(routineCatalog)
      .orderBy(sql`case ${category} ${categoryOrder} end`, catalogCode);
    return { items };
  }

  async create(userId: string, input: CreateRoutine, now: Date): Promise<CreatedRoutine> {
    const cue = input.cue || null;
    validateRoutineText('name' in input ? input.name : null, cue);

    return this.db.transaction(
      async (tx) => {
        // 사용자 행을 먼저 잠가야 뒤따르는 요청이 앞 요청의 저장 결과를 포함해 셉니다.
        const [user] = await tx
          .select({ status: users.status, timezone: users.timezone })
          .from(users)
          .where(eq(users.id, userId))
          .for('no key update');
        if (!user) throw new AppError('UNAUTHORIZED');
        if (user.status === 'deleting') throw new AppError('ACCOUNT_DELETING');

        const { target, ...definition } = await this.routineDefinition(tx, input);
        const [active] = await tx
          .select({ count: count() })
          .from(routines)
          .where(and(eq(routines.userId, userId), eq(routines.status, 'active')));
        if (active.count >= MAX_ACTIVE_ROUTINES) {
          throw new AppError('ROUTINE_LIMIT_EXCEEDED', { maxActive: MAX_ACTIVE_ROUTINES });
        }

        const serviceDate = serviceDateOf(now, user.timezone);
        const { daysOfWeek, timeSlot } = input;
        const details = {
          ...definition,
          originalTarget: target,
          currentTarget: target,
          daysOfWeek,
          timeSlot,
          cue,
        };
        const [routine] = await tx
          .insert(routines)
          .values({ ...details, userId, createdServiceDate: serviceDate })
          .returning({ id: routines.id });
        const event = {
          kind: 'created',
          fromValue: null,
          toValue: target,
          fromCategory: null,
          toCategory: null,
          serviceDate,
        } as const;
        await tx.insert(routineEvents).values({ ...event, userId, routineId: routine.id });

        const isScheduledToday = isScheduledOn(daysOfWeek, serviceDate);
        return {
          id: routine.id,
          ...details,
          status: 'active',
          isScheduledToday,
          todayGroup: isScheduledToday ? 'today' : 'off',
          offReason: isScheduledToday ? null : 'not_scheduled',
          pausedUntilServiceDate: null,
          todayStatus: isScheduledToday ? 'planned' : null,
          history: [event],
          recent14Days: [],
        };
      },
      { isolationLevel: 'read committed' },
    );
  }

  private async routineDefinition(tx: Transaction, input: CreateRoutine) {
    if ('catalogCode' in input) {
      const [item] = await tx
        .select()
        .from(routineCatalog)
        .where(eq(routineCatalog.catalogCode, input.catalogCode))
        .for('share');
      if (!item) {
        throw new AppError('VALIDATION_ERROR', [{ path: 'catalogCode', message: '등록되지 않은 추천 루틴이에요.' }]);
      }
      if (input.target < item.minTarget) {
        throw new AppError('TARGET_BELOW_FLOOR', { floor: item.minTarget });
      }
      if (item.unit === 'check' && input.target !== 1) {
        throw new AppError('VALIDATION_ERROR', [{ path: 'target', message: '체크형 루틴의 목표량은 1이에요.' }]);
      }
      return {
        catalogCode: item.catalogCode,
        name: item.fullName,
        category: item.category,
        unit: item.unit,
        unitLabel: item.unitLabel,
        isMedicationLike: item.isMedicationLike,
        target: input.target,
      };
    }

    if (input.unit === 'time' && input.target < 2) {
      throw new AppError('TARGET_BELOW_FLOOR', { floor: 2 });
    }
    const unitLabels = { time: '분', count: '회', check: null } as const;
    return {
      catalogCode: null,
      name: input.name,
      category: input.category ?? 'uncategorized',
      unit: input.unit,
      unitLabel: unitLabels[input.unit],
      isMedicationLike: isMedicationRoutineName(input.name),
      target: input.unit === 'check' ? 1 : input.target,
    } as const;
  }
}
