import { Body, Controller, Get, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/auth.guard.js';
import type { LoginUser } from '../auth/auth.guard.js';
import { ApiErrors, ApiRequestExamples } from '../common/api-docs.js';
import { ApiSuccess } from '../common/response.js';
import {
  CREATE_ROUTINE_EXAMPLES,
  CreatedRoutineSchema,
  CreateRoutineSchema,
  RoutineCatalogSchema,
  RoutineListSchema,
} from './routines.schema.js';
import type { CreatedRoutine, CreateRoutine, RoutineCatalog, RoutineList } from './routines.schema.js';
import { RoutinesService } from './routines.service.js';

@ApiTags('Routines')
@Controller('routines')
export class RoutinesController {
  constructor(private readonly routines: RoutinesService) {}

  @Get()
  @ApiOperation({
    summary: '내 루틴 목록 조회 (F3-01, F3-01b)',
    description:
      '사용자 시간대의 오전 4시를 기준으로 삭제되지 않은 루틴과 오늘 진행 현황을 조회합니다. 오늘 할 루틴이 먼저 나오며, 각 그룹 안에서는 생성 순서대로 표시합니다.',
  })
  @ApiSuccess('OK', RoutineListSchema, '내 루틴 목록과 오늘 진행 현황')
  list(@CurrentUser() user: LoginUser): Promise<RoutineList> {
    return this.routines.list(user.id, user.timezone, new Date());
  }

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

  @Post()
  @ApiOperation({
    summary: '루틴 만들기 (F1-07a, F1-08, F3-02, F3-03)',
    description:
      '추천 루틴은 카탈로그의 이름·영역·단위를 사용합니다. 직접 입력 루틴의 영역은 생략할 수 있습니다. 쉬는 루틴은 활성 한도에서 제외합니다.',
  })
  @ApiRequestExamples<CreateRoutine>(CREATE_ROUTINE_EXAMPLES)
  @ApiSuccess('ROUTINE_CREATE_SUCCESS', CreatedRoutineSchema, '생성된 루틴')
  @ApiErrors({
    VALIDATION_ERROR: '요청 형식이 다르거나 등록되지 않은 카탈로그 코드. `result`에 틀린 위치가 들어갑니다.',
    ROUTINE_LIMIT_EXCEEDED: '내 활성 루틴이 이미 5개임',
    TARGET_BELOW_FLOOR: '목표량이 선택한 루틴의 하한보다 작음. `result.floor`에 하한이 들어갑니다.',
    SENSITIVE_CONTENT_REJECTED: '직접 쓴 이름 또는 앞 행동 단서에 민감정보가 있음',
    CRISIS_CONTENT_DETECTED: '직접 쓴 이름 또는 앞 행동 단서에 자해·자살 표현이 있음',
  })
  create(
    @CurrentUser() user: LoginUser,
    @Body({ schema: CreateRoutineSchema }) input: CreateRoutine,
  ): Promise<CreatedRoutine> {
    return this.routines.create(user.id, input, new Date());
  }
}
