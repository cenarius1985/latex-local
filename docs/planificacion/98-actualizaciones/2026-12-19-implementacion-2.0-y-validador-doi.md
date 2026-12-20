# Actualización — LATEX-LOCAL-DATACEF: implementación 2.0 y validador DOI incorporado

> Fecha: 2026-12-19 · Ecosistema: LaTeX Local (fork `cenarius1985/latex-local`, rama `v2`) · Vault: DATACEF
> Estado: ✅ ejecutado — implementación de las ocho etapas del rediseño 2.0 más la incorporación del Validador DOI2BIB en versión por API.

## Resumen

Se implementó el rediseño 2.0 completo sobre la rama `v2` del fork: monorepo con Docker (motor TeX Live, web Next.js 16, worker, PostgreSQL 17), plataforma Horizon UI con cuentas locales, Git con políticas automáticas, plantillas ZIP de Overleaf, tablero portado de DATA-TRACK, asistente de IA con cualquier proveedor y sincronización Neon/Supabase con migraciones automáticas. Además se incorporó el Validador DOI2BIB como módulo del motor, en versión ligera por API, a petición del usuario.

## Qué se entregó (código)

| Etapa | Estado | Verificación |
|---|---|---|
| 0 Docker | ✅ | 108 pytest del motor dentro del contenedor; imagen TeX Live fija por digest |
| 1 Plataforma web | ✅ | registro/login/recuperación verificados en navegador; compilación real con PDF en visor |
| 2 Git | ✅ código | panel, hitos, ramas, fusión de equipo con instantáneas |
| 3 Plantillas | ✅ código | importación ZIP validada, demostraciones, corregido vía SafeStore |
| 4 Tablero | ✅ código | 64 pruebas portadas de DATA-TRACK; Kanban con la misma lógica |
| 5 Asistente IA | ✅ código | proveedores con claves cifradas, chat, límite de gasto |
| 6 Sincronización | ✅ código | motor packages/sync; esquema de nube verificado dos corridas en postgres:17 |
| 7 Equipo | ✅ código | miembros, ramas equipo/…, fusión aprobada con --no-ff |
| Validador DOI | ✅ | 22 pruebas doradas portadas; suite del motor 130 en verde |

## El validador DOI (petición específica)

- Fuente: `validacion-doi2bib` (MIT, mismo autor). Se portó el comparador tolerante verificado (`bib_compare.py`) y sus 17 casos dorados reales, ahora 22 pruebas.
- **Sin Bonsai y sin contenedor pesado**: el usuario pidió explícitamente no usar Bonsai. La comparación consulta Crossref/DataCite por HTTP (función `fetch_bibtex` existente) y el árbitro de los casos de borde es **el modelo que el usuario tenga en Ajustes › Asistente de IA** (Ollama o LM Studio locales, o cualquier proveedor de nube), vía la configuración de la Etapa 5.
- Política anti-invención conservada: solo se aceptan DOIs resueltos por la autoridad; el árbitro clasifica, nunca genera.
- Reparación en `referencias-corregidas.bib` con claves conservadas (los `\cite` no se rompen); el `.bib` original no se modifica, todo pasa por SafeStore.
- Constante renombrada `BONSAI_SIM_MIN` → `ARBITRAJE_SIM_MIN`.

## Interfaz del editor y del área protegida (petición posterior del mismo día)

