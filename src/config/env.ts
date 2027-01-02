import { existsSync } from 'node:fs';
import { z } from 'zod';

const port = z.coerce.number().int().min(1).max(65535);
/** 비워 두면 쓰지 않는 값 */
const emptyOr = <T extends z.ZodType<string>>(schema: T) => z.union([z.literal(''), schema]).default('');
/** 쉼표로 나눠 적는 값 */
const list = z
  .string()
  .default('')
  .transform((value) =>
    value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean),
  );

// Sentry는 주소 모양이 틀리면 값을 그대로 로그에 찍고 꺼집니다. 그 전에 `https://<공개 키>@<주소>/<프로젝트 번호>` 모양인지 확인합니다.
const SENTRY_DSN = /^https?:\/\/\w+@[\w.-]+(:\d+)?\/([\w.-]+\/)*\d+$/;

const EnvSchema = z.object({
  PORT: port.default(3000),
  DEV_TOOLS: z.stringbool().default(false),
  DB_HOST: z.string().min(1),
  DB_PORT: port.default(5432),
  DB_NAME: z.string().min(1),
  DB_USER: z.string().min(1),
  DB_PASSWORD: z.string().min(1),
  DB_SSL: z.stringbool().default(false),
  REDIS_HOST: z.string().min(1),
  REDIS_PORT: port.default(6379),
  REDIS_PASSWORD: z.string().min(1),
  LIVEKIT_URL: emptyOr(z.url({ protocol: /^wss?$/ })),
  LIVEKIT_API_KEY: z.string().default(''),
  LIVEKIT_API_SECRET: emptyOr(z.string().min(32)),
  JWT_SECRET: z.string().min(32),
  APPLE_CLIENT_IDS: list,
  GOOGLE_CLIENT_IDS: list,
  KAKAO_APP_IDS: list,
  APP_MINIMUM_VERSION: z
    .string()
    .regex(/^\d{1,5}\.\d{1,5}\.\d{1,5}$/)
    .default('0.0.0'),
  APP_STORE_URL: emptyOr(z.url({ protocol: /^https$/ })),
  SUPPORT_EMAIL: emptyOr(z.email()),
  SUPPORT_HELP_URL: emptyOr(z.url({ protocol: /^https$/ })),
  MAINTENANCE_MESSAGE: z.string().default(''),
  MAINTENANCE_ENDS_AT: emptyOr(z.iso.datetime()),
  SENTRY_DSN: emptyOr(z.url().regex(SENTRY_DSN)),
});

export type Env = z.infer<typeof EnvSchema>;

/** 값이 틀리면 어떤 키가 틀렸는지만 알리고 시작을 멈춥니다. 비밀값이 섞일 수 있어 값은 적지 않습니다. */
export function parseEnv(source: NodeJS.ProcessEnv): Env {
  const result = EnvSchema.safeParse(source);
  if (result.success) return result.data;
  const keys = [...new Set(result.error.issues.map((issue) => issue.path.join('.')))];
  throw new Error(`환경 변수를 확인해 주세요: ${keys.join(', ')} (.env.example 참고)`);
}

/** 환경 변수는 여기서만 읽습니다. `.env`가 있으면 읽고, 이미 있는 환경 변수는 덮어쓰지 않습니다. */
export function loadEnv(): Env {
  if (existsSync('.env')) process.loadEnvFile('.env');
  return parseEnv(process.env);
}

/** 서버와 drizzle-kit이 같은 DB 접속 정보를 쓰게 합니다. */
export function dbCredentials(env: Env) {
  return {
    host: env.DB_HOST,
    port: env.DB_PORT,
    database: env.DB_NAME,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    ssl: env.DB_SSL,
  };
}
