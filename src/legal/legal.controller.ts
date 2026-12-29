import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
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
  @LimitPerIp(60)
  @ApiOperation({ summary: '지금 쓰는 약관·동의 문서 조회' })
  @ApiOkResponse({ standardSchema: successOf(LegalDocumentsSchema) })
  async list(): Promise<LegalDocuments> {
    return { items: await this.legal.currentDocuments(new Date()) };
  }
}
