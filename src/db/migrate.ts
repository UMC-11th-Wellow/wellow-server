import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { dbCredentials, loadEnv } from '../config/env.js';

// 배포할 때 서버보다 먼저 실행합니다(deploy/). 실행 이미지에는 drizzle-kit이 없어서 따로 둡니다.
// 큰 테이블을 바꿀 때는 오래 걸릴 수 있어 서버와 달리 쿼리 시간을 제한하지 않습니다.
const db = drizzle({ connection: dbCredentials(loadEnv()) });
await migrate(db, { migrationsFolder: 'drizzle' });
await db.$client.end();
