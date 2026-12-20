# 🏗️ LaTeX Local — Arquitectura de software

> Estado: 🔍 en revisión
> Proyecto: [LATEX-LOCAL-DATACEF](../README.md) · Documentos relacionados: [Stack tecnológico](../00-arquitectura/03-stack-tecnologico.md) · [Flujos principales](../00-arquitectura/04-flujos-principales.md) · [Decisiones (ADR)](../00-arquitectura/05-decisiones-adr.md) · [Modelo de datos](../02-base-de-datos/01-modelo-de-datos.md)

## Objetivo

Definir los contenedores, sus responsabilidades, la forma en que se comunican, los datos que persiste cada uno y la organización del código, de modo que cada etapa se pueda implementar sin replantear la estructura.

## Alcance

Dentro: la topología de despliegue con Docker Compose, los límites entre servicios y módulos, los volúmenes, la red, los perfiles y la estructura de carpetas del repositorio. Fuera: el detalle funcional de cada módulo, que vive en sus PRD, y el modelo de datos campo a campo, que vive en [Modelo de datos](../02-base-de-datos/01-modelo-de-datos.md).

## Contenido

### Principios

1. **Núcleo local, nube opcional.** La aplicación completa funciona sin conexión; la nube se agrega desde ajustes.
2. **El motor LaTeX se separa de la interfaz.** El motor es pesado (lleva TeX Live), estable y está escrito en Python; la interfaz es ligera, cambia seguido y se escribe en TypeScript. Separarlos permite reconstruir la interfaz en segundos y conservar intacto el código ya probado.
3. **Un solo dueño por dato.** Los archivos del proyecto los maneja `latex-engine`; los datos de la aplicación (usuarios, tablero, plantillas, ajustes) los maneja `db` a través de `web` y `worker`.
4. **Toda escritura de archivo pasa por `SafeStore`.** Es la regla del proyecto original y garantiza respaldo, comprobación de revisión y reemplazo atómico.
5. **Módulos con contrato propio.** Cada dominio vive en una carpeta con sus pruebas, y comparte con los demás solo tipos y esquemas declarados en `packages/contracts`. Así el código traído de otros proyectos del ecosistema DataCEF se integra sin acoplarse.

### Contenedores

| Servicio | Imagen base | Responsabilidad | Publicado en el host |
|---|---|---|---|
| `web` | `node:26.15.1-trixie-slim` | Aplicación Next.js: interfaz, autenticación y API propia. Es el único servicio que habla con el navegador | Sí: `${LATEX_PORT:-8765}` |
| `worker` | La misma imagen que `web` | Trabajos en segundo plano: sincronización con la nube, commits automáticos de Git, respaldos programados y vistas previas de plantillas | No |
| `db` | `postgres:17` | PostgreSQL: usuarios, proyectos, tablero, plantillas, ajustes de IA y de Git, cola de sincronización | No (opcional `127.0.0.1:5433` para depurar) |
| `latex-engine` | `texlive/texlive` con Python 3.15.3 | Motor LaTeX: archivos y respaldos (`SafeStore`), compilación con `latexmk`, SyncTeX, referencias, importación y exportación ZIP | No |
| `gitea` (perfil `team`) | `gitea/gitea:28.5.0` | Servidor Git propio con ramas, pull requests y aprobaciones, para equipos que no usan GitHub | Sí: `${GITEA_PORT:-3001}` |
| `ollama` (perfil `local-ai`) | `ollama/ollama:0.40.24` | Modelos locales dentro del mismo Docker. Es opcional porque también se puede apuntar a un Ollama o LM Studio ya instalado en el computador | Sí: `11434` |

### Comunicación entre servicios

```
 navegador ──HTTP / SSE──► web ──SQL──► db ◄──SQL── worker
                            │           ▲             │
                            │           └ LISTEN/NOTIFY ┘ (eventos internos)
                     token  ▼
                     latex-engine ──► carpeta del proyecto (volumen projects)
                                                     
 worker ──HTTPS──► Neon · Supabase · GitHub · Gitea   (solo si el usuario los configuró)
```

- **Navegador y `web`:** HTTP normal, con respuestas en flujo (SSE) para la compilación, las respuestas de la IA y los cambios del tablero.
- **`web` y `worker` con `db`:** conexión directa a PostgreSQL mediante postgres.js.
- **`web` con `latex-engine`:** HTTP con JSON por la red interna de Docker, autenticado con un token de servicio (`LATEX_ENGINE_TOKEN`). El motor no publica puertos, de modo que no se puede alcanzar desde fuera del Docker.
- **`worker` con la nube:** HTTPS hacia Neon, Supabase, GitHub o Gitea, únicamente cuando existe configuración para ello.
- **CLI y MCP:** se ejecutan dentro del contenedor del motor (`docker compose run --rm latex-engine latex-cli …`) y usan el mismo token.

### Volúmenes y persistencia

| Volumen | Tipo | Contenido | Respaldo |
|---|---|---|---|
| `projects` | Carpeta del host (`LATEX_PROJECTS_DIR`, por defecto `./projects`) | Un proyecto por carpeta, con sus fuentes, `.latex-local/` (historial y respaldos) y `.git/` | Copia externa recomendada, igual que en 0.1.0 |
| `app-data` | Carpeta del host (`./data`) | Biblioteca de plantillas, miniaturas y respaldos de la base de datos | Copia externa |
| `db-data` | Volumen con nombre | Datos de PostgreSQL | Volcado diario a `app-data/backups` |
| `gitea-data` | Volumen con nombre | Repositorios de Gitea | Volcado programado |
| `ollama-models` | Volumen con nombre | Modelos descargados | No es necesario |

