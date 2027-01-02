import { AutoSubscribe, defineAgent } from '@livekit/agents';
import type { JobContext } from '@livekit/agents';
import { NestFactory } from '@nestjs/core';
import type { INestApplicationContext } from '@nestjs/common';
import { captureException, flush } from '@sentry/node';
import { errorSummary } from '../common/errors.js';
import { startSentry } from '../common/sentry.js';
import { loadEnv } from '../config/env.js';
import { HealthService } from '../health/health.service.js';
import { AgentModule } from './agent.module.js';

type Prepared = { app: INestApplicationContext };

/**
 * 통화 하나를 맡는 프로그램. 통화마다 따로 도는 프로세스에서 실행되어, 하나가 죽어도 다른 통화는 이어집니다.
 * `prewarm`은 통화가 오기 전에 미리, `entry`는 통화를 맡았을 때 한 번 실행됩니다.
 */
export default defineAgent<Prepared>({
  prewarm: async (process) => {
    const env = loadEnv();
    startSentry({ dsn: env.SENTRY_DSN, environment: env.DEV_TOOLS ? 'development' : 'production' });
    process.userData.app = await NestFactory.createApplicationContext(AgentModule, { abortOnError: false });
  },
  entry: async (ctx) => {
    try {
      await answer(ctx);
    } catch (error) {
      // 방 이름이 통화 ID입니다.
      captureException(error, { tags: { callId: ctx.job.room?.name } });
      await flush(2_000);
      // LiveKit이 오류를 그대로 로그에 남깁니다. 메시지에 DB에 넣으려던 값이 섞일 수 있어 종류만 넘깁니다.
      throw new Error(errorSummary(error));
    }
  },
});

/** 통화방에 들어갑니다. 듣고 말하는 일은 아직 없습니다. 모두 나가면 LiveKit이 방을 닫고 이 프로세스도 끝납니다. */
async function answer(ctx: JobContext<Prepared>): Promise<void> {
  const { app } = ctx.proc.userData;
  ctx.addShutdownCallback(() => app.close());
  await app.get(HealthService).checkDb();
  await ctx.connect(undefined, AutoSubscribe.AUDIO_ONLY);
}
