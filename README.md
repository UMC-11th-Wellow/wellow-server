# wellow-server

AI 음성 루틴 메이트 앱 **웰로우(Wellow)** 의 서버입니다. NestJS 12, TypeScript, PostgreSQL 18(pgvector), Redis 8, Drizzle ORM을 씁니다.

## 시작하기

[Node.js 24](https://nodejs.org)와 [Docker Desktop](https://www.docker.com/products/docker-desktop/)이 필요합니다.

```sh
corepack enable                 # pnpm을 쓸 수 있게 합니다. 권한 오류가 나면 관리자 터미널에서 실행합니다.
pnpm install
cp .env.example .env
docker compose up -d --wait     # 로컬 PostgreSQL과 Redis
pnpm db:migrate                 # 테이블 만들기
pnpm dev
```

`compose.yml`이 바뀐 커밋을 받으면 `docker compose up -d --wait`와 `pnpm db:migrate`를 다시 실행합니다. 데이터는 그대로 남습니다.

- 상태 확인: http://localhost:3000/v1/health
- API 문서: http://localhost:3000/docs (`.env`에 `DEV_TOOLS=true`일 때)
- 개발 서버: https://dev.wellow.kro.kr/docs (`develop`에 병합하면 자동 배포)

## 명령어

| 명령 | 하는 일 |
|---|---|
| `pnpm dev` | 개발 서버(저장하면 다시 시작) |
| `pnpm check` | 서식·린트·타입·테스트·빌드를 한 번에 검사. **PR을 올리기 전에 실행합니다** |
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
