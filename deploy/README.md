# 개발 서버 배포

`develop`에 병합하면 `https://dev.wellow.kro.kr`에 자동으로 배포됩니다. 병합부터 반영까지 10분 안팎입니다. 운영 서버가 아니므로 지워져도 되는 데이터만 넣습니다.

- 상태 확인: https://dev.wellow.kro.kr/v1/health
- API 문서: https://dev.wellow.kro.kr/docs

## 배포 순서

1. CI의 `verify`가 코드를 검사하고, 이미지를 만들어 실제 DB와 함께 띄워 봅니다.
2. 통과한 `develop` 커밋만 `publish`가 GHCR에 올립니다: `ghcr.io/umc-11th-wellow/wellow-server:develop`
3. 이미지가 올라가면 개발 서버의 `runner`가 `deploy` 작업을 받아 신호를 남기고, `deployer`가 바로 새 이미지를 확인해 `deploy.sh`를 실행합니다. 신호가 없으면 이미지를 확인하지 않습니다. 배포와 정상 확인 결과는 GitHub Actions의 `deploy` 작업에 나옵니다.
4. 마이그레이션을 적용하고 API, Agent 순서로 바꾸며 정상인지 확인합니다. 실패하면 둘 다 마지막으로 정상이었던 이미지로 되돌립니다.

서버가 GitHub로 먼저 연결하는 방식이라 GitHub에 서버 접속 정보를 두지 않고 포트도 열지 않습니다. 교체하는 몇 초 동안은 503이 나올 수 있습니다.

## 통화 서버

| 컨테이너 | 하는 일 | 바뀌는 때 |
|---|---|---|
| `wellow-server-dev`의 `agent` | 통화방에 들어가는 웰리. API와 같은 이미지 | 배포할 때마다 |
| `wellow-livekit`의 `livekit` | 앱과 웰리 사이에서 소리를 전달 | 직접 바꿀 때만 |

- 앱이 접속하는 주소는 `wss://dev.wellow.kro.kr`입니다. 소리도 TCP 443으로 들어옵니다. 개발 서버는 밖에서 UDP가 들어오지 않아, 인터넷이 불안하면 소리가 밀릴 수 있습니다.
- **통화 중에 배포해도 그 통화는 끊기지 않습니다.** 새 Agent를 먼저 띄우고, 이전 Agent는 하던 통화를 마친 뒤 꺼집니다(최대 11분). 그동안 `agent`가 두 개로 보입니다.
- LiveKit을 다시 켜면 진행 중인 통화가 모두 끊깁니다.
- 메모리는 Agent가 대기할 때 약 0.6GB입니다. 배포하는 동안에는 두 개만큼 씁니다.

## 알아 둘 것

