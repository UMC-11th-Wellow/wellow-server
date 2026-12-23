import { randomUUID } from 'node:crypto';
import { Catch, HttpException, Logger } from '@nestjs/common';
import type { ArgumentsHost, ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';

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
};

/** 모든 오류를 `{ error: { code, message, details?, requestId } }` 하나의 형식으로 바꿉니다. */
@Catch()
export class ErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger('Error');

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const requestId = randomUUID();
    const error = this.toAppError(exception);
    if (error.getStatus() >= 500) this.logger.error(`${requestId} ${describe(exception)}`);
    response.status(error.getStatus()).json({
      error: { code: error.code, message: error.message, details: error.details, requestId },
    });
  }

  private toAppError(exception: unknown): AppError {
    if (exception instanceof AppError) return exception;
    const status = exception instanceof HttpException ? exception.getStatus() : 500;
    if (status >= 500) return new AppError(status, 'INTERNAL_ERROR', '서버에 문제가 생겼어요.');
    const [code, message] = DEFAULTS[status] ?? ['REQUEST_FAILED', '요청을 처리할 수 없어요.'];
    return new AppError(status, code, message);
  }
}

/** 오류 메시지에는 SQL 값이나 토큰이 섞일 수 있어 이름, DB 오류 코드, 코드 위치만 남깁니다. */
function describe(exception: unknown): string {
  if (!(exception instanceof Error)) return typeof exception;
  const { code } = (exception.cause ?? exception) as { code?: unknown };
  const frames = exception.stack?.split('\n').filter((line) => /^\s+at /.test(line)) ?? [];
  return [`${exception.name} ${typeof code === 'string' ? code : ''}`.trim(), ...frames].join('\n');
}
