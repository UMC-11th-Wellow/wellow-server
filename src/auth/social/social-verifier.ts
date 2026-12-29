import type { AUTH_PROVIDERS } from '../../db/schema/users.js';
import type { SocialLogin } from '../auth.schema.js';

export type AuthProvider = (typeof AUTH_PROVIDERS)[number];

/** 제공자가 확인해 준 사용자. 이메일은 받더라도 쓰지 않습니다. */
export interface SocialAccount {
  providerUserId: string;
  name?: string;
}

/**
 * 소셜 토큰을 제공자에게 확인합니다. 테스트에서는 가짜 구현을 넣습니다.
 * 토큰이 틀리면 `AUTH_INVALID_SOCIAL_TOKEN`, 제공자에게 물어볼 수 없으면 `SERVICE_UNAVAILABLE`을 던집니다.
 */
export abstract class SocialVerifier {
  abstract verify(login: SocialLogin): Promise<SocialAccount>;
}