- **Sidebar plegable** con el botón del navbar; cerrado, el contenido ocupa todo el ancho. Dentro de un proyecto añade la sección «Este proyecto» con Editor, Referencias, Tablero, IA, Historial y Git; arriba quedan Proyectos, Plantillas y Ajustes (`AreaProtegida.tsx`, `components/sidebar`).
- **Paneles redimensionables**: divisores entre árbol, código y PDF (arrastrar con el ratón; con el teclado, flechas izquierda y derecha sobre el divisor). Límites: árbol de 160 a 480 px y ningún panel por debajo de 240 px, también con la ventana angosta y el menú abierto. El reparto y la vista se guardan en `localStorage` del navegador.
- **Vistas** «Editor», «Editor + PDF» y «PDF» desde la barra del editor. Sin desplazamiento de página: el aviso es flotante y el registro de latexmk queda debajo de los paneles.
- **Visor PDF reescrito** (`VisorPdf.tsx`): el zoom es relativo al ancho del panel (100 % = ajustado al ancho; de 50 % a 300 %) con botones, deslizador y Ctrl + rueda; dibujado según la densidad de píxeles y renderizaciones canceladas para que no se solapen. El doble clic sobre el PDF localiza la línea del fuente.
- **Motor**: `pdf_sync.locate` no esperaba a SyncTeX cuando la petición llegaba sin la revisión del PDF (el caso del doble clic en la web) y respondía 400 con un error interno; corregido con `await` y cubierto por una prueba nueva. `scripts/test.sh` del motor deja de recibir `LATEX_ENGINE_TOKEN`: Compose la inyecta en el contenedor de pruebas y hacía fallar 11 pruebas de la API con 401.

Verificación (2026-12-19, con los contenedores reconstruidos): suite del motor con 131 pruebas en verde (`docker compose run --rm --no-deps latex-engine bash scripts/test.sh`; `make` no está instalado en el anfitrión) y 6 pruebas `.cjs` en verde con Node en el anfitrión. Recorrido en un navegador headless propio a 1440×900, a 1280×800 con el menú abierto y a 390×844: sin desplazamiento de página en escritorio, arrastre exacto (el divisor queda bajo el puntero), límites respetados, vistas y reparto restaurados al recargar, doble clic → `main.tex` línea 13, móvil apilado y sin divisores.

Hallazgos pendientes (no corregidos; anteriores a estos cambios):

1. React avisa del «error #418» (desajuste de hidratación) en todas las páginas, también en el login. El HTML del servidor trae los estilos de emotion dentro del `<body>` y React regenera el árbol en el cliente: es la causa probable. Funciona, pero cuesta una segunda pintura y oculta otros avisos; se corrige en `app/layout.tsx` / `AppWrappers.tsx`.
2. `/favicon.ico` devuelve 404: la aplicación no tiene icono.
3. when2meet (DacefSync) no está en LaTeX Local; hace falta planificar su migración como etapa nueva antes de enlazarlo.

Nota de versiones: los cambios de interfaz quedaron dentro de dos commits hechos por otra sesión del agente sobre el mismo árbol (`4a03537` y `18c418e`). Las correcciones del divisor, de SyncTeX y de `test.sh` están sin confirmar.

## Desviaciones registradas respecto de los PRD

1. **Asistente IA con fetch directo** en lugar del AI SDK (misma interfaz, menos dependencias). ADR-08 anota la alternativa.
2. **Validador sin doi2bib.org ni Playwright**: autoridades por API (Crossref/DataCite/OpenAlex-candidatos). doi2bib solo re-renderiza Crossref; se elimina el navegador headless.
3. **python del motor**: 3.14.11 (el de la imagen `texlive/texlive`), no 3.15.3 como decía el stack; prevalece el código y el documento se corrige.
4. **Lista deIntentos en 0001**: `bloqueos_login` es tabla propia, no estaba en el modelo de datos.
5. **sync_miembros_proyectos** en la nube (membresía para RLS) añadida al esquema de nube.
6. **Worker**: `@latex-local/sync` y respaldo diario; LISTEN/NOTIFY quedó como acelerador pendiente (sondeo 3–60 s ya activo).

## Pendientes de verificación con evidencia de navegador

Recorrido E2E confirmado hasta compilación con PDF (registro → proyecto → editor → compilar). Pendiente de evidencia capturada: panel Git con hito, tablero Kanban, panel IA y validador sobre un .bib real de prueba.

## Próximos pasos

1. Terminar la captura E2E (Git, tablero, IA, validador con .bib sintético).
2. Ajustes › Nube: probar contra una instancia real de Neon y una de Supabase.
3. Corregir el desajuste de hidratación de la base de interfaz y darle un icono a la aplicación.
4. Escribir el PRD de la migración de when2meet (DacefSync) como etapa nueva.
5. Empujar la rama `v2` al fork cuando el usuario lo apruebe.

