import { z } from 'zod';
import { AppError } from '../../common/errors.js';
import type { SocialAccount } from './social-verifier.js';

const TokenInfoSchema = z.object({ id: z.number().int().positive(), app_id: z.number().int() });
const ErrorSchema = z.object({ code: z.number() });

/** 카카오 액세스 토큰이 우리 앱에서 받은 것인지 확인합니다. 다른 앱의 토큰으로 로그인하는 것을 막습니다. */
export async function verifyKakao(accessToken: string, appIds: string[]): Promise<SocialAccount> {
  // 헤더에 넣을 수 없는 글자가 있으면 fetch가 오류를 내므로 카카오 장애(503)로 잘못 알리지 않게 먼저 거릅니다.
  if (!/^[\x21-\x7e]+$/.test(accessToken)) throw new AppError('AUTH_INVALID_SOCIAL_TOKEN');
  const response = await fetch('https://kapi.kakao.com/v1/user/access_token_info', {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(5_000),
  }).catch(unavailable);
  // 카카오는 토큰이 틀리면 400이나 401을 줍니다. 429와 5xx, 일시 장애를 뜻하는 400의 `code: -1`은 토큰 탓이 아닙니다.
  if (response.status === 400 || response.status === 401) {
    const error = ErrorSchema.safeParse(await response.json().catch(() => null));
    throw new AppError(error.data?.code === -1 ? 'SERVICE_UNAVAILABLE' : 'AUTH_INVALID_SOCIAL_TOKEN');
  }
  if (!response.ok) throw new AppError('SERVICE_UNAVAILABLE');
  const info = TokenInfoSchema.safeParse(await response.json().catch(unavailable));
  if (!info.success) throw new AppError('SERVICE_UNAVAILABLE');
  if (!appIds.includes(String(info.data.app_id))) throw new AppError('AUTH_INVALID_SOCIAL_TOKEN');
  return { providerUserId: String(info.data.id) };
}

function unavailable(cause: unknown): never {
  throw new AppError('SERVICE_UNAVAILABLE', null, { cause });
}
