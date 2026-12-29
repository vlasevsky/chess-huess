#!/usr/bin/env bash
# Перенести базу с Railway и сверить число строк: SOURCE_DATABASE_URL='postgresql://…' deploy/move-db.sh
# Источник только читается. Перед настоящим переносом остановите API на Railway, иначе новые партии потеряются.
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
: "${SOURCE_DATABASE_URL:?публичный адрес базы Railway (DATABASE_PUBLIC_URL)}"
export SOURCE_DATABASE_URL

# Клиент той же версии, что новая база: старый pg_dump новый сервер не прочитает.
source_db() { docker run --rm -i -e SOURCE_DATABASE_URL ${SOURCE_NETWORK:+--network "$SOURCE_NETWORK"} "postgres:$(env_value POSTGRES_VERSION)" sh -c "$1"; }
stamp=$(date -u +%Y%m%dT%H%M%SZ); dump=$DUMP_DIR/source-$stamp.dump

echo "Версия источника: $(source_db 'psql "$SOURCE_DATABASE_URL" -Atc "show server_version"')"
echo "Идущих партий с часами: $(source_db 'psql "$SOURCE_DATABASE_URL" -Atc "select count(*) from games where status = '"'active'"' and deadline_at is not null"') (после переноса их время продолжит идти)"
source_db 'psql "$SOURCE_DATABASE_URL" -v ON_ERROR_STOP=1 -At' < "$DEPLOY_DIR/counts.sql" > "$dump.before"
source_db 'pg_dump "$SOURCE_DATABASE_URL" -Fc --no-owner --no-privileges' > "$dump"
"$DEPLOY_DIR/restore.sh" "$dump" "$@"
compose exec -T db psql -U chess -d chess -v ON_ERROR_STOP=1 -At < "$DEPLOY_DIR/counts.sql" > "$dump.after"
diff "$dump.before" "$dump.after" || die "число строк не совпало: DNS не переключать (слева источник, справа новая база)"
echo "Строки совпали: $(wc -l < "$dump.after") таблиц."
