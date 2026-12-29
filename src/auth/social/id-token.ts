import { createHash } from 'node:crypto';
import { createRemoteJWKSet, errors, jwtVerify } from 'jose';
import type { JWTPayload, JWTVerifyGetKey } from 'jose';
import { AppError } from '../../common/errors.js';
import type { SocialAccount } from './social-verifier.js';

/** 토큰 자체가 잘못된 오류. 그 밖의 오류(공개 키를 받지 못함 등)는 토큰 탓이 아닙니다. */
const INVALID_TOKEN = [
  errors.JWTClaimValidationFailed,
  errors.JWTExpired,
  errors.JWTInvalid,
  errors.JWSInvalid,
  errors.JWSSignatureVerificationFailed,
  errors.JWKSNoMatchingKey,
  errors.JOSEAlgNotAllowed,
  errors.JOSENotSupported,
];

interface IdTokenRule {
  issuer: string | string[];
  audience: string[];
  keys: JWTVerifyGetKey;
}

export const appleKeys = () => createRemoteJWKSet(new URL('https://appleid.apple.com/auth/keys'));
export const googleKeys = () => createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));

/** Apple은 앱이 `sha256(nonce)`를 넣어 요청하므로, 서버가 받은 원본을 해시해 비교합니다. */
export async function verifyApple(
  idToken: string,
  nonce: string | undefined,
  rule: IdTokenRule,
): Promise<SocialAccount> {
  const payload = await verifyIdToken(idToken, rule);
  if (!nonce || payload.nonce !== createHash('sha256').update(nonce).digest('hex')) {
    throw new AppError('AUTH_INVALID_SOCIAL_TOKEN');
  }
  return { providerUserId: payload.sub };
}

/** Google의 nonce는 선택이지만, 보냈거나 토큰에 있으면 서로 같아야 합니다. */
export async function verifyGoogle(
  idToken: string,
  nonce: string | undefined,
  rule: IdTokenRule,
): Promise<SocialAccount> {
  const payload = await verifyIdToken(idToken, rule);
  if (payload.nonce !== nonce) throw new AppError('AUTH_INVALID_SOCIAL_TOKEN');
  return { providerUserId: payload.sub, name: typeof payload.name === 'string' ? payload.name : undefined };
}

async function verifyIdToken(idToken: string, { keys, ...rule }: IdTokenRule): Promise<JWTPayload & { sub: string }> {
  try {
    const { payload } = await jwtVerify(idToken, keys, {
      ...rule,
      algorithms: ['RS256'],
      requiredClaims: ['sub', 'exp', 'iat'],
    });
    return payload as JWTPayload & { sub: string };
  } catch (cause) {
    if (INVALID_TOKEN.some((type) => cause instanceof type)) throw new AppError('AUTH_INVALID_SOCIAL_TOKEN');
    throw new AppError('SERVICE_UNAVAILABLE', null, { cause });
  }
}
