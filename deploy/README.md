# 개발 서버 배포

`develop`에 병합하면 `https://dev.wellow.kro.kr`에 자동으로 배포됩니다. 병합부터 반영까지 10분 안팎입니다. 운영 서버가 아니므로 지워져도 되는 데이터만 넣습니다.

- 상태 확인: https://dev.wellow.kro.kr/v1/health
- API 문서: https://dev.wellow.kro.kr/docs

## 배포 순서

1. CI의 `verify`가 코드를 검사하고, 이미지를 만들어 실제 DB와 함께 띄워 봅니다.
2. 통과한 `develop` 커밋만 `publish`가 GHCR에 올립니다: `ghcr.io/umc-11th-wellow/wellow-server:develop`
3. 개발 서버의 `deployer`가 2분마다 새 이미지를 확인하고 `deploy.sh`를 실행합니다.
4. 마이그레이션을 적용하고 서버를 바꾼 뒤 정상인지 확인합니다. 실패하면 마지막으로 정상이었던 이미지로 되돌립니다.

서버가 이미지를 가져가는 방식이라 GitHub에 서버 접속 정보를 두지 않습니다. 교체하는 몇 초 동안은 503이 나올 수 있습니다.

## 알아 둘 것

- **새 환경 변수를 추가하면 병합하기 전에 개발 서버의 `.env`에 먼저 넣습니다.** 필수 값이 없으면 서버가 시작하지 못해 이전 버전으로 되돌아갑니다. `.env`는 인프라 담당에게 요청합니다.
- **DB는 되돌리지 않습니다.** 마이그레이션은 지금 돌고 있는 버전의 서버도 계속 돌 수 있게 만듭니다([CONVENTIONS.md 7장](../docs/CONVENTIONS.md#7-데이터베이스)).
- 실패한 이미지는 다시 시도하지 않습니다. 고쳐서 다시 병합합니다. 배포는 됐지만 버그가 있으면 그 PR을 되돌리는 PR을 병합합니다.
- 이 폴더의 파일은 자동으로 반영되지 않습니다. 병합한 코드가 서버의 Docker 권한을 바로 쓰지 못하게 하기 위해서입니다. 바꾸면 인프라 담당이 확인하고 서버에 복사합니다.

## 처음 설치하기

Docker가 있는 서버의 빈 폴더에 `compose.yml`, `deploy.sh`, `.env.example`을 복사한 뒤 그 폴더에서 실행합니다.

```sh
cp .env.example .env && chmod 600 .env      # DB_PASSWORD, REDIS_PASSWORD, EDGE_PROXY를 채웁니다
mkdir -p .docker && chmod 700 .docker
docker --config "$PWD/.docker" login ghcr.io -u <GitHub 아이디>   # read:packages만 있는 토큰
docker compose up -d deployer
```

HTTPS는 서버에서 따로 도는 Caddy가 받습니다. `deployer`가 Caddy를 전용 네트워크(`wellow-server-dev_edge`)에 연결하므로 Caddy에는 아래 설정만 더합니다. DB와 Redis는 이 네트워크에 없습니다.

```caddy
https://dev.wellow.kro.kr {
    tls <인증서> <개인 키>
    reverse_proxy wellow-server-dev:3000
}
```

## 운영 명령

배포 폴더에서 실행합니다.

| 할 일 | 명령 |
|---|---|
| 배포 기록 | `cat deploy.log` |
| 서버 로그 | `docker compose logs --tail 100 api` |
| 자동 배포 멈추기·다시 켜기 | `docker compose stop deployer` · `docker compose start deployer` |
| 실패한 이미지 다시 시도 | `rm .last-image` |
| `.env`를 바꾼 뒤 적용 | `docker compose exec deployer flock .lock docker compose up -d --wait api` (배포 중이면 끝난 뒤 적용) |
| `EDGE_PROXY`를 바꾼 뒤 적용 | `docker compose up -d deployer` |
