import { PGlite } from '@electric-sql/pglite';
import { vector } from '@electric-sql/pglite-pgvector';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import type { Db } from '../src/db/db.module.js';
import * as schema from '../src/db/schema/index.js';

/**
 * 메모리에서 도는 PostgreSQL에 마이그레이션을 적용해 줍니다. Docker 없이 실제 SQL과 제약을 확인할 수 있습니다.
 * Nest 테스트에서는 `overrideProvider(DB).useValue(db)`로 넣습니다. 다 쓰면 `db.$client.end()`로 닫습니다.
 */
export async function createTestDb(): Promise<Db> {
  const client = await PGlite.create({ extensions: { vector } });
  const db = drizzle({
    client: Object.assign(client, { end: () => client.close() }),
    schema,
    casing: 'snake_case',
  });
  await migrate(db, { migrationsFolder: 'drizzle' });
  return db as unknown as Db;
}
