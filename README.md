# wellow-server

AI 음성 루틴 메이트 앱 **웰로우(Wellow)** 의 서버입니다. NestJS 12, TypeScript, PostgreSQL 18, Redis 8, Drizzle ORM을 씁니다.

## 시작하기

[Node.js 24](https://nodejs.org)와 [Docker Desktop](https://www.docker.com/products/docker-desktop/)이 필요합니다.

```sh
corepack enable                 # pnpm을 쓸 수 있게 합니다. 권한 오류가 나면 관리자 터미널에서 실행합니다.
pnpm install
cp .env.example .env
docker compose up -d --wait     # 로컬 PostgreSQL, Redis, LiveKit
pnpm db:migrate                 # 테이블 만들기
pnpm dev
```

- 상태 확인: http://localhost:3000/v1/health
- API 문서: http://localhost:3000/docs (`.env`에 `DEV_TOOLS=true`일 때)
- 개발 서버: https://dev.wellow.kro.kr/docs (`develop`에 병합하면 자동 배포)

## 웰리(Agent) 켜기

통화방에 들어가 듣고 말하는 프로그램입니다. API 서버와 코드와 이미지는 같고 켜는 명령만 다릅니다. 통화를 만들 때만 켜면 됩니다.

```sh
pnpm agent          # pnpm dev가 만든 dist/를 씁니다. 코드를 고치면 다시 켭니다.
pnpm agent:check    # 다른 터미널에서. 방을 만들고 웰리를 불러 들어오는지 봅니다.
```

`registered worker`가 나온 뒤에 확인합니다. 처음 켤 때는 준비하는 데 10초 넘게 걸릴 수 있습니다. 지금은 방에 들어가기만 하고 말은 하지 않습니다.

## 명령어

| 명령 | 하는 일 |
|---|---|
| `pnpm dev` | 개발 서버(저장하면 다시 시작) |
| `pnpm check` | 서식·린트·타입·테스트·빌드를 한 번에 검사. **PR을 올리기 전에 실행합니다** |
| `pnpm agent` | 웰리(Agent) 켜기 |
| `pnpm agent:check` | 켜 둔 웰리가 통화방에 들어오는지 확인 |
| `pnpm format` | 서식 자동 정리 |
| `pnpm test` | 테스트. `pnpm test:watch`는 저장할 때마다 실행 |
| `pnpm db:generate` | `src/db/schema/`를 바꾼 뒤 마이그레이션 SQL 만들기 |
| `pnpm db:migrate` | 마이그레이션을 DB에 적용 |

## 문서

- [CONTRIBUTING.md](CONTRIBUTING.md): 이슈, 브랜치, 커밋, PR, 릴리즈
- [docs/CONVENTIONS.md](docs/CONVENTIONS.md): 코드 컨벤션
- [deploy/README.md](deploy/README.md): 개발 서버 배포
- [AGENTS.md](AGENTS.md): AI 도구 작업 지침

앱 저장소는 [wellow-app](https://github.com/UMC-11th-Wellow/wellow-app)입니다.
