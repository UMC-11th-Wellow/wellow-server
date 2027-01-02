import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AppStatusModule } from './app-status/app-status.module.js';
import { AuthGuard } from './auth/auth.guard.js';
import { AuthModule } from './auth/auth.module.js';
import { MaintenanceGuard } from './common/maintenance.js';
import { ConfigModule } from './config/config.module.js';
import { DbModule } from './db/db.module.js';
import { HealthController } from './health/health.controller.js';
import { HealthService } from './health/health.service.js';
import { LegalModule } from './legal/legal.module.js';
import { ConsentGuard } from './me/consent.guard.js';
import { MeModule } from './me/me.module.js';
import { RedisModule } from './redis/redis.module.js';
import { RoutinesModule } from './routines/routines.module.js';

@Module({
  imports: [ConfigModule, DbModule, RedisModule, AppStatusModule, AuthModule, LegalModule, MeModule, RoutinesModule],
  controllers: [HealthController],
  providers: [
    HealthService,
    // 적은 순서대로 확인합니다.
    { provide: APP_GUARD, useClass: MaintenanceGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: ConsentGuard },
  ],
})
export class AppModule {}
