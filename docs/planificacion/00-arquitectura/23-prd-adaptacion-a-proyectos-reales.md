# PRD — Proyectos reales: rutas de búsqueda, principal en subcarpeta, biblioteca de plantillas persistente y diagnóstico completo

> Estado: 🔍 en revisión — la etapa A (motor) está implementada y verificada el 2026-12-19, junto con «se abre el principal» y la copia del manuscrito real compilando con su estructura original. La biblioteca de plantillas (etapa B) y la sugerencia y edición de rutas (resto de la etapa C) siguen pendientes. Sin confirmar en git.
> **Fecha:** 2026-12-19 · Relacionados: [PRD Etapa 1: Plataforma web](../00-arquitectura/12-prd-etapa-1-plataforma-web.md) · [PRD Etapa 3: Plantillas](../00-arquitectura/14-prd-etapa-3-plantillas.md) · [PRD 22: Archivos, carpetas y búsqueda](../00-arquitectura/22-prd-archivos-carpetas-y-busqueda.md) · [PRD 24: Cargar un proyecto existente y ordenarlo](../00-arquitectura/24-prd-cargar-y-ordenar-proyectos-existentes.md) · [Mapeo de reutilización](../00-arquitectura/06-mapeo-de-reutilizacion.md) · [Despliegue con Docker](../06-despliegue/02-despliegue-con-docker.md) · Evidencia: [Actualización: compilar proyectos reales](../98-actualizaciones/2026-12-19-compilar-proyectos-reales.md)

## 1. Problema

**Objetivo:** que LaTeX Local compile y edite sin retoques un proyecto real que ya existe —principal en una subcarpeta, figuras y bibliografía compartidas, clase y estilos propios— sin que haya que reorganizarlo ni tocar ninguno de sus archivos.

Abrir ese proyecto desde la aplicación y, si el usuario quiere, ordenarlo a la convención se planifica aparte, en el [PRD 24](../00-arquitectura/24-prd-cargar-y-ordenar-proyectos-existentes.md).

Hasta ahora todo lo probado eran plantillas con los archivos en la raíz. Al subir una copia de un manuscrito real a la instalación local (88 archivos en 10 carpetas, 70 figuras, una bibliografía de 249 entradas, clase y estilo propios en la raíz, principal y capítulos en subcarpetas) aparecieron nueve fallos. El original no se tocó: solo se leyó.

| # | Hallazgo | Qué se vio | Estado (2026-12-19) |
|---|---|---|---|
| H1 | **La biblioteca de plantillas no tiene volumen.** El motor no monta la carpeta de datos | Importar un ZIP responde `507 Permission denied: '/data/plantillas'`; listar plantillas responde 500 y la pantalla muestra «Importar ZIP a is not iterable» | Pendiente (etapa B) |
| H2 | **La compilación no busca fuera de la carpeta del principal.** latexmk se ejecuta en esa carpeta, sin rutas de búsqueda | `LaTeX Error: File '…' not found` para una figura que está en una carpeta hermana. El `.latexmkrc` del proyecto no se puede guardar porque los archivos ocultos no se admiten | Resuelto: rutas de búsqueda, la raíz por omisión. Pendiente: editarlas desde el editor y leer el `.latexmkrc` como pista (PRD 24) |
| H3 | **No se puede abrir un proyecto existente.** El ZIP se rechaza o el proyecto no se crea antes de importarlo | «Importar ZIP» responde 404; vincular una carpeta no encuentra el principal si está en una subcarpeta. Un proyecto nuevo siempre arranca de una plantilla y deja restos que hay que borrar a mano | Trasladado al PRD 24 (RF-E8-01 a RF-E8-05) |
| H4 | **El diagnóstico llega cortado y ruidoso** | Mensajes a mitad de palabra: TeX parte el registro a 79 columnas. El error fatal sale dos veces. En una compilación buena, 100 avisos de pasadas intermedias («Citation undefined», hyperref) que el registro final ya no tiene. El aviso dice «El PDF anterior se conserva» cuando nunca hubo PDF | Resuelto salvo «Aún no hay PDF» (CP-E1-41) |
| H5 | **Referencias no encuentra la bibliografía compartida** | El `.bib` declarado dentro de un archivo `\input` se busca solo junto al principal: `revision: "missing"`, 0 entradas; «Añadir» crearía un segundo `.bib` divergente | Resuelto |
| H6 | **Se abre el primer archivo alfabético** | Al entrar en el proyecto se abre un `.bst` en vez del principal | Resuelto |
| H7 | **La carpeta de compilación se nombra solo por el nombre del principal** | Dos principales con el mismo nombre en carpetas distintas compartirían `.latex-local/build/main/` | Pendiente (CP-E1-43) |
| H8 | **Tras un fallo, la compilación siguiente no corre** | Corregida la causa o subido el archivo que faltaba, latexmk se niega («errors on a previous run») si no cambió nada que hubiera llegado a leer | Resuelto (`latexmk -g`) |
| H9 | **Los avisos de BibTeX no llegan al panel** | BibTeX avisó sobre una entrada de la bibliografía; su aviso va en un registro aparte (`.blg`), con otro formato, y nunca aparecía en el panel | Resuelto |

