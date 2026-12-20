#!/usr/bin/env bash
# Atajo en la raíz. Pruebas del coordinador (en el equipo anfitrión, sin Docker)
# y suite del motor desde apps/latex-engine.
set -euo pipefail
raiz="$(cd "$(dirname "$0")/.." && pwd)"

# El coordinador es biblioteca estándar y corre en el anfitrión: sus pruebas
# también. Sin Python 3 en el PATH se avisa y se sigue con la suite del motor.
python_bin=""
for candidato in python python3; do
  if command -v "$candidato" >/dev/null 2>&1 \
     && "$candidato" -c 'import sys; sys.exit(sys.version_info[0] != 3)' >/dev/null 2>&1; then
    python_bin="$candidato"
    break
  fi
done
if [ -n "$python_bin" ]; then
  (cd "$raiz" && "$python_bin" -m unittest discover -s tests)
else
  echo "Python 3 no está disponible: se omiten las pruebas del coordinador."
fi
exec "$raiz/apps/latex-engine/scripts/test.sh" "$@"
