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
COPY apps/web ./apps/web
COPY apps/worker ./apps/worker
WORKDIR /repo/apps/web
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM ${NODE_IMAGE} AS ejecucion
WORKDIR /app
RUN apt-get update \
 && apt-get install -y --no-install-recommends postgresql-client ca-certificates \
 && rm -rf /var/lib/apt/lists/* \
 && groupadd --gid 10001 app && useradd --uid 10001 --gid app --create-home app
# standalone ya trae node_modules reducidos y el servidor compilado.
COPY --from=construccion --chown=app:app /repo/apps/web/.next/standalone ./
COPY --from=construccion --chown=app:app /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=construccion --chown=app:app /repo/apps/web/public ./apps/web/public
COPY --from=construccion --chown=app:app /repo/apps/web/scripts ./scripts
COPY --from=construccion --chown=app:app /repo/apps/web/migrations ./migrations
COPY --from=construccion --chown=app:app /repo/node_modules/postgres ./node_modules/postgres
# El worker usa la misma imagen: trae su código y tsx.
COPY --from=construccion --chown=app:app /repo/apps/worker ./apps/worker
COPY --from=construccion --chown=app:app /repo/node_modules/tsx ./node_modules/tsx
COPY --from=construccion --chown=app:app /repo/node_modules/esbuild ./node_modules/esbuild
COPY --from=construccion --chown=app:app /repo/node_modules/@esbuild ./node_modules/@esbuild
COPY --from=construccion --chown=app:app /repo/node_modules/simple-git ./node_modules/simple-git
COPY --from=construccion --chown=app:app /repo/node_modules/get-tsconfig ./node_modules/get-tsconfig
COPY --from=construccion --chown=app:app /repo/node_modules/resolve-pkg-maps ./node_modules/resolve-pkg-maps
COPY infra/docker/iniciar-web.sh ./iniciar-web.sh
RUN chmod +x ./iniciar-web.sh
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
USER app
EXPOSE 3000
# Migraciones primero; luego el servidor de Next (standalone).
CMD ["./iniciar-web.sh"]
