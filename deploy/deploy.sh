#!/bin/sh
# 새 이미지가 있으면 개발 서버에 배포합니다. deployer 컨테이너가 runner의 신호를 받았을 때와 처음 켜질 때 실행합니다.
# 신호가 없을 때는 2분마다 `deploy.sh keep`으로 웹 서버 연결과 못 끝낸 되돌리기만 챙깁니다.
#   이미지 받기 → 마이그레이션 → API 교체 → Agent 교체. 정상이 아니면 둘 다 이전 이미지로 되돌립니다.
# 실패한 이미지는 다시 시도하지 않습니다. 다시 시도하려면 .last-image를 지웁니다. 기록은 deploy.log에 남습니다.
# 화면에 찍는 줄(log)은 공개된 GitHub Actions 기록에도 보입니다. 서버 로그나 비밀값은 deploy.log에만 남깁니다.
#   current: 지금 띄우는 이미지   stable: 마지막으로 정상 확인한 이미지   .recover: 되돌리기가 아직 안 끝났다는 표시
set -eu
cd "$(dirname "$0")"
REMOTE=ghcr.io/umc-11th-wellow/wellow-server:develop
LOCAL=wellow-server-dev
EDGE=wellow-server-dev_edge

log() { echo "$(date '+%F %T') $*" | tee -a deploy.log; }
image_id() { docker image inspect -f '{{.Id}}' "$1" 2>/dev/null || true; }
pull() {
  for wait in 10 30 0; do
    if docker pull -q "$REMOTE" >/dev/null; then return 0; fi
    sleep "$wait"
  done
  return 1
}
start() { docker compose up -d --wait --wait-timeout 90 api >>deploy.log 2>&1; }

# 통화가 끊기지 않게 새 Agent를 하나 더 띄우고, 정상이면 이전 Agent에는 끄라는 신호만 보내고 기다리지 않습니다.
# 신호를 받은 Agent는 새 통화를 받지 않고, 하던 통화를 마치면 꺼집니다. 꺼진 컨테이너는 다음 배포 때 지웁니다.
# 새 Agent가 정상이 아니면 그것만 지웁니다. 이전 Agent는 건드리지 않았으므로 되돌릴 것이 없습니다.
start_agent() {
  docker compose rm -f agent >>deploy.log 2>&1
  old=$(docker compose ps -aq agent)
  docker compose up -d --no-deps --no-recreate --scale agent=$(($(echo "$old" | grep -c .) + 1)) agent >>deploy.log 2>&1
  new_agent=$(docker compose ps -aq agent | grep -vxF "${old:-없음}")
  i=0
  while [ -n "$new_agent" ] && [ $i -lt 60 ]; do
    if [ "$(docker inspect -f '{{.State.Health.Status}}' "$new_agent")" = healthy ]; then
      for id in $old; do docker kill -s TERM "$id" >/dev/null 2>&1 || docker rm -f "$id" >/dev/null; done
      return 0
    fi
    sleep 2
    i=$((i + 1))
  done
  if [ -n "$new_agent" ]; then
    docker logs --tail 30 "$new_agent" >>deploy.log 2>&1
    docker rm -f "$new_agent" >/dev/null
  fi
  log "Agent가 정상으로 켜지지 않았습니다."
  return 1
}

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

if [ "${1:-}" = keep ]; then
  if [ -f .recover ]; then recover; fi
  exit 0
fi

if ! pull; then
  log "이미지를 받지 못했습니다. 다시 확인하려면 deployer를 다시 시작합니다."
  if [ -f .recover ]; then recover; fi
  exit 1
fi
new=$(image_id "$REMOTE")
if [ "$new" = "$(cat .last-image 2>/dev/null || true)" ]; then
  if [ -f .recover ]; then recover; fi
  if [ "$new" = "$(image_id "$LOCAL:stable")" ]; then log "이미 배포한 이미지입니다."; exit 0; fi
  log "이미 실패한 이미지라 다시 배포하지 않습니다."
  exit 1
fi

commit=$(docker image inspect -f '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$REMOTE" | cut -c1-7)
log "배포 시작: $commit"
docker tag "$REMOTE" "$LOCAL:current"
if docker compose run --rm migrate >>deploy.log 2>&1 && start && start_agent; then
  docker tag "$LOCAL:current" "$LOCAL:stable"
  rm -f .recover
  result=0
  log "배포 완료: $commit"
else
  result=1
  log "배포 실패: $commit"
  docker compose logs --no-log-prefix --tail 30 api >>deploy.log 2>&1 || true
  recover
fi
echo "$new" >.last-image

# 이름표가 떨어진 예전 웰로우 서버 이미지만 지웁니다.
docker image prune -f --filter label=org.opencontainers.image.title=wellow-server >/dev/null || true
exit "$result"
