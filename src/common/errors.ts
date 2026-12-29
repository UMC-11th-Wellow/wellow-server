import { randomUUID } from 'node:crypto';
import { Catch, HttpException, Logger } from '@nestjs/common';
import type { ArgumentsHost, ExceptionFilter } from '@nestjs/common';
import { captureException } from '@sentry/node';
import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { CODE_BY_STATUS, ERRORS } from './error-codes.js';
import type { ErrorCode } from './error-codes.js';

/** 모든 오류 응답의 모양. API 문서(`/docs`)에도 이대로 나옵니다. */
export const ErrorResponseSchema = z.object({
  isSuccess: z.literal(false),
  code: z.enum(Object.keys(ERRORS) as ErrorCode[]),
  message: z.string(),
  result: z.unknown(),
});

/** 앱에 알려야 하는 실패. 상태와 문구는 `error-codes.ts`에서 가져옵니다. */
export class AppError extends HttpException {
  constructor(
    readonly code: ErrorCode,
    readonly result: unknown = null,
  ) {
    super(ERRORS[code].message, ERRORS[code].status);
  }
}

/** 요청마다 번호를 붙입니다. 응답 헤더와 로그에 같은 번호가 남아 문의가 오면 찾을 수 있습니다. */
export function assignRequestId(_request: Request, response: Response, next: NextFunction): void {
  const requestId = randomUUID();
  response.locals.requestId = requestId;
  response.setHeader('X-Request-Id', requestId);
  next();
}

/** 모든 오류를 `{ isSuccess: false, code, message, result }` 하나의 형식으로 바꿉니다. */
@Catch()
export class ErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger('Error');

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();
    const requestId = String(response.locals.requestId);
    const status = exception instanceof HttpException ? exception.getStatus() : 500;
    const code = exception instanceof AppError ? exception.code : codeOf(status);
    const result = exception instanceof AppError ? exception.result : null;

    // 주소의 ? 뒤에는 개인정보가 있을 수 있어 남기지 않습니다.
    const [path] = request.originalUrl.split('?');
    const line = `${requestId} ${request.method} ${path} ${status} ${code}`;
    if (status >= 500) this.logger.error(`${line}\n${describeError(exception)}`);
    else this.logger.warn(line);
    // 503처럼 코드에서 일부러 던진 오류는 이미 아는 상황이라 Sentry에 보내지 않습니다.
    if (!(exception instanceof HttpException)) captureException(exception, { tags: { requestId } });

    // 이미 보내던 응답에는 오류를 덧붙일 수 없어, 앱이 완성된 응답으로 착각하지 않게 끊습니다.
    if (response.headersSent) {
      response.destroy();
      return;
    }
    response.status(status).json({ isSuccess: false, code, message: ERRORS[code].message, result });
  }
}

function codeOf(status: number): ErrorCode {
  return CODE_BY_STATUS[status] ?? (status >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_FAILED');
}

/** 오류 메시지에는 SQL 값이나 토큰이 섞일 수 있어 이름, DB 오류 코드, 코드 위치만 남깁니다. */
export function describeError(exception: unknown): string {
  return [errorSummary(exception), ...codeLocations(exception)].join('\n');
}

/**
 * 메시지 안에도 `at …`처럼 보이는 줄이 있을 수 있어 메시지를 먼저 뺍니다.
 * 스택이 `이름: 메시지` 바로 다음에 코드 위치가 오는 모양이 아니면 메시지가 바뀐 것일 수 있어 위치를 남기지 않습니다.
 */
export function codeLocations(exception: unknown): string[] {
  if (!(exception instanceof Error) || !exception.stack) return [];
  const { message, stack } = exception;
  const name = /^[\w$.]+(?: \[\w+\])?/.exec(stack)?.[0] ?? '';
  const header = message ? `${name}: ${message}` : name;
  if (!name || !stack.startsWith(`${header}\n    at `)) return [];
  return stack
    .slice(header.length)
    .split('\n')
    .filter((line) => /^\s+at /.test(line));
}

/**
 * 오류의 이름, 클래스 이름, DB 오류 코드, 외부 API의 응답 상태.
 * 예: `Error(DrizzleQueryError) 23505`, `ApiError status=429`
 */
export function errorSummary(exception: unknown): string {
  if (!(exception instanceof Error)) return typeof exception;
  // DB 오류는 여러 겹으로 감싸여 오므로 가장 안쪽 원인의 코드를 찾습니다.
  let cause: Error = exception;
  let status = statusOf(cause);
  // 원인이 서로를 가리켜도 끝나도록 깊이를 제한합니다.
  for (let depth = 0; depth < 10 && cause.cause instanceof Error; depth++) {
    cause = cause.cause;
    status = statusOf(cause) ?? status;
  }
  const { code } = cause as { code?: unknown };
  // AI SDK에는 이름이 모두 `Error`인 오류가 있어, 이름과 다르면 클래스 이름도 남깁니다.
  const className: unknown = exception.constructor?.name;
  const name =
    typeof className === 'string' && className && className !== exception.name
      ? `${exception.name}(${className})`
      : exception.name;
  return [name, typeof code === 'string' && code, status !== undefined && `status=${status}`].filter(Boolean).join(' ');
}

/** 문자열에는 다른 내용이 섞일 수 있어 숫자만 받습니다. */
function statusOf(error: Error): number | undefined {
  const { status } = error as { status?: unknown };
  return typeof status === 'number' ? status : undefined;
}
