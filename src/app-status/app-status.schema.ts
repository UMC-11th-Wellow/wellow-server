import { z } from 'zod';
import { PLATFORMS } from '../db/schema/users.js';

export const AppStatusQuerySchema = z.object({
  platform: z.enum(PLATFORMS).describe('앱이 실행 중인 기기'),
  appVersion: z
    .string()
    .regex(/^\d{1,5}\.\d{1,5}\.\d{1,5}$/)
    .meta({ description: '지금 앱의 버전', example: '1.0.0' }),
});

export const AppStatusSchema = z.object({
  updateRequired: z.boolean().describe('보낸 appVersion이 minimumVersion보다 낮은지'),
  minimumVersion: z.string().meta({ description: '이 버전부터 쓸 수 있습니다.', example: '1.0.0' }),
  storeUrl: z
    .url()
    .nullable()
    .meta({ description: '아직 스토어에 올리지 않았으면 null', example: 'https://apps.apple.com/kr/app/id0000000000' }),
  maintenance: z
    .object({
      message: z.string().describe('점검 화면에 보여 줄 문구'),
      endsAt: z.iso.datetime().nullable().describe('끝나는 시각. 모르면 null'),
    })
    .nullable()
    .meta({ description: '점검 중이 아니면 null', example: null }),
  support: z
    .object({
      email: z.email().nullable().describe('문의를 받는 이메일'),
      helpUrl: z.url().nullable().describe('도움말 웹페이지'),
    })
    .meta({ description: '정해지지 않은 값은 null', example: { email: 'help@example.com', helpUrl: null } }),
});

export type AppStatusQuery = z.infer<typeof AppStatusQuerySchema>;
export type AppStatus = z.infer<typeof AppStatusSchema>;
