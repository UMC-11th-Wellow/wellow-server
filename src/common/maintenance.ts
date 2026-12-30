import { applyDecorators, Inject, Injectable, SetMetadata } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ENV } from '../config/config.module.js';
import type { Env } from '../config/env.js';
import { ApiDuringMaintenance } from './api-docs.js';
import { AppError } from './errors.js';

const ALLOWED = Symbol('ALLOW_DURING_MAINTENANCE');

/** 점검 중에도 답해야 하는 API에 붙입니다. */
export const AllowDuringMaintenance = () => applyDecorators(SetMetadata(ALLOWED, true), ApiDuringMaintenance());

/** 점검 중(`MAINTENANCE_MESSAGE`가 있음)이면 나머지 API를 모두 `503 MAINTENANCE`로 막습니다. */
@Injectable()
export class MaintenanceGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(ENV) private readonly env: Env,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    if (!this.env.MAINTENANCE_MESSAGE || this.reflector.get<boolean>(ALLOWED, context.getHandler())) return true;
    throw new AppError('MAINTENANCE');
  }
}
