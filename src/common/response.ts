import type { CallHandler, ExecutionContext, NestInterceptor } from '@nestjs/common';
import { map } from 'rxjs';
import type { Observable } from 'rxjs';
import { z } from 'zod';

const MESSAGE = '요청에 성공했어요.';

/** 성공 응답의 모양. API 문서에 적을 때 씁니다: `@ApiOkResponse({ standardSchema: successOf(RoutineSchema) })` */
export const successOf = <T extends z.ZodType>(result: T) =>
  z.object({
    isSuccess: z.literal(true),
    code: z.literal('OK'),
    message: z.string().meta({ example: MESSAGE }),
    result,
  });

/** 컨트롤러가 돌려준 값을 `result`에 담아 오류 응답과 필드를 맞춥니다. 돌려준 값이 없으면 null입니다. */
export class SuccessInterceptor implements NestInterceptor {
  intercept(_context: ExecutionContext, next: CallHandler<unknown>): Observable<unknown> {
    return next
      .handle()
      .pipe(map((result) => ({ isSuccess: true, code: 'OK', message: MESSAGE, result: result ?? null })));
  }
}
