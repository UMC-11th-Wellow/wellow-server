import { applyDecorators, HttpCode, SetMetadata } from '@nestjs/common';
import type { CallHandler, ExecutionContext, NestInterceptor } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ApiResponse } from '@nestjs/swagger';
import { map } from 'rxjs';
import type { Observable } from 'rxjs';
import { z } from 'zod';
import { SUCCESSES } from './success-codes.js';
import type { SuccessCode } from './success-codes.js';

const SUCCESS_CODE = Symbol('SUCCESS_CODE');

/**
 * 이 API가 성공했을 때의 코드와 `result`의 모양: `@ApiSuccess('OK', RoutineSchema, '루틴 하나')`
 * 상태 코드와 문구는 `success-codes.ts`에서 가져와 응답과 API 문서에 똑같이 씁니다.
 */
export const ApiSuccess = (code: SuccessCode, result: z.ZodType, description: string) => {
  const { status, message } = SUCCESSES[code];
  const standardSchema = z.object({
    isSuccess: z.literal(true),
    code: z.literal(code),
    message: z.string().meta({ example: message }),
    result,
  });
  return applyDecorators(
    SetMetadata(SUCCESS_CODE, code),
    HttpCode(status),
    ApiResponse({ status, description, standardSchema }),
  );
};

/** 컨트롤러가 돌려준 값을 `result`에 담아 오류 응답과 필드를 맞춥니다. 돌려준 값이 없으면 null입니다. */
export class SuccessInterceptor implements NestInterceptor {
  private readonly reflector = new Reflector();

  intercept(context: ExecutionContext, next: CallHandler<unknown>): Observable<unknown> {
    const code = this.reflector.get<SuccessCode | undefined>(SUCCESS_CODE, context.getHandler()) ?? 'OK';
    const { message } = SUCCESSES[code];
    return next.handle().pipe(map((result) => ({ isSuccess: true, code, message, result: result ?? null })));
  }
}
