#!/usr/bin/env bash
set -euo pipefail
source "$(cd "$(dirname "$0")" && pwd)/python-env.sh"
cd "$APP_DIR"
export PYTHONDONTWRITEBYTECODE=1
# En `make test` Compose inyecta LATEX_ENGINE_TOKEN en este contenedor: con ella
# el motor rechaza (401) las peticiones de la suite. La suite no la necesita.
unset LATEX_ENGINE_TOKEN
"$PYTHON_BIN" -m pytest -q -p no:cacheprovider
if command -v node >/dev/null 2>&1; then
  for test_file in tests/test_*.cjs; do
    node "$test_file"
  done
else
  echo "Node no está disponible: se omiten las pruebas .cjs de la interfaz."
fi
