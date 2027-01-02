import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiSuccess } from '../common/response.js';
import { RoutineCatalogSchema } from './routines.schema.js';
import type { RoutineCatalog } from './routines.schema.js';
import { RoutinesService } from './routines.service.js';

@ApiTags('Routines')
@Controller('routines')
export class RoutinesController {
  constructor(private readonly routines: RoutinesService) {}

  @Get('catalog')
  @ApiOperation({
    summary: '추천 루틴 조회 (F1-07, F3-02)',
    description:
      '6개 영역의 추천 루틴 24개를 한 번에 조회합니다. 추천 루틴을 만들 때 여기서 받은 catalogCode를 보냅니다.',
  })
  @ApiSuccess('OK', RoutineCatalogSchema, '추천 루틴 24개')
  catalog(): Promise<RoutineCatalog> {
    return this.routines.catalog();
  }
}
