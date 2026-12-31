import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/auth.guard.js';
import { z } from 'zod';
import { AllowDuringMaintenance } from '../common/maintenance.js';
import { ApiSuccess } from '../common/response.js';
import { HealthService } from './health.service.js';

const HealthSchema = z.object({ status: z.literal('ok').describe('DB까지 답하면 언제나 ok') });

@ApiTags('System')
@Controller('health')
export class HealthController {
  constructor(private readonly health: HealthService) {}

  @Get()
  @Public()
  @AllowDuringMaintenance()
  @ApiOperation({ summary: '서버와 DB가 살아 있는지 확인' })
  @ApiSuccess('OK', HealthSchema, 'DB까지 답함')
  async check(): Promise<z.infer<typeof HealthSchema>> {
    await this.health.checkDb();
    return { status: 'ok' };
  }
}
