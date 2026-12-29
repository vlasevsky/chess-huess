#!/usr/bin/env bash
# Копия базы в Cloudflare R2, зашифрованная до отправки. Запускает таймер раз в 6 часов (deploy/setup-server.sh).
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

KEEP_DAYS=14 # это же число — в /privacy
recipient=$(env_value BACKUP_AGE_RECIPIENT); bucket=$(env_value R2_BUCKET)
[ -n "$recipient" ] && [ -n "$bucket" ] || die "в .env не заданы BACKUP_AGE_RECIPIENT и R2_BUCKET"
export RCLONE_CONFIG_R2_TYPE=s3 RCLONE_CONFIG_R2_PROVIDER=Cloudflare RCLONE_CONFIG_R2_NO_CHECK_BUCKET=true
RCLONE_CONFIG_R2_ACCESS_KEY_ID=$(env_value R2_ACCESS_KEY_ID)
RCLONE_CONFIG_R2_SECRET_ACCESS_KEY=$(env_value R2_SECRET_ACCESS_KEY)
RCLONE_CONFIG_R2_ENDPOINT=${R2_ENDPOINT:-https://$(env_value R2_ACCOUNT_ID).r2.cloudflarestorage.com}
export RCLONE_CONFIG_R2_ACCESS_KEY_ID RCLONE_CONFIG_R2_SECRET_ACCESS_KEY RCLONE_CONFIG_R2_ENDPOINT

name=chess-$(date -u +%Y%m%dT%H%M%SZ).dump
work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
dump_db "$work/$name"
age -r "$recipient" -o "$work/$name.age" "$work/$name"
rclone copyto "$work/$name.age" "r2:$bucket/db/$name.age"
# Старое удаляем только после удачной отправки.
rclone delete --min-age "${KEEP_DAYS}d" "r2:$bucket/db"
find "$DUMP_DIR" -name '*.dump' -mtime "+$KEEP_DAYS" -delete
echo "Копия отправлена: $name.age ($(du -h "$work/$name.age" | cut -f1))"
heartbeat=$(env_value BACKUP_HEARTBEAT_URL)
[ -z "$heartbeat" ] || curl -fsS -m 10 --retry 3 "$heartbeat" > /dev/null
