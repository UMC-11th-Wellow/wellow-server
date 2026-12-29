import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { setupApp } from './app.setup.js';
import { startSentry } from './common/sentry.js';
import { loadEnv } from './config/env.js';

// 여기서 나는 오류는 Sentry를 켜기 전이라 배포 로그에만 남습니다. Sentry 주소도 환경 변수라 먼저 읽어야 합니다.
const env = loadEnv();
startSentry({ dsn: env.SENTRY_DSN, environment: env.DEV_TOOLS ? 'development' : 'production' });
// 기본값은 시작하다 실패하면 바로 프로세스를 끝내 Sentry가 보낼 틈이 없습니다. 오류를 그대로 던지게 합니다.
const app = await NestFactory.create<NestExpressApplication>(AppModule, { abortOnError: false });
setupApp(app, { devTools: env.DEV_TOOLS });
await app.listen(env.PORT);
