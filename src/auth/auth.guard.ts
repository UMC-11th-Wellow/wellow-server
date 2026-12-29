import { applyDecorators, createParamDecorator, Inject, Injectable, SetMetadata } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { eq } from 'drizzle-orm';
import type { Request, Response } from 'express';
import { ApiPublic } from '../common/api-docs.js';
import { AppError } from '../common/errors.js';
import { secondsUntilAllowed } from '../common/rate-limit.js';
import { DB } from '../db/db.module.js';
import type { Db } from '../db/db.module.js';
import { users } from '../db/schema/users.js';
import { REDIS } from '../redis/redis.module.js';
import type { Redis } from '../redis/redis.module.js';
import { LoginSessionService } from './login-session.service.js';

const PUBLIC = Symbol('PUBLIC');
const REQUESTS_PER_MINUTE = 300;

/** 로그인하지 않아도 쓰는 API에 붙입니다. 붙이지 않으면 모두 로그인이 필요합니다. */
export const Public = () => applyDecorators(SetMetadata(PUBLIC, true), ApiPublic());

export type LoginUser = Pick<typeof users.$inferSelect, 'id' | 'plan' | 'timezone'>;
export type AuthenticatedRequest = Request & { user?: LoginUser };

/** 로그인한 사용자: `list(@CurrentUser() user: LoginUser)` */
export const CurrentUser = createParamDecorator((_: unknown, context: ExecutionContext): LoginUser => {
  const { user } = context.switchToHttp().getRequest<AuthenticatedRequest>();
  if (!user) throw new Error('@Public() API에서는 @CurrentUser()를 쓸 수 없습니다.');
  return user;
});

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: LoginSessionService,
    @Inject(DB) private readonly db: Db,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (this.reflector.get<boolean>(PUBLIC, context.getHandler())) return true;
    const http = context.switchToHttp();
    const request = http.getRequest<AuthenticatedRequest>();
    const now = new Date();

    const token = /^Bearer (\S+)$/i.exec(request.headers.authorization ?? '')?.[1];
    if (!token) throw new AppError('UNAUTHORIZED');
    const userId = await this.sessions.authenticate(token, now);

    const seconds = await secondsUntilAllowed(this.redis, `user:${userId}`, REQUESTS_PER_MINUTE, now);
    if (seconds > 0) {
      http.getResponse<Response>().setHeader('Retry-After', seconds);
      throw new AppError('RATE_LIMITED');
    }

    // 탈퇴 여부와 요금제는 토큰을 만든 뒤에도 바뀌므로 요청마다 DB에서 봅니다.
    const { id, plan, timezone, status } = users;
    const [user] = await this.db.select({ id, plan, timezone, status }).from(users).where(eq(id, userId));
    if (!user) throw new AppError('UNAUTHORIZED');
    if (user.status === 'deleting') throw new AppError('ACCOUNT_DELETING');
    request.user = { id: user.id, plan: user.plan, timezone: user.timezone };
    return true;
  }
}
