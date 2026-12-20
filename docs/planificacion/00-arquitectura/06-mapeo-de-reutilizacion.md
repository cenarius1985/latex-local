# ♻️ LaTeX Local — Mapeo de reutilización

> Estado: 🔍 en revisión
> Proyecto: [LATEX-LOCAL-DATACEF](../README.md) · Documentos relacionados: [Arquitectura de software](../00-arquitectura/02-arquitectura-de-software.md) · [Decisiones (ADR)](../00-arquitectura/05-decisiones-adr.md) · [PRD Etapa 4](../00-arquitectura/15-prd-etapa-4-tablero.md)

## Objetivo

Indicar qué código de los proyectos existentes se copia a LaTeX Local, de dónde exactamente, dónde se instala y qué ajustes necesita, para cumplir el pedido del usuario de aprovechar sus propios proyectos y ahorrar trabajo.

## Alcance

Dentro: el inventario de piezas reutilizables con su origen, destino, ajustes y etapa, y la lista de lo que se descarta deliberadamente. Fuera: la estimación por horas, que se hace al aprobar cada PRD.

## Contenido

### De dónde viene cada pieza

Los orígenes se identifican con repositorio y commit para que la copia sea rastreable. Los commits son los vigentes al escribir este documento (2026-12-19).

| # | Qué se aprovecha | Origen | Destino | Etapa |
|---|---|---|---|---|
| 1 | Motor LaTeX completo y sus pruebas (`safety.py`, `compiler.py`, `pdf_sync.py`, `references.py`, `doi_lookup.py`, `bibliography_order.py`, `projects.py`, `main.py`, `tests/`) | latex-local 0.1.0, fork `cenarius1985/latex-local`, `main` | `apps/latex-engine/` | 0 |
| 2 | CLI `latex-cli` (9 subcomandos) y servidor MCP (7 herramientas) | latex-local 0.1.0 | `apps/latex-engine/` | 0 |
| 3 | Lógica del navegador (`frontend/vendor/local/*.js`) y sus pruebas (`tests/*.cjs`) | latex-local 0.1.0 | `packages/latex-logic/` | 1 |
| 4 | Shell de Horizon UI: `src/app/layout.tsx`, `src/app/AppWrappers.tsx`, `(protected)/layout.tsx`, `components/sidebar`, `components/navbar`, `components/footer/Footer.tsx`, `src/routes.tsx`, `tailwind.config.js`, `src/variables/`, `src/styles/` | DATA-TRACK `Datacef/DATA-TRACK` `main` 9cfff89 | `apps/web/src/app/…`, `apps/web/src/components/…` | 1 |
| 5 | Pantallas de acceso: `src/app/(auth)/{sign-in,registro,reset-password,invite}` con su `layout.tsx`, y `src/components/auth/` (`AuthScreen`, `SignInForm`, `FormularioRegistro`) | DATA-TRACK 9cfff89 | `apps/web/src/app/(auth)/`, `apps/web/src/features/auth/` | 1 |
| 6 | Guardias de servidor `requireSession` y `requireProjectRole` | DATA-TRACK `src/lib/auth-guards.ts` | `apps/web/src/features/auth/guards.ts` | 1, 7 |
| 7 | Dockerfile de tres etapas con salida independiente y flujo de CI (lint, typecheck, Vitest, build) | DATA-TRACK `Dockerfile`, `.github/workflows/ci.yml` | `infra/docker/web.Dockerfile`, `.github/workflows/ci.yml` | 0, 1 |
| 8 | Especificaciones Playwright de sesión y de restablecimiento de clave (`tests/e2e/01_session`, `02_password_reset`, `04_login_throttle`) | DATA-TRACK 9cfff89 | `apps/web/tests/e2e/` | 1 |
| 9 | Tablero: componentes `src/components/tareas/*`, lógica `src/lib/tareas/*` con 68 casos de prueba, esquema `supabase/migrations/0103_tareas.sql` y `0104_tareas_restaurar_tablero.sql`, acciones `src/lib/empresa/actions/tareas.ts` y `tareas-tarjetas.ts`, carga `src/lib/empresa/tareas.ts`, página `src/app/(protected)/empresa/[id]/tareas/page.tsx`, ruta de adjuntos | DATA-TRACK 9cfff89 | `apps/web/src/features/board/*`, `apps/web/src/app/(app)/proyectos/[id]/tablero/`, `apps/web/migrations/0006_tablero.sql` | 4 |
| 10 | Patrón de acciones de servidor que devuelven `ResultadoAccion` y reductor que lo adopta (`src/components/tareas/estado.ts`, 16 pruebas) | DATA-TRACK 9cfff89 | `apps/web/src/features/board/` | 4, 6 |
| 11 | Diseño de las pantallas de login, registro y restablecimiento sobre Horizon UI y guardia por página | MRI frontend `frontend/src/app/auth/…`, `components/auth/AdminGuard.tsx`; emporio-denisse `horizon-tailwind-react-nextjs` v3.0.0 | Referencia visual para `src/features/auth/` | 1 |
| 12 | Cliente de base de datos singleton, migraciones numeradas por script (`scripts/db-migrate.mjs`), cifrado de secretos con `APP_ENCRYPTION_KEY`, estructura de acciones de autenticación | agenda-ia `Datacef/agenda-ia` `main` 42a4002 (`apps/web/src/lib/db/cliente.ts`, `scripts/`, `apps/web/src/lib/auth/actions/`) | `apps/web/src/lib/db/`, `scripts/migrate.mjs`, `apps/web/src/lib/crypto/`, `src/features/auth/actions.ts` | 1 |
| 13 | Imagen del worker y patrón de tabla de salida (`outbox_eventos`) procesada por un proceso aparte | agenda-ia 42a4002 (`Dockerfile.worker`, `outbox_eventos`) | `apps/worker/`, tabla `sync_outbox` | 6 |
| 14 | Escucha de avisos de base de datos y retransmisión al navegador (`apps/web/src/lib/admision/escucha.ts`: LISTEN más SSE) | agenda-ia 42a4002 | `apps/web/src/lib/realtime/` | 6 |
| 15 | Conexión a Neon desde Node con TLS a través del pooler | CONTABILIDAD-DATACEF `src/db/index.ts` | `apps/web/src/lib/cloud/cliente.ts` | 6 |
| 16 | Sincronización con última escritura gana por `updated_at` | Documento `MRI-US-DATACEF/03-modulos/11-remote-sync-neon.md` | [Diseño de sincronización](../00-arquitectura/09-diseno-de-sincronizacion.md) | 6 |
| 17 | Políticas RLS con función de verificación del usuario actual | `Datacef/Votacion-universal` (SQL de políticas) | `infra/sql/` | 6 |
| 18 | Puertos y forma de conexión con Ollama y con servidores locales compatibles con OpenAI | Documentación de `OLLAMALOCAL-DATACEF` | Valores iniciales de la pantalla de IA | 5 |
| 19 | Lectura del catálogo de modelos por tipo de API y forma de pedir y responder a Gemini; como referencia de forma, la pantalla de modelos (dos ranuras principal y respaldo, estado enmascarado, «Ver modelos vigentes») | agenda-ia `Datacef/agenda-ia` `main` bfead3c (`apps/web/src/app/api/v1/plataforma/modelos/catalogo/route.ts`, `apps/web/src/app/api/v1/plataforma/modelos/route.ts`, `apps/web/src/trabajador/agente/modelo.ts`, `apps/web/src/components/plataforma/Modelos.tsx`) | `apps/web/src/lib/ia-reglas.ts`, `apps/web/src/lib/ia.ts`, `apps/web/src/features/settings/ProveedoresIa.tsx` | 5 |
| 20 | Subida de una carpeta con su estructura: entrada oculta con `webkitdirectory`, ruta relativa de cada archivo y un envío por archivo con progreso y resumen | MRI/estudio `cenarius1985/estudio` `856a708` (`frontend/src/app/documentos/page.tsx`, `subirCarpeta()`), licencia MIT | `apps/web/src/features/editor/ArbolArchivos.tsx`, `apps/web/src/lib/client/archivos.ts` | 1 |

