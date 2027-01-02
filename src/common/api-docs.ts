import { applyDecorators } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ApiBody, ApiExtension, DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { ApiBodyOptions, OpenAPIObject } from '@nestjs/swagger';
import { z } from 'zod';
import type { ErrorSpec } from './common.errors.js';
import { ERRORS } from './error-codes.js';
import type { ErrorCode } from './error-codes.js';
import { ErrorResponseSchema } from './errors.js';

type Operation = NonNullable<OpenAPIObject['paths'][string]['get']>;
type Responses = Operation['responses'];
/** 오류 코드와 그 오류가 나는 때 */
type Errors = Partial<Record<ErrorCode, string>>;

const ERROR = 'x-error-';
const DURING_MAINTENANCE = 'x-during-maintenance';
const PUBLIC = 'x-public';
const WITHOUT_CONSENT = 'x-without-consent';
const WITHOUT_DB = 'x-without-db';
const MARKS = [DURING_MAINTENANCE, PUBLIC, WITHOUT_CONSENT, WITHOUT_DB];

const DESCRIPTION = `
성공과 실패 모두 본문이 \`{ isSuccess, code, message, result }\`입니다. 앱은 \`code\`로 구분합니다.

- 제목 끝의 번호(\`F9-S\`)는 그 API를 쓰는 Figma V2 화면입니다.
- API를 펼치고 **Execute**를 누르면 이 서버로 실제 요청을 보냅니다.
- 자물쇠가 있는 API는 로그인이 필요합니다. 아래 순서로 로그인하면 자물쇠가 저절로 잠기고 새로고침해도 남습니다. 토큰 재발급도 예시 그대로 보내면 됩니다.
- 응답 헤더의 \`X-Request-Id\`로 서버 로그를 찾을 수 있습니다. 문의할 때 함께 알려 주세요.

**앱 없이 로그인하기**

1. [카카오디벨로퍼스 REST API 도구](https://developers.kakao.com/tool/rest-api)에서 **앱 변경**으로 웰로우를 고르고 **토큰 발급**을 누릅니다. 웰로우 앱의 멤버만 고를 수 있습니다.
2. 받은 액세스 토큰을 \`POST /v1/auth/social\`의 \`kakao\` 예시에 넣고 보냅니다.
3. 동의 화면을 건너뛴 상태라 대부분의 API가 \`403 CONSENT_REQUIRED\`를 줍니다. \`PUT /v1/me/consents\`의 \`필수 동의\` 예시를 먼저 보냅니다.
4. 한 계정은 한 기기에서만 로그인됩니다. 같은 계정으로 앱을 쓰고 있었다면 앱은 로그아웃됩니다.
`;

const TAGS = {
  Auth: '로그인과 토큰 재발급',
  Me: '내 정보와 동의',
  Routines: '추천 루틴과 내 루틴',
  System: '앱 상태, 약관 문서, 서버 확인',
};

/**
 * 이 API에서만 나는 오류를 언제 나는지와 함께 적습니다: `@ApiErrors({ NOT_FOUND: '없는 루틴' })`
 * 상태 코드와 응답 예시는 `error-codes.ts`에서 가져옵니다. 여러 API에 공통인 오류는 `commonErrors`가 넣습니다.
 */
export const ApiErrors = (errors: Errors) =>
  applyDecorators(...Object.entries(errors).map(([code, when]) => ApiExtension(`${ERROR}${code}`, when)));

/**
 * 골라서 보낼 수 있는 요청 예시. 값의 예시만으로 모자란 API에 씁니다: `@ApiRequestExamples<CreateRoutine>({ 물: { name: '물 마시기' } })`
 */
export const ApiRequestExamples = <T>(examples: Record<string, T>) =>
  ApiBody({
    examples: Object.fromEntries(Object.entries(examples).map(([name, value]) => [name, { value }])),
    // 타입은 스키마도 적으라고 하지만, 적지 않으면 @Body()의 zod 스키마가 그대로 쓰입니다.
  } as unknown as ApiBodyOptions);

/** 점검 중에도 답하는 API라고 문서에 표시합니다. `@AllowDuringMaintenance()`에 들어 있습니다. */
export const ApiDuringMaintenance = () => ApiExtension(DURING_MAINTENANCE, true);

