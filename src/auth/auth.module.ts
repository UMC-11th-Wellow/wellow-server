import { Module } from '@nestjs/common';
import { MeModule } from '../me/me.module.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { LoginSessionService } from './login-session.service.js';
import { RealSocialVerifier } from './social/real-social-verifier.js';
import { SocialVerifier } from './social/social-verifier.js';

@Module({
  imports: [MeModule],
  controllers: [AuthController],
  providers: [AuthService, LoginSessionService, { provide: SocialVerifier, useClass: RealSocialVerifier }],
  exports: [LoginSessionService],
})
export class AuthModule {}
