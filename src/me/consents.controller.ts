import { Body, Controller, Get, Put, Req } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentUser } from '../auth/auth.guard.js';
import type { LoginUser } from '../auth/auth.guard.js';
import { successOf } from '../common/response.js';
import { AllowWithoutConsent } from './consent.guard.js';
import { ConsentsSchema, SaveConsentsSchema, SavedConsentsSchema } from './consents.schema.js';
import type { Consents, SaveConsents, SavedConsents } from './consents.schema.js';
import { ConsentsService } from './consents.service.js';

@ApiTags('Me')
@Controller('me/consents')
export class ConsentsController {
  constructor(private readonly consents: ConsentsService) {}

  @Get()
  @AllowWithoutConsent()
  @ApiOperation({
    summary: '항목별 동의 상태와 지금 문서 버전 조회 (F7-09)',
    description: '한 번도 고르지 않은 항목도 `granted: false`로 나옵니다. 언제나 7개입니다.',
  })
  @ApiOkResponse({ description: '필수 항목이 먼저 나옵니다.', standardSchema: successOf(ConsentsSchema) })
  async list(@CurrentUser() user: LoginUser): Promise<Consents> {
    return { items: await this.consents.list(user.id, new Date()) };
  }

  @Put()
  @AllowWithoutConsent()
  @ApiOperation({ summary: '동의 저장과 철회', description: '하나라도 받을 수 없으면 아무것도 저장하지 않습니다.' })
  @ApiOkResponse({ standardSchema: successOf(SavedConsentsSchema) })
  async save(
    @CurrentUser() user: LoginUser,
    @Body({ schema: SaveConsentsSchema }) body: SaveConsents,
    @Req() request: Request,
  ): Promise<SavedConsents> {
    const now = new Date();
    const purgedDataScopes = await this.consents.save(user, body.items, request.get('user-agent'), now);
    return { items: await this.consents.list(user.id, now), purgedDataScopes };
  }
}
