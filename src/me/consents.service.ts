import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';
import { DB } from '../db/db.module.js';
import type { Db } from '../db/db.module.js';
import { consentDocuments, REQUIRED_CONSENT_TYPES, userConsents } from '../db/schema/consents.js';
import type { ConsentType } from '../db/schema/consents.js';
import { LegalService } from '../legal/legal.service.js';
import type { Consent } from './consents.schema.js';

@Injectable()
export class ConsentsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly legal: LegalService,
  ) {}

  /** 모든 항목의 동의 상태. 한 번도 고르지 않은 항목은 동의하지 않은 것으로 나옵니다. */
  async list(userId: string, now: Date): Promise<Consent[]> {
    const [documents, records] = await Promise.all([this.legal.currentDocuments(now), this.latestRecords(userId)]);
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
  private latestRecords(userId: string) {
    const { consentType, documentVersion, granted, actedAt } = userConsents;
    return this.db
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
