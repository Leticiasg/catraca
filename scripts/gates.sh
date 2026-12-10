#!/usr/bin/env bash
# Roda typecheck e testes automatizados num projeto Docker separado e descartável.
set -uo pipefail
cd "$(dirname "$0")/.."
project="$(basename "$PWD" | tr '[:upper:]' '[:lower:]' | tr -c 'a-z0-9\n' '-')-gates"
compose=(docker compose -p "$project" -f compose.yaml -f compose.gates.yaml)
"${compose[@]}" run --rm --build gates
status=$?
"${compose[@]}" down --remove-orphans --volumes >/dev/null 2>&1
if [ "$status" -eq 0 ]; then echo "Gates: OK"; else echo "Gates: FALHOU"; fi
exit "$status"
