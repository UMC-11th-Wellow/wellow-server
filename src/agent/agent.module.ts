import { Module } from '@nestjs/common';
import { ConfigModule } from '../config/config.module.js';
import { DbModule } from '../db/db.module.js';
import { HealthService } from '../health/health.service.js';
import { RedisModule } from '../redis/redis.module.js';

/** Agent가 쓰는 것만 모읍니다. 앱의 요청을 받지 않아 컨트롤러와 로그인 확인은 없습니다. */
@Module({
  imports: [ConfigModule, DbModule, RedisModule],
  providers: [HealthService],
})
export class AgentModule {}
