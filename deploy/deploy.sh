#!/usr/bin/env bash
# Выложить коммит main-sandbox: deploy.sh <полный sha>. GitHub Actions вызывает его по SSH, sha приходит
# в SSH_ORIGINAL_COMMAND. Не поднялось — возвращаются прошлые образы.
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

main() {
  local sha=${1:-${SSH_ORIGINAL_COMMAND:-}} images=${IMAGES:-ghcr.io/vlasevsky/chess-huess}
  [[ $sha =~ ^[0-9a-f]{40}$ ]] || die "нужен полный sha коммита"
  exec 9> "$STATE_DIR/deploy.lock"
  flock -w 600 9 || die "другая выкладка не закончилась за 10 минут"

  git -C "$REPO_DIR" fetch -q origin main-sandbox
  # Утёкший ключ выкладки не даст запустить то, чего нет в ветке.
  git -C "$REPO_DIR" merge-base --is-ancestor "$sha" FETCH_HEAD || die "$sha нет в main-sandbox"
  local before; before=$(git -C "$REPO_DIR" rev-parse HEAD)
  git -C "$REPO_DIR" checkout -q --detach "$sha"

  # Образ API назван по содержимому server/: сервер не менялся — партии не прерываем.
  local next=$STATE_DIR/release.next
  printf 'WEB_IMAGE=%s-web:%s\nAPI_IMAGE=%s-api:%s\n' \
    "$images" "$sha" "$images" "$(git -C "$REPO_DIR" rev-parse "$sha:server")" > "$next"

  if [ -f "$RELEASE_FILE" ] && [ "$(grep ^API_ "$next")" != "$(grep ^API_ "$RELEASE_FILE")" ]; then
    # Новый API может поменять схему базы, а обратных миграций нет.
    dump_db "$DUMP_DIR/before-${sha:0:12}.dump"
    ls -t "$DUMP_DIR"/before-*.dump | tail -n +6 | xargs -r rm --
  fi

  if start "$next"; then
    mv "$next" "$RELEASE_FILE"
    docker image prune -af --filter until=168h > /dev/null
    echo "Выложено: $sha"
    return
  fi
  RELEASE=$next compose logs --tail 80 api web >&2 || true
  git -C "$REPO_DIR" checkout -q --detach "$before"
  if [ -f "$RELEASE_FILE" ]; then
    start "$RELEASE_FILE" || die "$sha не поднялся, прошлая версия тоже: нужен человек"
    die "$sha не поднялся, работает прошлая версия"
  fi
  die "$sha не поднялся, прошлой версии нет"
}

start() { # $1 — файл с образами
  # shellcheck disable=SC2034 # читает compose() из lib.sh
  local RELEASE=$1
  compose pull -q && compose up -d --wait --wait-timeout 240 || return 1
  # Настройки Caddy перечитываем без перезапуска: он оборвал бы связь во всех партиях.
  compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile
}

main "$@"; exit
