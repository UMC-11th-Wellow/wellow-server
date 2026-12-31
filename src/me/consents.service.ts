import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, sql } from 'drizzle-orm';
import { AppError } from '../common/errors.js';
import { DB } from '../db/db.module.js';
import type { Db } from '../db/db.module.js';
import { consentDocuments, REQUIRED_CONSENT_TYPES, userConsents } from '../db/schema/consents.js';
import { callTranscripts } from '../db/schema/calls.js';
import type { ConsentType } from '../db/schema/consents.js';
import { memories } from '../db/schema/memories.js';
import { notificationSettings } from '../db/schema/notifications.js';
import { dailySubmissions } from '../db/schema/routines.js';
import { users } from '../db/schema/users.js';
import { isInEffect, LegalService } from '../legal/legal.service.js';
import type { Consent, PurgedDataScope, SaveConsents, SavedConsents } from './consents.schema.js';

type Transaction = Parameters<Parameters<Db['transaction']>[0]>[0];

@Injectable()
export class ConsentsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly legal: LegalService,
  ) {}

  /** 모든 항목의 동의 상태. 한 번도 고르지 않은 항목은 동의하지 않은 것으로 나옵니다. */
  async list(userId: string, now: Date, db: Db | Transaction = this.db): Promise<Consent[]> {
    const documents = await this.legal.currentDocuments(now, db);
    const records = await this.latestRecords(userId, db);
    return documents.map(({ consentType, required, version }) => {
      const record = records.find((item) => item.consentType === consentType);
      const granted = record?.granted ?? false;
      const actedAt = record?.actedAt.toISOString() ?? null;
      return {
        consentType,
        required,
        granted,
        agreedVersion: record?.documentVersion ?? null,
        currentVersion: version,
        needsReconsent: granted && !isValid(record, version, now),
        grantedAt: granted ? actedAt : null,
        revokedAt: granted ? null : actedAt,
      };
    });
  }

  /** 고른 항목을 한 줄씩 기록하고, 저장한 뒤의 상태를 돌려줍니다. 하나라도 받을 수 없으면 전부 저장하지 않습니다. */
  async save(
    userId: string,
    items: SaveConsents['items'],
    userAgent: string | undefined,
    now: Date,
  ): Promise<SavedConsents> {
    return this.db.transaction(async (tx) => {
      const purgedDataScopes: PurgedDataScope[] = [];
      // 처리 시각의 순서가 곧 동의의 순서이므로, 같은 사용자의 저장은 한 줄로 세웁니다.
      // 기다리는 동안 요금제나 탈퇴 여부가 바뀔 수 있어 잠근 뒤의 값을 씁니다.
      const [user] = await tx
        .select({ plan: users.plan, status: users.status })
        .from(users)
        .where(eq(users.id, userId))
        .for('update');
      if (!user) throw new AppError('UNAUTHORIZED');
      if (user.status === 'deleting') throw new AppError('ACCOUNT_DELETING');
      const current = await this.legal.currentDocuments(now, tx);

      for (const item of items) {
        const { consentType } = item;
        const currentVersion = current.find((document) => document.consentType === consentType)?.version;
        if (item.granted) {
          if (consentType === 'calendar_read' && user.plan === 'free') throw new AppError('PLAN_PLUS_REQUIRED');
          await assertInEffect(tx, consentType, item.documentVersion, currentVersion, now);
        } else {
          if (REQUIRED_CONSENT_TYPES.some((type) => type === consentType)) {
            throw new AppError('REQUIRED_CONSENT_NOT_REVOCABLE', { consentType });
          }
          purgedDataScopes.push(...(await forgetRevoked(tx, userId, consentType)));
        }
        const documentVersion = item.granted
          ? item.documentVersion
          : ((await lastAgreedVersion(tx, userId, consentType)) ?? currentVersion);
        if (!documentVersion) throw new Error(`${consentType}의 문서가 없습니다.`);
        await tx.insert(userConsents).values({
          userId,
          consentType,
          documentVersion,
          granted: item.granted,
          // now()는 트랜잭션을 시작한 시각이라, 위에서 기다린 요청의 순서가 뒤집힐 수 있습니다.
          actedAt: sql`clock_timestamp()`,
          userAgent: userAgent?.slice(0, 255),
        });
      }
      // 저장한 직후 다른 요청이 바꾼 상태가 섞이지 않게 잠금을 풀기 전에 읽습니다.
      return { items: await this.list(userId, now, tx), purgedDataScopes };
    });
  }

  /** 지금 유효한 동의 */
  async validTypes(userId: string, now: Date): Promise<Set<ConsentType>> {
    const records = await this.latestRecords(userId);
    // 요청마다 부르므로, 지금 버전은 동의한 문서 중에 끝난 것이 있을 때만 찾습니다.
    const documents = records.some((record) => isRetired(record, now)) ? await this.legal.currentDocuments(now) : [];
    const currentVersion = (type: ConsentType) => documents.find((document) => document.consentType === type)?.version;
    const valid = records.filter((record) => isValid(record, currentVersion(record.consentType), now));
    return new Set(valid.map((record) => record.consentType));
  }

  /** 동의 기록은 추가만 하므로 항목마다 가장 최근 줄이 지금 상태입니다. */
  private latestRecords(userId: string, db: Db | Transaction = this.db) {
    const { consentType, documentVersion, granted, actedAt } = userConsents;
    return db
      .selectDistinctOn([consentType], {
        consentType,
        documentVersion,
        granted,
        actedAt,
        retiredAt: consentDocuments.retiredAt,
      })
      .from(userConsents)
      .innerJoin(
        consentDocuments,
        and(eq(consentDocuments.consentType, consentType), eq(consentDocuments.version, documentVersion)),
      )
      .where(eq(userConsents.userId, userId))
      .orderBy(consentType, desc(actedAt));
  }
}