/** 로그인 없이 쓰는 API라고 문서에 표시합니다. `@Public()`에 들어 있습니다. 표시가 없으면 자물쇠와 로그인 오류가 붙습니다. */
export const ApiPublic = () => ApiExtension(PUBLIC, true);

/** 필수 동의 전에도 쓰는 API라고 문서에 표시합니다. `@AllowWithoutConsent()`에 들어 있습니다. */
export const ApiWithoutConsent = () => ApiExtension(WITHOUT_CONSENT, true);

/** DB도 Redis도 쓰지 않는 API라고 문서에 표시합니다. 연결 오류(503)가 나지 않습니다. */
export const ApiWithoutDb = () => ApiExtension(WITHOUT_DB, true);

/** `/docs`에 API 문서를, `/docs-json`에 그 원본을 엽니다. */
export function setupApiDocs(app: NestExpressApplication): void {
  const builder = new DocumentBuilder()
    .setTitle('Wellow API')
    .setVersion('1')
    .setDescription(DESCRIPTION)
    .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT', description: '로그인 응답의 `accessToken`' });
  for (const [name, description] of Object.entries(TAGS)) builder.addTag(name, description);
  const config = builder.build();
  SwaggerModule.setup('docs', app, () => completeDocs(SwaggerModule.createDocument(app, config)), {
    customSiteTitle: 'Wellow API',
    swaggerOptions: {
      persistAuthorization: true,
      requestInterceptor: fillRefreshToken,
      responseInterceptor: keepTokens,
      tryItOutEnabled: true,
      displayRequestDuration: true,
      defaultModelsExpandDepth: -1,
      // Schema 탭에서 필드 설명이 바로 보이게 모두 펼칩니다.
      defaultModelExpandDepth: 10,
      // 기본값은 문서 주소를 swagger.io로 보내 검사합니다.
      validatorUrl: null,
    },
  });
}

/**
 * 로그인하거나 재발급받으면 새 액세스 토큰을 바로 쓰고, 리프레시 토큰은 재발급할 때 쓰게 브라우저에 둡니다.
 * 이 함수와 아래 함수는 코드만 브라우저로 보내므로 밖의 값을 쓸 수 없습니다.
 */
function keepTokens(response: { ok: boolean; url: string; text?: string }) {
  if (response.ok && /\/v1\/auth\/(social|refresh)$/.test(response.url) && response.text) {
    const { ui, localStorage } = globalThis as unknown as {
      ui: { authActions: { authorizeWithPersistOption: (value: object) => void } };
      localStorage: { setItem: (key: string, value: string) => void };
    };
    const { result } = JSON.parse(response.text) as { result: { accessToken: string; refreshToken: string } };
    ui.authActions.authorizeWithPersistOption({
      bearer: { name: 'bearer', schema: { type: 'http', scheme: 'bearer' }, value: result.accessToken },
    });
    localStorage.setItem('refreshToken', result.refreshToken);
  }
  return response;
}

/** 재발급 예시(`RefreshSchema`)를 그대로 보내면 마지막으로 받은 리프레시 토큰을 넣습니다. 직접 고친 요청은 바꾸지 않습니다. */
export function fillRefreshToken(request: { url: string; body?: unknown }) {
  const { localStorage } = globalThis as unknown as { localStorage: { getItem: (key: string) => string | null } };
  const refreshToken = localStorage.getItem('refreshToken');
  if (
    refreshToken &&
    request.url.endsWith('/v1/auth/refresh') &&
    String(request.body).includes('"로그인 응답의 refreshToken"')
  ) {
    request.body = JSON.stringify({ refreshToken });
  }
  return request;
}

/** 가드와 필터가 만드는 오류는 컨트롤러에 적지 않아도 되도록 문서를 만든 뒤에 채웁니다. */
function completeDocs(document: OpenAPIObject): OpenAPIObject {
  document.components = {
    ...document.components,
    schemas: {
      ...document.components?.schemas,
      ErrorResponse: z.toJSONSchema(ErrorResponseSchema, { target: 'openapi-3.0' }) as object,
    },
  };
  for (const path of Object.values(document.paths)) {
    for (const operation of [path.get, path.post, path.put, path.patch, path.delete]) {
      if (operation) completeOperation(operation);
    }
  }
  return withoutNoise(document);
}

