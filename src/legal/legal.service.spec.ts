import { eq } from 'drizzle-orm';
import { createTestDb } from '../../test/db.js';
import type { Db } from '../db/db.module.js';
import { CONSENT_TYPES, consentDocuments } from '../db/schema/consents.js';
import { LegalService } from './legal.service.js';

describe('지금 쓰는 동의 문서', () => {
  let db: Db;
  let legal: LegalService;
  const NOW = new Date('2027-03-01T00:00:00Z');
  const add = (version: string, effectiveFrom: string, retiredAt: Date | null = null) =>
    db.insert(consentDocuments).values({
      consentType: 'terms',
      version,
      title: '서비스 이용약관',
      required: true,
      effectiveFrom,
      retiredAt,
    });
  const termsVersion = async (now = NOW) =>
    (await legal.currentDocuments(now)).find((document) => document.consentType === 'terms')?.version;

  beforeAll(async () => {
    db = await createTestDb();
    legal = new LegalService(db);
  });
  afterAll(() => db.$client.end());

  it('마이그레이션만 하면 7개 항목이 필수부터 정해진 순서로 나온다', async () => {
    const documents = await legal.currentDocuments(NOW);
    expect(documents.map((document) => document.consentType)).toEqual(CONSENT_TYPES);
    expect(documents.map((document) => document.required)).toEqual([true, true, true, false, false, false, false]);
  });

  it('이용약관과 개인정보처리방침은 앱에서 보여 줄 전문이 함께 나온다', async () => {
    const documents = await legal.currentDocuments(NOW);
    const contentOf = (type: string) => documents.find((document) => document.consentType === type)?.content;
    expect(contentOf('terms')).toMatch(/^## 서비스 이용\n\n웰로우는 /);
    expect(contentOf('privacy')).toMatch(/^## 어떤 정보를 이용하나요\?\n\n로그인 정보는 /);
    expect(contentOf('age_19_plus')).toBeNull();
  });

  describe('한 항목에 버전이 여럿이면', () => {
    beforeEach(() => db.delete(consentDocuments).where(eq(consentDocuments.consentType, 'terms')));

    it('시행일이 지난 것 중 가장 최근 버전을 쓴다', async () => {
      await add('v1', '2027-01-01');
      await add('v2', '2027-02-01');
      await add('v3', '2027-04-01');
      expect(await termsVersion()).toBe('v2');
    });

    it('시행일은 한국 시간 자정에 바뀐다', async () => {
      await add('v1', '2027-01-01');
      await add('v2', '2027-02-01');
      expect(await termsVersion(new Date('2027-01-31T14:59:59Z'))).toBe('v1');
      expect(await termsVersion(new Date('2027-01-31T15:00:00Z'))).toBe('v2');
    });

    it('끝난 버전은 쓰지 않고, 끝날 시각이 아직 오지 않았으면 쓴다', async () => {
      await add('v1', '2027-01-01');
      await add('v2', '2027-02-01', NOW);
      expect(await termsVersion(new Date(NOW.getTime() - 1))).toBe('v2');
      expect(await termsVersion()).toBe('v1');
    });

    it('모두 끝났는데 다음 버전이 아직 시행되지 않았으면, 시행될 때까지 마지막 버전을 계속 쓴다', async () => {
      await add('v1', '2027-01-01', NOW);
      await add('v2', '2027-02-01', NOW);
      await add('v3', '2027-04-01');
      expect(await termsVersion()).toBe('v2');
      expect(await termsVersion(new Date('2027-04-01T00:00:00Z'))).toBe('v3');
    });

    it('모두 끝났으면 시행일이 더 늦더라도 먼저 끝낸 버전으로 되돌아가지 않는다', async () => {
      await add('v1', '2027-01-01', NOW);
      await add('v2', '2027-02-01', new Date('2027-02-10T00:00:00Z'));
      expect(await termsVersion(new Date(NOW.getTime() - 1))).toBe('v1');
      expect(await termsVersion()).toBe('v1');
    });
  });
});
