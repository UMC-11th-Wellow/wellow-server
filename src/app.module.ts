import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AppStatusModule } from './app-status/app-status.module.js';
import { MaintenanceGuard } from './common/maintenance.js';
import { ConfigModule } from './config/config.module.js';
import { DbModule } from './db/db.module.js';
import { HealthController } from './health/health.controller.js';
import { HealthService } from './health/health.service.js';
import { LegalModule } from './legal/legal.module.js';
import { RedisModule } from './redis/redis.module.js';

@Module({
  imports: [ConfigModule, DbModule, RedisModule, AppStatusModule, LegalModule],
  controllers: [HealthController],
  providers: [HealthService, { provide: APP_GUARD, useClass: MaintenanceGuard }],
})
export class AppModule {}
