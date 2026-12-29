import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/auth.guard.js';
import type { LoginUser } from '../auth/auth.guard.js';
import { successOf } from '../common/response.js';
import { ConsentsSchema } from './consents.schema.js';
import type { Consents } from './consents.schema.js';
import { ConsentsService } from './consents.service.js';

@ApiTags('Me')
@Controller('me/consents')
export class ConsentsController {
  constructor(private readonly consents: ConsentsService) {}

  @Get()
  @ApiOperation({
    summary: '항목별 동의 상태와 지금 문서 버전 조회 (F7-09)',
    description: '한 번도 고르지 않은 항목도 `granted: false`로 나옵니다. 언제나 7개입니다.',
  })
  @ApiOkResponse({ description: '필수 항목이 먼저 나옵니다.', standardSchema: successOf(ConsentsSchema) })
  async list(@CurrentUser() user: LoginUser): Promise<Consents> {
    return { items: await this.consents.list(user.id, new Date()) };
  }
}
