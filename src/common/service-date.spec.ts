import { serviceDateOf } from './service-date.js';

describe('기준일', () => {
  const seoul = (time: string) => serviceDateOf(new Date(time), 'Asia/Seoul');

  it('새벽 4시에 바뀐다', () => {
    expect(seoul('2027-01-01T03:59:59+09:00')).toBe('2026-12-31');
    expect(seoul('2027-01-01T04:00:00+09:00')).toBe('2027-01-01');
    expect(seoul('2027-01-01T00:00:00+09:00')).toBe('2026-12-31');
  });

  it('사용자 시간대로 센다', () => {
    expect(serviceDateOf(new Date('2027-01-01T10:00:00Z'), 'America/New_York')).toBe('2027-01-01');
    expect(serviceDateOf(new Date('2027-01-01T08:59:59Z'), 'America/New_York')).toBe('2026-12-31');
  });

  it('서머타임이 시작하는 날에도 새벽 4시에 바뀐다', () => {
    expect(serviceDateOf(new Date('2027-03-14T03:59:59-04:00'), 'America/New_York')).toBe('2027-03-13');
    expect(serviceDateOf(new Date('2027-03-14T04:00:00-04:00'), 'America/New_York')).toBe('2027-03-14');
  });
});
