import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/auth.guard.js';
import type { LoginUser } from '../auth/auth.guard.js';
import { ApiSuccess } from '../common/response.js';
import { AllowWithoutConsent } from './consent.guard.js';
import { ConsentsService } from './consents.service.js';
import { UserProfileSchema } from './profile.schema.js';
import type { UserProfile } from './profile.schema.js';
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
}
