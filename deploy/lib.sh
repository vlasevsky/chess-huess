# shellcheck shell=bash
# Общее для скриптов: пути, .env и docker compose. Подключается через source.
set -euo pipefail
umask 077
DEPLOY_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
REPO_DIR=$(dirname "$DEPLOY_DIR")
# Настройки, номера образов и свежие копии лежат рядом с репозиторием, чтобы git их не трогал.
STATE_DIR=${CHESSBERRY_HOME:-$(dirname "$REPO_DIR")}
ENV_FILE=$STATE_DIR/.env
RELEASE_FILE=$STATE_DIR/release.env
DUMP_DIR=$STATE_DIR/dumps

die() { echo "Ошибка: $*" >&2; exit 1; }
[ -f "$ENV_FILE" ] || die "нет $ENV_FILE (образец — deploy/.env.example)"
mkdir -p "$DUMP_DIR"

env_value() { sed -n "s/^$1=//p" "$ENV_FILE" | tail -1; }
compose() {
  docker compose --env-file "$ENV_FILE" --env-file "${RELEASE:-$RELEASE_FILE}" -f "$DEPLOY_DIR/compose.yml" "$@"
}
dump_db() { # $1 — файл
  compose exec -T db pg_dump -U chess -Fc chess > "$1.part"
  # Оборванную копию pg_restore не прочитает.
  compose exec -T db pg_restore --list < "$1.part" > /dev/null
  mv "$1.part" "$1"
}