- **새 환경 변수를 추가하면 병합하기 전에 개발 서버의 `.env`에 먼저 넣습니다.** 필수 값이 없으면 서버가 시작하지 못해 이전 버전으로 되돌아갑니다. `.env`는 인프라 담당에게 요청합니다.
- **DB는 되돌리지 않습니다.** 마이그레이션은 지금 돌고 있는 버전의 서버도 계속 돌 수 있게 만듭니다([CONVENTIONS.md 7장](../docs/CONVENTIONS.md#7-데이터베이스)).
- 실패한 이미지는 다시 시도하지 않습니다. 고쳐서 다시 병합합니다. 배포는 됐지만 버그가 있으면 그 PR을 되돌리는 PR을 병합합니다.
- 이 폴더의 파일은 자동으로 반영되지 않습니다. 병합한 코드가 서버의 Docker 권한을 바로 쓰지 못하게 하기 위해서입니다. 바꾸면 인프라 담당이 확인하고 서버에 복사합니다.

## 처음 설치하기

Docker가 있는 서버의 빈 폴더에 `compose.yml`, `deploy.sh`, `runner-guard.sh`, `.env.example`, `livekit/`을 복사한 뒤 그 폴더에서 실행합니다.

```sh
cp .env.example .env && chmod 600 .env      # DB_PASSWORD, REDIS_PASSWORD, JWT_SECRET, LIVEKIT_*, EDGE_PROXY를 채웁니다
mkdir -p .docker && chmod 700 .docker
docker --config "$PWD/.docker" login ghcr.io -u <GitHub 아이디>   # read:packages만 있는 토큰
docker network create --internal wellow-server-dev_edge --label com.docker.compose.project=wellow-server-dev --label com.docker.compose.network=edge
(cd livekit && cp .env.example .env && chmod 600 .env)   # 값을 모두 채웁니다
docker compose --project-directory livekit up -d       # Agent보다 먼저 켭니다
docker compose up -d deployer

# 실행기 등록(한 번만). 토큰은 GitHub 저장소 Settings → Actions → Runners → New에서 받습니다(1시간 유효).
docker compose run --rm runner ./config.sh --url https://github.com/UMC-11th-Wellow/wellow-server \
  --name wellow-dev --no-default-labels --labels wellow-dev --unattended --token <토큰>
docker compose up -d runner
```

공개 저장소라 외부 PR도 이 실행기를 지정할 수 있습니다. 그래서 `runner`에는 Docker 권한과 비밀값을 주지 않고, `runner-guard.sh`가 `develop`의 `ci`가 아닌 작업을 거부합니다. `runner`에 `docker.sock`이나 `.env`를 연결하지 않습니다.

HTTPS는 서버에서 따로 도는 Caddy가 받습니다. `deployer`가 Caddy를 전용 네트워크(`wellow-server-dev_edge`)에 연결하므로 Caddy에는 아래 설정만 더합니다. DB와 Redis는 이 네트워크에 없습니다.

```caddy
https://dev.wellow.kro.kr {
    tls <인증서> <개인 키>
    reverse_proxy /rtc* wellow-livekit:7880
    reverse_proxy wellow-server-dev:3000
}
```

LiveKit의 소리는 HTTPS가 아니라서 Caddy 앞의 HAProxy가 443에서 가려내 `wellow-livekit:443`으로 넘깁니다.

```haproxy
tcp-request inspect-delay 2s
acl webrtc_tcp req.payload(6,4) -m bin 2112a442
tcp-request content accept if webrtc_tcp
use_backend wellow_livekit if webrtc_tcp
```

## 운영 명령

배포 폴더에서 실행합니다.

| 할 일 | 명령 |
|---|---|
| 배포 기록 | `cat deploy.log` |
| 서버 로그 | `docker compose logs --tail 100 api` (웰리는 `agent`) |
| LiveKit 로그 | `docker logs --tail 100 wellow-livekit-livekit-1` |
| 자동 배포 멈추기·다시 켜기 | `docker compose stop deployer` · `docker compose start deployer` |
| 놓친 신호 다시 확인 | `docker compose restart deployer` (또는 GitHub Actions에서 `deploy` 작업 다시 실행) |
| 실패한 이미지 다시 시도 | `rm .last-image && docker compose restart deployer` |
| DB 비밀번호 바꾸기 | `docker compose exec db psql -U wellow -c '\password'`로 DB에서 먼저 바꾸고, `.env`의 `DB_PASSWORD`도 같은 값으로 고친 뒤 아래 명령으로 적용합니다. `.env`만 바꾸면 API가 DB에 접속하지 못합니다. 그때는 `.env`를 이전 값으로 되돌려 다시 적용합니다. |
| `.env`를 바꾼 뒤 적용 | `docker compose exec deployer flock .lock docker compose up -d --wait api agent` (진행 중인 통화가 있으면 끝날 때까지 기다립니다. 배포 중이면 끝난 뒤 적용) |
| `EDGE_PROXY`를 바꾼 뒤 적용 | `docker compose up -d deployer` |
