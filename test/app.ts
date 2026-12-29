import type { Type } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module.js';
import { setupApp } from '../src/app.setup.js';
import type { SocialLogin } from '../src/auth/auth.schema.js';
import { SocialVerifier } from '../src/auth/social/social-verifier.js';
import type { SocialAccount } from '../src/auth/social/social-verifier.js';
import { DB } from '../src/db/db.module.js';
import type { Db } from '../src/db/db.module.js';
import { REDIS } from '../src/redis/redis.module.js';
import type { Redis } from '../src/redis/redis.module.js';
import { createTestRedis } from './redis.js';

/** 보낸 토큰을 그대로 제공자의 사용자 ID로 씁니다. 실제 제공자에게 묻지 않습니다. */
class FakeSocialVerifier extends SocialVerifier {
  verify(login: SocialLogin): Promise<SocialAccount> {
    return Promise.resolve({ providerUserId: 'idToken' in login ? login.idToken : login.accessToken });
  }
}

/** 실제 모듈을 그대로 쓰고 DB, Redis, 소셜 로그인만 바꾼 서버. 다 쓰면 `app.close()`로 DB까지 닫습니다. */
export async function createTestApp(options: {
  db: Db;
  redis?: Redis;
  controllers?: Type[];
}): Promise<NestExpressApplication> {
  const module = await Test.createTestingModule({ imports: [AppModule], controllers: options.controllers })
    .overrideProvider(DB)
    .useValue(options.db)
    .overrideProvider(REDIS)
    .useValue(options.redis ?? createTestRedis())
    .overrideProvider(SocialVerifier)
    .useClass(FakeSocialVerifier)
    .compile();
  const app = module.createNestApplication<NestExpressApplication>();
  setupApp(app, { devTools: true });
  await app.init();
  return app;
}
