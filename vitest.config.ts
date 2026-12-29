import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    include: ['src/**/*.spec.ts', 'test/**/*.e2e-spec.ts'],
    // 설치 직후 첫 실행은 느려서 기본 5초로는 부족합니다.
    testTimeout: 20_000,
    hookTimeout: 30_000,
    env: {
      DB_HOST: 'localhost',
      DB_NAME: 'wellow',
      DB_USER: 'wellow',
      DB_PASSWORD: 'change-me',
      REDIS_HOST: 'localhost',
      REDIS_PASSWORD: 'change-me',
      JWT_SECRET: 'test-secret-test-secret-test-secret',
    },
  },
});
