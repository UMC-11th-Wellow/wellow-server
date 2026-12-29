import { defaultStackParser, initWithoutDefaultIntegrations, onUncaughtExceptionIntegration } from '@sentry/node';
import type { ErrorEvent, NodeOptions } from '@sentry/node';
import { codeLocations, errorSummary } from './errors.js';

/**
 * 예상 못 한 서버 오류를 Sentry로 보냅니다. `SENTRY_DSN`이 비어 있으면 아무것도 켜지 않습니다.
 * 요청 오류는 `ErrorFilter`가 보내고, 서버가 꺼지는 오류는 아래 integration이 보낸 뒤 원래대로 서버를 끕니다.
 */
export function startSentry(options: Pick<NodeOptions, 'dsn' | 'environment' | 'transport'>): void {
  if (!options.dsn) return;
  initWithoutDefaultIntegrations({
    ...options,
    // 처리하지 않은 Promise 거부도 Node가 여기로 넘깁니다. onUnhandledRejectionIntegration은 AbortError를 무시해 서버가 꺼지지 않으므로 쓰지 않습니다.
    integrations: [onUncaughtExceptionIntegration()],
    beforeSend: (event, hint) => onlyAllowed(event, hint.originalException),
  });
}

/**
 * 보내도 되는 것만 골라 새로 만듭니다. Sentry가 모으는 항목이 늘어도 개인정보가 섞이지 않습니다.
 * 오류 메시지에는 SQL 값이나 토큰이 섞일 수 있어 이름, DB 오류 코드, 응답 상태로 바꾸고, 코드 위치도 메시지를 뺀 뒤 다시 읽습니다.
 */
function onlyAllowed(event: ErrorEvent, exception: unknown): ErrorEvent {
  const { type, event_id, timestamp, platform, level, environment, tags } = event;
  const frames = defaultStackParser(codeLocations(exception).join('\n'));
  const values = event.exception?.values?.map(({ type, mechanism }) => ({
    type,
    value: errorSummary(exception),
    mechanism: mechanism && { type: mechanism.type, handled: mechanism.handled },
    stacktrace: {
      frames: frames.map(({ filename, function: name, lineno, colno, in_app }) => ({
        filename,
        function: name,
        lineno,
        colno,
        in_app,
      })),
    },
  }));
  return { type, event_id, timestamp, platform, level, environment, tags, exception: { values } };
}