/** zod가 저절로 넣어 설명을 가리는 값을 지웁니다: 날짜와 UUID의 긴 정규식, 범위를 정하지 않은 정수의 최솟값과 최댓값 */
function withoutNoise(document: OpenAPIObject): OpenAPIObject {
  const json = JSON.stringify(document, function (this: { format?: string }, key, value: unknown) {
    if (key === 'pattern' && this.format) return undefined;
    return typeof value === 'number' && Math.abs(value) === Number.MAX_SAFE_INTEGER ? undefined : value;
  });
  return JSON.parse(json) as OpenAPIObject;
}

function completeOperation(operation: Operation): void {
  // 데코레이터가 `x-`로 남긴 표시는 여기서만 쓰고 문서에서는 지웁니다.
  const marks = operation as unknown as Record<string, unknown>;
  const errors: Errors = commonErrors(operation, marks);
  if (!marks[PUBLIC]) operation.security = [{ bearer: [] }];
  for (const code of Object.keys(ERRORS) as ErrorCode[]) {
    const when = marks[`${ERROR}${code}`];
    if (typeof when === 'string') errors[code] = when;
  }
  for (const key of Object.keys(marks)) {
    if (key.startsWith(ERROR) || MARKS.includes(key)) delete marks[key];
  }
  for (const response of Object.values(operation.responses)) {
    if (response && 'description' in response) response.description ||= '성공';
  }
  Object.assign(operation.responses, errorResponses(errors));
}

function commonErrors(operation: Operation, marks: Record<string, unknown>): Errors {
  const { requestBody, parameters = [] } = operation;
  return {
    ...((requestBody || parameters.length > 0) && {
      VALIDATION_ERROR: '요청 형식이 다름. `result`에 틀린 위치가 들어갑니다.',
    }),
    ...(requestBody && { PAYLOAD_TOO_LARGE: '본문이 64KB를 넘음' }),
    ...(!marks[PUBLIC] && {
      UNAUTHORIZED: '액세스 토큰이 없거나 만료됨. 앱은 재발급한 뒤 다시 보냅니다.',
      AUTH_LOGGED_IN_ELSEWHERE: '다른 기기에서 로그인함. 앱은 로그인 화면으로 갑니다.',
      ACCOUNT_DELETING: '탈퇴 처리 중인 계정',
      RATE_LIMITED: '한 사용자가 1분에 300번을 넘음',
    }),
    ...(!marks[PUBLIC] &&
      !marks[WITHOUT_CONSENT] && {
        CONSENT_REQUIRED: '필수 동의를 마치지 않음. `result`에 받아야 할 동의가 들어갑니다.',
      }),
    INTERNAL_ERROR: '예상 못 한 서버 오류',
    ...(!marks[WITHOUT_DB] && { SERVICE_UNAVAILABLE: 'DB나 Redis에 연결할 수 없음' }),
    ...(!marks[DURING_MAINTENANCE] && { MAINTENANCE: '점검 중' }),
  };
}

/** 같은 상태 코드의 오류를 한 응답으로 묶고, 코드마다 본문 예시를 붙입니다. */
function errorResponses(errors: Errors): Responses {
  const responses: Responses = {};
  const codes = (Object.keys(ERRORS) as ErrorCode[]).filter((code) => errors[code]);
  for (const status of new Set(codes.map((code) => ERRORS[code].status))) {
    const same = codes.filter((code) => ERRORS[code].status === status);
    responses[status] = {
      description: same.map((code) => `- \`${code}\`: ${errors[code]}`).join('\n'),
      ...(status === 429 && {
        headers: {
          'Retry-After': { description: '다시 해도 되는 때까지 남은 초', schema: { type: 'integer', example: 30 } },
        },
      }),
      content: {
        'application/json': {
          schema: { $ref: '#/components/schemas/ErrorResponse' },
          examples: Object.fromEntries(same.map((code) => [code, { value: bodyOf(code) }])),
        },
      },
    };
  }
  return responses;
}

function bodyOf(code: ErrorCode): z.infer<typeof ErrorResponseSchema> {
  const { message, resultExample = null }: ErrorSpec = ERRORS[code];
  return { isSuccess: false, code, message, result: resultExample };
}