/** 화면에 보여 준 문서가 지금도 쓸 수 있는 버전인지 봅니다. 지금 버전과, 끝나지 않은 이전 버전을 받습니다. */
async function assertInEffect(
  tx: Transaction,
  consentType: ConsentType,
  version: string,
  currentVersion: string | undefined,
  now: Date,
): Promise<void> {
  if (version === currentVersion) return;
  const [document] = await tx
    .select({ version: consentDocuments.version })
    .from(consentDocuments)
    .where(and(eq(consentDocuments.consentType, consentType), eq(consentDocuments.version, version), isInEffect(now)));
  if (!document) throw new AppError('CONSENT_VERSION_NOT_SUPPORTED', { consentType, currentVersion });
}

async function lastAgreedVersion(
  tx: Transaction,
  userId: string,
  consentType: ConsentType,
): Promise<string | undefined> {
  const [record] = await tx
    .select({ version: userConsents.documentVersion })
    .from(userConsents)
    .where(
      and(eq(userConsents.userId, userId), eq(userConsents.consentType, consentType), eq(userConsents.granted, true)),
    )
    .orderBy(desc(userConsents.actedAt))
    .limit(1);
  return record?.version;
}

/** 철회하면 그 동의로 모은 것을 바로 지웁니다. 음성 처리는 통화만 막고 기록은 그대로 둡니다. */
async function forgetRevoked(tx: Transaction, userId: string, consentType: ConsentType): Promise<PurgedDataScope[]> {
  switch (consentType) {
    case 'memory_storage':
      await tx.delete(memories).where(eq(memories.userId, userId));
      await tx.delete(callTranscripts).where(eq(callTranscripts.userId, userId));
      return ['memories', 'call_transcripts'];
    case 'calendar_read':
      await tx.update(dailySubmissions).set({ calendarBusyTomorrow: null }).where(eq(dailySubmissions.userId, userId));
      return ['calendar_summaries'];
    case 'marketing_push':
      await tx.update(notificationSettings).set({ newsEnabled: false }).where(eq(notificationSettings.userId, userId));
      return [];
    default:
      return [];
  }
}

interface ConsentRecord {
  granted: boolean;
  documentVersion: string;
  retiredAt: Date | null;
}

const isRetired = ({ retiredAt }: ConsentRecord, now: Date): boolean => retiredAt !== null && retiredAt <= now;

/**
 * 동의했고 그 문서가 끝나지 않았으면 유효합니다. 새 버전이 나와도 이전 버전을 끝내지 않으면 다시 묻지 않습니다.
 * 끝났어도 다음 버전이 시행되기 전이라 아직 지금 버전이면 유효합니다.
 */
const isValid = (record: ConsentRecord | undefined, currentVersion: string | undefined, now: Date): boolean =>
  record !== undefined && record.granted && (!isRetired(record, now) || record.documentVersion === currentVersion);

/** 아직 받지 않은 필수 동의 */
export const missingRequired = (valid: ReadonlySet<ConsentType>): ConsentType[] =>
  REQUIRED_CONSENT_TYPES.filter((type) => !valid.has(type));
