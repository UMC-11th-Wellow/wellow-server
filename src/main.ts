import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { setupApp } from './app.setup.js';
import { startSentry } from './common/sentry.js';
import { loadEnv } from './config/env.js';

const env = loadEnv();
startSentry({ dsn: env.SENTRY_DSN, environment: env.DEV_TOOLS ? 'development' : 'production' });
const app = await NestFactory.create<NestExpressApplication>(AppModule);
setupApp(app, { devTools: env.DEV_TOOLS });
await app.listen(env.PORT);
