import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/auth.guard.js';
import type { LoginUser } from '../auth/auth.guard.js';
import { ApiSuccess } from '../common/response.js';
import { AllowWithoutConsent } from './consent.guard.js';
import { ConsentsService } from './consents.service.js';
import { UpdateProfileSchema, UserProfileSchema } from './profile.schema.js';
import type { UpdateProfile, UserProfile } from './profile.schema.js';
import { ProfileService } from './profile.service.js';

@ApiTags('Me')
@Controller('me')
export class ProfileController {
  constructor(
    private readonly profiles: ProfileService,
    private readonly consents: ConsentsService,
  ) {}

  @Get()
  @AllowWithoutConsent()
  @ApiOperation({
    summary: '내 정보 조회 (F7-01)',
    description: '로그인한 사용자의 프로필입니다. 필수 동의를 마치기 전에도 조회할 수 있습니다.',
  })
  @ApiSuccess('OK', UserProfileSchema, '내 프로필')
  async get(@CurrentUser() user: LoginUser): Promise<UserProfile> {
    const now = new Date();
    const consents = await this.consents.validTypes(user.id, now);
    return this.profiles.get(user.id, consents, now);
  }

  @Patch()
  @ApiOperation({
    summary: '내 정보 수정 (F1-04, F1-05, F1-09, F2-07a, F7-02, F7-03)',
    description:
      '필수 동의를 마친 뒤 바꿀 항목만 보냅니다. 이름을 정하지 않고 온보딩을 건너뛸 때는 로그인 응답의 `suggestedCallName`이 있으면 `callName`으로 함께 보냅니다.',
  })
  @ApiSuccess('OK', UserProfileSchema, '저장한 설정이 반영된 내 프로필')
  async update(
    @CurrentUser() user: LoginUser,
    @Body({ schema: UpdateProfileSchema }) body: UpdateProfile,
  ): Promise<UserProfile> {
    const now = new Date();
    const consents = await this.consents.validTypes(user.id, now);
    return this.profiles.update(user.id, body, consents, now);
  }
}
