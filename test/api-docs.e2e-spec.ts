import type { NestExpressApplication } from '@nestjs/platform-express';
import type { OpenAPIObject } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { RefreshSchema, SocialLoginSchema } from '../src/auth/auth.schema.js';
import { AppModule } from '../src/app.module.js';
import { fillRefreshToken } from '../src/common/api-docs.js';
import { setupApp } from '../src/app.setup.js';
import { DB } from '../src/db/db.module.js';
import { REDIS } from '../src/redis/redis.module.js';
import { createTestRedis } from './redis.js';

type Operation = NonNullable<OpenAPIObject['paths'][string]['get']>;
/** 문서 JSON에서 이 테스트가 보는 부분 */
interface Schema {
  description?: string;
  type?: string;
  format?: string;
  enum?: unknown[];
  example?: unknown;
  properties?: Record<string, Schema>;
  items?: Schema;
  anyOf?: Schema[];
  oneOf?: Schema[];
}
interface Content {
  description?: string;
  content?: Record<string, { schema: Schema; examples?: Record<string, { value: unknown }> }>;
}

let document: OpenAPIObject;
let operations: [name: string, operation: Operation][];

beforeAll(async () => {
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(DB)
    .useValue({ $client: { end: vi.fn() } })
    .overrideProvider(REDIS)
    .useValue(createTestRedis())
    .compile();
  const app = module.createNestApplication<NestExpressApplication>();
  setupApp(app, { devTools: true });
  await app.init();
  document = (await request(app.getHttpServer()).get('/docs-json').expect(200)).body as OpenAPIObject;
  operations = Object.entries(document.paths).flatMap(([path, item]) =>
    Object.entries(item).map(([method, operation]): [string, Operation] => [`${method} ${path}`, operation]),
  );
  await app.close();
});

const responseOf = (name: string, status: number) =>
  operations.find(([key]) => key === name)?.[1].responses[status] as Content | undefined;
const codesOf = (name: string, status: number) =>
  Object.keys(responseOf(name, status)?.content?.['application/json'].examples ?? {});

/** 예시가 없어 문서에 "string"이나 0으로만 나오는 필드의 위치. 정해진 값과 날짜처럼 형식이 있는 값은 저절로 채워집니다. */
function withoutExample(schema: Schema, path: string): string[] {
  if (schema.example !== undefined || schema.enum || schema.format) return [];
  const children = [
    ...Object.entries(schema.properties ?? {}).map(([key, child]): [Schema, string] => [child, `${path}.${key}`]),
    ...[schema.items, ...(schema.anyOf ?? []), ...(schema.oneOf ?? [])]
      .filter((child) => child !== undefined)
      .map((child): [Schema, string] => [child, path]),
  ];
  if (children.length > 0) return children.flatMap(([child, childPath]) => withoutExample(child, childPath));
  return ['string', 'number', 'integer'].includes(schema.type ?? '') ? [path] : [];
}

/** 설명이 없는 필드의 위치 */
function withoutDescription(schema: Schema | undefined, path: string): string[] {
  if (!schema) return [];
  const fields = Object.entries(schema.properties ?? {});
  return [
    ...fields.filter(([, field]) => !field.description).map(([key]) => `${path}.${key}`),
    ...fields.flatMap(([key, field]) => withoutDescription(field, `${path}.${key}`)),
    ...[schema.items, ...(schema.anyOf ?? []), ...(schema.oneOf ?? [])].flatMap((item) =>
      withoutDescription(item, path),
    ),
  ];
}

