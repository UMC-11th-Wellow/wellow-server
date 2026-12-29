import { Inject, Injectable } from '@nestjs/common';
import { AppError } from '../../common/errors.js';
import { ENV } from '../../config/config.module.js';
import type { Env } from '../../config/env.js';
import type { SocialLogin } from '../auth.schema.js';
import { appleKeys, googleKeys, verifyApple, verifyGoogle } from './id-token.js';
import { verifyKakao } from './kakao.js';
import { SocialVerifier } from './social-verifier.js';
import type { SocialAccount } from './social-verifier.js';

@Injectable()
export class RealSocialVerifier extends SocialVerifier {
  // 공개 키는 처음 쓸 때 받아 두고 다시 씁니다.
  private readonly appleKeys = appleKeys();
  private readonly googleKeys = googleKeys();

  constructor(@Inject(ENV) private readonly env: Env) {
    super();
  }

  async verify(login: SocialLogin): Promise<SocialAccount> {
    switch (login.provider) {
      case 'apple':
        return verifyApple(login.idToken, login.nonce, {
          issuer: 'https://appleid.apple.com',
          audience: configured(this.env.APPLE_CLIENT_IDS),
          keys: this.appleKeys,
        });
      case 'google':
        return verifyGoogle(login.idToken, login.nonce, {
          issuer: ['https://accounts.google.com', 'accounts.google.com'],
          audience: configured(this.env.GOOGLE_CLIENT_IDS),
          keys: this.googleKeys,
        });
      case 'kakao':
        return verifyKakao(login.accessToken, configured(this.env.KAKAO_APP_IDS));
    }
  }
}

/** 앱 ID를 정하지 않은 제공자는 확인할 수 없으므로 막습니다. 빈 목록으로 확인하면 아무 앱의 토큰이나 통과할 수 있습니다. */
function configured(ids: string[]): string[] {
  if (ids.length === 0) throw new AppError('SERVICE_UNAVAILABLE');
  return ids;
}
