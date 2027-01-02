# 코드 컨벤션

바꾸고 싶은 규칙은 이슈로 제안합니다. 합의하면 이 문서와 도구 설정을 같은 PR에서 고칩니다.

**(자동)** 이 붙은 규칙은 `pnpm check`가 잡고, 나머지는 리뷰에서 봅니다.

## 1. 원칙

1. 읽기 쉬운 코드가 먼저입니다. 영리한 한 줄보다 평범한 세 줄이 낫습니다.
2. 같은 규칙은 한 곳에만 둡니다.
3. 필요해졌을 때 만듭니다. 미리 추상화하지 않습니다.

## 2. 폴더 구조

```
src/
  main.ts           서버 시작
  app.module.ts     모듈 모음
  app.setup.ts      공통 설정(경로 앞부분 /v1, 응답 형식, 요청 검증, API 문서)
  config/env.ts     환경 변수
  common/           여러 기능이 함께 쓰는 코드
  db/schema/        DB 테이블(주제별 파일)
  agent/            통화방에 들어가는 웰리. API 서버와 따로 켜집니다
  <기능>/           기능 하나에 폴더 하나
test/               여러 기능을 이어서 확인하는 테스트
```

기능 폴더에는 그 기능의 파일을 모두 모읍니다.

```
src/routines/
  routines.module.ts
  routines.controller.ts    요청을 받고 응답을 줍니다. 규칙과 쿼리는 넣지 않습니다.
  routines.service.ts       규칙과 쿼리
  routines.schema.ts        요청·응답 zod 스키마
  routines.success.ts       이 기능의 성공 코드와 문구
  routines.errors.ts        이 기능의 오류 코드와 문구
  routines.service.spec.ts  테스트
```

다른 기능의 코드가 필요하면 그 모듈이 `exports`로 공개한 서비스를 씁니다.

폴더 이름은 아래처럼 맞춥니다. 폴더는 그 기능을 만들 때 만듭니다.

| 폴더 | 맡는 일 | 주로 쓰는 테이블(`src/db/schema/`) |
|---|---|---|
| `auth` | 로그인, 로그아웃, 탈퇴 | `users.ts` |
| `me` | 내 정보, 동의, 기기, 알림 설정 | `users.ts` `consents.ts` `notifications.ts` |
| `home` | 홈 화면 | 여러 기능의 서비스 |
| `routines` | 루틴 | `routines.ts` |
| `checkins` | 체크, 하루 제출, 글 회고 | `routines.ts` |
| `calls` | 통화 | `calls.ts` |
| `memories` | 웰리의 기억 | `memories.ts` |
| `adjustments` | 루틴 조정 | `adjustments.ts` |
| `records` | 달력, 주간 리포트, 기념품, 앨범 | `records.ts` |
| `notifications` | 알림함, 아침 인사 | `notifications.ts` |
| `subscriptions` | 구독, 결제 | `subscriptions.ts` |
| `app-status` | 앱 상태(점검, 업데이트, 고객지원) | 없음(환경 변수) |
| `legal` | 약관·동의 문서 | `consents.ts` |

## 3. 이름

| 대상 | 규칙 | 예 |
|---|---|---|
| 파일·폴더 | kebab-case, `이름.역할.ts` | `routines.service.ts` |
| 변수·함수 | camelCase | `findRoutine` |
| 클래스·타입 | PascalCase | `RoutinesService` |
| zod 스키마 | PascalCase + `Schema` | `CreateRoutineSchema` |
| 환경 변수·주입 토큰·오류 코드 | UPPER_SNAKE_CASE | `DB_HOST`, `DB`, `NOT_FOUND` |
| DB 테이블·컬럼 | snake_case, 테이블은 복수형 | `routines.created_at` |
| API 경로 | 소문자 복수 명사, 단어는 `-`로 연결 | `/v1/routine-logs` |
| JSON 필드 | camelCase | `createdAt` |

- 참·거짓 값은 `is`, `has`, `can`, `should`로 시작합니다.
- 줄임말은 `id`, `url`처럼 널리 쓰는 것만 씁니다.

## 4. TypeScript

