import { ConflictException, HttpException, Logger } from '@nestjs/common';
import type { ArgumentsHost } from '@nestjs/common';
import { AppError, ErrorFilter } from './errors.js';

function handle(exception: unknown, headersSent = false) {
  const sent = { status: 0, body: {} as Record<string, unknown> };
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
  const log = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  beforeEach(() => {
    warn.mockClear();
    log.mockClear();
  });

  it('AppError는 정의해 둔 상태, 코드, 문구와 세부 내용을 보낸다', () => {
    const { status, body } = handle(new AppError('CONFLICT', { max: 5 }));
    expect(status).toBe(409);
    expect(body).toEqual({
      isSuccess: false,
      code: 'CONFLICT',
      message: '지금 상태에서는 할 수 없어요.',
      result: { max: 5 },
    });
  });

  it('Nest 기본 오류는 상태에 맞는 코드로 바꾸고, 원래 문구는 보내지 않는다', () => {
    expect(handle(new ConflictException('secret')).body).toEqual({
      isSuccess: false,
      code: 'CONFLICT',
      message: '지금 상태에서는 할 수 없어요.',
      result: null,
    });
  });

  it('코드를 정하지 않은 상태는 상태를 그대로 두고 공통 코드를 붙인다', () => {
    expect(handle(new HttpException('', 415))).toMatchObject({ status: 415, body: { code: 'REQUEST_FAILED' } });
    expect(handle(new HttpException('', 502))).toMatchObject({ status: 502, body: { code: 'INTERNAL_ERROR' } });
  });

  it('예상 못 한 오류의 내용은 응답과 로그에 남기지 않는다', () => {
    const { status, body } = handle(new Error('insert into users values (secret)\n    at secret (/secret.js:1:2)'));
    expect(status).toBe(500);
    expect(JSON.stringify([body, log.mock.calls])).not.toContain('secret');
    expect(log).toHaveBeenCalledOnce();
    expect(String(log.mock.calls[0][0])).toContain('errors.spec');
  });

  it('메시지가 나중에 바뀌어 떼어 낼 수 없으면 코드 위치를 남기지 않는다', () => {
    const error = new Error('first\n    at secret (/secret.js:1:2)');
    error.message = 'changed';
    handle(error);
    expect(JSON.stringify(log.mock.calls)).not.toContain('secret');
  });

  it('요청이 잘못된 오류도 requestId로 로그에서 찾을 수 있고, 세부 내용은 로그에 남기지 않는다', () => {
    handle(new AppError('CONFLICT', { note: 'secret' }));
    expect(warn).toHaveBeenCalledExactlyOnceWith('req-1 GET /v1/routines 409 CONFLICT');
  });

  it('응답을 보내던 중에 난 오류면 다시 쓰지 않고 연결을 끊는다', () => {
    const { status, response } = handle(new ConflictException(), true);
    expect(status).toBe(0);
    expect(response.destroy).toHaveBeenCalledOnce();
  });
});