**Con la etapa A, la copia compila con su estructura original:** 41 páginas, las mismas que el PDF original, sin tocar ningún archivo (el único añadido es el PDF junto al principal). Antes solo compilaba «en plano», con todos los archivos en la raíz. El árbol con 88 archivos carga en ~1 s; el filtro y la búsqueda en el proyecto responden en menos de 1,5 s; subir 88 archivos tarda 11 s. Todos los paquetes de TeX que usa están en la imagen.

## 2. Persona objetivo

El autor que ya tiene su proyecto en Overleaf, en un repositorio o en una carpeta, con la estructura habitual —principal y capítulos en carpetas, figuras y bibliografía compartidas— y no quiere reorganizarlo para usar LaTeX Local.

## 3. Recorrido de uso (feliz)

1. La copia del proyecto ya está en la instalación (cómo subirla desde la aplicación sin restos de plantilla es el [PRD 24](../00-arquitectura/24-prd-cargar-y-ordenar-proyectos-existentes.md)).
2. Al entrar en el editor se abre el archivo principal, esté en la carpeta que esté. Hecho.
3. Pulsa «Compilar»: compila a la primera, sin tocar ningún archivo, también si el principal está en una subcarpeta y comparte figuras, bibliografía, clase y estilos. Y vuelve a compilar después de un fallo, aunque solo haya cambiado la configuración. Hecho.
4. El diagnóstico trae los mensajes completos y una sola vez; en una compilación buena, solo los avisos de la última pasada y los de BibTeX; los archivos se nombran respecto del proyecto. Hecho.
5. Si algo no se encuentra y ese archivo existe en el proyecto, el diagnóstico dice en qué carpeta está y ofrece «Añadir a las rutas de búsqueda»; al aceptar se recompila. Pendiente.
6. En Referencias, la bibliografía declarada en cualquier archivo del documento aparece con sus entradas, esté donde esté dentro de las rutas; «Añadir» escribe en ese `.bib`. Hecho.
7. En Plantillas, «Importar ZIP» funciona y la biblioteca sigue ahí después de reiniciar. Pendiente (etapa B).

## 4. Alcance

### Incluye

