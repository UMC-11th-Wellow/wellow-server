import { sql } from 'drizzle-orm';
import type { AnyColumn, SQL } from 'drizzle-orm';
import { check, timestamp, uuid } from 'drizzle-orm/pg-core';

// 여러 테이블이 함께 쓰는 컬럼과 제약입니다.

// 만든 시간순으로 정렬되는 UUID v7이라 기록이 쌓여도 인덱스가 흩어지지 않습니다. PostgreSQL 18부터 있는 함수입니다.
export const id = () =>
  uuid()
    .primaryKey()
    .default(sql`uuidv7()`);
export const timestamptz = () => timestamp({ withTimezone: true });
export const createdAt = () => timestamptz().notNull().defaultNow();
export const updatedAt = () =>
  timestamptz()
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

/** 코드에 적은 값 목록을 SQL로 바꿉니다. 사용자 입력에는 쓰지 않습니다. */
export const quoted = (values: readonly string[]): SQL => sql.raw(values.map((value) => `'${value}'`).join(', '));

/** 정해 둔 값만 저장되게 합니다. 값을 더하거나 뺄 때 마이그레이션이 단순해서 DB enum 대신 씁니다. */
export const oneOf = (name: string, column: AnyColumn, values: readonly string[]) =>
  check(name, sql`${column} in (${quoted(values)})`);
