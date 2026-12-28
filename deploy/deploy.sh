#!/bin/sh
# 새 이미지가 있으면 개발 서버에 배포합니다. deployer 컨테이너가 2분마다 실행합니다.
#   이미지 받기 → 마이그레이션 → 서버 교체 → 정상 확인. 실패하면 이전 이미지로 되돌립니다.
# 실패한 이미지는 다시 시도하지 않습니다. 다시 시도하려면 .last-image를 지웁니다. 기록은 deploy.log에 남습니다.
#   current: 지금 띄우는 이미지   stable: 마지막으로 정상 확인한 이미지   .recover: 되돌리기가 아직 안 끝났다는 표시
set -eu
cd "$(dirname "$0")"
REMOTE=ghcr.io/umc-11th-wellow/wellow-server:develop
LOCAL=wellow-server-dev
EDGE=wellow-server-dev_edge

log() { echo "$(date '+%F %T') $*" | tee -a deploy.log; }
image_id() { docker image inspect -f '{{.Id}}' "$1" 2>/dev/null || true; }
start() { docker compose up -d --wait --wait-timeout 90 api >>deploy.log 2>&1; }

# DB는 되돌리지 않습니다. 그래서 마이그레이션은 이전 버전 서버도 돌 수 있게 만듭니다(docs/CONVENTIONS.md 7장).
recover() {
  if [ -z "$(image_id "$LOCAL:stable")" ]; then log "되돌릴 이전 버전이 없습니다."; return 0; fi
  touch .recover
  docker tag "$LOCAL:stable" "$LOCAL:current"
  if start; then rm -f .recover; log "이전 버전으로 되돌림"; else log "되돌리기 실패. 2분 뒤 다시 시도합니다."; fi
}

# HTTPS를 받는 웹 서버는 따로 관리하는 컨테이너라, 다시 만들어지면 연결이 끊깁니다. 그래서 매번 확인합니다.
if [ -n "${EDGE_PROXY:-}" ] && docker network inspect "$EDGE" >/dev/null 2>&1; then
  if ! docker inspect -f '{{json .NetworkSettings.Networks}}' "$EDGE_PROXY" | grep -q "\"$EDGE\""; then
    if docker network connect "$EDGE" "$EDGE_PROXY"; then log "웹 서버 연결"; fi
  fi
fi

if ! docker pull -q "$REMOTE" >/dev/null; then
  echo "$(date '+%F %T') 이미지를 받지 못했습니다. 다음에 다시 봅니다."
  if [ -f .recover ]; then recover; fi
  exit 0
fi
new=$(image_id "$REMOTE")
if [ "$new" = "$(cat .last-image 2>/dev/null || true)" ]; then
  if [ -f .recover ]; then recover; fi
  exit 0
fi

commit=$(docker image inspect -f '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$REMOTE" | cut -c1-7)
log "배포 시작: $commit"
docker tag "$REMOTE" "$LOCAL:current"
if docker compose run --rm migrate >>deploy.log 2>&1 && start; then
  docker tag "$LOCAL:current" "$LOCAL:stable"
  rm -f .recover
  log "배포 완료: $commit"
else
  log "배포 실패: $commit"
  docker compose logs --no-log-prefix --tail 30 api >>deploy.log 2>&1 || true
  recover
fi
echo "$new" >.last-image

# 이름표가 떨어진 예전 웰로우 서버 이미지만 지웁니다.
docker image prune -f --filter label=org.opencontainers.image.title=wellow-server >/dev/null