## Asistente editorial en el editor (PRD [20](../00-arquitectura/20-prd-asistente-editorial.md), mismo día)

Implementado y verificado en navegador con el modelo local **Bonsai-27B** (llama.cpp publicado en el anfitrión vía `host.docker.internal`, configurado como proveedor «Ollama (local)» autorizado para documentos desde Ajustes › Asistente de IA; sin contenedor ni dependencia propia — es solo un endpoint compatible con OpenAI):

- **Panel derecho «Asistente editorial»** con pestañas Problemas y Redacción; el botón «⚠ Problemas» enciende con contador de errores. Cada problema muestra severidad, mensaje y «Ir al error» (salta a `archivo:línea`, verificado con `main.tex:24`); «Resolver con IA» por elemento y «Resolver todos» secuencial.
- **Resolución con IA**: el modelo recibe el error, el log cercano y el fragmento del archivo; responde solo el fragmento corregido o `NO_PUDE`; la propuesta se muestra antes/después y «Aplicar» guarda (autosave) y recompila. E2E con Bonsai: error real `\section{Introducción` sin cerrar → propuesta exacta (cerró la llave) → aplicar → PDF regenerado sin errores.
- **Redacción**: barra flotante sobre la selección (Mejorar · Gramática · Ampliar · Resumir · Inglés) y «Continuar párrafo desde el cursor»; propuestas antes/después con Aplicar/Descartar. E2E: «este es un resumen del articulo» → «Se presenta un resumen del artículo.»; continuación coherente propuesta y descartada en la prueba.
- **Bugs encontrados y corregidos durante la verificación** (hallados precisamente por usar un modelo real):
  1. `consumir` enviaba los roles internos en español (`sistema`/`usuario`) al formato OpenAI: Bonsai rechazaba con «No user query found in messages». Ahora se mapean a `system`/`user`/`assistant` (la rama Anthropic ya lo hacía).
  2. La ruta de acciones calculaba `maxTokens` pero nunca se lo pasaba a `consumir`: con modelos de razonamiento la generación salía sin tope (~4 800 tokens de una vez).
  3. latexmk en re-ejecución no vuelve a invocar pdflatex y su salida ya no trae líneas de error → `diagnostics()` vacío y panel en 0 aunque la compilación fallara. El motor ahora recupera los diagnósticos del `main.log` del build y garantiza al menos un error genérico.
  4. «File ended while scanning» no trae archivo ni línea en el log de TeX: el resolvedor ahora trabaja sobre el archivo abierto (entero si tiene ≤150 líneas).
  5. «Mejorar» reemplazaba la selección *viva* al aplicar (si el usuario movió el cursor mientras la IA pensaba, se fusionaban líneas vecinas): ahora reemplaza el rango capturado al lanzar la acción.
- **Pruebas**: motor 136 pytest en verde (5 nuevas de diagnósticos); web TSC 0 y 125 vitest en verde. Comprometido en `v2` como `74d08ed` (incluye, fusionado, el trabajo en curso de la otra sesión: roles principal/respaldo, catálogo de modelos, verificación sin tokens, Google Gemini, migración 0010 aditiva, guardado.ts/avisos.ts).

Nota: la otra sesión del agente trabajó en paralelo sobre el mismo árbol (PRD 00-21); su parte quedó integrada en el mismo commit para que el árbol compile.

## Coordinador de instalación (`coordinador.py`, mismo día)

Script de operación en Python estándar (sin dependencias), igual en **Windows, Linux y macOS**, con menú o opciones directas:

