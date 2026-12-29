import { z } from 'zod';
import { UserProfileSchema } from '../me/profile.schema.js';

const token = z.string().min(1).max(8192);
const common = {
  deviceId: z.string().min(1).max(128).optional().describe('이 기기의 푸시 토큰은 끄지 않고 둡니다.'),
  suggestedName: z.string().max(100).optional().describe('소셜 계정 이름. 10자까지만 돌려줍니다.'),
};

export const SocialLoginSchema = z.discriminatedUnion('provider', [
  z.object({
    provider: z.literal('apple'),
    idToken: token,
    nonce: z.string().min(1).max(256).optional().describe('해시하기 전의 원본. 없거나 다르면 401'),
    ...common,
  }),
  z.object({
    provider: z.literal('google'),
    idToken: token,
    nonce: z.string().min(1).max(256).optional().describe('Google에 보냈으면 그대로 보냅니다.'),
    ...common,
  }),
  z.object({ provider: z.literal('kakao'), accessToken: token, ...common }),
]);

export const TokenPairSchema = z.object({
  accessToken: z.string().describe('1시간 동안 쓰는 JWT. 요청마다 Authorization 헤더로 보냅니다.'),
  refreshToken: z.string().describe('재발급에만 쓰는 JWT. 마지막 재발급부터 90일 동안 쓸 수 있습니다.'),
});

export const LoginResultSchema = TokenPairSchema.extend({
  isNewUser: z.boolean(),
  requiresConsents: z.boolean().describe('필수 동의를 받아야 하는지'),
  suggestedCallName: z.string().nullable().describe('필수 동의 전에만 줍니다. 서버에는 저장하지 않습니다.'),
  user: UserProfileSchema,
});

export type SocialLogin = z.infer<typeof SocialLoginSchema>;
export type TokenPair = z.infer<typeof TokenPairSchema>;
export type LoginResult = z.infer<typeof LoginResultSchema>;
