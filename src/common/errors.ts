import { randomUUID } from 'node:crypto';
import { Catch, HttpException, Logger } from '@nestjs/common';
import type { ArgumentsHost, ExceptionFilter } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';

/** 모든 오류 응답의 모양. API 문서(`/docs`)에도 이대로 나옵니다. */
export const ErrorResponseSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.unknown().optional(),
    requestId: z.string(),
  }),
});

/** 앱에 알려야 하는 실패. 앱은 message가 아니라 code로 분기합니다. */
export class AppError extends HttpException {
  constructor(
    status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message, status);
  }
}

/** Nest가 직접 만드는 오류(없는 경로, 깨진 JSON 등)에 붙일 코드와 문구 */
const DEFAULTS: Record<number, [code: string, message: string]> = {
  400: ['VALIDATION_ERROR', '요청 형식이 올바르지 않아요.'],
  401: ['UNAUTHORIZED', '로그인이 필요해요.'],
  403: ['FORBIDDEN', '권한이 없어요.'],
  404: ['NOT_FOUND', '찾을 수 없어요.'],
  409: ['CONFLICT', '지금 상태에서는 할 수 없어요.'],
  413: ['PAYLOAD_TOO_LARGE', '보낸 내용이 너무 커요.'],
  429: ['RATE_LIMITED', '잠시 뒤에 다시 시도해 주세요.'],
  503: ['SERVICE_UNAVAILABLE', '지금은 이용할 수 없어요. 잠시 뒤에 다시 시도해 주세요.'],
};

/** 요청마다 번호를 붙입니다. 응답 헤더, 오류 응답, 로그에 같은 번호가 남아 문의가 오면 찾을 수 있습니다. */
export function assignRequestId(_request: Request, response: Response, next: NextFunction): void {
  const requestId = randomUUID();
  response.locals.requestId = requestId;
  response.setHeader('X-Request-Id', requestId);
  next();
}

/** 모든 오류를 `{ error: { code, message, details?, requestId } }` 하나의 형식으로 바꿉니다. */
@Catch()
export class ErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger('Error');

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();
    const requestId = String(response.locals.requestId);
    const error = this.toAppError(exception);
    const status = error.getStatus();

    // 주소의 ? 뒤에는 개인정보가 있을 수 있어 남기지 않습니다.
    const [path] = request.originalUrl.split('?');
    const line = `${requestId} ${request.method} ${path} ${status} ${error.code}`;
    if (status >= 500) this.logger.error(`${line}\n${describeError(exception)}`);
    else this.logger.warn(line);

    // 이미 보내던 응답에는 오류를 덧붙일 수 없어, 앱이 완성된 응답으로 착각하지 않게 끊습니다.
    if (response.headersSent) {
      response.destroy();
      return;
    }
    response.status(status).json({
      error: { code: error.code, message: error.message, details: error.details, requestId },
    });
  }

  private toAppError(exception: unknown): AppError {
    if (exception instanceof AppError) return exception;
    const status = exception instanceof HttpException ? exception.getStatus() : 500;
    const fallback: [string, string] =
      status >= 500 ? ['INTERNAL_ERROR', '서버에 문제가 생겼어요.'] : ['REQUEST_FAILED', '요청을 처리할 수 없어요.'];
    const [code, message] = DEFAULTS[status] ?? fallback;
    return new AppError(status, code, message);
  }
}

/** 오류 메시지에는 SQL 값이나 토큰이 섞일 수 있어 이름, DB 오류 코드, 코드 위치만 남깁니다. */
export function describeError(exception: unknown): string {
  if (!(exception instanceof Error)) return typeof exception;
  // DB 오류는 여러 겹으로 감싸여 오므로 가장 안쪽 원인의 코드를 찾습니다.
  let cause: Error = exception;
  while (cause.cause instanceof Error) cause = cause.cause;
  const { code } = cause as { code?: unknown };
  const frames = exception.stack?.split('\n').filter((line) => /^\s+at /.test(line)) ?? [];
  return [`${exception.name} ${typeof code === 'string' ? code : ''}`.trim(), ...frames].join('\n');
}