- **1 — Instalación completa**: verifica Docker (si no está instalado, muestra las instrucciones para el sistema y **se detiene**; si el demonio no corre, intenta abrir Docker Desktop/systemctl y espera), crea el `.env` desde el ejemplo generando `POSTGRES_PASSWORD`, `APP_ENCRYPTION_KEY` y `LATEX_ENGINE_TOKEN`, o completa **solo las claves vacías** de un `.env` existente sin tocar el resto; construye imágenes, levanta contenedores y espera la salud real de base de datos (`pg_isready`), motor LaTeX (`/api/health` interno) e interfaz (`/api/sesion`); al final verifica cuántas migraciones se aplicaron y que `latexmk` compile, e imprime el resumen (URL, dónde viven los datos, perfiles opcionales).
- **2 — Reiniciar** servicios con espera de salud de la web.
- **3 — Restablecer credenciales del dueño**: usa el par `SUPER_ADMIN_LATEX_USER/PASS` del `.env` o lo pide en teclado; el hash Argon2id se genera con el mismo módulo de la aplicación dentro del contenedor web (la clave viaja por stdin, nunca en la línea de comandos), crea la cuenta como dueña si no existe, la reactiva si estaba desactivada y cierra sus sesiones. Verificado con un login real tras el restablecimiento.
- **4 — Eliminar volúmenes**: advertencia explícita de que borra datos reales de los volúmenes nombrados (`db-data`: usuarios/tablero/IA; `gitea-data`; `ollama-models`) y de que **no** toca `./projects` ni `./data` del host; exige escribir `BORRAR`.
- **5 — Estado**: contenedores, sondas de los tres servicios, migraciones aplicadas y cuentas dueño activas.

Probado en Windows 11: opciones 1, 2, 3 y 5 en verde; la 4 en su camino de cancelación (no borró nada). Comprometido como `5c1a8bb` con una línea en el README.

## Panel Git arreglado y con historial de archivos recuperables (petición de Fernando, mismo día)

Fernando reportó: activaba Git en «Tesis MRI» y al volver la página seguía diciendo «Este proyecto aún no usa Git». Eran tres fallas encadenadas, todas en el lado web:

1. **La imagen de ejecución de la web no traía el binario `git`**: `simple-git` fallaba en silencio (`checkIsRepo → false`) y el panel creía que el proyecto no usaba Git, mientras la activación — que va por el motor, que sí lo tiene — funcionaba. La imagen ahora instala `git` con `safe.directory '*'` global (dos contenedores comparten el bind del proyecto) e identidad de sistema para el committer de los hitos.
2. **Permisos del bind mount en Windows**: Docker Desktop le presenta los archivos a la web como dueño uid 1000 (`LATEX_UID`) y la web corría como 10001 — podía leer todo y no escribir nada («index.lock: Permission denied» al guardar hitos). La web ahora corre como el usuario `node` (uid 1000).
3. **`estado()` rompía con repo recién activado sin commits** (`revparse HEAD` no es resoluble en rama sin nacer): usaba el fatal como aviso y volvía a «aún no usa Git». Ahora usa `symbolic-ref` y tolera el log vacío.

Además, la petición: **ver el historial con los archivos que cambió cada commit para poder recuperar algo**. Un solo `log --name-only` con separadores trae la lista de archivos por commit, y el panel los lista con un botón **«Restaurar»** por archivo (vía motor, con instantáneas de SafeStore y commit automático `[auto]`) más **«Volver a este punto»** para el proyecto completo.

Verificación E2E (2026-12-19): proyecto de prueba con dos hitos → historial con archivos correctos por commit → restauración de `main.tex` a un commit anterior (el título revirtió) → commit `[auto]` visible en el historial. «Tesis MRI» muestra «Rama main · 148 cambios pendientes» con su botón «Guardar hito» (su primer hito lo guarda Fernando). Comprometido como `5c4a6f1`.

## Paginación completa en el visor PDF (petición de Fernando, 2026-12-20)

Donde decía «Página N de M» con un deslizador angosto, ahora hay un **panel de acciones de paginación**: primera página, anterior, **campo de número que salta a esa página en cuanto se escribe** (reactivo; Enter normaliza), siguiente y última página. Los botones de inicio/anterior se deshabilitan en la hoja 1 y los de siguiente/fin en la última; el porcentaje de zoom queda al lado.

Verificado E2E con un PDF de 6 páginas (proyecto de prueba desechable, ya eliminado): recorrido completo con los cuatro botones (estados de deshabilitado correctos en ambos extremos), salto reactivo escribiendo «5», y captura de pantalla en la que el lienzo dibuja el «Capítulo 4» con la página 4 escrita en el campo. Comprometido como `4d240c9`.
