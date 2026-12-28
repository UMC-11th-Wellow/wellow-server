# 협업 규칙

이슈 → 브랜치 → PR → 승인 → 병합 순서로 작업합니다. `main`과 `develop`에는 직접 푸시할 수 없습니다.

## 작업 순서

1. **이슈**를 템플릿으로 만들고 번호를 받습니다.
2. 최신 `develop`에서 **브랜치**를 만듭니다.

   ```sh
   git switch develop && git pull
   git switch -c feat/12-routine-create
   ```

3. 작게 나눠 커밋하고 푸시합니다.
4. `develop`으로 **PR**을 열고 "연결된 이슈" 칸에 `Closes #이슈번호`를 적습니다. 아직 작업 중이면 Draft로 엽니다. 담당자(Assignees)에는 올린 사람, 리뷰어(Reviewers)에는 기획 담당을 뺀 나머지 팀원이 자동으로 들어갑니다.
5. 자동 검사가 통과하고 **1명 이상이 승인**하면 병합합니다. 작업 브랜치는 자동으로 지워집니다.

## 브랜치

| 브랜치 | 쓰임 | 들어오는 길 |
|---|---|---|
| `main` | 배포한 코드 | `develop` 또는 `hotfix/*`에서 PR |
| `develop` | 다음 배포를 모으는 기본 브랜치 | 작업 브랜치에서 PR |
| `type/이슈번호-영문-이름` | 작업. 예: `feat/12-routine-create` | `develop`에서 만듦 |
| `hotfix/이슈번호-영문-이름` | 배포한 버전의 긴급 수정 | `main`에서 만듦 |

- 이름은 영문 소문자와 숫자를 하이픈(`-`)으로 잇습니다.
- `develop`을 따라잡을 때는 `git merge origin/develop`을 씁니다. 푸시한 브랜치에는 강제 푸시를 하지 않습니다.

## 커밋과 PR 제목

`<type>: <한글 요약>` 형식입니다. 예: `feat: 루틴 만들기 API 추가`

| type | 쓰임 |
|---|---|
| `feat` | 새 기능 |
| `fix` | 버그·보안 수정 |
| `refactor` | 동작은 그대로 두고 구조만 개선 |
| `perf` | 성능 개선 |
| `test` | 테스트 |
| `docs` | 문서 |
| `build` | 의존성, 빌드, Docker |
| `ci` | GitHub Actions |
| `chore` | 그 밖의 설정·정리 |
| `revert` | 되돌리기 |

- 요약은 50자 안팎으로 쓰고 마침표를 찍지 않습니다. 영역을 밝히려면 괄호로 붙입니다: `fix(db): 중복 저장 방지`
- 커밋 하나에는 한 가지 변화만 담습니다.
- `Co-Authored-By`, `Generated with …` 같은 AI 서명은 커밋, PR, 이슈에 넣지 않습니다.

## PR과 리뷰

- 한 PR에는 한 가지 목적만 담습니다. lock 파일, 마이그레이션을 뺀 변경이 400줄을 크게 넘으면 나눌 수 있는지 먼저 봅니다.
- 자동 검사: `verify`(서식·린트·타입·테스트·빌드·이미지 실행), `pr-rules`(브랜치 이름·PR 제목)
- 인증·결제·삭제·개인정보 코드는 개발자가 리뷰합니다.
- CodeRabbit(AI)이 PR마다 한 번만 의견을 답니다. 이후 수정 커밋에는 달지 않습니다. 참고용이며, 병합하려면 사람 1명의 승인이 필요합니다. 리뷰가 자동으로 시작되지 않으면 PR에 `@coderabbitai review`라고 댓글을 답니다.
- 리뷰는 사람이 아니라 변경에 대해 씁니다. 꼭 고칠 것과 제안(`nit:`)을 구분합니다.

| PR | 병합 버튼 |
|---|---|
| 작업 브랜치 → `develop` | **Squash and merge** (PR 제목이 커밋 메시지가 됩니다) |
| `develop`·`hotfix/*` → `main`, `main` → `develop` | **Create a merge commit** (두 브랜치의 기록이 어긋나지 않습니다) |

## 릴리즈

버전은 `vX.Y.Z`입니다. 호환을 깨면 X, 기능을 더하면 Y, 버그만 고치면 Z를 올립니다.

1. `package.json`의 `version`을 올리는 PR을 `develop`에 병합합니다.
2. `develop` → `main` PR을 엽니다. 제목은 `release: vX.Y.Z`이고, `version`과 다르면 `pr-rules`가 실패합니다.
3. 승인을 받아 **Create a merge commit**으로 병합합니다.
4. `main`에 태그를 붙입니다.

   ```sh
   git switch main && git pull
   git tag -a vX.Y.Z -m "release: vX.Y.Z"
   git push origin vX.Y.Z
   ```

운영 서버 배포는 아직 없습니다. 방식을 정하면 여기에 적습니다. 개발 서버는 `develop`에 병합하면 자동으로 배포됩니다([deploy/README.md](deploy/README.md)).

## 핫픽스

1. 이슈를 만들고 `main`에서 `hotfix/이슈번호-영문-이름` 브랜치를 만듭니다.
2. 재현 테스트와 수정, `package.json`의 Z 버전 올리기를 함께 넣어 `main`으로 PR을 엽니다. 제목은 `release: vX.Y.Z`입니다.
3. 병합한 뒤 릴리즈와 같은 방법으로 태그를 붙입니다.
4. 바로 `main` → `develop` PR을 열어 병합합니다. 빠뜨리면 다음 배포에서 수정이 사라집니다.

## 이슈와 라벨

- 템플릿: 새 기능, 버그 제보, 개발 작업, 명세 변경. 이슈 하나는 PR 하나로 닫히는 크기가 좋습니다.
- 종류(템플릿이 자동으로 붙임): `feature`, `bug`, `task`, `spec`
- 영역: `api`, `db`, `voice`, `security`
- 우선순위: `P0` 바로 처리, `P1` 주요 기능이 막힘, `P2` 불편하지만 우회 가능

## 올리지 않는 것

- API 키, 토큰, 서명 키, `.env`
- 이름, 이메일, 연락처, 실제 대화 내용, 녹음
- 보안 취약점은 이슈로 쓰지 않고 [비공개로 제보](https://github.com/UMC-11th-Wellow/wellow-server/security/advisories/new)합니다.
