# Actualización — LATEX-LOCAL-DATACEF: migrar y ordenar proyectos existentes, carga de proyectos reales y modo nocturno

> Fecha: 2026-12-20 · Ecosistema: LaTeX Local (fork `cenarius1985/latex-local`, rama `v2`) · Vault: DATACEF
> Estado: ✅ ejecutado — implementado y verificado (motor 202/202, web 125/125, recorrido en navegador 20/20 y la copia real ordenada y comparada 41/41 páginas). El PRD queda 🔍 en revisión a la espera de tu aprobación final.

## Resumen

El [PRD 24](../00-arquitectura/24-prd-cargar-y-ordenar-proyectos-existentes.md) quedó implementado completo (sus cinco etapas). «Nuevo proyecto» abre un diálogo con tres caminos: **desde una plantilla** (como siempre), **cargar un proyecto existente** (ZIP, carpeta del equipo o carpeta del servidor, con o sin ordenar) y **migrar y ordenar**. Todo pasa por una zona de espera fuera del registro: el proyecto solo se crea al confirmar, las fuentes nunca se escriben y cada carga termina con una compilación cuyo resultado se ve antes de entrar al editor. La migración tiene vista previa en seco (movimientos, renombres, reescrituras de referencias, dejados fuera, sin resolver y colisiones), perfiles de convención editables y guardables, y una compuerta que compila original y resultado con el mismo motor y los compara página a página antes de entregar. Además, a pedido del usuario, el **modo nocturno** del template ahora abarca el editor (CodeMirror), el visor y las hojas del PDF, que se invierten con matiz para leer de noche.

## Qué se entregó (código)

| Pieza | Archivo | Qué hace |
|---|---|---|
| Zona de espera | `apps/latex-engine/backend/cargar.py` (nuevo) | ZIP y archivos de carpeta llegan a `.zona/` (invisible para el registro, autolimpieza 24 h); validación completa antes de escribir nada; desdoble de la carpeta contenedora de Overleaf |
| Candidatos y pistas | `cargar.py` | Principales en cualquier carpeta con orden de preferencia y «% !TeX root»; motor y rutas propuestos desde `.latexmkrc` y `% !TeX program`; generados, respaldos y ocultos excluidos con motivo |
| Carga confirmada | `main.py` (`POST …/cargar`, `GET …/informe`, `/api/cargar/*`) | Los archivos pasan al proyecto por SafeStore; una compilación; informe guardado y reabrible |
| Proyecto sin plantilla | `projects.py` (`sin_plantilla`) | Cargar no deja restos de plantilla |
| Vincular y copiar | `main.py` (`from-path`) | Rutas relativas resueltas contra `projects/` (defecto heredado corregido); principal detectado en subcarpetas; copiar deja el origen byte a byte igual |
| Planificador puro | `apps/latex-engine/backend/ordenar.py` (nuevo) | `planificar()` sin base ni TeX: perfil de convención, reglas de rol, renombrado solo lo necesario (principal, bibliografía única, nombres no direccionables), resolución de referencias en el orden de TeX, colisiones con prefijo, sin uso agrupado por carpeta |
| Aplicar y verificar | `ordenar.py` (`aplicar`, `compilar_copia`, `aplicar_y_verificar`) | Escritura por SafeStore; el original se compila en copia temporal con sus rutas de búsqueda; compuerta: éxito y páginas coinciden (bloqueante), texto por página informado (no bloqueante); si no pasa, no se entrega nada y queda el informe |
| Perfiles guardables | `migrations/0012_perfiles_convencion.sql`, `api/ajustes/perfiles/route.ts`, `lib/perfiles.ts` | Tabla rol → carpeta con nombre; validación pura probada; sección «Migración de proyectos» en Ajustes |
| Diálogo y tarjetas | `features/projects/{CargarProyecto,MigrarProyecto,SelectorPerfil}.tsx` (nuevos), `PaginaProyectos.tsx` | Tres caminos en un diálogo; casilla «Migrar y ordenar» al cargar; acción ⇄ «Ordenar a la convención…» en cada tarjeta; sin cuadros del navegador |
| Modo nocturno | `features/editor/Editor.tsx`, `VisorPdf.tsx`, `styles/App.css`, miniaturas | El CodeMirror sigue al conmutador luna/sol (theme reactivo + reglas `.cm-*`); la hoja del visor y las miniaturas se invierten con matiz (`body.dark .hoja-*`) |
| Pruebas | `tests/test_cargar.py`, `tests/test_ordenar.py`, `tests/test_migrar.py`, `apps/web/tests/{cargar,perfiles}.test.ts` | CP con identificador en el nombre; la migración con compilaciones reales |

## Cómo se verificó

