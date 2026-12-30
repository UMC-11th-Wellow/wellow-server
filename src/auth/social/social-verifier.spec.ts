import { createHash } from 'node:crypto';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';
import type { JWTVerifyGetKey } from 'jose';
import { parseEnv } from '../../config/env.js';
import { verifyApple, verifyGoogle } from './id-token.js';
import { verifyKakao } from './kakao.js';
import { RealSocialVerifier } from './real-social-verifier.js';

const INVALID = { code: 'AUTH_INVALID_SOCIAL_TOKEN' };
const UNAVAILABLE = { code: 'SERVICE_UNAVAILABLE' };

describe('Apple·Google ID 토큰 확인', () => {
  let ours: CryptoKey;
  let others: CryptoKey;
  let rule: { issuer: string; audience: string[]; keys: JWTVerifyGetKey };

  beforeAll(async () => {
    const pair = await generateKeyPair('RS256');
    ours = pair.privateKey;
    others = (await generateKeyPair('RS256')).privateKey;
    const keys = createLocalJWKSet({ keys: [{ ...(await exportJWK(pair.publicKey)), alg: 'RS256', kid: 'k1' }] });
    rule = { issuer: 'https://issuer.test', audience: ['com.wellow.ios'], keys };
  });

  const sign = (claims: Record<string, unknown> = {}, key = ours, expires = '5m') =>
    new SignJWT({ iss: 'https://issuer.test', aud: 'com.wellow.ios', sub: 'user-1', ...claims })
      .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
      .setIssuedAt()
      .setExpirationTime(expires)
      .sign(key);
  const hashed = createHash('sha256').update('raw').digest('hex');

  it('Apple은 해시한 nonce가 맞을 때만 통과한다', async () => {
    const token = await sign({ nonce: hashed });
    await expect(verifyApple(token, 'raw', rule)).resolves.toEqual({ providerUserId: 'user-1' });
    await expect(verifyApple(token, 'other', rule)).rejects.toMatchObject(INVALID);
    await expect(verifyApple(token, undefined, rule)).rejects.toMatchObject(INVALID);
    await expect(verifyApple(await sign(), 'raw', rule)).rejects.toMatchObject(INVALID);
  });

  it('Google은 nonce가 없으면 없는 대로, 있으면 같아야 통과한다', async () => {
    const account = { providerUserId: 'user-1', name: '웰리' };
    await expect(verifyGoogle(await sign({ name: '웰리' }), undefined, rule)).resolves.toEqual(account);
    const token = await sign({ nonce: 'raw', name: '웰리' });
    await expect(verifyGoogle(token, 'raw', rule)).resolves.toEqual(account);
    await expect(verifyGoogle(token, undefined, rule)).rejects.toMatchObject(INVALID);
    await expect(verifyGoogle(await sign(), 'raw', rule)).rejects.toMatchObject(INVALID);
  });

  it('다른 앱, 다른 발급자, 만료, 틀린 서명, 다른 알고리즘은 거절한다', async () => {
    const hs256 = await new SignJWT({ iss: rule.issuer, aud: rule.audience, sub: 'user-1' })
      .setProtectedHeader({ alg: 'HS256', kid: 'k1' })
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(new TextEncoder().encode('x'.repeat(32)));
    const tokens = [
      await sign({ aud: 'com.other.app' }),
      await sign({ iss: 'https://evil.test' }),
      await sign({}, ours, '-1m'),
      await sign({}, others),
      hs256,
      'not-a-jwt',
    ];
    for (const token of tokens) await expect(verifyGoogle(token, undefined, rule)).rejects.toMatchObject(INVALID);
  });

  it('사용자 ID가 비었거나 너무 길거나 글자가 아니면 거절한다', async () => {
    for (const sub of ['', 'x'.repeat(256), 7]) {
      await expect(verifyGoogle(await sign({ sub }), undefined, rule)).rejects.toMatchObject(INVALID);
    }
  });

  it('어느 키로 서명했는지 알 수 없는 토큰은 거절한다', async () => {
    const [a, b] = await Promise.all([1, 2].map(async () => exportJWK((await generateKeyPair('RS256')).publicKey)));
    const token = await new SignJWT({}).setProtectedHeader({ alg: 'RS256' }).sign(ours);
    const keys = createLocalJWKSet({ keys: [a, b] });
    await expect(verifyGoogle(token, undefined, { ...rule, keys })).rejects.toMatchObject(INVALID);
  });

  it('공개 키를 받지 못하면 토큰 탓으로 돌리지 않고 503을 준다', async () => {
    const keys = () => Promise.reject(new TypeError('fetch failed'));
    await expect(verifyGoogle(await sign(), undefined, { ...rule, keys })).rejects.toMatchObject(UNAVAILABLE);
  });
});

describe('카카오 토큰 확인', () => {
  const fetchMock = vi.spyOn(globalThis, 'fetch');
  afterAll(() => fetchMock.mockRestore());
  const verify = (status: number, body: unknown) => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(body), { status }));
    return verifyKakao('token', ['100']);
  };

  it('우리 앱의 토큰만 통과한다', async () => {
    await expect(verify(200, { id: 7, app_id: 100 })).resolves.toEqual({ providerUserId: '7' });
    await expect(verify(200, { id: 7, app_id: 200 })).rejects.toMatchObject(INVALID);
  });

  it('틀린 토큰은 401, 카카오 장애는 503을 준다', async () => {
    await expect(verify(401, { code: -401 })).rejects.toMatchObject(INVALID);
    await expect(verify(400, { code: -2 })).rejects.toMatchObject(INVALID);
    fetchMock.mockResolvedValueOnce(new Response('', { status: 401 }));
    await expect(verifyKakao('token', ['100'])).rejects.toMatchObject(INVALID);
    // HTTP 헤더에 넣을 수 없는 글자라 카카오에 물어볼 것도 없이 틀린 토큰입니다.
    await expect(verifyKakao('카카오 액세스 토큰', ['100'])).rejects.toMatchObject(INVALID);
    await expect(verify(500, { code: -1 })).rejects.toMatchObject(UNAVAILABLE);
    // 카카오는 일시 장애에도 400을 줍니다.
    await expect(verify(400, { code: -1 })).rejects.toMatchObject(UNAVAILABLE);
    await expect(verify(429, { code: -10 })).rejects.toMatchObject(UNAVAILABLE);
    await expect(verify(200, {})).rejects.toMatchObject(UNAVAILABLE);
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'));
    await expect(verifyKakao('token', ['100'])).rejects.toMatchObject(UNAVAILABLE);
  });
});

it('앱 ID를 정하지 않은 제공자의 로그인은 막는다', async () => {
  // 내 컴퓨터의 환경 변수에 앱 ID가 있어도 실제 제공자를 부르지 않게 비웁니다.
  const ids = { APPLE_CLIENT_IDS: '', GOOGLE_CLIENT_IDS: '', KAKAO_APP_IDS: '' };
  const verifier = new RealSocialVerifier(parseEnv({ ...process.env, ...ids }));
  await expect(verifier.verify({ provider: 'apple', idToken: 'x', nonce: 'n' })).rejects.toMatchObject(UNAVAILABLE);
  await expect(verifier.verify({ provider: 'google', idToken: 'x' })).rejects.toMatchObject(UNAVAILABLE);
  await expect(verifier.verify({ provider: 'kakao', accessToken: 'x' })).rejects.toMatchObject(UNAVAILABLE);
});
