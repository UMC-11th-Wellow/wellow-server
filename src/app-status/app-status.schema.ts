import { z } from 'zod';
import { PLATFORMS } from '../db/schema/users.js';

export const AppStatusQuerySchema = z.object({
  platform: z.enum(PLATFORMS),
  appVersion: z
    .string()
    .regex(/^\d{1,5}\.\d{1,5}\.\d{1,5}$/)
    .meta({ description: '지금 앱의 버전', example: '1.0.0' }),
});

export const AppStatusSchema = z.object({
  updateRequired: z.boolean().describe('보낸 appVersion이 minimumVersion보다 낮은지'),
  minimumVersion: z.string().meta({ example: '1.0.0' }),
  storeUrl: z
    .url()
    .nullable()
    .meta({ description: '아직 스토어에 올리지 않았으면 null', example: 'https://apps.apple.com/kr/app/id0000000000' }),
  maintenance: z
    .object({ message: z.string(), endsAt: z.iso.datetime().nullable() })
    .nullable()
    .meta({ description: '점검 중이 아니면 null', example: null }),
  support: z
    .object({ email: z.email().nullable(), helpUrl: z.url().nullable() })
    .meta({ description: '정해지지 않은 값은 null', example: { email: 'help@example.com', helpUrl: null } }),
});

export type AppStatusQuery = z.infer<typeof AppStatusQuerySchema>;
export type AppStatus = z.infer<typeof AppStatusSchema>;
