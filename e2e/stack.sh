#!/usr/bin/env bash
# 회귀 테스트용 임시 사이트를 켜고 끈다. 개발 서버나 운영 DB와 섞이지 않게 포트와 DB를 따로 쓴다.
#   e2e/stack.sh up     빈 DB, Redis, 백엔드, 빌드한 프론트를 켠다 (매번 처음부터)
#   e2e/stack.sh down   모두 끄고 임시 DB를 지운다
# 필요한 것: PostgreSQL 14 이상(initdb), redis-server, Node 22.18 이상. root 로 실행하면 DB 는 postgres 계정으로 돌린다.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
RUN="${E2E_DIR:-/tmp/pf-e2e}"
PG_PORT=15544 REDIS_PORT=16399 API_PORT=14000 WEB_PORT=13000
PGBIN="$(dirname "$(command -v initdb || ls /usr/lib/postgresql/*/bin/initdb | tail -1)")"
as_pg() { if [ "$(id -u)" = 0 ]; then su postgres -c "$1"; else bash -c "$1"; fi; }

down() {
  for f in web api; do
    if [ -f "$RUN/$f.pid" ]; then kill "$(cat "$RUN/$f.pid")" 2>/dev/null || true; rm -f "$RUN/$f.pid"; fi
  done
  redis-cli -p $REDIS_PORT shutdown nosave >/dev/null 2>&1 || true
  if [ -d "$RUN/pg" ]; then as_pg "$PGBIN/pg_ctl -D $RUN/pg -m immediate stop" >/dev/null 2>&1 || true; fi
  rm -rf "$RUN/pg"
}

api() {
  cd "$ROOT/backend"
  DATABASE_URL="postgres://portfolio@localhost:$PG_PORT/portfolio" REDIS_URL="redis://localhost:$REDIS_PORT" PORT=$API_PORT LOG_LEVEL=warn \
    SECRETS_DIR="${E2E_SECRETS:-$RUN/secrets}" CLAUDE_API_URL="http://localhost:13098" \
    SIGNUP_ALLOWED_EMAILS="tester@example.com,other@example.com,login@example.com,new@example.com" nohup node src/server.ts >"$RUN/api.log" 2>&1 &
  echo $! >"$RUN/api.pid"
  wait_for "http://localhost:$API_PORT/api/health" "$RUN/api.log"
}
wait_for() {
  for _ in $(seq 60); do curl -fsS -o /dev/null "$1" 2>/dev/null && return; sleep 0.5; done
  echo "켜지지 않았어요: $1"; tail -20 "$2"; exit 1
}

up() {
  down
  mkdir -p "$RUN/pg"
  if [ "$(id -u)" = 0 ]; then chmod 755 "$RUN"; chown postgres "$RUN/pg"; fi
  as_pg "$PGBIN/initdb -D $RUN/pg -U portfolio -A trust -E UTF8 --locale=C.UTF-8" >"$RUN/pg.log"
  as_pg "$PGBIN/pg_ctl -D $RUN/pg -o '-p $PG_PORT -c listen_addresses=localhost -c unix_socket_directories= -c fsync=off' -l $RUN/pg/server.log -w start" >>"$RUN/pg.log"
  "$PGBIN/createdb" -h localhost -p $PG_PORT -U portfolio portfolio
  (cd "$RUN" && redis-server --port $REDIS_PORT --save '' --appendonly no --daemonize yes >/dev/null)
  [ -e "$ROOT/backend/node_modules" ] || (cd "$ROOT/backend" && npm ci --no-audit --no-fund)
  [ -e "$ROOT/frontend/node_modules" ] || (cd "$ROOT/frontend" && npm ci --no-audit --no-fund)
  # 소스가 빌드보다 새로우면 다시 빌드한다
  local built="$RUN/web/server/index.mjs"
  if [ ! -f "$built" ] || [ -n "$(find "$ROOT/frontend/app" "$ROOT/frontend/shared" "$ROOT/frontend/server" "$ROOT/frontend/public" "$ROOT/frontend/nuxt.config.ts" "$ROOT/frontend/package-lock.json" -newer "$built" -print -quit)" ]; then
    echo "프론트를 빌드해요 (1~3분)"
    (cd "$ROOT/frontend" && npx nuxt build >"$RUN/build.log" 2>&1) || { tail -30 "$RUN/build.log"; exit 1; }
    rm -rf "$RUN/web"; cp -rL "$ROOT/frontend/.output" "$RUN/web"; touch "$built"
  fi
  api
  cd "$RUN"
  NUXT_BACKEND_URL="http://localhost:$API_PORT" PORT=$WEB_PORT nohup node "$RUN/web/server/index.mjs" >"$RUN/web.log" 2>&1 &
  echo $! >"$RUN/web.pid"
  wait_for "http://localhost:$WEB_PORT/" "$RUN/web.log"
  echo "켜졌어요: http://localhost:$WEB_PORT"
}

case "${1:-}" in
  up) up ;;
  down) down; echo "껐어요" ;;
  stop-api) kill "$(cat "$RUN/api.pid")"; sleep 1 ;;
  start-api) api ;;
  restart-api) kill "$(cat "$RUN/api.pid")"; sleep 1; api ;;
  *) echo "사용법: e2e/stack.sh up | down | stop-api | start-api | restart-api"; exit 2 ;;
esac
