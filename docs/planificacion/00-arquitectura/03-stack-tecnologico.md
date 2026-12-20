# 🧰 LaTeX Local — Stack tecnológico

> Estado: 🔍 en revisión
> Proyecto: [LATEX-LOCAL-DATACEF](../README.md) · Documentos relacionados: [Arquitectura de software](../00-arquitectura/02-arquitectura-de-software.md) · [Decisiones (ADR)](../00-arquitectura/05-decisiones-adr.md) · [Mapeo de reutilización](../00-arquitectura/06-mapeo-de-reutilizacion.md)

## Objetivo

Fijar las tecnologías y las versiones con las que se construirá LaTeX Local 2.0, indicando en cada caso por qué se eligió y qué se ganó al hacerlo, para que cada etapa trabaje con el mismo conjunto de herramientas.

## Alcance

Dentro: el sistema de contenedores, las imágenes base, el motor LaTeX, la aplicación web, las pruebas y las herramientas de calidad. Fuera: la configuración de despliegue, que vive en [Despliegue con Docker](../06-despliegue/02-despliegue-con-docker.md).

## Contenido

### Criterio general

El usuario pidió trabajar siempre con las últimas versiones. La regla que se aplica en consecuencia es la del ADR-11: se usa la última versión estable publicada, se fija con número exacto en los archivos de dependencias y se actualiza mediante automatización que ejecuta la suite completa antes de aceptar el cambio. Así se combina lo último con construcciones reproducibles, porque una etiqueta móvil como `latest` puede entregar un día una versión que rompa la compilación sin que nadie haya tocado el código.

Las versiones de la tabla se consultaron el 2026-12-19 directamente en los registros (npm, PyPI, Docker Hub y publicaciones de GitHub). Al implementar cada etapa se vuelven a consultar y se fijan en ese momento, de modo que la tabla es una fotografía y no un reemplazo del archivo de dependencias.

### Versiones por capa

| Capa | Tecnología | Versión (2026-12-19) | Por qué |
|---|---|---|---|
| Contenedores | Docker Engine y Docker Compose | Compose v5.8.1 (2026-11-27); Docker Desktop incluye el suyo | Un comando levanta todo y da el mismo entorno Linux en Windows, macOS y Linux |
| Imagen web | `node:26.15.1-trixie-slim` | Node 26.15.1 (LTS, soporte hasta 2029-04-30) | Es la versión LTS vigente al planificar, con varios años de soporte por delante |
| Imagen del motor | `texlive/texlive` más Python 3.15.3 | TeX Live oficial (2,81 GB); Python 3.15.3 | TeX Live completo garantiza que cualquier plantilla de Overleaf compile; la medida exacta se hace en la Etapa 0 |
| Base de datos | `postgres` | 17.x (etiqueta concreta `17.12` o la vigente) | Es la versión común a Neon y a Supabase (ADR-10) |
| Servidor Git opcional | `gitea/gitea` | 28.5.0 (2026-12-17) | Ramas, pull requests y aprobaciones sin depender de GitHub |
| IA local opcional | `ollama/ollama` | 0.40.24 | Modelos locales dentro del mismo Docker |
| Motor LaTeX | Python, FastAPI, uvicorn, pydantic | 3.15.3 · 0.168.3 · 0.58.0 · 2.14.4 | Se conserva el motor Python ya probado (ADR-02) |
| Motor LaTeX (apoyo) | httpx, python-multipart, mcp, watchdog, PyMuPDF | 0.29.0 · 0.37 · 2.4.0 · 7.1.1 · 2.3 | Consultas DOI, formularios, servidor MCP, vigilancia de archivos y lectura del PDF |
| Interfaz | Next.js, React | 16.5.3 · 19.3.1 | Enrutador de aplicación, acciones de servidor y salida independiente para la imagen |
| Lenguaje | TypeScript | 5.9.3 (excepción: la última es 7.1.2) | Ver ADR-11: se sube a la 7 cuando Next.js la valide |
| Estilos | Tailwind CSS | 3.4.19, línea 3 (excepción: la última es 4.3.5) | Horizon UI y el tablero están escritos para Tailwind 3 |
| Componentes | Horizon UI, variante Chakra | Chakra UI 2.10.10 (excepción: la última es 3.38.0) + Emotion 11.14.x + framer-motion 15.0.3 | La variante sobre la que están hechos el tablero y las pantallas de acceso de DATA-TRACK |
| Arrastrar y soltar | `@hello-pangea/dnd` | 18.0.1 | Es la biblioteca que ya usa el tablero de DATA-TRACK, con soporte de teclado |
| Editor de código | CodeMirror 6 con `@uiw/react-codemirror` | 6.0.2 · 4.25.14 | Reemplaza a CodeMirror 5, que ya no se mantiene |
| Visor PDF | `pdfjs-dist` | 6.5.438 | Continúa la versión ya usada, con buscadores y capas de texto para SyncTEX |
| Base de datos (acceso) | postgres.js (`postgres`) | 4.3.0 | Un solo driver para el esquema local y para la nube, que también es PostgreSQL |
| Contratos | Zod | 4.6.7 | Valida en un solo lugar lo que comparten interfaz, worker y motor |
| Contraseñas | `@node-rs/argon2` | 2.2.2 | Argon2id con binarios precompilados, sin herramientas de compilación en la imagen |
| Git | `simple-git` más `git` en la imagen | 4.3.0 | Envuelve la herramienta estándar, que es la misma que usan GitHub y Gitea |
| Asistente de IA | AI SDK: `ai`, `@ai-sdk/anthropic`, `@ai-sdk/openai`, `@ai-sdk/openai-compatible`, `@ai-sdk/react` | 7.1.15 · 4.0.125 · 4.0.141 · 3.0.109 · 4.0.211 | Una interfaz común para Anthropic, OpenAI y cualquier servidor compatible con OpenAI (ADR-08) |
| Fechas e identificadores | `date-fns`, `uuid` | 4.4.0 · 14.0.3 | Vencimientos del tablero e identificadores de los registros que se sincronizan |
| Colas internas | `p-queue` | 10.0.0 | Limita la concurrencia de compilaciones y de envíos al motor |
| Scripts | `tsx` | 4.23.16 | Ejecuta las migraciones sin un paso de compilación |
| Pruebas unitarias | Vitest, Testing Library, jsdom | 5.1.2 · 16.3.3 y 14.6.15 · 31.3.0 | Las mismas herramientas que ya usa DATA-TRACK |
| Pruebas de interfaz | Playwright | 1.66.1 | Recorridos completos dentro de los contenedores |
| Pruebas del motor | pytest | 9.2.0 | Conserva la suite actual del motor |
| Calidad | ESLint, `eslint-config-next`, Prettier | 10.17.0 · 16.5.3 · 3.10.3 | Reglas compartidas y formato uniforme |
| Tipos | `@types/node`, `@types/react` | 26.6.12 · 19.3.4 | Coinciden con Node 26 y React 19.3 |
| Gestor de paquetes | npm con workspaces | El incluido en Node 26 | DATA-TRACK ya construye su imagen con `npm ci`, así que su Dockerfile y su CI se reaprovechan |

