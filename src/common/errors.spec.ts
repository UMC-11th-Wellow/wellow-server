import { ConflictException, HttpStatus, Logger } from '@nestjs/common';
import type { ArgumentsHost } from '@nestjs/common';
import { AppError, ErrorFilter } from './errors.js';

function handle(exception: unknown) {
  const sent = { status: 0, body: {} as { error: Record<string, unknown> } };
  const response = {
    status: (status: number) => {
      sent.status = status;
      return { json: (body: typeof sent.body) => (sent.body = body) };
    },
  };
  const host = { switchToHttp: () => ({ getResponse: () => response }) } as unknown as ArgumentsHost;
  new ErrorFilter().catch(exception, host);
  return sent;
}

describe('ErrorFilter', () => {
  it('AppError의 코드와 세부 내용을 그대로 보낸다', () => {
    const { status, body } = handle(
      new AppError(HttpStatus.CONFLICT, 'ROUTINE_LIMIT', '더 만들 수 없어요.', { max: 5 }),
    );
    expect(status).toBe(409);
    expect(body.error).toMatchObject({ code: 'ROUTINE_LIMIT', message: '더 만들 수 없어요.', details: { max: 5 } });
  });

  it('Nest 기본 오류는 상태에 맞는 코드로 바꾼다', () => {
    expect(handle(new ConflictException()).body.error).toMatchObject({ code: 'CONFLICT' });
  });

  it('예상 못 한 오류의 내용은 응답과 로그에 남기지 않는다', () => {
    const log = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const { status, body } = handle(new Error('insert into users values (secret)'));
    expect(status).toBe(500);
    expect(JSON.stringify([body, log.mock.calls])).not.toContain('secret');
    expect(log).toHaveBeenCalledOnce();
  });
});