- ✅ **Rutas de búsqueda del proyecto.** Lista `search_paths` en `config.json` (carpetas relativas al proyecto). Si el principal está en una subcarpeta y la lista no existe, vale `["."]` (la raíz del proyecto); si el principal está en la raíz, la lista queda vacía y nada cambia. El compilador la traduce a `TEXINPUTS`, `BIBINPUTS` y `BSTINPUTS` con el separador final para los árboles propios de la distribución; el primer sitio donde busca es la carpeta del principal, porque latexmk se ejecuta allí. Sin búsqueda recursiva (`//`): cada carpeta se declara.
- ✅ **Referencias y validador DOI con las mismas rutas.** El `.bib` declarado se busca en la carpeta del principal y después en las rutas; se usa el primero que exista. Si no existe en ninguna, la pantalla lo dice y no se crea nada hasta que se pide.
- ⬜ **Sugerencia en el diagnóstico.** Cuando TeX no encuentra un archivo y ese archivo existe en el proyecto fuera de las rutas, el diagnóstico nombra la carpeta y el botón «Añadir a las rutas de búsqueda» la agrega y recompila.
- ⬜ **Rutas de búsqueda editables** desde el editor. El motor ya las valida y guarda (`PUT …/config`): rechaza rutas absolutas, con `..`, ocultas, dentro de `.latex-local` o que no existen. Falta la interfaz.
- ➡️ **Abrir proyecto existente** (ZIP o carpeta vinculada, candidatos en cualquier carpeta, pistas): trasladado al PRD 24.
- ⬜ **Biblioteca de plantillas persistente.** El motor monta la carpeta de datos, `coordinador.py` crea `data/plantillas`, la salud del motor comprueba que se puede escribir y la web muestra el error del motor con su motivo en lugar de un 500.
- ✅ **Diagnóstico completo.** Registro de TeX sin cortes (línea alargada al compilar), error fatal una sola vez, avisos leídos del registro de la última pasada, avisos de BibTeX y Biber, y archivos nombrados respecto del proyecto. ⬜ Falta el aviso «Aún no hay PDF» cuando nunca se generó.
- ✅ **Se abre el principal** al entrar en un proyecto.
- ✅ **Cada compilación corre al menos una pasada**, también después de un fallo.
- ⬜ **Carpeta de compilación por ruta del principal**, no solo por su nombre.

### No incluye (esta pasada)

Varios principales guardados por proyecto con selector rápido (hoy: «Usar como archivo principal»); ejecutar el `.latexmkrc` del proyecto (es código Perl: se lee como pista en el PRD 24, no se ejecuta); elegir el motor (pdflatex, xelatex, lualatex) desde la interfaz; importar desde Overleaf por dirección o clonar desde Git (Etapa 2); detección de clase según la revista. Pendiente de comprobar: la sincronización entre PDF y fuente (SyncTeX) con el principal en una subcarpeta y rutas de búsqueda; ninguna prueba de este PRD la cubre.

| ID | Requisito | Prioridad | Estado |
|---|---|---|---|
| RF-E1-32 | Rutas de búsqueda del proyecto, por defecto la raíz cuando el principal está en una subcarpeta; se traducen a `TEXINPUTS`, `BIBINPUTS` y `BSTINPUTS` con la carpeta del principal delante | Must | Hecho |
| RF-E1-33 | Lo que ya compilaba sigue compilando igual: sin rutas no cambia nada, y con rutas el orden es carpeta del principal, rutas, sistema | Must | Hecho |
| RF-E1-34 | Rutas inválidas (absolutas, con `..`, ocultas, dentro de `.latex-local`, inexistentes) se rechazan con 400 y sin escribir | Must | Hecho (motor); la interfaz, pendiente |
| RF-E1-35 | Referencias resuelve el `.bib` declarado, también en archivos `\input`, con las rutas de búsqueda; «Añadir» escribe en ese archivo | Must | Hecho |
| RF-E1-36 | Si un archivo no se encuentra y existe en el proyecto, el diagnóstico nombra la carpeta y ofrece añadirla a las rutas y recompilar | Should | Pendiente |
| RF-E1-37 | Las rutas de búsqueda se editan desde el editor, con control de conflictos | Should | Pendiente |
| RF-E1-38 | Mensajes de diagnóstico completos, sin cortes; el error fatal aparece una vez; los archivos se nombran respecto del proyecto | Must | Hecho |
| RF-E1-39 | Los avisos salen del registro del pase final: no hay «Citation undefined» cuando la última pasada sí las resolvió | Must | Hecho |
| RF-E1-40 | El aviso de una compilación fallida dice «Aún no hay PDF» si nunca se generó | Must | Pendiente |
| RF-E1-41 | Al abrir un proyecto se abre el archivo principal | Must | Hecho |
| RF-E1-42 | La carpeta de compilación se nombra por la ruta del principal | Must | Pendiente |
| RF-E1-43 | Tras una compilación fallida, la siguiente petición vuelve a compilar aunque no haya cambiado ningún archivo que TeX llegara a leer (`latexmk -g`) | Must | Hecho |
| RF-E1-44 | Los avisos de BibTeX (`Warning--…` en el `.blg`) y de Biber (`WARN - …`) llegan al diagnóstico, una sola vez y solo si la última pasada cargó esa bibliografía | Must | Hecho |
| RF-E3-15 | «Abrir proyecto existente» desde un ZIP o una carpeta vinculada, con detección del principal en subcarpetas y elección entre candidatos | Must | Trasladado al PRD 24 (RF-E8-02 y RF-E8-03) |
| RF-E3-16 | El proyecto abierto no arranca de plantilla y no importa lo generado, los respaldos ni los ocultos; nada se descarta sin quedar anotado | Must | Trasladado al PRD 24 (RF-E8-04 y RF-E8-05) |
| RF-E3-17 | Las pistas del proyecto (`.latexmkrc`, comentario `% !TeX root`) se convierten en rutas de búsqueda propuestas | Should | Trasladado al PRD 24 (RF-E8-03) |
| RF-E3-18 | La biblioteca de plantillas es persistente y escribible; la salud del motor y `coordinador.py` lo comprueban | Must | Pendiente |
| RF-E3-19 | Un error del motor en Plantillas se muestra con su motivo; nunca un 500 de la web | Must | Pendiente |

