#!/usr/bin/env bash
# Run against a static, read-only snapshot. Stream pages into audit.mjs prepare.
set -euo pipefail
umask 077
: "${PGSERVICE:?Set PGSERVICE to a read-only snapshot profile}"
export PGOPTIONS="-c default_transaction_read_only=on -c statement_timeout=60000"
cursor=${1:-00000000-0000-0000-0000-000000000000}
pages=${2:-1}
[[ "$cursor" =~ ^[0-9a-f-]{36}$ && "$pages" =~ ^[1-9][0-9]*$ ]] || exit 2
tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT
for ((i=0;i<pages;i++)); do
  psql -XqAt -v ON_ERROR_STOP=1 -v cursor_id="$cursor" -f "$(dirname "$0")/export.sql" > "$tmp"
  [[ -s "$tmp" ]] || break
  cursor=$(tail -n 1 "$tmp" | node -p "JSON.parse(require('node:fs').readFileSync(0,'utf8')).id")
  cat "$tmp"
  echo "cursor=$cursor" >&2
  if [[ $(wc -l < "$tmp") -lt 500 ]]; then break; fi
done
