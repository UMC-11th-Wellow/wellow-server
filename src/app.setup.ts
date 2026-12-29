import { StandardSchemaValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { setupApiDocs } from './common/api-docs.js';
import { AppError, assignRequestId, ErrorFilter } from './common/errors.js';
import { SuccessInterceptor } from './common/response.js';

/** 실제 실행(main.ts)과 테스트가 같은 설정을 쓰도록 한곳에 둡니다. */
export function setupApp(app: NestExpressApplication, options: { devTools: boolean }): void {
  app.disable('x-powered-by');
  // HTTPS를 받는 Caddy가 같은 내부 네트워크에서 넘겨주므로, 내부 주소가 알려 준 접속자 IP만 믿습니다.
  app.set('trust proxy', ['loopback', 'linklocal', 'uniquelocal']);
  app.use(assignRequestId);
  app.setGlobalPrefix('v1');
  app.enableShutdownHooks();
  app.useGlobalFilters(new ErrorFilter());
  app.useGlobalInterceptors(new SuccessInterceptor());
  app.useGlobalPipes(
    new StandardSchemaValidationPipe({
      exceptionFactory: (issues) =>
        new AppError(
          'VALIDATION_ERROR',
          issues.map((issue) => ({
            path: issue.path?.map((key) => String(typeof key === 'object' ? key.key : key)).join('.'),
            message: issue.message,
          })),
        ),
    }),
  );
  if (options.devTools) {
    // Windows에서는 앱 화면을 Chrome으로 보므로, 내 컴퓨터에서 띄운 화면만 서버를 부를 수 있게 합니다.
    app.enableCors({ origin: /^http:\/\/localhost(:\d+)?$/, exposedHeaders: ['X-Request-Id', 'Retry-After'] });
    setupApiDocs(app);
  }
  // 본문을 읽다가 난 오류에도 위에서 붙인 헤더가 남도록 마지막에 둡니다.
  app.useBodyParser('json', { limit: '64kb' });
}
