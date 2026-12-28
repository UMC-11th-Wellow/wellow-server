#!/bin/bash
# 실행기가 작업을 시작하기 직전에 실행합니다. develop에 병합된 ci 작업만 허용합니다.
# 공개 저장소라 외부 PR도 이 실행기를 지정할 수 있어, 그런 작업은 단계를 하나도 실행하지 못하게 바로 끝냅니다.
repo=UMC-11th-Wellow/wellow-server
if [ "$GITHUB_REPOSITORY" = "$repo" ] &&
  [ "$GITHUB_EVENT_NAME" = push ] &&
  [ "$GITHUB_REF" = refs/heads/develop ] &&
  [ "$GITHUB_WORKFLOW_REF" = "$repo/.github/workflows/ci.yml@refs/heads/develop" ]; then
  exit 0
fi
echo "허용하지 않은 작업입니다: $GITHUB_EVENT_NAME $GITHUB_REF"
# 실패로만 끝내면 always() 단계가 실행될 수 있어 작업 프로세스를 종료합니다.
for p in /proc/[0-9]*; do
  if [ "$(cat "$p/comm" 2>/dev/null)" = Runner.Worker ]; then kill -9 "${p#/proc/}"; fi
done
exit 1
