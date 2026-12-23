import { parseEnv } from './env.js';

const DATABASE_URL = 'postgres://wellow:change-me@localhost:15432/wellow';

describe('parseEnv', () => {
  it('비어 있는 값은 기본값으로 채운다', () => {
    expect(parseEnv({ DATABASE_URL })).toEqual({ NODE_ENV: 'development', PORT: 3000, DATABASE_URL });
  });

  it('틀린 키 이름만 알리고 값은 알리지 않는다', () => {
    const parse = () => parseEnv({ PORT: 'abc', DATABASE_URL: 'mysql://secret@localhost' });
    expect(parse).toThrow('PORT, DATABASE_URL');
    expect(parse).not.toThrow(/secret/);
  });
});
