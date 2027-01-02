import { existsSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { AgentDispatchClient, ParticipantInfo_State, RoomServiceClient } from 'livekit-server-sdk';

// 켜져 있는 LiveKit에 방을 만들고 웰리를 불러, 정말 들어오는지 봅니다: pnpm agent:check
if (existsSync('.env')) process.loadEnvFile('.env');
const { LIVEKIT_URL = '', LIVEKIT_API_KEY, LIVEKIT_API_SECRET } = process.env;
const url = LIVEKIT_URL.replace(/^ws/, 'http');
const rooms = new RoomServiceClient(url, LIVEKIT_API_KEY, LIVEKIT_API_SECRET);
const dispatch = new AgentDispatchClient(url, LIVEKIT_API_KEY, LIVEKIT_API_SECRET);

async function hasWelly(room: string): Promise<boolean> {
  const participants = await rooms.listParticipants(room);
  return participants.some(({ identity, state }) => identity === 'welly' && state === ParticipantInfo_State.ACTIVE);
}

const room = `check-${Date.now()}`;
await rooms.createRoom({ name: room });
try {
  await dispatch.createDispatch(room, 'welly');
  const startedAt = Date.now();
  while (!(await hasWelly(room))) {
    if (Date.now() - startedAt > 30_000)
      throw new Error('30초 안에 웰리가 들어오지 않았습니다. Agent 로그를 확인해 주세요.');
    await sleep(100);
  }
  process.stdout.write(`웰리가 ${Date.now() - startedAt}ms 만에 들어왔습니다.\n`);
} finally {
  await rooms.deleteRoom(room);
}
