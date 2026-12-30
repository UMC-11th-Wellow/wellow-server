import { applyDecorators, Inject, Injectable, Logger, SetMetadata, UseGuards } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { REDIS } from '../redis/redis.module.js';
import type { Redis } from '../redis/redis.module.js';
import { ApiErrors } from './api-docs.js';
import { AppError, describeError } from './errors.js';

const WINDOW_SECONDS = 60;
const RATE_LIMIT = Symbol('RATE_LIMIT');

/** 1분 동안 `key`를 `limit`번 넘게 썼으면 다시 해도 되는 때까지 남은 초를 돌려줍니다. 아니면 0입니다. */
export async function secondsUntilAllowed(redis: Redis, key: string, limit: number, now: Date): Promise<number> {
  const seconds = Math.floor(now.getTime() / 1000);
  const redisKey = `rateLimit:${key}:${Math.floor(seconds / WINDOW_SECONDS)}`;
  try {
    const [count] = await redis.multi().incr(redisKey).expire(redisKey, WINDOW_SECONDS).execTyped();
    return count > limit ? WINDOW_SECONDS - (seconds % WINDOW_SECONDS) : 0;
  } catch (error) {
    // 셀 수 없다고 모든 요청을 막으면 Redis 장애가 서비스 전체 장애가 되므로 통과시킵니다.
    new Logger('RateLimit').warn(`요청 수를 세지 못했습니다. ${describeError(error)}`);
    return 0;
  }
}

@Injectable()
export class IpRateLimitGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const limit = this.reflector.get<number>(RATE_LIMIT, context.getHandler());
    const key = `${context.getClass().name}.${context.getHandler().name}:${http.getRequest<Request>().ip}`;
    const seconds = await secondsUntilAllowed(this.redis, key, limit, new Date());
    if (seconds === 0) return true;
    http.getResponse<Response>().setHeader('Retry-After', seconds);
    throw new AppError('RATE_LIMITED');
  }
}

/** 같은 IP에서 1분에 `limit`번까지만 받습니다. 넘으면 `429 RATE_LIMITED`입니다. */
export const LimitPerIp = (limit: number) =>
  applyDecorators(
    SetMetadata(RATE_LIMIT, limit),
    UseGuards(IpRateLimitGuard),
    ApiErrors({ RATE_LIMITED: `같은 IP에서 1분에 ${limit}번을 넘음` }),
  );
