import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { LimitPerIp } from '../common/rate-limit.js';
import { successOf } from '../common/response.js';
import { Public } from './auth.guard.js';
import { LoginResultSchema, SocialLoginSchema } from './auth.schema.js';
import type { LoginResult, SocialLogin } from './auth.schema.js';
import { AuthService } from './auth.service.js';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('social')
  @Public()
  @LimitPerIp(10)
  @HttpCode(200)
  @ApiOperation({ summary: '소셜 로그인과 가입' })
  @ApiOkResponse({ standardSchema: successOf(LoginResultSchema) })
  login(@Body({ schema: SocialLoginSchema }) body: SocialLogin): Promise<LoginResult> {
    return this.auth.login(body, new Date());
  }
}
