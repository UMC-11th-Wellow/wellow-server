import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/auth.guard.js';
import { LimitPerIp } from '../common/rate-limit.js';
import { successOf } from '../common/response.js';
import { LegalDocumentsSchema } from './legal.schema.js';
import type { LegalDocuments } from './legal.schema.js';
import { LegalService } from './legal.service.js';

@ApiTags('System')
@Controller('legal/documents')
export class LegalController {
  constructor(private readonly legal: LegalService) {}

  @Get()
  @Public()
  @LimitPerIp(60)
  @ApiOperation({
    summary: '지금 쓰는 약관·동의 문서 조회 (F1-03, F7-10a, F7-10b)',
    description: '동의 화면에 보여 줄 7개 항목입니다. 동의를 저장할 때 여기서 받은 `version`을 그대로 보냅니다.',
  })
  @ApiOkResponse({ description: '필수 항목이 먼저 나옵니다.', standardSchema: successOf(LegalDocumentsSchema) })
  async list(): Promise<LegalDocuments> {
    return { items: await this.legal.currentDocuments(new Date()) };
  }
}