- 서식은 Prettier가 정합니다. **(자동)**
- `any`, `!`(null 아님 단언), `==`, `console`은 쓰지 않습니다. **(자동)**
- Promise는 `await`하거나 `void`로 의도를 밝힙니다. **(자동)**
- 타입만 가져올 때는 `import type`을 씁니다. 생성자로 주입받는 클래스는 실행할 때 필요하므로 `import`로 가져옵니다.
- 상대 경로 import에는 `.js`를 붙입니다: `import { DB } from '../db/db.module.js'` **(자동)**
- `enum` 대신 `z.enum`이나 문자열 유니온을 씁니다.
- 주석에는 코드만 봐서는 알 수 없는 이유를 적습니다.

## 5. 요청과 응답

요청은 반드시 zod 스키마로 검증합니다. 응답 스키마도 적으면 `/docs`에 그대로 나옵니다. `/docs`에서 바로 요청을 보내 볼 수 있게 예시와 오류도 적습니다.

```ts
@Post()
@ApiOperation({ summary: '루틴 만들기 (F3-02, F3-03)', description: '이름만 알아서는 모르는 규칙을 적습니다.' })
@ApiSuccess('ROUTINE_CREATE_SUCCESS', RoutineSchema, '만든 루틴')
@ApiErrors({ ROUTINE_LIMIT_REACHED: '이미 10개가 있음' })
create(@Body({ schema: CreateRoutineSchema }) body: CreateRoutine): Promise<Routine> {
  return this.routines.create(body);
}
```

성공과 실패는 필드가 같습니다. 성공이면 컨트롤러가 돌려준 값이 `result`에 담깁니다.

```json
{ "isSuccess": true, "code": "ROUTINE_CREATE_SUCCESS", "message": "루틴을 만들었어요.", "result": { "id": "..." } }
```

- 값의 예시는 스키마에 적습니다: `z.string().meta({ description: '루틴 이름', example: '물 마시기' })`. 정해진 값(`z.enum`)과 날짜의 예시는 저절로 채워집니다. 설명은 모든 필드에 적습니다. **(자동)**
- 정해진 항목이 모두 오는 목록은 예시에도 모든 항목을 적습니다(예: 동의 항목 7개).
- `summary` 끝에는 이 API를 쓰는 화면 번호(Figma V2 프레임 이름)를 적습니다. 화면이 없는 API에는 적지 않습니다.
- `@ApiErrors`에는 그 API에서만 나는 오류를 언제 나는지와 함께 적습니다. 형식 오류, 속도 제한, 점검, 서버 오류처럼 공통인 것은 `src/common/api-docs.ts`가 넣습니다. DB도 Redis도 쓰지 않는 API에는 `@ApiWithoutDb()`를 붙여 연결 오류(503)를 뺍니다.
- 태그는 하나만 붙이고, 새 태그는 `src/common/api-docs.ts`의 `TAGS`에 설명과 함께 더합니다. **(자동)**
- 컨트롤러는 `result`에 들어갈 값만 돌려줍니다. 나머지는 `@ApiSuccess`에 적은 코드대로 `src/common/response.ts`가 붙입니다. HTTP 상태도 이 코드가 정하므로 `@HttpCode`를 따로 적지 않습니다.
- 성공의 상태, `code`, `message`는 `*.success.ts`에 정의합니다. 조회는 `src/common/common.success.ts`의 `OK`를 쓰고, 만들기·바꾸기·지우기는 그 폴더(`src/auth/auth.success.ts`)에 `<기능>_<동작>_SUCCESS`로 더합니다.
- 앱은 성공인지를 `isSuccess`로 판단합니다. 성공 안에서 갈리는 경우는 코드를 늘리지 않고 `result`의 값으로 알립니다.
- 돌려줄 내용이 없으면 `result`는 `null`입니다. 본문이 없는 204는 쓰지 않습니다.
- `/docs`가 앱과의 약속입니다. API 문서를 따로 만들지 않습니다.
- 이미 배포한 API에는 추가만 합니다. 필드를 지우거나 이름·의미를 바꿔야 하면 나눠서 배포합니다.
- DB 행을 그대로 돌려주지 않고 필요한 필드만 골라 내보냅니다.
- 클래스는 생성자 타입만 적으면 주입됩니다. 클래스가 아닌 값은 토큰을 씁니다: `@Inject(DB) private readonly db: Db`

## 6. 오류

오류도 성공과 같은 필드로 답합니다. `src/common/errors.ts`가 만듭니다.

