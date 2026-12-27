import { Logger } from '@nestjs/common';
import { connect } from './db.module.js';

describe('DB 연결', () => {
  it('쉬고 있던 연결이 끊겨도 서버가 꺼지지 않고, 오류 내용은 로그에 남기지 않는다', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const pool = connect().$client;
    expect(() => pool.emit('error', new Error('secret'))).not.toThrow();
    expect(warn).toHaveBeenCalledOnce();
    expect(JSON.stringify(warn.mock.calls)).not.toContain('secret');
    await pool.end();
  });
});