describe('API 문서', () => {
  it('재발급 예시를 그대로 보낼 때만 저장해 둔 토큰을 넣고, 직접 고친 요청은 그대로 보낸다', () => {
    vi.stubGlobal('localStorage', { getItem: () => 'saved' });
    const send = (body: string) => fillRefreshToken({ url: 'http://localhost:3000/v1/auth/refresh', body }).body;
    const { example } = RefreshSchema.shape.refreshToken.meta() ?? {};
    expect(send(JSON.stringify({ refreshToken: example }, null, 2))).toBe('{"refreshToken":"saved"}');
    for (const body of ['{"refreshToken":"wrong"}', '{"refreshToken":"a.b.c"}', '{}', '{bad']) {
      expect(send(body)).toBe(body);
    }
    vi.unstubAllGlobals();
  });

  it('모든 API에 요약, 설명이 있는 태그, 성공 응답이 있다', () => {
    const tags = (document.tags ?? []).filter(({ description }) => description).map(({ name }) => name);
    for (const [name, { summary, tags: used = [], responses }] of operations) {
      expect(summary, name).toBeTruthy();
      expect(tags, name).toEqual(expect.arrayContaining(used));
      expect(used, name).toHaveLength(1);
      const success = Object.entries(responses).find(([status]) => status.startsWith('2'))?.[1] as Content;
      expect(success?.content, name).toBeDefined();
    }
  });

  it('성공 응답에 API마다 정한 코드와 문구가 나온다', () => {
    const successOf = (name: string) => responseOf(name, 200)?.content?.['application/json'].schema.properties;
    expect(successOf('post /v1/auth/social')).toMatchObject({
      code: { enum: ['AUTH_LOGIN_SUCCESS'] },
      message: { example: '로그인했어요.' },
    });
    expect(successOf('get /v1/app/status')).toMatchObject({ code: { enum: ['OK'] } });
    expect(successOf('get /v1/routines/catalog')).toMatchObject({ code: { enum: ['OK'] } });
    const routine = responseOf('post /v1/routines', 201)?.content?.['application/json'].schema.properties;
    expect(routine).toMatchObject({
      code: { enum: ['ROUTINE_CREATE_SUCCESS'] },
      message: { example: '루틴을 만들었어요.' },
    });
  });

  it('요청과 응답의 모든 값에 예시가 있어 그대로 보내 볼 수 있다', () => {
    const missing = operations.flatMap(([name, { parameters = [], requestBody, responses }]) => {
      const bodies = [requestBody, ...Object.values(responses)] as (Content | undefined)[];
      return [
        ...parameters.flatMap((item) =>
          'name' in item ? withoutExample({ ...(item.schema as Schema) }, `${name} ?${item.name}`) : [],
        ),
        ...bodies.flatMap((body) =>
          Object.values(body?.content ?? {})
            .filter(({ examples }) => !examples)
            .flatMap(({ schema }) => withoutExample(schema, name)),
        ),
      ];
    });
    expect(missing).toEqual([]);
  });

  it('요청과 응답의 모든 필드에 설명이 있다', () => {
    const missing = operations.flatMap(([name, { parameters = [], requestBody, responses }]) => {
      const success = Object.entries(responses).find(([status]) => status.startsWith('2'))?.[1] as Content;
      return [
        ...parameters.flatMap((item) => ('name' in item && !item.description ? [`${name} ?${item.name}`] : [])),
        ...withoutDescription((requestBody as Content | undefined)?.content?.['application/json'].schema, name),
        // 바깥의 isSuccess, code, message는 모든 API가 같아 문서 맨 위에 한 번만 적습니다.
        ...withoutDescription(success.content?.['application/json'].schema.properties?.result, `${name} result`),
      ];
    });
    expect(missing).toEqual([]);
  });

  it('zod가 저절로 넣는 긴 정규식과 정수 범위는 나오지 않는다', () => {
    const json = JSON.stringify(document);
    expect(json).toContain('"format":"date-time"');
    expect(json).not.toMatch(/"format":"[^"]+","pattern"|9007199254740991/);
  });

  it('오류마다 언제 나는지와 실제 응답 본문이 나온다', () => {
    const limited = responseOf('get /v1/app/status', 429);
    expect(limited?.description).toBe('- `RATE_LIMITED`: 같은 IP에서 1분에 60번을 넘음');
    expect(limited?.content?.['application/json'].examples).toEqual({
      RATE_LIMITED: {
        value: { isSuccess: false, code: 'RATE_LIMITED', message: '잠시 뒤에 다시 시도해 주세요.', result: null },
      },
    });
    expect(codesOf('get /v1/app/status', 400)).toEqual(['VALIDATION_ERROR']);
  });

  it('IP마다 정한 횟수까지만 받는다', () => {
    const limits = {
      'post /v1/auth/social': 10,
      'post /v1/auth/refresh': 60,
      'get /v1/app/status': 60,
      'get /v1/legal/documents': 60,
    };
    for (const [name, limit] of Object.entries(limits)) {
      expect(responseOf(name, 429)?.description, name).toContain(`같은 IP에서 1분에 ${limit}번`);
    }
  });

  it('로그인 요청은 제공자마다 형식이 맞는 예시가 있다', () => {
    const { requestBody } = operations.find(([name]) => name === 'post /v1/auth/social')?.[1] ?? {};
    const { schema, examples } = (requestBody as Content).content?.['application/json'] ?? {};
    expect(schema?.oneOf ?? schema?.anyOf).toHaveLength(3);
    expect(Object.keys(examples ?? {}).sort()).toEqual(['apple', 'google', 'kakao']);
    for (const { value } of Object.values(examples ?? {})) {
      expect(SocialLoginSchema.safeParse(value).success).toBe(true);
    }
  });

  it('로그인 없이 쓰는 API에만 자물쇠가 없다', () => {
    const open = operations.filter(([, { security }]) => !security).map(([name]) => name);
    expect(open.sort()).toEqual([
      'get /v1/app/status',
      'get /v1/health',
      'get /v1/legal/documents',
      'post /v1/auth/refresh',
      'post /v1/auth/social',
    ]);
    // 동의 API는 동의하기 전에 쓰므로 CONSENT_REQUIRED가 없습니다.
    expect(codesOf('get /v1/me/consents', 403)).toEqual(['ACCOUNT_DELETING']);
    expect(codesOf('get /v1/me/consents', 401)).toEqual(['UNAUTHORIZED', 'AUTH_LOGGED_IN_ELSEWHERE']);
  });

  it('내 정보 조회는 로그인해야 하고 필수 동의 전에 쓸 수 있다', () => {
    expect(codesOf('get /v1/me', 401)).toEqual(['UNAUTHORIZED', 'AUTH_LOGGED_IN_ELSEWHERE']);
    expect(codesOf('get /v1/me', 403)).toEqual(['ACCOUNT_DELETING']);
    const success = responseOf('get /v1/me', 200)?.content?.['application/json'].schema.properties;
    expect(success?.code).toMatchObject({ enum: ['OK'] });
    expect(success?.result?.properties?.souvenirCount).toMatchObject({ minimum: 0 });
  });

  it('내 정보 수정은 필수 동의와 요청 검증 오류를 보여 주고 조회와 같은 응답을 사용한다', () => {
    const operation = operations.find(([name]) => name === 'patch /v1/me')?.[1];
    expect(operation?.security).toEqual([{ bearer: [] }]);
    expect(codesOf('patch /v1/me', 401)).toContain('UNAUTHORIZED');
    expect(codesOf('patch /v1/me', 403)).toContain('CONSENT_REQUIRED');
    expect(codesOf('patch /v1/me', 400)).toContain('VALIDATION_ERROR');
    const requestBody = operation?.requestBody as Content | undefined;
    const requestSchema = requestBody?.content?.['application/json'].schema;
    expect(requestSchema?.properties?.callMinute).toMatchObject({ minimum: 360, maximum: 1440, multipleOf: 10 });
    const success = (method: string) => responseOf(`${method} /v1/me`, 200)?.content?.['application/json'].schema;
    expect(success('patch')).toEqual(success('get'));
  });

  it('점검 중에도 답하는 API에는 점검 오류가 나오지 않는다', () => {
    expect(codesOf('get /v1/health', 503)).toEqual(['SERVICE_UNAVAILABLE']);
  });

  it('DB도 Redis도 쓰지 않는 API에는 연결 오류가 나오지 않는다', () => {
    expect(codesOf('get /v1/app/status', 503)).toEqual([]);
  });

  it('문서를 만들 때만 쓰는 표시는 내보내지 않는다', () => {
    expect(JSON.stringify(document)).not.toContain('"x-');
  });
});
