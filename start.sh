#!/usr/bin/env bash
# Atajo en la raíz. Vía principal: docker compose up -d (ver README).
set -euo pipefail
exec "$(cd "$(dirname "$0")" && pwd)/apps/latex-engine/start.sh" "$@"