### Dependencias

Etapa 0 (compose y coordinador), Etapa 1 (editor y compilación), Etapa 3 (plantillas) y el [PRD 22](../00-arquitectura/22-prd-archivos-carpetas-y-busqueda.md) (carpetas, configuración del proyecto).

### Riesgos

R-04 (regresiones al cambiar la compilación: por eso sin rutas no cambia nada, y hay una prueba que lo fija), R-09 (ZIP ajeno con rutas maliciosas o principal ambiguo: pasa con la apertura de proyectos al PRD 24), R-15 (pérdida de datos: la fuente siempre se lee y nunca se escribe; todo pasa por SafeStore) y R-17 (alcance: etapas cortas con verificación propia).

## 5. Diagrama — dónde busca TeX

```
 proyecto/                                  config.json
 ├── en/main.tex            ← principal     └─ search_paths: ["."]
 ├── en/capitulos/*.tex                        (por omisión, porque el
 ├── figures/…                                  principal está en una subcarpeta)
 ├── bibliografia/bibliografia.bib
 ├── estilos/…
 └── clase.cls

 Compilar
    │  latexmk se ejecuta en la carpeta del principal (en/)
    │  TEXINPUTS = .:<rutas>:      «.» es esa carpeta; la raíz entra por «rutas»
    │  BIBINPUTS = .:<rutas>:
    │  BSTINPUTS = .:<rutas>:
    │  latexmk -g -norc …          al menos una pasada en cada petición
    ▼
    ├── con error ──► se lee del registro de la última pasada:
    │                  mensaje completo, una vez, archivos respecto del proyecto
    └── bien ───────► avisos del registro de la última pasada
                       + avisos de BibTeX (su .blg), solo si esa pasada cargó el .bbl

 Pendiente: «File 'X' not found» y X existe en el proyecto fuera de las rutas
            ──► «Añadir <carpeta> a las rutas» ──► recompilar
```

## 6. Casos de prueba

Las pruebas del motor están en `apps/latex-engine/tests/test_rutas_busqueda.py`; las de la interfaz, en `apps/web/tests/archivos.test.ts` y `packages/contracts/tests/esquemas.test.ts`.

