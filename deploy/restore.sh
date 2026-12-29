#!/usr/bin/env bash
# Заменить базу копией: restore.sh <файл .dump>. Копию из R2 сначала расшифровать: age -d -i ключ.txt -o файл.dump файл.dump.age
# Текущая база сохраняется в dumps/. Без вопроса — с ключом --yes.
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

file=${1:-}; [ -f "$file" ] || die "нужен файл копии"
file=$(realpath "$file")
compose up -d --wait db
compose exec -T db pg_restore --list < "$file" > /dev/null || die "файл не читается как копия базы"
if [ "${2:-}" != --yes ]; then
  read -rp "База на этом сервере будет заменена. Напишите «заменить»: " answer
  [ "$answer" = заменить ] || die "отменено"
fi

compose stop api
saved=$DUMP_DIR/before-restore-$(date -u +%Y%m%dT%H%M%SZ).dump
dump_db "$saved"; echo "Прежняя база: $saved"
# Сначала восстанавливаем рядом: испорченная копия не тронет рабочую базу.
sql() { compose exec -T db psql -qU chess -d postgres -v ON_ERROR_STOP=1 -c "$1"; }
sql 'DROP DATABASE IF EXISTS chess_new'
sql 'CREATE DATABASE chess_new'
compose exec -T db pg_restore -U chess -d chess_new --no-owner --no-privileges --exit-on-error < "$file"
sql 'DROP DATABASE chess WITH (FORCE)'
sql 'ALTER DATABASE chess_new RENAME TO chess'
compose exec -T db psql -qU chess -d chess -c 'ANALYZE'
echo "База восстановлена. API остановлен, запустить: deploy/ctl.sh up -d --wait"
