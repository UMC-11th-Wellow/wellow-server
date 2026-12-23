import { StandardSchemaValidationPipe } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppError, ErrorFilter } from './common/errors.js';

/** 실제 실행(main.ts)과 테스트가 같은 설정을 쓰도록 한곳에 둡니다. */
export function setupApp(app: INestApplication, options: { docs: boolean }): void {
  app.setGlobalPrefix('v1');
  app.enableShutdownHooks();
  app.useGlobalFilters(new ErrorFilter());
  app.useGlobalPipes(
    new StandardSchemaValidationPipe({
      exceptionFactory: (issues) =>
        new AppError(
          400,
          'VALIDATION_ERROR',
          '입력한 값을 확인해 주세요.',
          issues.map((issue) => ({
            path: issue.path?.map((key) => String(typeof key === 'object' ? key.key : key)).join('.'),
            message: issue.message,
          })),
        ),
    }),
  );
  if (!options.docs) return;
  const config = new DocumentBuilder().setTitle('Wellow API').setVersion('1').addBearerAuth().build();
  SwaggerModule.setup('docs', app, () => SwaggerModule.createDocument(app, config));
}
