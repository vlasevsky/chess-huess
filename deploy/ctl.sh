#!/usr/bin/env bash
# docker compose с настройками этого сервера: ctl.sh ps, ctl.sh logs -f api, ctl.sh stop api.
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
compose "$@"
