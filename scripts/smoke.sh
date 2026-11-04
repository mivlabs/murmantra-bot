#!/usr/bin/env bash
# Дымовая проверка деплоя: ./scripts/smoke.sh https://your-app.up.railway.app
set -euo pipefail

url="${1:-}"
if [ -z "$url" ]; then
  echo "usage: $0 <url>" >&2
  exit 2
fi
url="${url%/}"

health="$(curl -fsS --max-time 15 "$url/health")" || { echo "FAIL: $url/health недоступен" >&2; exit 1; }
case "$health" in
  *'"ok":true'*) echo "ok: /health -> $health" ;;
  *) echo "FAIL: /health вернул $health" >&2; exit 1 ;;
esac

headers="$(curl -fsS --max-time 15 -D - -o /dev/null "$url/")" || { echo "FAIL: $url/ недоступен" >&2; exit 1; }
if echo "$headers" | tr -d '\r' | grep -qi '^content-type:.*text/html'; then
  echo "ok: / отдаёт HTML"
else
  echo "FAIL: / не отдаёт text/html" >&2
  exit 1
fi
