import { z } from 'zod';
import { UserProfileSchema } from '../me/profile.schema.js';

const token = z.string().min(1).max(8192);
const common = {
  deviceId: z.string().min(1).max(128).optional().describe('이 기기의 푸시 토큰은 끄지 않고 둡니다.'),
  suggestedName: z
    .string()
    .max(100)
    .optional()
    .describe('소셜 계정 이름. Kakao와 Apple은 앱이 받아서 보냅니다. 10자까지만 돌려줍니다.'),
};

export const SocialLoginSchema = z.discriminatedUnion('provider', [
  z.object({
    provider: z.literal('apple').describe('언제나 `apple`'),
    idToken: token.describe('Apple SDK가 준 ID 토큰'),
    nonce: z.string().min(1).max(256).optional().describe('해시하기 전의 원본. 없거나 다르면 401'),
    // TODO: Apple Developer 키를 받으면 리프레시 토큰으로 바꿔 저장합니다. 탈퇴할 때 Apple 연결을 끊는 데 씁니다.
    authorizationCode: z.string().min(1).max(8192).optional().describe('Apple이 준 코드. 아직 쓰지 않습니다.'),
    ...common,
  }),
  z.object({
    provider: z.literal('google').describe('언제나 `google`'),
    idToken: token.describe('Google SDK가 준 ID 토큰'),
    nonce: z
      .string()
      .min(1)
      .max(256)
      .optional()
      .describe('Google SDK에 넣은 값 그대로. iPhone SDK는 안 정하면 스스로 넣으므로 꼭 정해서 보냅니다.'),
    ...common,
  }),
  z.object({
    provider: z.literal('kakao').describe('언제나 `kakao`'),
    accessToken: token.describe('카카오 SDK가 준 액세스 토큰'),
    ...common,
  }),
]);

/** API 문서에서 골라 보낼 수 있는 제공자별 요청 */
export const LOGIN_EXAMPLES: Record<SocialLogin['provider'], SocialLogin> = {
  kakao: { provider: 'kakao', accessToken: '카카오 액세스 토큰', deviceId: 'swagger' },
  google: { provider: 'google', idToken: 'Google ID 토큰', nonce: 'Google SDK에 넣은 값', deviceId: 'swagger' },
  apple: {
    provider: 'apple',
    idToken: 'Apple ID 토큰',
    nonce: '해시하기 전의 원본',
    authorizationCode: 'Apple이 준 코드',
    deviceId: 'swagger',
    suggestedName: '웰리',
  },
};

export const RefreshSchema = z.object({
  refreshToken: token.meta({ description: '마지막으로 받은 리프레시 토큰', example: '로그인 응답의 refreshToken' }),
});

export const TokenPairSchema = z.object({
  accessToken: z.string().meta({
    description: '1시간 동안 쓰는 JWT. 요청마다 Authorization 헤더로 보냅니다.',
    example: 'eyJhbGciOiJIUzI1NiJ9.access',
  }),
  refreshToken: z.string().meta({
    description: '재발급에만 쓰는 JWT. 마지막 재발급부터 90일 동안 쓸 수 있습니다.',
    example: 'eyJhbGciOiJIUzI1NiJ9.refresh',
  }),
});

export const LoginResultSchema = TokenPairSchema.extend({
  isNewUser: z.boolean().describe('이번 로그인으로 가입했는지'),
  requiresConsents: z.boolean().describe('필수 동의를 받아야 하는지'),
  suggestedCallName: z
    .string()
    .nullable()
    .meta({
      description:
        '이름을 정하기 전, 온보딩을 마치기 전에만 줍니다. 서버에는 저장하지 않으므로, 이름 입력을 건너뛰면 앱이 이 값을 `callName`으로 저장합니다.',
      example: '웰리',
    }),
  user: UserProfileSchema.describe('로그인한 사용자'),
});

export type SocialLogin = z.infer<typeof SocialLoginSchema>;
export type Refresh = z.infer<typeof RefreshSchema>;
export type TokenPair = z.infer<typeof TokenPairSchema>;
export type LoginResult = z.infer<typeof LoginResultSchema>;
