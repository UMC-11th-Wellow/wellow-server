import { Controller, Get, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/auth.guard.js';
import { ApiWithoutDb } from '../common/api-docs.js';
import { AllowDuringMaintenance } from '../common/maintenance.js';
import { LimitPerIp } from '../common/rate-limit.js';
import { successOf } from '../common/response.js';
import { AppStatusQuerySchema, AppStatusSchema } from './app-status.schema.js';
import type { AppStatus, AppStatusQuery } from './app-status.schema.js';
import { AppStatusService } from './app-status.service.js';

@ApiTags('System')
@Controller('app/status')
export class AppStatusController {
  constructor(private readonly appStatus: AppStatusService) {}

  @Get()
  @Public()
  @AllowDuringMaintenance()
  @LimitPerIp(60)
  @ApiWithoutDb()
  @ApiOperation({
    summary: '점검 중인지, 업데이트가 필요한지, 고객지원 연락처 조회 (F9-S, F9-U, F7-10c)',
    description: '앱을 켤 때 가장 먼저 부릅니다. 로그인하지 않아도 되고 점검 중에도 답합니다.',
  })
  @ApiOkResponse({ description: '지금 앱 상태', standardSchema: successOf(AppStatusSchema) })
  get(@Query({ schema: AppStatusQuerySchema }) query: AppStatusQuery): AppStatus {
    return this.appStatus.get(query);
  }
}
