import { Inject, Injectable } from '@nestjs/common';
import { and, desc, gt, isNull, lte, or, sql } from 'drizzle-orm';
import { DB } from '../db/db.module.js';
import type { Db } from '../db/db.module.js';
import { CONSENT_TYPES, consentDocuments } from '../db/schema/consents.js';
import type { LegalDocument } from './legal.schema.js';

@Injectable()
export class LegalService {
  constructor(@Inject(DB) private readonly db: Db) {}

  /**
   * 항목마다 지금 쓰는 버전 하나씩. 시행일이 지났고 끝나지 않은 것 중 시행일이 가장 늦은 문서입니다.
   * 모두 끝났으면 다음 버전이 시행될 때까지 가장 나중에 끝난 문서를 계속 씁니다. 필수 문서가 비면 아무도 동의할 수 없어 앱이 막힙니다.
   */
  async currentDocuments(now: Date, db: Pick<Db, 'selectDistinctOn'> = this.db): Promise<LegalDocument[]> {
    const { consentType, version, title, required, content, url, effectiveFrom } = consentDocuments;
    const rows = await db
      .selectDistinctOn([consentType], { consentType, version, title, required, content, url, effectiveFrom })
      .from(consentDocuments)
      .where(hasStarted(now))
      .orderBy(consentType, sql`${isNotRetired(now)} desc`, desc(endedAt(now)), desc(effectiveFrom), desc(version));
    // 화면에 보여 줄 순서(필수 먼저)는 CONSENT_TYPES에 적은 순서입니다.
    return rows.sort((a, b) => CONSENT_TYPES.indexOf(a.consentType) - CONSENT_TYPES.indexOf(b.consentType));
  }
}

/** 시행일이 지난 문서 */
const hasStarted = (now: Date) => lte(consentDocuments.effectiveFrom, koreanDate(now));

/** 이미 끝난 문서의 끝난 시각. 끝날 예정이기만 하면 아직 쓰는 문서라 비워 둡니다. */
const endedAt = (now: Date) =>
  sql`case when ${lte(consentDocuments.retiredAt, now)} then ${consentDocuments.retiredAt} end`;

/** 아직 끝나지 않은 문서 */
const isNotRetired = (now: Date) => or(isNull(consentDocuments.retiredAt), gt(consentDocuments.retiredAt, now));

/** 시행일이 지났고 아직 끝나지 않은 문서만 고르는 조건 */
export const isInEffect = (now: Date) => and(hasStarted(now), isNotRetired(now));

/** 시행일은 한국 날짜라 사용자 시간대나 새벽 4시 기준일을 쓰지 않습니다. */
const koreanDate = (now: Date) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(now);
