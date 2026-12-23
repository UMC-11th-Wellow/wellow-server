import { Global, Inject, Module } from '@nestjs/common';
import type { OnApplicationShutdown } from '@nestjs/common';
import { drizzle } from 'drizzle-orm/node-postgres';
import { dbCredentials, loadEnv } from '../config/env.js';
import * as schema from './schema.js';

/** 주입할 때 쓰는 이름: `constructor(@Inject(DB) private readonly db: Db)` */
export const DB = Symbol('DB');

function connect() {
  return drizzle({
    connection: { ...dbCredentials(loadEnv()), connectionTimeoutMillis: 3000 },
    schema,
    // 코드의 createdAt을 DB의 created_at으로 바꿔 줍니다.
    casing: 'snake_case',
  });
}

export type Db = ReturnType<typeof connect>;

@Global()
@Module({
  providers: [{ provide: DB, useFactory: connect }],
  exports: [DB],
})
export class DbModule implements OnApplicationShutdown {
  constructor(@Inject(DB) private readonly db: Db) {}

  async onApplicationShutdown(): Promise<void> {
    await this.db.$client.end();
  }
}
