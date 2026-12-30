import { Global, Inject, Logger, Module } from '@nestjs/common';
import type { OnApplicationShutdown } from '@nestjs/common';
import { createClient } from 'redis';
import { describeError } from '../common/errors.js';
import { ENV } from '../config/config.module.js';
import type { Env } from '../config/env.js';

/** 주입할 때 쓰는 이름: `constructor(@Inject(REDIS) private readonly redis: Redis)` */
export const REDIS = Symbol('REDIS');

export function connectRedis(env: Pick<Env, 'REDIS_HOST' | 'REDIS_PORT' | 'REDIS_PASSWORD'>) {
  const client = createClient({
    socket: { host: env.REDIS_HOST, port: env.REDIS_PORT, connectTimeout: 3_000 },
    password: env.REDIS_PASSWORD,
    // Redis가 끊기거나 멈췄을 때 요청이 끝없이 기다리지 않고 바로 실패하게 합니다.
    disableOfflineQueue: true,
    commandOptions: { timeout: 1_000, rejectInFlight: true },
  });
  // 받아 주지 않으면 연결이 끊길 때 서버 전체가 꺼집니다. 다시 연결하는 일은 redis가 알아서 합니다.
  client.on('error', (error) => new Logger('Redis').warn(`연결이 끊겼습니다. ${describeError(error)}`));
  // Redis가 늦게 켜져도 서버는 먼저 뜨게 기다리지 않습니다.
  client.connect().catch((error: unknown) => new Logger('Redis').error(describeError(error)));
  return client;
}

export type Redis = ReturnType<typeof connectRedis>;

@Global()
@Module({
  providers: [{ provide: REDIS, useFactory: connectRedis, inject: [ENV] }],
  exports: [REDIS],
})
export class RedisModule implements OnApplicationShutdown {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  onApplicationShutdown(): void {
    this.redis.destroy();
  }
}