- **Motor: 202/202** (antes 165): 11 de carga (CP-E8-02 a 10), 10 del planificador (CP-E8-12 a 20 y 28), 7 de migración con compilación real (CP-E8-21 a 26 y 29).
- **Web: 125/125** con typechecks limpios.
- **Recorrido E2E en navegador sobre la instalación real: 20/20** (CP-E8-30 y CP-E8-01/02/06/07/08/11/21/23): los tres caminos del diálogo, ZIP con principal en subcarpeta, vista previa del plan, migración entregada con «Migración verificada», editor con PDF, sin `prompt()` ni `confirm()` y sin errores nuevos de consola.
- **Regresión: recorridos de archivos 63/63 y de proveedores 36/36** sobre la instalación real, con limpieza final (9/9 proveedores, 0 filas de prueba).
- **Criterio del PRD con la copia real:** `paper-mri-us-en` se ordenó a la convención — 20 movimientos, 19 referencias reescritas, 0 sin resolver, 0 colisiones — y la compuerta comparó las dos compilaciones: **41 páginas contra 41**, con tres páginas que solo cambian por flotación de figuras, informadas sin bloquear. El original quedó byte a byte intacto; `paper-mri-us-en-ordenado` quedó en la instalación para revisarlo (archivarlo no toca el original, CP-E8-29).
- **Despliegue real:** motor/web/worker recreados, migración 0012 aplicada, dueño sin marca, proyectos y proveedores intactos.

## La compuerta atrapó un defecto real (R-19)

En el primer intento con la copia real, la migración **no se entregó**: el reescritor calculaba las rutas nuevas relativas a la carpeta del archivo que referencia (`../../imagenes/…` desde un capítulo), pero TeX las resuelve desde la carpeta de compilación (la del principal en la raíz), así que la referencia se salía del proyecto. La compuerta lo detectó (el ordenado no compilaba), no creó nada y el informe mostró el fallo exacto. Corregido el cálculo (base = carpeta del principal), la misma migración se entregó con las 41 páginas coincidentes.

## Modo nocturno (pedido del usuario)

El template alterna `body.dark` con su icono luna/sol, pero el editor y las hojas quedaban blancos. Ahora: el CodeMirror usa su tema oscuro reactivo al conmutador (con reglas para gutters, línea activa, selección y tooltips en la paleta navy del template), y la hoja del visor y las miniaturas de Proyectos y Plantillas se invierten con matiz (`invert(0.91) hue-rotate(180deg)`) para leer de noche sin perder los colores. Verificado en navegador con el conmutador real: editor `rgb(17, 28, 68)` y hoja invertida en modo noche.

## Nota sobre la instalación real

El proyecto **`paper-mri-us-en-ordenado`** quedó creado en tu instalación con la copia ordenada y verificada (41 páginas). Revísalo y compáralo con el original desde Historial; si prefieres solo el original, archívalo con el botón 🗃 — el original no se toca.

## Reparación del validador DOI (reportada por el usuario)

Al abrir Referencias en el proyecto ordenado, el usuario vio 0 referencias y un par de TypeError al validar. Diagnóstico sobre el motor real: la inspección sí veía las 249 entradas de `referencias.bib`; el validador tenía **cuatro defectos latentes en cadena** (la función nunca se había corrido de punta a punta): la ruta lo envolvía con `asyncio.to_thread` siendo async (devolvía la corrutina sin ejecutarla — los TypeError reportados), un `transport=transport` que no existe (la variable se llama `transporte`), un `await` sobre `fetch_bibtex` que es síncrona (va en hilo), y el dict `{bibtex, source, ...}` pasado donde se espera el texto BibTeX. Corregidos los cuatro, la página ahora toma las entradas existentes al abrir (sección «Tu bibliografía» con las 249 claves y su estado), **valida de inmediato con el proceso determinístico sin modelo de IA** (el árbitro solo queda para casos de borde, y sin consultarlo no rompe nada) y el informe real dio OK 58 · ERROR 21 (tope del semáforo de búsquedas simultáneas; se reintentan) · MISMATCH 1 · SIN_VALIDAR 169.

## Límite por corrida y reanudación (pregunta del usuario)

El límite de 80 (configurable hasta 300) es un presupuesto por corrida para no machacar Crossref/DataCite. Antes, cada corrida gastaba el presupuesto en las mismas primeras entradas y el informe se perdía al cerrar el navegador. Ahora: el informe **se guarda en el proyecto** (`.latex-local/validacion-doi.json`) al terminar cada corrida — la petición ya está en el motor, así que cerrar el navegador o cambiar de proyecto no la detiene ni pierde el resultado —; la página lo muestra de inmediato al abrir; y la corrida siguiente **reanuda**: las entradas ya OK con el mismo DOI no gastan el límite, que avanza hacia las pendientes. Con 249 entradas, dos o tres aperturas cubren todo; si los .bib cambian, el informe previo se descarta y se revalida completo. El formulario de la IA sigue sin intervenir: el proceso es determinístico.

Evidencia en la instalación real (`paper-mri-us-en-ordenado`): la segunda visita a Referencias mostró al instante el informe guardado (OK 137 · ERROR 13 · MISMATCH 1 · SIN_VALIDAR 98, avanzado desde OK 58 · SIN_VALIDAR 169 de la primera corrida) sin volver a gastar el presupuesto en las ya verificadas. Cubierto por tres pruebas nuevas en el motor (persistencia, reanudación sin gastar límite, descarte si cambian los .bib) y el push `016181f`.

## Próximos pasos

1. Tu revisión de `paper-mri-us-en-ordenado` y la aprobación final del [PRD 24](../00-arquitectura/24-prd-cargar-y-ordenar-proyectos-existentes.md) (queda 🔍 en revisión).
2. RF-E8-18 (carpeta de entrada de solo lectura) queda Could, sin hacer.
3. Confirmar y publicar los cambios cuando lo pidas.