Hay un cambio respecto de 0.1.0 que conviene explicar. Allí, "vincular una carpeta existente" aceptaba cualquier ruta absoluta del escritorio. Un contenedor solo ve las carpetas que se montan en él, de modo que la función se conserva pero la ruta debe estar dentro de una carpeta montada. Cuando no lo está, la interfaz lo indica y muestra cómo montarla en lugar de fallar en silencio.

### Red y exposición

Por defecto `web` se publica únicamente en `127.0.0.1`, porque la aplicación está pensada para usarse en el propio computador. Para que un equipo acceda por la red local se publica en todas las interfaces (`LATEX_BIND=0.0.0.0`) y se coloca detrás de Coolify o de un proxy con TLS. Ningún otro servicio publica puertos, salvo los opcionales `gitea` y `ollama`.

### Perfiles de Docker Compose

| Perfil | Levanta | Cuándo se usa |
|---|---|---|
| base | `web`, `worker`, `db`, `latex-engine` | Siempre |
| `local-ai` | base más `ollama` | Cuando se quiere un modelo local dentro del mismo Docker |
| `team` | base más `gitea` | Cuando el equipo no usa GitHub |

### Estructura de carpetas del repositorio

```
latex-local/
├── docker-compose.yml            # servicios base y perfiles local-ai y team
├── docker-compose.override.example.yml   # desarrollo: recarga en caliente y puertos de depuración
├── .env.example                  # nombres de variables, sin valores
├── Makefile                      # atajos: up, down, logs, test, backup, restore
├── apps/
│   ├── web/                      # Next.js con Horizon UI (base: DATA-TRACK)
│   │   ├── src/app/              # rutas: (auth), (app)/proyectos/[id]/{editor,tablero,git,ia}, plantillas, ajustes
│   │   ├── src/components/       # shell de Horizon UI y componentes de cada módulo
│   │   ├── src/features/         # una carpeta por dominio, con sus pruebas
│   │   ├── src/lib/              # db, cliente del motor, cifrado, SSE
│   │   ├── migrations/           # SQL numerado: esquema local
│   │   └── tests/                # unitarias e integración (Vitest), extremo a extremo (Playwright)
│   ├── worker/                   # procesos en segundo plano; se construye con la misma imagen que web
│   └── latex-engine/             # FastAPI: el backend/ actual
│       ├── src/latex_engine/     # safety, compiler, pdf_sync, references, doi_lookup, bibliography_order, projects
│       └── tests/                # pytest (las pruebas actuales)
├── packages/
│   ├── contracts/                # tipos y esquemas Zod compartidos entre web, worker, motor y CLI
│   └── latex-logic/              # módulos TypeScript migrados de frontend/vendor/local/*.js, con sus pruebas
├── infra/
│   ├── docker/                   # Dockerfiles de web y del motor
│   ├── sql/                      # esquema de nube (Neon y Supabase) y políticas RLS
│   └── gitea/                    # configuración inicial y scripts
├── scripts/                      # migraciones, respaldo, restauración, publicación
├── docs/                         # documentación del repositorio
└── examples/                     # proyectos de demostración sintéticos
```

### Límites de módulos en la aplicación web

| Carpeta (`src/features/…`) | Responsabilidad | Etapa |
|---|---|---|
| `auth` | Registro, login, sesiones, recuperación de clave | 1 |
| `projects` | Lista, creación, clonado, vinculación de carpetas | 1, 2 |
| `editor` | Editor de código, visor PDF, SyncTeX, guardado | 1 |
| `history` | Historial fino, comparación, restauración, respaldos ZIP | 1 |
| `references` | Citas, referencias, DOI, organización de bibliografía | 1 |
| `git` | Proveedor local, GitHub y Gitea; ramas y commits | 2, 7 |
| `templates` | Importación de ZIP, biblioteca, uso y descarga | 3 |
| `board` | Listas, tarjetas y actividad del tablero | 4 |
| `ai` | Proveedores, conversaciones, acciones sobre el documento | 5 |
| `sync` | Cola de salida, envío y lectura de cambios, revisión de conflictos | 6 |
| `team` | Miembros, invitaciones, roles de proyecto, pull requests | 7 |
| `settings` | Ajustes de cuenta, Git, IA, nube y equipo | 1 a 7 |

### Regla para copiar código de otros proyectos

Cuando se traiga código de otro proyecto del ecosistema (el tablero de DATA-TRACK, el shell de Horizon UI, las pantallas de login), se aplican cuatro reglas: se copia dentro de la carpeta del módulo que corresponde, se conserva un comentario de cabecera con el repositorio y el commit de origen, se adapta el acceso a datos al repositorio local, y se traen también sus pruebas.

## Ejemplos

```bash
docker compose up -d                                   # instalación base
docker compose --profile team up -d                    # con servidor Git propio
docker compose run --rm latex-engine latex-cli list    # la CLI dentro del motor
docker compose logs -f worker                          # ver la sincronización en marcha
```

## Checklist de verificación

- [x] Cada servicio tiene una única responsabilidad y un dueño de datos definido.
- [x] El motor LaTeX no publica puertos y se autentica con token de servicio.
- [x] Los volúmenes distinguen los documentos del usuario de los datos de la aplicación.
- [x] La estructura de carpetas ubica cada módulo solicitado.
- [ ] El usuario revisa y aprueba la arquitectura (pasa a ✅ aprobado).
