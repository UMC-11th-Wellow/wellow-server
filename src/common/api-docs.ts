import { applyDecorators } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ApiExtension, DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { OpenAPIObject } from '@nestjs/swagger';
import { z } from 'zod';
import { ERRORS } from './error-codes.js';
import type { ErrorCode, ErrorSpec } from './error-codes.js';
import { ErrorResponseSchema } from './errors.js';

type Operation = NonNullable<OpenAPIObject['paths'][string]['get']>;
type Responses = Operation['responses'];
/** 오류 코드와 그 오류가 나는 때 */
type Errors = Partial<Record<ErrorCode, string>>;

const ERROR = 'x-error-';
const DURING_MAINTENANCE = 'x-during-maintenance';
const WITHOUT_DB = 'x-without-db';

const DESCRIPTION = `
성공과 실패 모두 본문이 \`{ isSuccess, code, message, result }\`입니다. 앱은 \`code\`로 구분합니다.

- 제목 끝의 번호(\`F9-S\`)는 그 API를 쓰는 Figma V2 화면입니다.
- API를 펼치고 **Execute**를 누르면 이 서버로 실제 요청을 보냅니다.
- 응답 헤더의 \`X-Request-Id\`로 서버 로그를 찾을 수 있습니다. 문의할 때 함께 알려 주세요.
`;

const TAGS = { System: '앱 상태, 약관 문서, 서버 확인' };

/**
 * 이 API에서만 나는 오류를 언제 나는지와 함께 적습니다: `@ApiErrors({ NOT_FOUND: '없는 루틴' })`
 * 상태 코드와 응답 예시는 `error-codes.ts`에서 가져옵니다. 여러 API에 공통인 오류는 `commonErrors`가 넣습니다.
 */
export const ApiErrors = (errors: Errors) =>
  applyDecorators(...Object.entries(errors).map(([code, when]) => ApiExtension(`${ERROR}${code}`, when)));

/** 점검 중에도 답하는 API라고 문서에 표시합니다. `@AllowDuringMaintenance()`에 들어 있습니다. */
export const ApiDuringMaintenance = () => ApiExtension(DURING_MAINTENANCE, true);

/** DB도 Redis도 쓰지 않는 API라고 문서에 표시합니다. 연결 오류(503)가 나지 않습니다. */
export const ApiWithoutDb = () => ApiExtension(WITHOUT_DB, true);

/** `/docs`에 API 문서를, `/docs-json`에 그 원본을 엽니다. */
export function setupApiDocs(app: NestExpressApplication): void {
  const builder = new DocumentBuilder().setTitle('Wellow API').setVersion('1').setDescription(DESCRIPTION);
  for (const [name, description] of Object.entries(TAGS)) builder.addTag(name, description);
  const config = builder.build();
  SwaggerModule.setup('docs', app, () => completeDocs(SwaggerModule.createDocument(app, config)), {
    customSiteTitle: 'Wellow API',
    swaggerOptions: {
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
  for (const code of Object.keys(ERRORS) as ErrorCode[]) {
    const when = marks[`${ERROR}${code}`];
    if (typeof when === 'string') errors[code] = when;
  }
  for (const key of Object.keys(marks)) {
    if (key.startsWith(ERROR) || key === DURING_MAINTENANCE || key === WITHOUT_DB) delete marks[key];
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
