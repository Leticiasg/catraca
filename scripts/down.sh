#!/usr/bin/env bash
# Derruba tudo que o up.sh subiu. Os dados do banco ficam no volume; use --clean para apagá-los.
set -euo pipefail
cd "$(dirname "$0")/.."
if [ "${1:-}" = "--clean" ]; then
  docker compose down --remove-orphans --volumes
else
  docker compose down --remove-orphans
fi
