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
  /** 서버가 쓰는 스크립트는 "값이 같으면 바꾸고 이전 값을 돌려준다" 하나뿐입니다. */
  const evaluate = (
    _script: string,
    { keys: [key], arguments: [expected, next] }: Record<'keys' | 'arguments', string[]>,
  ) => {
    const saved = values.get(key) ?? null;
    if (saved === expected) values.set(key, next);
    return Promise.resolve(saved);
  };
  return {
    eval: evaluate,
    multi,
    del: (key: string) => Promise.resolve(Number(values.delete(key))),
    get: (key: string) => Promise.resolve(values.get(key) ?? null),
    set: (key: string, value: string) => Promise.resolve(void values.set(key, value)),
    destroy: () => values.clear(),
  } as unknown as Redis;
}
