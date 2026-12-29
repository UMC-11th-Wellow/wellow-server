import { createHash, randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { errors, jwtVerify, SignJWT } from 'jose';
import { AppError } from '../common/errors.js';
import { ENV } from '../config/config.module.js';
import type { Env } from '../config/env.js';
import { REDIS } from '../redis/redis.module.js';
import type { Redis } from '../redis/redis.module.js';
import type { TokenPair } from './auth.schema.js';

const ISSUER = 'wellow-server';
const ACCESS = { audience: 'wellow-access', seconds: 60 * 60 };
const REFRESH = { audience: 'wellow-refresh', seconds: 90 * 24 * 60 * 60 };

/** 앱이 재발급을 겹쳐 보냈을 수 있는 시간. 이 안에 다시 온 토큰은 거절만 하고 로그인은 끊지 않습니다. */
const REUSE_GRACE_SECONDS = 60;

/**
 * 저장된 값이 예상과 같을 때만 새 값으로 바꾸고, 바꾸기 전의 값을 돌려줍니다. 비교와 교체 사이에 다른 요청이 끼어들 수 없습니다.
 * 바꾼 토큰은 유예 시간 동안만 적어 둡니다. 적혀 있지 않은 이전 토큰이 다시 오면 훔친 토큰일 수 있으므로 로그인을 끊습니다.
 *
 * KEYS: 지금 로그인, 이 토큰을 바꿨다는 표시 / ARGV: 예상한 값, 새 값, 로그인 만료(초), 로그인 ID, 유예 시간(초)
 */
const SWAP = `
  local saved = redis.call('GET', KEYS[1])
  if saved == ARGV[1] then
    redis.call('SET', KEYS[1], ARGV[2], 'EX', ARGV[3])
    redis.call('SET', KEYS[2], '1', 'EX', ARGV[5])
  elseif saved and string.sub(saved, 1, #ARGV[4]) == ARGV[4] and redis.call('EXISTS', KEYS[2]) == 0 then
    redis.call('DEL', KEYS[1])
  end
  return saved
`;

/** 토큰에 담긴 사용자와 로그인. `loginId`는 로그인할 때마다 새로 만듭니다. */
export interface Login {
  userId: string;
  loginId: string;
}

/**
 * 로그인 상태. 사용자마다 지금 로그인 하나만 Redis에 둡니다.
 * 다른 기기에서 로그인하면 값이 바뀌어, 이전 기기의 액세스 토큰도 다음 요청에서 바로 거절됩니다.
 */
@Injectable()
export class LoginSessionService {
  private readonly secret: Uint8Array;

  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(ENV) env: Env,
  ) {
    this.secret = new TextEncoder().encode(env.JWT_SECRET);
  }

  /** 새로 로그인합니다. 이전 기기의 로그인은 끊깁니다. */
  async start(userId: string, now: Date): Promise<TokenPair> {
    const login = { userId, loginId: randomUUID() };
    const tokens = await this.sign(login, now);
    await available(this.redis.set(keyOf(userId), valueOf(login, tokens.refreshToken), { EX: REFRESH.seconds }));
    return tokens;
  }

  /** 리프레시 토큰에 담긴 로그인. 아직 쓸 수 있는 토큰인지는 `refresh`에서 봅니다. */
  async readRefreshToken(refreshToken: string, now: Date): Promise<Login> {
    const login = await this.read(refreshToken, REFRESH.audience, now);
    if (!login) throw new AppError('AUTH_INVALID_REFRESH_TOKEN');
    return login;
  }

  /** 두 토큰을 모두 새로 주고, 이전 리프레시 토큰은 바로 못 쓰게 합니다. 만료는 다시 90일이 됩니다. */
  async refresh(login: Login, refreshToken: string, now: Date): Promise<TokenPair> {
    const tokens = await this.sign(login, now);
    const expected = valueOf(login, refreshToken);
    const saved = await available(
      this.redis.eval(SWAP, {
        keys: [keyOf(login.userId), `usedRefreshToken:${hashOf(refreshToken)}`],
        arguments: [
          expected,
          valueOf(login, tokens.refreshToken),
          String(REFRESH.seconds),
          prefixOf(login),
          String(REUSE_GRACE_SECONDS),
        ],
      }),
    );
    if (saved === expected) return tokens;
    // 로그인은 같은데 토큰만 다르면 이미 바꾼 토큰이고, 로그인이 다르면 다른 기기에서 로그인한 것입니다.
    const isElsewhere = typeof saved === 'string' && !belongsTo(saved, login);
    throw new AppError(isElsewhere ? 'AUTH_LOGGED_IN_ELSEWHERE' : 'AUTH_INVALID_REFRESH_TOKEN');
  }

  /** 액세스 토큰이 지금 로그인의 것이면 사용자 ID를 돌려줍니다. */
  async authenticate(accessToken: string, now: Date): Promise<string> {
    const login = await this.read(accessToken, ACCESS.audience, now);
    if (!login) throw new AppError('UNAUTHORIZED');
    const saved = await available(this.redis.get(keyOf(login.userId)));
    if (!saved) throw new AppError('UNAUTHORIZED');
    if (!belongsTo(saved, login)) throw new AppError('AUTH_LOGGED_IN_ELSEWHERE');
    return login.userId;
  }

  private async sign(login: Login, now: Date): Promise<TokenPair> {
    const issuedAt = Math.floor(now.getTime() / 1000);
    const sign = ({ audience, seconds }: typeof ACCESS) =>
      new SignJWT({ sid: login.loginId })
        .setProtectedHeader({ alg: 'HS256' })
        .setIssuer(ISSUER)
        .setAudience(audience)
        .setSubject(login.userId)
        // 같은 초에 다시 만들어도 다른 토큰이 되게 합니다. 같으면 이전 토큰을 못 쓰게 할 수 없습니다.
        .setJti(randomUUID())
        .setIssuedAt(issuedAt)
        .setExpirationTime(issuedAt + seconds)
        .sign(this.secret);
    const [accessToken, refreshToken] = await Promise.all([sign(ACCESS), sign(REFRESH)]);
    return { accessToken, refreshToken };
  }

  /** 서명, 만료, 발급자, 용도가 맞는 토큰만 읽습니다. 액세스 토큰과 리프레시 토큰은 서로 바꿔 쓸 수 없습니다. */
  private async read(token: string, audience: string, now: Date): Promise<Login | null> {
    try {
      const { payload } = await jwtVerify<{ sid: string }>(token, this.secret, {
        algorithms: ['HS256'],
        issuer: ISSUER,
        audience,
        currentDate: now,
        requiredClaims: ['sub', 'sid', 'exp'],
      });
      return { userId: String(payload.sub), loginId: payload.sid };
    } catch (error) {
      if (error instanceof errors.JOSEError) return null;
      throw error;
    }
  }
}

const keyOf = (userId: string) => `refreshToken:${userId}`;
const prefixOf = (login: Login) => `${login.loginId}:`;
/** Redis가 새어 나가도 로그인할 수 없게 토큰은 해시만 둡니다. */
const hashOf = (refreshToken: string) => createHash('sha256').update(refreshToken).digest('hex');
const valueOf = (login: Login, refreshToken: string) => `${prefixOf(login)}${hashOf(refreshToken)}`;

const belongsTo = (saved: string, login: Login) => saved.startsWith(prefixOf(login));

/** 로그인 상태는 추측하면 안 되므로, Redis가 답하지 않으면 통과시키지 않고 503을 줍니다. */
async function available<T>(reply: Promise<T>): Promise<T> {
  try {
    return await reply;
  } catch (cause) {
    throw new AppError('SERVICE_UNAVAILABLE', null, { cause });
  }
}
