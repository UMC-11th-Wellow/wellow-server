import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiErrors, ApiRequestExamples } from '../common/api-docs.js';
import { LimitPerIp } from '../common/rate-limit.js';
import { successOf } from '../common/response.js';
import { Public } from './auth.guard.js';
import { LOGIN_EXAMPLES, LoginResultSchema, RefreshSchema, SocialLoginSchema, TokenPairSchema } from './auth.schema.js';
import type { LoginResult, Refresh, SocialLogin, TokenPair } from './auth.schema.js';
import { AuthService } from './auth.service.js';
import { LoginSessionService } from './login-session.service.js';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: LoginSessionService,
  ) {}

  @Post('social')
  @Public()
  @LimitPerIp(10)
  @HttpCode(200)
  @ApiOperation({
    summary: '소셜 로그인과 가입 (F1-02)',
    description:
      '처음 온 계정이면 가입까지 합니다. 이전 기기의 로그인은 끊기고 푸시도 꺼집니다. `requiresConsents`가 `true`면 동의 화면을 먼저 보여 줍니다.',
  })
  @ApiRequestExamples(LOGIN_EXAMPLES)
  @ApiOkResponse({ description: '로그인함', standardSchema: successOf(LoginResultSchema) })
  @ApiErrors({
    AUTH_INVALID_SOCIAL_TOKEN: '소셜 토큰이 틀리거나 만료됨, 다른 앱의 토큰, `nonce`가 다름',
    ACCOUNT_DELETING: '탈퇴 처리 중인 계정',
    SERVICE_UNAVAILABLE: '소셜 제공자가 답하지 않거나, 이 서버에 그 제공자의 앱 ID가 없거나, DB·Redis에 연결할 수 없음',
  })
  login(@Body({ schema: SocialLoginSchema }) body: SocialLogin): Promise<LoginResult> {
    return this.auth.login(body, new Date());
  }

  @Post('refresh')
  @Public()
  @LimitPerIp(60)
  @HttpCode(200)
  @ApiOperation({
    summary: '토큰 재발급',
    description:
      '두 토큰을 모두 새로 줍니다. 이전 리프레시 토큰은 바로 못 쓰고, 바꾼 지 1분이 지나 다시 보내면 지금 로그인까지 끊깁니다.',
  })
  @ApiOkResponse({ description: '새 토큰', standardSchema: successOf(TokenPairSchema) })
  @ApiErrors({
    AUTH_INVALID_REFRESH_TOKEN: '틀리거나 만료된 토큰, 이미 바꾼 토큰, 로그아웃한 토큰. 앱은 로그인 화면으로 갑니다.',
    AUTH_LOGGED_IN_ELSEWHERE: '다른 기기에서 로그인함. 앱은 로그인 화면으로 갑니다.',
  })
  refresh(@Body({ schema: RefreshSchema }) body: Refresh): Promise<TokenPair> {
    return this.sessions.refresh(body.refreshToken, new Date());
  }
}
