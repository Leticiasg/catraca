#!/usr/bin/env bash
# Sobe banco e app (com schema e seed aplicados na inicialização) e espera ficarem saudáveis.
set -euo pipefail
cd "$(dirname "$0")/.."
docker compose up -d --build --wait
echo "Catraca no ar: http://localhost:${PORT:-3000}"
