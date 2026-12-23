import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    include: ['src/**/*.spec.ts', 'test/**/*.e2e-spec.ts'],
    // 설치 직후 첫 실행은 느려서 기본 5초로는 부족합니다.
    testTimeout: 20_000,
    hookTimeout: 30_000,
    env: { DATABASE_URL: 'postgres://wellow:change-me@localhost:15432/wellow' },
  },
});
