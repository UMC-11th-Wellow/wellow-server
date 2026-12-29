/**
 * 웰로우의 하루(기준일). 사용자 시간대로 새벽 4시에 바뀌므로 새벽 2시의 기록은 전날 것입니다.
 * 날짜 계산은 여기서만 합니다.
 */
export function serviceDateOf(now: Date, timezone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    hourCycle: 'h23',
  }).formatToParts(now);
  const part = (type: string) => Number(parts.find((item) => item.type === type)?.value);
  // 현지 날짜와 시각에서 바로 4시간을 뺍니다. 서머타임이 바뀌는 날에도 경계가 새벽 4시로 유지됩니다.
  const local = Date.UTC(part('year'), part('month') - 1, part('day'), part('hour') - 4);
  return new Date(local).toISOString().slice(0, 10);
}
