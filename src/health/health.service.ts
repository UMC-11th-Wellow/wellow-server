import { Inject, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { DB } from '../db/db.module.js';
import type { Db } from '../db/db.module.js';

@Injectable()
export class HealthService {
  constructor(@Inject(DB) private readonly db: Db) {}

  /** DB가 답하지 않으면 503을 던집니다. */
  async checkDb(): Promise<void> {
    try {
      await this.db.execute(sql`select 1`);
    } catch (cause) {
      throw new ServiceUnavailableException(undefined, { cause });
    }
  }
}