### Ajustes que necesita la subida de carpetas (fila 20)

El patrón de MRI/estudio sube una carpeta entera a un destino fijo y resume éxitos, fallos y rechazados por formato. Para el árbol de archivos de LaTeX Local:

1. **Destino elegible.** La carpeta seleccionada en el árbol, la del menú «Subir aquí» o la que recibe el arrastre; el destino se fija en el momento del clic.
2. **Nada se pisa en silencio.** Lo que ya existe se pregunta una sola vez y se reemplaza con la revisión vigente; la versión anterior queda en el historial (`SafeStore`).
3. **Avisos SweetAlert2** con el estilo de la aplicación, en lugar de texto en línea.
4. **Pruebas propias.** Allí no tenía pruebas: aquí la planificación de la subida, el árbol y el resumen se cubren en `apps/web/tests/archivos.test.ts`.

El origen queda escrito en la cabecera de `archivos.ts`. No se copia nada de `FolderScanner.tsx` (repositorio sin licencia) ni de la ruta de adjuntos de agenda-ia.

### Ajustes que necesita el módulo de modelos (fila 19)

La pantalla de modelos de agenda-ia (datacaller) está escrita sobre Supabase y Chakra UI, reserva los cambios al super administrador y exige llave. Para llevarla a LaTeX Local, que es autoalojado y también usa modelos locales:

1. **Reglas puras.** El orden de la cadena, la lectura de catálogos y el pedido a Gemini viven en `ia-reglas.ts`, sin base de datos ni cifrado, con 40 pruebas propias.
2. **Conmutación de verdad.** En agenda-ia el paso al respaldo quedó en un comentario; aquí `asistir()` lo ejecuta y respeta el tope mensual de cada proveedor.
3. **Autorización por proveedor.** El respaldo solo recibe fragmentos del documento si también está autorizado; allí no existe esa distinción.
4. **Sin llave.** Los proveedores locales se llaman sin clave y la clave es opcional; allí es obligatoria.
5. **Dueño en lugar de super administrador.** El rol con privilegios es el dueño de la instalación.
6. **Interfaz.** La pantalla se reescribe sobre Horizon UI y las rutas de API de Next.js; solo se toma la forma.

El origen queda escrito en la cabecera de `ia-reglas.ts` y de `ProveedoresIa.tsx`.

### Ajustes que necesita el tablero (fila 9)

El tablero de DATA-TRACK está escrito para una empresa con miembros y roles. Para convertirlo en el tablero de un proyecto con un solo usuario se aplican estos cambios, todos localizables en los archivos de origen:

1. **Unidad de trabajo.** La referencia a la empresa (`project_id`, que apunta a la tabla `projects`) pasa a ser `proyecto_id`, que apunta a `proyectos`.
2. **Lo que se elimina.** Las comprobaciones contra `project_members`, las funciones `authz.*`, las políticas RLS y los guardias `guardiaTareas`, `rolEnEmpresa` y `cargarMiembros`.
3. **Lo que se conserva.** Las reglas de integridad que no dependen de roles: una tarjeta no cambia de tablero, una tarjeta activa pertenece a una lista, completada equivale a estar en la lista de terminadas, y el registro de actividad se llena por disparadores.
4. **Llamadas a la base.** Las llamadas `rpc()` de supabase-js se sustituyen por funciones SQL locales con los mismos nombres (`tareas_crear_tablero`, `tareas_reordenar`, `tareas_eliminar_lista`, `tareas_archivar_tablero`, `tareas_restaurar_tablero`, `tareas_vaciar_archivo`, `tareas_mantenimiento`, `tareas_listar_tableros`, `tareas_cargar_tablero`, `tareas_cargar_tarjeta`, `tareas_listar_archivo`) invocadas con postgres.js desde un repositorio propio. Las acciones de servidor mantienen su forma y su `ResultadoAccion`.
5. **Responsables.** La columna de asignados se conserva pero queda oculta hasta la Etapa 7, y se elimina la validación de que el asignado sea miembro.
6. **Zona horaria.** Los vencimientos se calculan con la zona horaria de la instalación en lugar de la de la empresa.
7. **Adjuntos.** El bucket privado `documentos` de Supabase Storage se reemplaza por archivos en el volumen `app-data`, servidos por una ruta autenticada con la misma forma que la de DATA-TRACK.
8. **Configuración.** La política de archivado y purga, que DATA-TRACK guarda en `projects.settings.tareas`, pasa a los ajustes del proyecto.
9. **Rutas.** La página pasa de `/empresa/[id]/tareas` a `/proyectos/[id]/tablero`, con los mismos parámetros de URL.
10. **Pruebas.** Los 68 casos se traen y se adaptan los ligados a membresía y a zona horaria; se agregan pruebas del repositorio y una especificación de extremo a extremo, porque DATA-TRACK no tiene ninguna para el tablero.

