import { Global, Inject, Logger, Module } from '@nestjs/common';
import type { OnApplicationShutdown } from '@nestjs/common';
import { drizzle } from 'drizzle-orm/node-postgres';
import { describeError } from '../common/errors.js';
import { dbCredentials, loadEnv } from '../config/env.js';
import * as schema from './schema/index.js';

/** 주입할 때 쓰는 이름: `constructor(@Inject(DB) private readonly db: Db)` */
export const DB = Symbol('DB');

export function connect() {
  const db = drizzle({
    connection: {
      ...dbCredentials(loadEnv()),
      connectionTimeoutMillis: 3_000,
      // DB가 응답을 멈춰도 요청이 끝없이 기다리지 않게, 서버(query)와 DB(statement) 양쪽에서 끊습니다.
      query_timeout: 10_000,
      statement_timeout: 10_000,
    },
    schema,
    // 코드의 createdAt을 DB의 created_at으로 바꿔 줍니다.
    casing: 'snake_case',
  });
  // 쉬고 있던 연결이 끊기면(DB 재시작 등) 여기로 옵니다. 받아 주지 않으면 서버 전체가 꺼집니다.
  // 끊긴 연결은 pg가 버리고 다음 쿼리 때 새로 연결합니다.
  db.$client.on('error', (error) => new Logger('DB').warn(`연결이 끊겼습니다. ${describeError(error)}`));
  return db;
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
