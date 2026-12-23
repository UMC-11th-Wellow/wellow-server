import { parseEnv } from './env.js';

const DB = { DB_HOST: 'localhost', DB_NAME: 'wellow', DB_USER: 'wellow', DB_PASSWORD: 'change-me' };

describe('parseEnv', () => {
  it('기본값을 채운다', () => {
    expect(parseEnv(DB)).toEqual({ ...DB, NODE_ENV: 'development', PORT: 3000, DB_PORT: 5432 });
  });

  it('틀린 키 이름만 알리고 값은 드러내지 않는다', () => {
    const parse = () => parseEnv({ ...DB, PORT: 'abc', DB_PORT: 'secret', DB_PASSWORD: '' });
    expect(parse).toThrow('PORT, DB_PORT, DB_PASSWORD');
    expect(parse).not.toThrow('secret');
  });
});