```json
{ "isSuccess": false, "code": "NOT_FOUND", "message": "찾을 수 없어요.", "result": null }
```

- 오류의 상태, `code`, `message`는 `*.errors.ts`에 정의합니다. 여러 기능이 쓰면 `src/common/common.errors.ts`, 한 기능의 것이면 그 폴더(`src/auth/auth.errors.ts`)입니다. 던지는 곳에서 직접 적지 않습니다.
- 새 `*.errors.ts`를 만들면 `src/common/error-codes.ts`에서, 새 `*.success.ts`는 `src/common/success-codes.ts`에서 합칩니다. 빠뜨리거나 같은 `code`를 두 번 정의하면 테스트가 실패합니다. **(자동)**
- 앱에 알려야 하는 실패는 정의한 이름으로 던집니다: `throw new AppError('NOT_FOUND')`. 없는 이름을 쓰면 타입 검사에서 걸립니다. **(자동)**
- 새 오류가 필요하면 맞는 파일에 한 줄을 더합니다: `ROUTINE_LIMIT_REACHED: { status: 409, message: '루틴은 10개까지 만들 수 있어요.' }`
- 앱이 더 알아야 할 내용은 두 번째 값으로 넘기면 `result`에 들어갑니다. 그 모양은 `resultExample`에 적어 `/docs`에 나오게 합니다. 요청이 스키마와 다르면(`VALIDATION_ERROR`) 틀린 위치가 들어갑니다.
- HTTP 상태 코드도 그대로 씁니다. 실패를 200으로 보내지 않습니다.
- 컨트롤러에서 오류 응답을 직접 만들지 않습니다. 던지면 공통 필터가 형식을 맞추고 로그를 남깁니다.
- 모든 요청에는 `requestId`가 붙습니다. 응답 헤더 `X-Request-Id`와 서버 로그의 값이 같아 문의가 오면 그 값으로 찾습니다.
- 앱은 `code`로 판단합니다. `message`는 바꿔도 되지만 배포한 `code`는 바꾸지 않습니다.
- `message`는 사용자가 읽을 수 있는 해요체로 쓰고, SQL이나 내부 정보를 넣지 않습니다.
- 다른 사용자의 데이터를 요청하면 403이 아니라 404로 답합니다. 데이터가 있는지도 알려 주지 않기 위해서입니다.
- 빈 `catch`로 오류를 숨기지 않습니다.

## 7. 데이터베이스

1. `src/db/schema/`에서 주제에 맞는 파일을 고칩니다. `createdAt`처럼 쓰면 DB에는 `created_at`으로 만들어집니다.
2. `pnpm db:generate`로 SQL을 만들고 직접 읽어 봅니다.
3. `pnpm db:migrate`로 적용합니다.

- `develop`에 병합한 마이그레이션 파일은 고치거나 지우지 않습니다.
- 배포할 때 서버보다 먼저 적용되고 자동으로 되돌리지 않습니다. 지금 배포되어 돌고 있는 버전의 서버도 계속 돌 수 있게 만듭니다.
- 컬럼 삭제와 이름 변경은 두 번에 나눕니다. 새 컬럼을 먼저 추가해 배포하고, 옛 컬럼은 그것을 쓰지 않는 버전이 실제로 배포된 것을 확인한 뒤 지웁니다.
- 사용자 데이터 쿼리에는 항상 `userId` 조건을 넣습니다.
- 사용자 데이터 테이블은 `users`에 `ON DELETE CASCADE`로 연결해 탈퇴할 때 함께 지워지게 합니다.
- 정해진 값만 받는 컬럼은 `TONES`처럼 목록을 한 번만 적고 `oneOf`로 제약을 겁니다. 요청 검증(zod)도 그 목록을 씁니다.
- 여러 테이블을 함께 바꾸면 트랜잭션으로 묶습니다.
- SQL에 값을 문자열로 이어 붙이지 않습니다. Drizzle이나 `sql` 템플릿으로 넘깁니다.

## 8. 시간

- DB에는 `timestamptz`(UTC)로 저장하고 API에는 ISO 8601(`2026-12-23T03:04:05.000Z`)로 내보냅니다.
- 웰로우의 하루는 사용자 시간대 **새벽 4시**에 바뀝니다. 새벽 2시의 체크인은 전날 기록입니다. 날짜는 `src/common/service-date.ts`로만 계산합니다.
- 시간에 따라 달라지는 함수는 현재 시각을 인자로 받습니다. 테스트에서 시간을 고정하기 위해서입니다.

