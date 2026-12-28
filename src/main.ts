import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { setupApp } from './app.setup.js';
import { startSentry } from './common/sentry.js';
import { loadEnv } from './config/env.js';

const env = loadEnv();
startSentry({ dsn: env.SENTRY_DSN, environment: env.DEV_TOOLS ? 'development' : 'production' });
// 기본값은 시작하다 실패하면 바로 프로세스를 끝내 Sentry가 보낼 틈이 없습니다. 오류를 그대로 던지게 합니다.
const app = await NestFactory.create<NestExpressApplication>(AppModule, { abortOnError: false });
setupApp(app, { devTools: env.DEV_TOOLS });
await app.listen(env.PORT);
