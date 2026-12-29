import { z } from 'zod';
import { PLATFORMS } from '../db/schema/users.js';

export const AppStatusQuerySchema = z.object({
  platform: z.enum(PLATFORMS),
  appVersion: z.string().regex(/^\d{1,5}\.\d{1,5}\.\d{1,5}$/),
});

export const AppStatusSchema = z.object({
  updateRequired: z.boolean().describe('보낸 appVersion이 minimumVersion보다 낮은지'),
  minimumVersion: z.string(),
  storeUrl: z.url().nullable().describe('아직 스토어에 올리지 않았으면 null'),
  maintenance: z
    .object({ message: z.string(), endsAt: z.iso.datetime().nullable() })
    .nullable()
    .describe('점검 중이 아니면 null'),
  support: z.object({ email: z.email().nullable(), helpUrl: z.url().nullable() }).describe('정해지지 않은 값은 null'),
});

export type AppStatusQuery = z.infer<typeof AppStatusQuerySchema>;
export type AppStatus = z.infer<typeof AppStatusSchema>;
