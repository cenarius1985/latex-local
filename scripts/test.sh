#!/usr/bin/env bash
# Atajo en la raíz. Ejecuta la suite del motor desde apps/latex-engine.
set -euo pipefail
exec "$(cd "$(dirname "$0")" && pwd)/../apps/latex-engine/scripts/test.sh" "$@"
