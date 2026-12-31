import { Body, Controller, Get, Put, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentUser } from '../auth/auth.guard.js';
import type { LoginUser } from '../auth/auth.guard.js';
import { ApiErrors, ApiRequestExamples } from '../common/api-docs.js';
import { ApiSuccess } from '../common/response.js';
import { AllowWithoutConsent } from './consent.guard.js';
import { ConsentsSchema, SAVE_EXAMPLES, SaveConsentsSchema, SavedConsentsSchema } from './consents.schema.js';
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
  @ApiSuccess('OK', ConsentsSchema, '필수 항목이 먼저 나옵니다.')
  async list(@CurrentUser() user: LoginUser): Promise<Consents> {
    return { items: await this.consents.list(user.id, new Date()) };
  }

  @Put()
  @AllowWithoutConsent()
  @ApiOperation({
    summary: '동의 저장과 철회 (F1-03, F4-02a, F7-09a)',
    description:
      '바꿀 항목만 보냅니다. 하나라도 받을 수 없으면 아무것도 저장하지 않습니다. `memory_storage`를 철회하면 기억과 대화 글을, `calendar_read`를 철회하면 바쁜 날 여부를 바로 지웁니다. 응답을 받지 못했으면 같은 요청을 다시 보내지 말고 `GET /v1/me/consents`로 지금 상태부터 확인하세요. 그 사이에 바꾼 선택을 덮어쓸 수 있습니다.',
  })
  @ApiRequestExamples(SAVE_EXAMPLES)
  @ApiSuccess('CONSENT_SAVE_SUCCESS', SavedConsentsSchema, '저장한 뒤의 모든 항목')
  @ApiErrors({
    CONSENT_VERSION_NOT_SUPPORTED: '없거나 끝난 문서 버전. `result`에 지금 버전이 들어갑니다.',
    REQUIRED_CONSENT_NOT_REVOCABLE: '필수 동의를 철회하려 함. 철회는 탈퇴로 합니다.',
    PLAN_PLUS_REQUIRED: '무료 요금제로 `calendar_read`에 동의하려 함',
  })
  save(
    @CurrentUser() user: LoginUser,
    @Body({ schema: SaveConsentsSchema }) body: SaveConsents,
    @Req() request: Request,
  ): Promise<SavedConsents> {
    return this.consents.save(user.id, body.items, request.get('user-agent'), new Date());
  }
}
