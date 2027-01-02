import { Inject, Injectable } from '@nestjs/common';
import { and, eq, ne, sql } from 'drizzle-orm';
import { AppError } from '../common/errors.js';
import { serviceDateOf } from '../common/service-date.js';
import { DB } from '../db/db.module.js';
import type { Db } from '../db/db.module.js';
import { notificationSettings } from '../db/schema/notifications.js';
import { deviceTokens, userIdentities, users } from '../db/schema/users.js';
import { ConsentsService, missingRequired } from '../me/consents.service.js';
import { CallNameSchema, MAX_CALL_NAME_LENGTH } from '../me/profile.schema.js';
import { ProfileService } from '../me/profile.service.js';
import type { LoginResult, SocialLogin, TokenPair } from './auth.schema.js';
import { LoginSessionService } from './login-session.service.js';
import { SocialVerifier } from './social/social-verifier.js';
import type { AuthProvider } from './social/social-verifier.js';

@Injectable()
export class AuthService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly verifier: SocialVerifier,
    private readonly sessions: LoginSessionService,
    private readonly consents: ConsentsService,
    private readonly profiles: ProfileService,
  ) {}

  async login(login: SocialLogin, now: Date): Promise<LoginResult> {
    const account = await this.verifier.verify(login);
    const { userId, isNewUser } = await this.findOrCreateUser(login.provider, account.providerUserId, now);
    const consents = await this.consents.validTypes(userId, now);
    const user = await this.profiles.get(userId, consents, now);
    const requiresConsents = missingRequired(consents).length > 0;
    const needsCallName = user.callName === null && user.onboardingCompletedAt === null;

    // 로그인은 마지막에 바꿉니다. 실패하면 푸시도 되돌려, 이전 기기가 로그인된 채 알림만 못 받는 일이 없게 합니다.
    const tokens = await this.db.transaction(async (tx) => {
      await turnOffOtherDevices(tx, userId, login.deviceId);
      return this.sessions.start(userId, now);
    });
    return {
      ...tokens,
      isNewUser,
      requiresConsents,
      suggestedCallName: needsCallName ? toCallName(login.suggestedName ?? account.name) : null,
      user,
    };
  }

  async refresh(refreshToken: string, now: Date): Promise<TokenPair> {
    const login = await this.sessions.readRefreshToken(refreshToken, now);
    // 탈퇴한 계정의 로그인 정보가 Redis에 남아 있으면, 재발급은 되고 다른 요청은 401이라 앱이 로그인 화면으로 가지 못합니다.
    const [user] = await this.db.select({ status: users.status }).from(users).where(eq(users.id, login.userId));
    if (!user) throw new AppError('AUTH_INVALID_REFRESH_TOKEN');
    if (user.status === 'deleting') throw new AppError('ACCOUNT_DELETING');
    return this.sessions.refresh(login, refreshToken, now);
  }

  private findOrCreateUser(provider: AuthProvider, providerUserId: string, now: Date) {
    return this.db.transaction(async (tx) => {
      // 같은 계정이 동시에 처음 로그인해도 한 명만 만들어지게, 이 계정의 처리를 한 줄로 세웁니다.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`${provider}:${providerUserId}`}, 0))`);
      const [found] = await tx
        .select({ userId: users.id, status: users.status })
        .from(userIdentities)
        .innerJoin(users, eq(users.id, userIdentities.userId))
        .where(and(eq(userIdentities.provider, provider), eq(userIdentities.providerUserId, providerUserId)));
      if (found?.status === 'deleting') throw new AppError('ACCOUNT_DELETING');
      if (found) return { userId: found.userId, isNewUser: false };

      const timezone = 'Asia/Seoul';
      const [{ userId }] = await tx
        .insert(users)
        .values({ timezone, signupServiceDate: serviceDateOf(now, timezone) })
        .returning({ userId: users.id });
      await tx.insert(userIdentities).values({ userId, provider, providerUserId });
      await tx.insert(notificationSettings).values({ userId });
      return { userId, isNewUser: true };
    });
  }
}

/** 한 계정은 한 기기에서만 쓰므로 이전 기기로 알림이 가지 않게 합니다. */
async function turnOffOtherDevices(tx: Pick<Db, 'update'>, userId: string, deviceId: string | undefined) {
  await tx
    .update(deviceTokens)
    .set({ isActive: false })
    .where(
      and(
        eq(deviceTokens.userId, userId),
        eq(deviceTokens.isActive, true),
        deviceId === undefined ? undefined : ne(deviceTokens.deviceId, deviceId),
      ),
    );
}

/** 부르는 이름은 10자까지입니다. 이모지처럼 여러 코드로 된 글자가 중간에 잘리지 않게 글자 단위로 줄입니다. */
export function toCallName(name: string | undefined): string | null {
  let result = '';
  for (const { segment } of new Intl.Segmenter('ko').segment(name?.trim() ?? '')) {
    if (Array.from(result + segment).length > MAX_CALL_NAME_LENGTH) break;
    result += segment;
  }
  const parsed = CallNameSchema.safeParse(result);
  return parsed.success ? parsed.data : null;
}