## 9. 환경 변수와 외부 서비스

- 환경 변수는 `src/config/env.ts`에서만 읽습니다. 새 변수는 `EnvSchema`, `.env.example`, `deploy/.env.example`에 함께 추가합니다.
- `DEV_TOOLS=true`는 API 문서(`/docs`)를 열고 `localhost` 웹 화면의 호출을 허용합니다. 개발용이며 운영 서버에서는 켜지 않습니다.
- LLM, 음성, 푸시, 결제 같은 외부 서비스는 인터페이스 하나에 실제 구현과 가짜 구현을 둡니다.
- 유료 API의 실제 구현은 `PROVIDERS=real`과 `ALLOW_PAID_APIS=1`이 둘 다 있을 때만 씁니다.

## 10. 로그와 보안

- 로그는 Nest `Logger`로 남깁니다. `userId`, `requestId` 같은 식별자와 상태만 적고 대화 내용, 이메일, 토큰은 적지 않습니다.
- 예상 못 한 오류와 서버가 꺼지는 오류만 Sentry로 갑니다(`src/common/sentry.ts`). 코드에서 일부러 던진 오류(`AppError`, 4xx)는 가지 않습니다. 다만 `SERVICE_UNAVAILABLE`은 DB·Redis나 외부 서비스의 장애라 알아채야 하므로 Sentry로도 보냅니다. 원인 오류가 있으면 `{ cause }`로 함께 넘깁니다. 응답 헤더의 `X-Request-Id`를 `requestId` 태그로 검색하면 찾을 수 있습니다.
- 환경 변수가 틀려 서버가 켜지지 못한 오류는 Sentry를 켜기 전에 나므로 Sentry로 가지 않습니다. 배포 로그에서 확인합니다.
- 통화 후 처리처럼 요청 밖에서 도는 작업은 오류를 `catch`로 처리하면 Sentry로 가지 않습니다. 그 자리에서 `captureException(error, { tags: { callId } })`를 직접 부릅니다.
- Agent(`src/agent/`)에서 난 오류는 LiveKit이 메시지까지 로그에 남깁니다. `welly.ts`처럼 `errorSummary`로 종류만 남겨 던집니다.
- Sentry에는 오류 이름과 클래스 이름, DB 오류 코드, 외부 API의 응답 상태(숫자), 코드 위치, `requestId`·`callId` 같은 식별자 태그만 보냅니다. 항목을 더하려면 개인정보가 없는지 먼저 확인합니다.
- 토큰을 검증할 때는 알고리즘, 발급자, 대상을 모두 확인합니다.
- 로그인처럼 반복 시도를 막아야 하는 API에는 속도 제한을 둡니다: `@LimitPerIp(10)`(1분에 IP마다 10번).
- 점검 중에는 모든 API가 503으로 막힙니다. 점검 중에도 답해야 하면 `@AllowDuringMaintenance()`를 붙입니다.
- 모든 API는 로그인이 필요합니다(`src/auth/auth.guard.ts`). 로그인한 사용자는 `@CurrentUser() user: LoginUser`로 받습니다. 로그인 없이 쓰는 API에만 `@Public()`을 붙입니다.
- 필수 동의를 마치지 않은 사용자는 403으로 막힙니다. 동의 전에도 써야 하는 API에만 `@AllowWithoutConsent()`를 붙입니다.
- 로그인 없이 쓸 수 있는 API를 만들면 이유를 PR에 적습니다.

## 11. 테스트

- 기능 테스트는 코드 옆에 `이름.spec.ts`로, 여러 기능을 잇는 테스트는 `test/이름.e2e-spec.ts`로 둡니다.
- 테스트 이름은 동작을 한국어 문장으로 씁니다: `it('남의 루틴을 요청하면 404를 준다')`
- DB를 쓰는 테스트는 `test/db.ts`의 `createTestDb()`를 씁니다. Docker 없이 실제 마이그레이션을 적용한 PostgreSQL이 메모리에서 돕니다.
- 새 API는 정상, 잘못된 입력, 로그인 안 함, 다른 사용자의 데이터를 확인합니다.
- 실제 외부 서비스와 유료 API는 부르지 않습니다.
