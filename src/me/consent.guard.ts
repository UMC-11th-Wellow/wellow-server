import { applyDecorators, Injectable, SetMetadata } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AuthenticatedRequest } from '../auth/auth.guard.js';
import { ApiWithoutConsent } from '../common/api-docs.js';
import { AppError } from '../common/errors.js';
import { ConsentsService, missingRequired } from './consents.service.js';

const WITHOUT_CONSENT = Symbol('ALLOW_WITHOUT_CONSENT');

/** 필수 동의 전에도 써야 하는 API에 붙입니다: 내 정보 조회, 동의, 로그아웃, 탈퇴 */
export const AllowWithoutConsent = () => applyDecorators(SetMetadata(WITHOUT_CONSENT, true), ApiWithoutConsent());

/** 필수 동의를 마치지 않았거나 문서가 바뀌어 다시 동의해야 하면 `403 CONSENT_REQUIRED`로 막습니다. */
@Injectable()
export class ConsentGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly consents: ConsentsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (this.reflector.get<boolean>(WITHOUT_CONSENT, context.getHandler())) return true;
    // 로그인 없이 쓰는 API에는 사용자가 없습니다. 로그인 확인은 앞의 AuthGuard가 끝냈습니다.
    const { user } = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!user) return true;
    const requiredConsents = missingRequired(await this.consents.validTypes(user.id, new Date()));
    if (requiredConsents.length > 0) throw new AppError('CONSENT_REQUIRED', { requiredConsents });
    return true;
  }
}
