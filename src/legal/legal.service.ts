import { Inject, Injectable } from '@nestjs/common';
import { and, desc, gt, isNull, lte, or } from 'drizzle-orm';
import { DB } from '../db/db.module.js';
import type { Db } from '../db/db.module.js';
import { CONSENT_TYPES, consentDocuments } from '../db/schema/consents.js';
import type { LegalDocument } from './legal.schema.js';

@Injectable()
export class LegalService {
  constructor(@Inject(DB) private readonly db: Db) {}

  /** 항목마다 지금 쓰는 버전 하나씩. 시행일이 지났고 끝나지 않은 것 중 시행일이 가장 늦은 문서입니다. */
  async currentDocuments(now: Date, db: Pick<Db, 'selectDistinctOn'> = this.db): Promise<LegalDocument[]> {
    const { consentType, version, title, required, content, url, effectiveFrom } = consentDocuments;
    const rows = await db
      .selectDistinctOn([consentType], { consentType, version, title, required, content, url, effectiveFrom })
      .from(consentDocuments)
      .where(isInEffect(now))
      .orderBy(consentType, desc(effectiveFrom), desc(version));
    // 화면에 보여 줄 순서(필수 먼저)는 CONSENT_TYPES에 적은 순서입니다.
    return rows.sort((a, b) => CONSENT_TYPES.indexOf(a.consentType) - CONSENT_TYPES.indexOf(b.consentType));
  }
}

/** 시행일이 지났고 아직 끝나지 않은 문서만 고르는 조건 */
export const isInEffect = (now: Date) =>
  and(
    lte(consentDocuments.effectiveFrom, koreanDate(now)),
    or(isNull(consentDocuments.retiredAt), gt(consentDocuments.retiredAt, now)),
  );

/** 시행일은 한국 날짜라 사용자 시간대나 새벽 4시 기준일을 쓰지 않습니다. */
const koreanDate = (now: Date) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(now);
