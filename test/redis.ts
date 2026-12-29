import type { Redis } from '../src/redis/redis.module.js';

/** 메모리에서 도는 가짜 Redis. 서버가 쓰는 명령만 흉내 냅니다. `overrideProvider(REDIS).useValue(...)`로 넣습니다. */
export function createTestRedis(): Redis {
  const entries = new Map<string, { value: string; expiresAt: number }>();
  const get = (key: string) => {
    const entry = entries.get(key);
    return entry && entry.expiresAt > Date.now() ? entry.value : null;
  };
  const set = (key: string, value: string, { EX = Infinity }: { EX?: number } = {}) => {
    entries.set(key, { value, expiresAt: Date.now() + EX * 1000 });
  };
  const incr = (key: string) => {
    const next = Number(get(key) ?? 0) + 1;
    set(key, String(next));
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
  /** 서버가 쓰는 스크립트는 리프레시 토큰 교체 하나뿐입니다. 스크립트를 고치면 여기도 똑같이 고칩니다. */
  const evaluate = (_script: string, options: Record<'keys' | 'arguments', string[]>) => {
    const [key, usedKey] = options.keys;
    const [expected, next, seconds, prefix, grace] = options.arguments;
    const saved = get(key);
    if (saved === expected) {
      set(key, next, { EX: Number(seconds) });
      set(usedKey, '1', { EX: Number(grace) });
    } else if (saved?.startsWith(prefix) && !get(usedKey)) entries.delete(key);
    return Promise.resolve(saved);
  };
  return {
    eval: evaluate,
    multi,
    del: (key: string) => Promise.resolve(Number(entries.delete(key))),
    get: (key: string) => Promise.resolve(get(key)),
    set: (...args: Parameters<typeof set>) => Promise.resolve(set(...args)),
    destroy: () => entries.clear(),
  } as unknown as Redis;
}