### Excepciones a "siempre latest" y cuándo se levantan

| Tecnología | Usada | Última publicada | Motivo | Condición para actualizar |
|---|---|---|---|---|
| TypeScript | 5.9.3 | 7.1.2 | La 7 cambió el compilador y Next.js aún no la declara compatible | Que `eslint-config-next` y el tipo de build de Next la validen |
| Tailwind CSS | 3.4.19 | 4.3.5 | Horizon UI y el tablero usan la configuración de la línea 3 | Portar la configuración y las clases de Horizon UI; se estima después de la paridad funcional |
| Chakra UI | 2.10.10 | 3.38.0 | Horizon UI y el tablero usan la API de la línea 2 (tema con `extendTheme`, `Modal`, `Popover`) | Migración de componentes; queda en el backlog |
| PostgreSQL | 17 | 19.0 | Compatibilidad con Neon y con Supabase (ADR-10) | Cuando ambos proveedores ofrezcan la misma versión mayor más reciente |

Chakra UI 2.10.10 se toma en su paquete unificado, porque los paquetes sueltos de la línea 2 (por ejemplo `@chakra-ui/system` 2.6.2) ya no reciben funciones nuevas. Emotion 11.14.x es la última línea publicada de Emotion, de modo que no es una excepción.

### Qué se descarta deliberadamente

- **ORM (Drizzle, Prisma).** El esquema local y el de nube se escriben en SQL numerado, porque el motor de sincronización necesita control fino sobre transacciones, disparadores y `LISTEN/NOTIFY`.
- **Redis y colas externas.** Los trabajos en segundo plano se guardan en una tabla de PostgreSQL con `FOR UPDATE SKIP LOCKED`, para no sumar un contenedor a la instalación.
- **Supabase Auth.** La autenticación es local y funciona sin conexión (ADR-05). `@supabase/supabase-js` (2.120.1) solo entra si en la Etapa 6 se usa Supabase Storage para adjuntos.
- **Dependencias por CDN.** El proyecto original las prohíbe y la razón sigue vigente: la aplicación debe funcionar sin internet.

## Ejemplos

```bash
npm view next version                 # versión vigente de un paquete
pip index versions fastapi            # versión vigente en PyPI
docker pull texlive/texlive:latest    # la etiqueta se sustituye por una fija al construir
```

## Checklist de verificación

- [x] Cada versión de la tabla se consultó en su registro oficial el 2026-12-19.
- [x] Cada tecnología tiene una justificación ligada a una decisión (ADR).
- [x] Las excepciones a "siempre latest" están nombradas con su condición de actualización.
- [ ] El usuario aprueba el stack y las tres excepciones (pasa a ✅ aprobado).
