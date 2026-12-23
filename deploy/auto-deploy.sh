#!/bin/bash
# 서버에서 1분마다 실행된다 (portfolio-deploy.timer). GitHub 의 prd 브랜치에 새 커밋이 있으면 받아서 배포한다.
# 빌드가 실패하면 지금 사이트를 그대로 두고, 띄운 뒤 응답이 없으면 이전 버전으로 되돌린다 (DB 마이그레이션은 되돌리지 않는다).
# 실패한 커밋은 다시 시도하지 않는다. 다시 하려면: rm /var/lib/portfolio-deploy/failed
set -uo pipefail
umask 022
APP=${APP_DIR:-/srv/portfolio}
STATE=${STATE_DIR:-/var/lib/portfolio-deploy}
URL=${CHECK_URL:-http://127.0.0.1:3000/}

mkdir -p "$STATE"
exec 9>"$STATE/lock"
flock -n 9 || exit 0
cd "$APP" || exit 1

git fetch -q origin +refs/heads/prd:refs/remotes/origin/prd || exit 1
new=$(git rev-parse refs/remotes/origin/prd)
old=$(git rev-parse HEAD)
[ "$new" = "$(cat "$STATE/deployed" 2>/dev/null)" ] && exit 0
[ "$new" = "$(cat "$STATE/failed" 2>/dev/null)" ] && exit 0

start() {
  docker compose up -d --wait --wait-timeout 180 </dev/null || return 1
  # Caddyfile 은 파일 하나만 연결돼 있어, 바뀌면 컨테이너를 다시 만들어야 읽는다
  git diff --quiet "$old" "$new" -- Caddyfile || docker compose up -d --force-recreate --no-deps caddy </dev/null || return 1
  for _ in $(seq 15); do curl -fsS -m 5 -o /dev/null "$URL" && return 0; sleep 2; done
  return 1
}
# 이미지에 꼬리표를 단다: 배포 전에 지금 이미지를 previous 로 남기고, 실패하면 그것을 다시 쓴다
tag() { for s in backend frontend; do docker tag "portfolio-$s:$1" "portfolio-$s:$2" || return 1; done; }
fail() { echo "$new" > "$STATE/failed"; echo "실패: $1 (${new:0:7}). 지금 버전: $(git rev-parse --short HEAD)"; exit 1; }

echo "배포 시작: ${old:0:7} -> ${new:0:7}"
tag latest previous || fail '이전 이미지 보관'
git checkout -q --detach "$new" || fail '코드 받기'
if ! docker compose build -q </dev/null; then
  git checkout -q --detach "$old"
  tag previous latest
  fail '빌드. 사이트는 그대로예요'
fi
if ! start; then
  docker compose logs --tail 40 backend frontend </dev/null
  git checkout -q --detach "$old"
  tag previous latest && start || echo '이전 버전으로 되돌리지 못했어요. 직접 확인해 주세요'
  fail '새 버전이 응답하지 않아 되돌렸어요'
fi
echo "$new" > "$STATE/deployed"
rm -f "$STATE/failed"
docker image prune -f >/dev/null
docker builder prune -f --filter until=168h >/dev/null
echo "배포 끝: ${new:0:7}"
