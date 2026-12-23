import { ConflictException, HttpStatus, Logger } from '@nestjs/common';
import type { ArgumentsHost } from '@nestjs/common';
import { AppError, ErrorFilter } from './errors.js';

function handle(exception: unknown, headersSent = false) {
  const sent = { status: 0, body: {} as { error: Record<string, unknown> } };
  const response = {
    headersSent,
    locals: { requestId: 'req-1' },
    destroy: vi.fn(),
    status: (status: number) => {
      sent.status = status;
      return { json: (body: typeof sent.body) => (sent.body = body) };
    },
  };
  const request = { method: 'GET', originalUrl: '/v1/routines?q=secret' };
  const http = { getRequest: () => request, getResponse: () => response };
  new ErrorFilter().catch(exception, { switchToHttp: () => http } as unknown as ArgumentsHost);
  return { ...sent, response };
}

describe('ErrorFilter', () => {
  const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  beforeEach(() => warn.mockClear());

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

  it('요청이 잘못된 오류도 응답의 requestId로 로그에서 찾을 수 있다', () => {
    const { body } = handle(new AppError(409, 'ROUTINE_LIMIT', '더 만들 수 없어요.', { note: 'secret' }));
    expect(body.error).toMatchObject({ requestId: 'req-1' });
    expect(warn).toHaveBeenCalledExactlyOnceWith('req-1 GET /v1/routines 409 ROUTINE_LIMIT');
  });

  it('응답을 보내던 중에 난 오류면 다시 쓰지 않고 연결을 끊는다', () => {
    const { status, response } = handle(new ConflictException(), true);
    expect(status).toBe(0);
    expect(response.destroy).toHaveBeenCalledOnce();
  });
});
