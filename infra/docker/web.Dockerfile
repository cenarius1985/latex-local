# Aplicación web de LaTeX Local: Next.js 16 con salida standalone.
ARG NODE_IMAGE=node:26.15.1-trixie-slim
FROM ${NODE_IMAGE} AS dependencias
WORKDIR /repo
# Contexto = raíz del monorepo: se instalan los workspaces que la web necesita.
COPY package.json package-lock.json* ./
COPY apps/web/package.json apps/web/
COPY apps/worker/package.json apps/worker/
COPY packages/contracts/package.json packages/contracts/
COPY packages/latex-logic/package.json packages/latex-logic/
RUN npm install --no-audit --no-fund

FROM dependencias AS construccion
WORKDIR /repo
COPY packages ./packages
COPY apps/latex-engine/backend/errores.en.json ./apps/latex-engine/backend/errores.en.json
COPY apps/web ./apps/web
COPY apps/worker ./apps/worker
WORKDIR /repo/apps/web
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM ${NODE_IMAGE} AS ejecucion
WORKDIR /app
# git: la web lee el repositorio con simple-git (estado, historial, hitos y
# ramas); sin el binario todo fallaba en silencio y el panel creía que el
# proyecto «aún no usa Git». La identidad de sistema cubre el committer de
# los hitos (el autor lo fija --author); safe.directory evita el rechazo de
# repos con dueño distinto cuando varios contenedores comparten el bind.
RUN apt-get update \
 && apt-get install -y --no-install-recommends postgresql-client ca-certificates git \
 && rm -rf /var/lib/apt/lists/* \
 && git config --system --add safe.directory '*' \
 && git config --system user.name 'LaTeX Local' \
 && git config --system user.email 'local@latex-local.app'
# standalone ya trae node_modules reducidos y el servidor compilado.
COPY --from=construccion --chown=node:node /repo/apps/web/.next/standalone ./
COPY --from=construccion --chown=node:node /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=construccion --chown=node:node /repo/apps/web/public ./apps/web/public
COPY --from=construccion --chown=node:node /repo/apps/web/scripts ./scripts
COPY --from=construccion --chown=node:node /repo/apps/web/migrations ./migrations
COPY --from=construccion --chown=node:node /repo/node_modules/postgres ./node_modules/postgres
# El worker y las migraciones usan el MISMO node_modules del workspace
# (tsx, simple-git, postgres…): se copia completo para que ninguna
# dependencia transitiva quede fuera. Los symlinks node_modules/@latex-local/*
# apuntan a packages/, que también viaja.
COPY --from=construccion --chown=node:node /repo/apps/worker ./apps/worker
COPY --from=construccion --chown=node:node /repo/packages ./packages
COPY --from=construccion --chown=node:node /repo/node_modules ./node_modules
COPY infra/docker/iniciar-web.sh ./iniciar-web.sh
RUN chmod +x ./iniciar-web.sh
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
# uid 1000 (usuario node de la imagen): coincide con LATEX_UID y con el dueño
# que los bind mounts de Docker Desktop presentan en Windows y macOS, así la
# web puede escribir los proyectos (hitos de Git incluidos).
USER node
EXPOSE 3000
# Migraciones primero; luego el servidor de Next (standalone).
CMD ["./iniciar-web.sh"]