| # | Caso | Esperado | Evidencia |
|---|---|---|---|
| CP-E1-32 | Principal en una subcarpeta; figura, `.bib`, `.bst` y `.cls` en la raíz | Compila sin tocar archivos; el proceso lleva `TEXINPUTS`, `BIBINPUTS` y `BSTINPUTS` con `.` y la raíz | ✅ `test_cp_e1_32…` (compila por `/compile` y por `/compile/stream`; el único archivo añadido es el PDF del principal) |
| CP-E1-33 | Proyecto con todo en la raíz (las plantillas) | Compila igual que antes; `search_paths` queda vacía | ✅ `test_cp_e1_33…` |
| CP-E1-34 | Un mismo nombre en la raíz y junto al principal | Gana el del principal, el mismo orden que TeX | ✅ `test_cp_e1_34…` |
| CP-E1-35 | Rutas con `..`, absolutas, ocultas, dentro de `.latex-local` o inexistentes | 400 y nada escrito | ✅ `test_cp_e1_35…` (catorce entradas inválidas; las válidas se normalizan y no se repiten) |
| CP-E1-36 | `\bibliography` en un archivo `\input` y el `.bib` en la raíz | Referencias lo resuelve con su revisión y sus entradas; «Añadir» escribe ahí y no aparece un segundo `.bib` | ✅ `test_cp_e1_36…`; en la copia real, 249 entradas y 0 citas sin resolver |
| CP-E1-37 | `.bib` declarado que no existe en ninguna ruta | `missing` con la ruta propuesta; no se crea hasta que se pide | ✅ `test_cp_e1_37…` |
| CP-E1-38 | Figura fuera de las rutas que existe en el proyecto | El diagnóstico trae la carpeta; «Añadir a las rutas» la agrega y la siguiente compilación es buena | Pendiente |
| CP-E1-39 | Error con una ruta larga | Mensaje completo en `diagnostics`, sin cortes | ✅ `test_cp_e1_39…` (una ruta de más de 79 columnas; un solo error, con el archivo respecto del proyecto) |
| CP-E1-40 | Citas y referencias resueltas en el pase final | Ningún aviso de «Citation undefined» ni «Reference undefined»; el error fatal sale una vez; el `Overfull` de la última pasada sí aparece | ✅ `test_cp_e1_40…` |
| CP-E1-41 | Primera compilación fallida sin PDF; después otra con PDF previo | «Aún no hay PDF»; luego «El PDF anterior se conserva» | Pendiente |
| CP-E1-42 | Entrar en un proyecto con principal en subcarpeta y un `.bst` antes alfabéticamente | Se abre el principal | ✅ `apps/web/tests/archivos.test.ts`, «al entrar al editor se abre el archivo principal (CP-E1-42)», 3 pruebas; en navegador, en las dos copias reales, una sola pestaña abierta y es la del principal |
| CP-E1-43 | Dos principales con el mismo nombre en carpetas distintas | Carpetas de compilación distintas; compilar uno no borra el resultado del otro | Pendiente |
| CP-E1-44 | Editar las rutas desde el editor | Se guardan con la revisión vigente y se usan en la siguiente compilación | Pendiente |
| CP-E3-11 | «Abrir proyecto existente» desde un ZIP con el principal en una subcarpeta | Proyecto creado, `main_file` fijado, sin restos de plantilla ni generados | Trasladado al PRD 24 (CP-E8-02) |
| CP-E3-12 | ZIP o carpeta con tres candidatos | Diálogo y se respeta la elección (completa CP-E3-03) | Trasladado al PRD 24 (CP-E8-03) |
| CP-E3-13 | Carpeta vinculada con el principal en una subcarpeta | Se detecta igual que en el ZIP | Trasladado al PRD 24 (CP-E8-07) |
| CP-E3-14 | `.latexmkrc` con `TEXINPUTS` y comentario `% !TeX root` en un capítulo | Rutas propuestas al abrir | Trasladado al PRD 24 (CP-E8-04) |
| CP-E3-15 | Importar un ZIP en la biblioteca y reiniciar el motor | 200; la plantilla sigue ahí; `/data/plantillas` escribible en la salud | Pendiente |
| CP-E3-16 | Motor sin la carpeta de datos | Plantillas muestra el motivo del 507; `coordinador.py` opción 1 avisa antes de construir | Pendiente |
| CP-E3-17 | Abrir un proyecto desde un ZIP o una carpeta | La fuente queda intacta: misma suma de comprobación antes y después | Trasladado al PRD 24 (CP-E8-10) |
| CP-E1-45 | La copia del manuscrito real, con su estructura original | Compila sin tocar ningún archivo: mismo número de páginas que el PDF original y 0 citas sin resolver | ✅ Por la API: `success`, 41 páginas (las del PDF original), 0 errores; en navegador: «Compilado en 7,7 s», vista previa de 41 páginas, «Problemas (14)». Único archivo añadido: el PDF junto al principal |
| CP-E1-46 | Falta una figura, se sube y se vuelve a compilar sin cambiar nada más | La segunda compilación corre y da PDF | ✅ `test_cp_e1_46…`; comprobada en rojo contra la imagen del motor sin el arreglo (falla justo en la segunda compilación) |
| CP-E1-47 | Bibliografía con un aviso de BibTeX; luego el documento deja de usar bibliografía | El aviso llega una vez; después no queda ninguno del registro anterior | ✅ `test_cp_e1_47…`; en la copia real, el aviso de BibTeX aparece una vez en el panel |

