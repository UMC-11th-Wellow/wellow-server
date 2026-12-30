import { Inject, Injectable } from '@nestjs/common';
import { ENV } from '../config/config.module.js';
import type { Env } from '../config/env.js';
import type { AppStatus, AppStatusQuery } from './app-status.schema.js';

@Injectable()
export class AppStatusService {
  constructor(@Inject(ENV) private readonly env: Env) {}

  get({ appVersion }: AppStatusQuery): AppStatus {
    const { env } = this;
    return {
      updateRequired: isOlder(appVersion, env.APP_MINIMUM_VERSION),
      minimumVersion: env.APP_MINIMUM_VERSION,
      storeUrl: env.APP_STORE_URL || null,
      maintenance: env.MAINTENANCE_MESSAGE
        ? { message: env.MAINTENANCE_MESSAGE, endsAt: env.MAINTENANCE_ENDS_AT || null }
        : null,
      support: { email: env.SUPPORT_EMAIL || null, helpUrl: env.SUPPORT_HELP_URL || null },
    };
  }
}

/** 글자로 비교하면 1.10.0이 1.9.0보다 낮아지므로 자리마다 숫자로 비교합니다. */
function isOlder(version: string, minimum: string): boolean {
  const [a, b] = [version, minimum].map((value) => value.split('.').map(Number));
  const index = a.findIndex((part, i) => part !== b[i]);
  return index !== -1 && a[index] < b[index];
}
