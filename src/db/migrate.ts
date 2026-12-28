import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { dbCredentials, loadEnv } from '../config/env.js';

// 배포할 때 서버보다 먼저 실행합니다(deploy/). 실행 이미지에는 drizzle-kit이 없어서 따로 둡니다.
// 큰 테이블을 바꿀 때는 오래 걸릴 수 있어 쿼리 시간은 제한하지 않습니다. 연결과 잠금을 끝없이 기다리지는 않습니다.
const db = drizzle({
  connection: { ...dbCredentials(loadEnv()), connectionTimeoutMillis: 10_000, lock_timeout: 30_000 },
});
await migrate(db, { migrationsFolder: 'drizzle' });
await db.$client.end();