### Coste estimado de cada copia

| Pieza | Coste | Motivo |
|---|---|---|
| Motor LaTeX (1, 2) | Bajo | Se empaqueta; el código y las pruebas no cambian |
| Lógica del navegador (3) | Medio | Migración a TypeScript con los mismos casos de prueba |
| Shell, acceso y guardias (4 a 6, 11) | Medio | Cambio de proveedor de autenticación y actualización de versiones |
| Dockerfile y CI (7, 8) | Bajo | Cambio de imagen base y de variables |
| Tablero (9, 10) | Alto | Los diez ajustes de la lista anterior |
| Subida de carpetas (20) | Bajo | Se copia el patrón; el destino, el reemplazo con revisión y los avisos son propios |
| Patrones de agenda-ia (12 a 14) | Bajo | Se copian como referencia de estructura |
| Sincronización (15 a 17) | Alto | El diseño es nuevo; solo se reutilizan patrones |
| Proveedores de IA (19) | Medio | Se copian las reglas puras con pruebas nuevas; la cadena y la pantalla se escriben nuevas |

### Lo que se descarta deliberadamente

- **Plantillas de DATA-TRACK.** Son plantillas de arranque por rubro de empresa (límites de velocidad, geocercas), no plantillas de documentos; el módulo de plantillas de LaTeX Local se escribe nuevo y solo toma el componente de tarjeta como referencia visual.
- **Autenticación Supabase de DATA-TRACK**, incluida la invitación por enlace y la verificación en dos pasos. La invitación se reemplaza por código y la verificación en dos pasos queda en el backlog.
- **Sincronización GPS de DATA-TRACK** (`gps-sync.ts`, `backfill.ts`) y la cola sin conexión de inspecciones móviles: resuelven problemas ajenos a este proyecto.
- **agenda-ia como fuente del tablero.** Se confirmó que no contiene tablero ni "datacefsync".

## Ejemplos

- Al copiar `TableroKanban.tsx`, la cabecera del archivo queda así: `// Origen: Datacef/DATA-TRACK@9cfff89 src/components/tareas/TableroKanban.tsx. Ajustes: unidad proyecto, sin roles.` y a su lado se copia el archivo de pruebas correspondiente.

## Checklist de verificación

- [x] Cada pieza tiene origen con commit, destino y etapa.
- [x] Los ajustes del tablero están listados uno a uno.
- [x] Lo que no se reutiliza tiene su motivo.
- [ ] El usuario confirma el origen de cada pieza y aprueba el mapeo (pasa a ✅ aprobado).
| 21 | Lista de comandos TeX con argumento y lectura de páginas/texto de un PDF con PyMuPDF | `MRI/estudio-doctorado`, `backend/estudio/ingest/extractores.py` (`_DROP`, líneas 134–142; `97b8bf4`) y `extraer_pdf()` (línea 91) | MIT | Punto de partida de la tabla de comandos de `ordenar.py` (el escáner se escribió nuevo: allí la lista sirve para quitar texto) y de la comparación página a página de la compuerta |
