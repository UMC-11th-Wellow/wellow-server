import { glob } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { ConflictException, HttpException, Logger } from '@nestjs/common';
import type { ArgumentsHost } from '@nestjs/common';
import { ERRORS } from './error-codes.js';
import { AppError, ErrorFilter, errorSummary } from './errors.js';
import { SUCCESSES } from './success-codes.js';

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

describe('성공·오류 코드', () => {
  it.each([
    ['success', SUCCESSES],
    ['errors', ERRORS],
  ])('모든 `*.%s.ts`의 코드가 빠짐없이, 겹치지 않고 합쳐진다', async (kind, merged) => {
    const codes: string[] = [];
    for await (const file of glob(`src/**/*.${kind}.ts`)) {
      const groups = (await import(pathToFileURL(file).href)) as Record<string, object>;
      codes.push(...Object.values(groups).flatMap((group) => Object.keys(group)));
    }
    expect(codes.toSorted()).toEqual(Object.keys(merged).toSorted());
  });
});

describe('errorSummary', () => {
  class TimeoutError extends Error {}

  it('이름이 `Error`뿐인 오류는 클래스 이름도 남긴다', () => {
    expect(errorSummary(new TimeoutError('secret'))).toBe('Error(TimeoutError)');
    expect(errorSummary(new TypeError('secret'))).toBe('TypeError');
  });

  it('응답 상태는 숫자일 때만 남기고, 감싼 오류의 것도 찾는다', () => {
    const limited = Object.assign(new Error('secret'), { status: 429 });
    expect(errorSummary(limited)).toBe('Error status=429');
    expect(errorSummary(new Error('secret', { cause: limited }))).toBe('Error status=429');
    expect(errorSummary(Object.assign(new Error('secret', { cause: new Error() }), { status: 500 }))).toBe(
      'Error status=500',
    );
    expect(errorSummary(Object.assign(new Error(), { status: 'secret' }))).toBe('Error');
  });
});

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

  it.each(['changed', '', 'secret'])('메시지가 나중에 %j로 바뀌면 코드 위치를 남기지 않는다', (message) => {
    const error = new Error('first\n    at secret (/secret.js:1:2)');
    // 스택은 처음 읽을 때 만들어지므로, 원래 메시지가 들어가게 먼저 읽습니다.
    expect(error.stack).toContain('secret');
    error.message = message;
    handle(error);
    expect(log).toHaveBeenCalledExactlyOnceWith('req-1 GET /v1/routines 500 INTERNAL_ERROR\nError');
  });

  it('DB에 연결할 수 없으면 503을 주고, 그 밖의 DB 오류는 500을 준다', () => {
    const wrapped = (cause: Error) => new Error('Failed query', { cause });
    const coded = (code: string) => wrapped(Object.assign(new Error('x'), { code }));
    for (const code of ['ECONNREFUSED', '57P01', '08006', '53300']) {
      expect(handle(coded(code))).toMatchObject({ status: 503, body: { code: 'SERVICE_UNAVAILABLE', result: null } });
    }
    expect(handle(wrapped(new Error('Connection terminated unexpectedly'))).status).toBe(503);
    for (const code of ['23505', '42P01', '28P01']) expect(handle(coded(code)).status).toBe(500);
  });

  it('메시지가 없는 오류도 코드 위치를 남긴다', () => {
    // 테스트 도구는 스택 모양을 조금 바꾸므로 Node가 만드는 모양을 직접 넣습니다.
    handle(Object.assign(new TypeError(), { stack: 'TypeError\n    at run (/app/routine.js:1:2)' }));
    expect(String(log.mock.calls[0][0])).toContain('TypeError\n    at run (/app/routine.js:1:2)');
  });

  it('오류의 원인이 서로를 가리켜도 멈추지 않는다', () => {
    const error = new Error('a');
    error.cause = new Error('b', { cause: error });
    expect(handle(error).status).toBe(500);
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
