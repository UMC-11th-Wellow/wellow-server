import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { DB } from '../db/db.module.js';
import type { Db } from '../db/db.module.js';
import { ROUTINE_CATEGORIES, routineCatalog } from '../db/schema/routines.js';
import type { RoutineCatalog } from './routines.schema.js';

@Injectable()
export class RoutinesService {
  constructor(@Inject(DB) private readonly db: Db) {}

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
}
