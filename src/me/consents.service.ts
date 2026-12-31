import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';
import { DB } from '../db/db.module.js';
import type { Db } from '../db/db.module.js';
import { consentDocuments, REQUIRED_CONSENT_TYPES, userConsents } from '../db/schema/consents.js';
import type { ConsentType } from '../db/schema/consents.js';

@Injectable()
export class ConsentsService {
  constructor(@Inject(DB) private readonly db: Db) {}

  /** 지금 유효한 동의. 가장 최근 기록이 동의이고, 그 문서가 끝나지 않았어야 합니다. */
  async validTypes(userId: string, now: Date): Promise<Set<ConsentType>> {
    const rows = await this.db
      .selectDistinctOn([userConsents.consentType], {
        consentType: userConsents.consentType,
        granted: userConsents.granted,
        retiredAt: consentDocuments.retiredAt,
      })
      .from(userConsents)
      .innerJoin(
        consentDocuments,
        and(
          eq(consentDocuments.consentType, userConsents.consentType),
          eq(consentDocuments.version, userConsents.documentVersion),
        ),
      )
      .where(eq(userConsents.userId, userId))
      .orderBy(userConsents.consentType, desc(userConsents.actedAt));
    return new Set(
      rows.filter((row) => row.granted && (!row.retiredAt || row.retiredAt > now)).map((row) => row.consentType),
    );
  }
}

/** 아직 받지 않은 필수 동의 */
export const missingRequired = (valid: ReadonlySet<ConsentType>): ConsentType[] =>
  REQUIRED_CONSENT_TYPES.filter((type) => !valid.has(type));
