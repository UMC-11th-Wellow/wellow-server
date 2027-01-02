import { fileURLToPath } from 'node:url';
import { cli, ServerOptions } from '@livekit/agents';
import { loadEnv } from '../config/env.js';

/** 통화를 시작할 때 이 이름으로 웰리를 부릅니다. 부르지 않은 방에는 들어가지 않습니다. */
const AGENT_NAME = 'welly';
/** 한꺼번에 맡는 통화 수. 넘으면 새 통화를 받지 않습니다. */
const MAX_CALLS = 5;

// API 서버는 LiveKit 없이도 켜지지만 Agent는 켜질 수 없습니다.
const { LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET } = loadEnv();
if (!LIVEKIT_URL || !LIVEKIT_API_KEY || !LIVEKIT_API_SECRET) {
  throw new Error('환경 변수를 확인해 주세요: LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET (.env.example 참고)');
}

// 통화방에 들어가 말하는 쪽(welly.ts)은 통화마다 새 프로세스로 뜹니다. 여기서는 통화를 받아 나눠 주기만 합니다.
cli.runApp(
  new ServerOptions({
    agent: fileURLToPath(new URL('./welly.js', import.meta.url)),
    agentName: AGENT_NAME,
    requestFunc: (request) => request.accept('웰리', 'welly'),
    wsURL: LIVEKIT_URL,
    apiKey: LIVEKIT_API_KEY,
    apiSecret: LIVEKIT_API_SECRET,
    // 미리 띄워 두는 프로세스. 통화가 오면 바로 받고, 그사이 다음 것을 띄웁니다.
    numIdleProcesses: 1,
    // 코드를 읽는 데 Linux에서 5초, Windows에서 13초쯤 걸려 기본값 10초로는 부족합니다.
    initializeProcessTimeout: 60_000,
    // 기본값은 서버 컴퓨터 전체의 CPU를 봅니다. 개발 서버는 다른 프로그램도 함께 써서 통화 수로 셉니다.
    loadFunc: (server) => Promise.resolve(server.activeJobs.length / MAX_CALLS),
    loadThreshold: 1,
    // 끌 때 진행 중인 통화를 기다리는 시간. 가장 긴 통화가 5분이고, 위기 발화 때 5분까지 늦게 끝납니다.
    drainTimeout: 11 * 60_000,
    production: true,
  }),
);