## 7. Criterios de aceptación — checklist de verificación

- [x] CP-E1-32 a 37, 39, 40, 42, 46 y 47 automatizadas, cada una con su identificador en el nombre.
- [ ] CP-E1-38, 41, 43 y 44 automatizadas, y CP-E3-15 y 16 cuando llegue la etapa B.
- [x] Suite del motor en verde con TeX disponible: 163 pruebas (153 anteriores y 10 nuevas).
- [x] `npm run typecheck --workspace apps/web` sin errores y `npx vitest run` en `apps/web` en verde: 102 pruebas (99 anteriores y 3 nuevas). `packages/contracts`: typecheck sin errores y 5 pruebas (1 nueva, `search_paths`).
- [x] CP-E1-45: la copia del manuscrito real compila en la instalación local con su estructura original.
- [x] Recorrido en navegador: compilar, diagnóstico y Referencias con la bibliografía compartida.
- [ ] Recorrido en navegador: abrir proyecto existente (PRD 24), sugerencia de rutas y Plantillas importa un ZIP.
- [ ] `coordinador.py` opción 1 verifica la carpeta de plantillas.
- [x] Este PRD pasa a 🔍 en revisión (etapa A).

## 8. Plan por etapas

| Etapa | Qué | Dónde | Pruebas | Estado |
|---|---|---|---|---|
| A · Motor | `search_paths` en la configuración; entorno de compilación; Referencias y validador DOI con las mismas rutas; diagnóstico sin cortes, sin duplicados y del pase final; avisos de BibTeX; `latexmk -g`; archivos del diagnóstico respecto del proyecto | `apps/latex-engine/backend/{projects,compiler,references,doi_lookup,main}.py`, `packages/contracts/src/index.ts` | CP-E1-32 a 35, 37, 39, 40, 46 y 47 | Hecha (2026-12-19) |
| A2 · Motor, resto | Aviso «Aún no hay PDF»; carpeta de compilación por ruta del principal | `apps/latex-engine/backend/{main,compiler}.py` | CP-E1-41 y 43 | Pendiente |
| B · Plantillas | Volumen de datos en el motor; carpeta creada y comprobada; error del motor tal cual en la web | `docker-compose.yml`, `coordinador.py`, `apps/latex-engine/backend/{plantillas,main}.py`, `apps/web/src/app/api/{plantillas,proyectos}/route.ts` | CP-E3-15 y 16 | Pendiente |
| C · Web | Se abre el principal (hecho); sugerencia de rutas en el diagnóstico; rutas editables | `apps/web/src/features/editor/`, `apps/web/src/lib/client/archivos.ts` | CP-E1-38, 42 y 44 | Parcial: CP-E1-42 hecha |

«Abrir proyecto existente» (antes en la etapa B) pasó al [PRD 24](../00-arquitectura/24-prd-cargar-y-ordenar-proyectos-existentes.md) junto con la migración. Cada etapa se verifica antes de pasar a la siguiente.

## Ejemplos

`config.json` de un proyecto cuyo principal está en `en/main.tex` y comparte recursos en la raíz:

```json
{
  "engine": "pdflatex",
  "mode": "final",
  "passes": 1,
  "main_file": "en/main.tex",
  "search_paths": [".", "estilos"]
}
```

Un proyecto con todo en la raíz no lleva `search_paths`, o la lleva vacía.

## Nota sobre la documentación

Este documento describe la estructura del proyecto real de forma genérica: no copia contenido, datos de investigación, rutas de usuario ni nombres de sus archivos.
