import { dbCredentials, parseEnv } from './env.js';

const DB = { DB_HOST: 'localhost', DB_NAME: 'wellow', DB_USER: 'wellow', DB_PASSWORD: 'change-me' };

describe('parseEnv', () => {
  it('기본값을 채운다', () => {
    expect(parseEnv(DB)).toEqual({ ...DB, PORT: 3000, DEV_TOOLS: false, DB_PORT: 5432, DB_SSL: false, SENTRY_DSN: '' });
  });

  it('DB_SSL을 켜면 서버와 마이그레이션이 암호화해서 연결한다', () => {
    expect(dbCredentials(parseEnv({ ...DB, DB_SSL: 'true' }))).toMatchObject({ ssl: true });
  });

  it('틀린 키 이름만 알리고 값은 드러내지 않는다', () => {
    const parse = () => parseEnv({ ...DB, PORT: 'abc', DB_PORT: 'secret', DB_PASSWORD: '', SENTRY_DSN: 'secret' });
    expect(parse).toThrow('PORT, DB_PORT, DB_PASSWORD, SENTRY_DSN');
    expect(parse).not.toThrow('secret');
  });

  it('SENTRY_DSN은 비어 있거나 Sentry 주소 모양이어야 하고, 틀려도 값을 드러내지 않는다', () => {
    for (const SENTRY_DSN of ['', 'https://key@o1.ingest.us.sentry.io/2', 'http://key@localhost:9000/1']) {
      expect(parseEnv({ ...DB, SENTRY_DSN }).SENTRY_DSN).toBe(SENTRY_DSN);
    }
    const noProject = 'https://secret@o1.ingest.sentry.io';
    for (const SENTRY_DSN of [noProject, `${noProject}/`, `${noProject}/secret`, 'https://o1.ingest.sentry.io/2']) {
      const parse = () => parseEnv({ ...DB, SENTRY_DSN });
      expect(parse).toThrow('환경 변수를 확인해 주세요: SENTRY_DSN (.env.example 참고)');
    }
  });
});
