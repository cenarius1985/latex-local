#!/bin/sh
# Arranque del contenedor web: migraciones primero, luego el servidor.
set -e
echo "[web] aplicando migraciones…"
node scripts/migrate.mjs
echo "[web] iniciando Next.js…"
exec node apps/web/server.js
