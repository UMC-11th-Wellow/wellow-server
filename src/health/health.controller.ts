import { Controller, Get, Inject, ServiceUnavailableException } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { DB } from '../db/db.module.js';
import type { Db } from '../db/db.module.js';

const HealthSchema = z.object({ status: z.literal('ok') });

@ApiTags('System')
@Controller('health')
export class HealthController {
  constructor(@Inject(DB) private readonly db: Db) {}

  @Get()
  @ApiOperation({ summary: '서버와 DB가 살아 있는지 확인' })
  @ApiOkResponse({ standardSchema: HealthSchema })
  async check(): Promise<z.infer<typeof HealthSchema>> {
    try {
      await this.db.execute(sql`select 1`);
    } catch (cause) {
      throw new ServiceUnavailableException(undefined, { cause });
    }
    return { status: 'ok' };
  }
}
