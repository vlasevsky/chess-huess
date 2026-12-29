#!/usr/bin/env bash
# Проверка всей схемы на одной машине: выкладка, откат, копия и восстановление, перенос базы.
# Нужны Docker, age, rclone и свободные порты 80, 443, 5000. API_CONTEXT — другой контекст образа API (по умолчанию server/).
set -euo pipefail
SRC=$(cd "$(dirname "$0")/.." && pwd)
T=$(mktemp -d); export CHESSBERRY_HOME=$T IMAGES=localhost:5000/chess
D=$T/repo/deploy; SITE=chess.localhost
step() { echo; echo "== $*"; }
fail() { echo "ПРОВАЛ: $*" >&2; "$D/ctl.sh" logs --tail 40 >&2 || true; exit 1; }
cleanup() {
  [ ! -f "$T/release.env" ] || "$D/ctl.sh" down -v > /dev/null 2>&1 || true
  docker rm -fv chess-registry chess-s3 chess-railway > /dev/null 2>&1 || true
  rm -rf "$T"
}
trap cleanup EXIT
get() { curl -sk --resolve "$SITE:443:127.0.0.1" --resolve "old.localhost:443:127.0.0.1" "$@"; }
code() { get -o /dev/null -w '%{http_code}' "$@"; }
sql() { "$D/ctl.sh" exec -T db psql -U chess -d chess -Atc "$1"; }
guest() { [ "$(code -X POST "https://$SITE/api/v1/auth/guest" -H 'X-Real-IP: 6.6.6.6')" = 200 ] || fail "гость не создан"; }

step "Репозиторий, как на сервере"
git clone -q "$SRC" "$T/origin"; git -C "$T/origin" checkout -q -B main-sandbox
git clone -q "$T/origin" "$T/repo"
A=$(git -C "$T/origin" rev-parse HEAD); API_TAG=$(git -C "$T/origin" rev-parse HEAD:server)

step "Образы"
docker run -d --name chess-registry -p 5000:5000 registry:2 > /dev/null
docker build -q -t "$IMAGES-api:$API_TAG" "${API_CONTEXT:-$SRC/server}" & api=$!
docker build -q ${BUILD_FLAGS:-} -f "$SRC/apps/web/Dockerfile" -t "$IMAGES-web:$A" \
  --build-arg NEXT_PUBLIC_SITE_URL=https://$SITE --build-arg NEXT_PUBLIC_API_URL=https://$SITE/api/v1 "$SRC"
wait $api
docker push -q "$IMAGES-web:$A"; docker push -q "$IMAGES-api:$API_TAG"

step "Первая выкладка"
age-keygen -o "$T/key.txt" 2> /dev/null
cat > "$T/.env" <<ENV
SITE_HOST=$SITE
REDIRECT_HOST=old.localhost
POSTGRES_VERSION=17
DB_PASSWORD=test-password
JWT_SECRET=test-only-secret-test-only-secret-test-only
R2_ACCESS_KEY_ID=test
R2_SECRET_ACCESS_KEY=test-secret
R2_BUCKET=chess
BACKUP_AGE_RECIPIENT=$(age-keygen -y "$T/key.txt")
ENV
SSH_ORIGINAL_COMMAND=$A "$D/deploy.sh"

step "Сайт, API и закрытые адреса"
page=$(get "https://$SITE/")
grep -q 'ChessBerry' <<< "$page" || fail "главная не открылась"
grep -q "property=\"og:image\" content=\"https://$SITE/" <<< "$page" || fail "картинка превью без адреса сайта"
[ "$(code "https://$SITE/engine/stockfish-19-lite-single.wasm")" = 200 ] || fail "нет Stockfish для браузера"
[ "$(code "https://$SITE/api/v1/config")" = 200 ] || fail "API не отвечает"
[ "$(code "https://$SITE/actuator/health")" = 404 ] || fail "служебный адрес API открыт наружу"
get -o /dev/null -w '%{redirect_url}' https://old.localhost/ai | grep -qx "https://$SITE/ai" || fail "нет перенаправления"
ws=$(code --http1.1 -m 5 -H 'Connection: Upgrade' -H 'Upgrade: websocket' -H 'Sec-WebSocket-Version: 13' \
  -H 'Sec-WebSocket-Key: dGVzdHRlc3R0ZXN0dGVzdA==' -H "Origin: https://$SITE" "https://$SITE/ws" || true)
[ "$ws" = 101 ] || fail "WebSocket ответил $ws"
guest; guest

step "Копия в хранилище и восстановление"
docker run -d --name chess-s3 -p 9000:9000 rclone/rclone serve s3 --auth-key test,test-secret --addr :9000 /data > /dev/null
docker exec chess-s3 mkdir -p /data/chess; sleep 1
export R2_ENDPOINT=http://127.0.0.1:9000
"$D/backup.sh"
docker cp -q chess-s3:/data/chess/db "$T/stored"
[ "$(head -c 21 "$T"/stored/*.age)" = age-encryption.org/v1 ] || fail "копия не зашифрована"
age -d -i "$T/key.txt" -o "$T/copy.dump" "$T"/stored/*.age
was=$(sql 'select count(*) from users'); guest
[ "$(sql 'select count(*) from users')" = $((was + 1)) ] || fail "третий гость не записан"
"$D/restore.sh" "$T/copy.dump" --yes; "$D/ctl.sh" up -d --wait
[ "$(sql 'select count(*) from users')" = "$was" ] || fail "после восстановления не то число игроков"
guest

step "Перенос с чужой базы"
docker run -d --name chess-railway --network chessberry_default -e POSTGRES_PASSWORD=src -e POSTGRES_DB=railway postgres:17 > /dev/null
timeout 60 sh -c 'until docker exec chess-railway pg_isready -qh 127.0.0.1; do sleep 1; done'
docker exec -i chess-railway pg_restore -U postgres -d railway --no-owner < "$T/copy.dump"
SOURCE_NETWORK=chessberry_default SOURCE_DATABASE_URL=postgresql://postgres:src@chess-railway/railway "$D/move-db.sh" --yes
"$D/ctl.sh" up -d --wait
[ "$(sql 'select count(*) from users')" = "$was" ] || fail "после переноса не то число игроков"

step "Плохая версия откатывается, API не перезапускается"
started=$(docker inspect -f '{{.State.StartedAt}}' chessberry-api-1)
git -C "$T/origin" -c user.name=t -c user.email=t@t commit -q --allow-empty -m bad
B=$(git -C "$T/origin" rev-parse HEAD)
printf 'FROM %s\nCMD ["false"]\n' "$IMAGES-web:$A" | docker build -q -t "$IMAGES-web:$B" - > /dev/null
docker push -q "$IMAGES-web:$B"
if "$D/deploy.sh" "$B" > "$T/bad.log" 2>&1; then fail "плохая версия принята"; fi
grep -q 'работает прошлая версия' "$T/bad.log" || { cat "$T/bad.log"; fail "отката не было"; }
[ "$(code "https://$SITE/")" = 200 ] || fail "после отката сайт не открывается"
[ "$(docker inspect -f '{{.State.StartedAt}}' chessberry-api-1)" = "$started" ] || fail "API перезапущен зря"
if "$D/deploy.sh" "$(git -C "$SRC" hash-object -t tree /dev/null)" 2> /dev/null; then fail "принят чужой коммит"; fi

echo; docker stats --no-stream --format '{{.Name}} {{.MemUsage}}' | grep chessberry
echo "Всё прошло."
