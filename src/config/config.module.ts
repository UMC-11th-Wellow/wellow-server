import { Global, Module } from '@nestjs/common';
import { loadEnv } from './env.js';

/** 주입할 때 쓰는 이름: `constructor(@Inject(ENV) private readonly env: Env)` */
export const ENV = Symbol('ENV');

@Global()
@Module({
  providers: [{ provide: ENV, useFactory: loadEnv }],
  exports: [ENV],
})
export class ConfigModule {}
