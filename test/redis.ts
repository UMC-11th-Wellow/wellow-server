import type { Redis } from '../src/redis/redis.module.js';

/** 메모리에서 도는 가짜 Redis. 서버가 쓰는 명령만 흉내 냅니다. `overrideProvider(REDIS).useValue(...)`로 넣습니다. */
export function createTestRedis(): Redis {
  const values = new Map<string, string>();
  const incr = (key: string) => {
    const next = Number(values.get(key) ?? 0) + 1;
    values.set(key, String(next));
    return next;
  };
  const multi = () => {
    const replies: unknown[] = [];
    const chain = {
      incr: (key: string) => (replies.push(incr(key)), chain),
      expire: () => (replies.push(1), chain),
      execTyped: () => Promise.resolve(replies),
    };
    return chain;
  };
  return {
    multi,
    get: (key: string) => Promise.resolve(values.get(key) ?? null),
    set: (key: string, value: string) => Promise.resolve(void values.set(key, value)),
    destroy: () => values.clear(),
  } as unknown as Redis;
}
