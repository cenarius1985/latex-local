# Actualización — LATEX-LOCAL-DATACEF: compilar proyectos reales sin tocarlos

> Fecha: 2026-12-19 · Ecosistema: LaTeX Local (fork `cenarius1985/latex-local`, rama `v2`) · Vault: DATACEF
> Estado: 🔍 en revisión — implementado y verificado con pruebas automatizadas, con la copia de un manuscrito real y en un navegador real; sin confirmar en git.

## Resumen

Un proyecto con la estructura de un artículo real —principal y capítulos en una subcarpeta, figuras, bibliografía, clase y estilos compartidos fuera de ella— ahora compila en LaTeX Local sin mover ni editar ninguno de sus archivos, y al entrar en el editor se abre su archivo principal y se ve el PDF. Se arreglaron las cuatro causas que lo impedían y dos huecos que destapó al probarlo. Todo está en la etapa A del [PRD 23](../00-arquitectura/23-prd-adaptacion-a-proyectos-reales.md). El sistema de migración y carga de proyectos existentes que pidió el usuario después está planificado, todavía sin código, en el [PRD 24](../00-arquitectura/24-prd-cargar-y-ordenar-proyectos-existentes.md), a la espera de su aprobación.

## Qué se entregó (código)

| Pieza | Archivo | Qué hace |
|---|---|---|
| Rutas de búsqueda | `apps/latex-engine/backend/projects.py` | `search_paths` en la configuración, validadas al guardar (`_carpetas_de_busqueda`). Si el principal está en una subcarpeta y no se guardó ninguna, vale la raíz del proyecto (`search_paths()`); las que dejan de existir se omiten en vez de fallar |
| Entorno de compilación | `apps/latex-engine/backend/compiler.py` (`_latexmk_plan`, `_latex_env`) | `TEXINPUTS`, `BIBINPUTS` y `BSTINPUTS` con esas carpetas; latexmk sigue ejecutándose en la carpeta del principal. `max_print_line=2000` para que TeX no corte los mensajes; `-g` para que compile al menos una pasada en cada petición; el registro viejo se borra antes de compilar |
| Diagnóstico | `apps/latex-engine/backend/compiler.py` (`_registro_final`, `_diagnosticos_final`, `_avisos_bibliografia`, `_relativos`) | Con error: se lee del registro de la última pasada, completo y una sola vez. Bien: los avisos de la última pasada y los de BibTeX y Biber, solo si esa pasada cargó el `.bbl`. Los archivos se nombran respecto del proyecto |
| Rutas de la API | `apps/latex-engine/backend/main.py` | `/compile` y `/compile/stream` reciben las rutas de búsqueda; `GET …/config` devuelve `search_paths` y `resolved_path`; `PUT …/config` acepta `search_paths` |
| Referencias y validador DOI | `apps/latex-engine/backend/references.py`, `doi_lookup.py` | El `.bib` declarado se busca también en las rutas de búsqueda |
| Contrato | `packages/contracts/src/index.ts` | `search_paths`, opcional, en `esquemaConfigProyecto` (lo que guardaron las versiones anteriores sigue siendo válido) |
| Archivo inicial del editor | `apps/web/src/lib/client/archivos.ts`, `apps/web/src/features/editor/Editor.tsx` | El listado de archivos y la configuración se piden juntos; `archivoInicial()` elige el principal si existe y, si no, el primer archivo (nunca una carpeta) |

Pruebas nuevas, cada una con su identificador en el nombre: `apps/latex-engine/tests/test_rutas_busqueda.py` (10), `apps/web/tests/archivos.test.ts` (+3) y `packages/contracts/tests/esquemas.test.ts` (+1).

## Decisiones

1. **No se reorganiza el proyecto para que compile.** latexmk se ejecuta donde está el principal y la raíz entra por las rutas de búsqueda; lo que ya compilaba se resuelve en el mismo orden que antes, y hay una prueba que lo fija (CP-E1-33).
2. **La raíz por omisión.** Con el principal en una subcarpeta, `["."]` si no se guardó ninguna ruta; con el principal en la raíz, la lista queda vacía y el entorno de compilación no cambia.
3. **El diagnóstico es el del final.** El terminal de latexmk repite los avisos de las pasadas intermedias (citas que BibTeX todavía no había resuelto). Con la copia real, la salida daba 100 avisos y el registro de la última pasada, 13 verdaderos.
4. **Ancho de línea máximo.** TeX corta sus líneas a 79 columnas en el terminal y también en el registro; un error con una ruta larga llegaba partido en los dos. `max_print_line` lo amplía al compilar, que es más simple que recomponer líneas al leerlas.
5. **`latexmk -g`.** Tras una compilación fallida, latexmk se niega a correr otra vez si no cambió ningún archivo que hubiera llegado a leer; corregir la configuración o subir la figura que faltaba no bastaba. Con `-g` corre al menos una pasada en cada petición (coste: una pasada rápida de BibTeX cuando nada cambió).
6. **Avisos de BibTeX solo si se usó la bibliografía.** BibTeX escribe sus avisos en su propio registro (`.blg`) y con otro formato; cuentan únicamente si la última pasada de TeX abrió ese `.bbl`, para no heredar el aviso de una compilación anterior.
7. **El principal se decide con la configuración ya cargada.** El efecto que elige el archivo inicial veía los archivos antes que la configuración y abría el primero por orden alfabético. Ahora el listado y la configuración llegan juntos y la elección es una función pura.

## Verificación (2026-12-19)

- Motor: 163 pruebas en verde con TeX disponible (153 anteriores y 10 nuevas de `test_rutas_busqueda.py`: CP-E1-32 a 37, 39, 40, 46 y 47). Las `.cjs` de la interfaz se omiten en ese contenedor porque no tiene Node.
- `npm run typecheck --workspace apps/web`: sin errores. `npx vitest run` en `apps/web`: 102 pruebas en verde en 6 archivos (99 anteriores y 3 de CP-E1-42).
- `packages/contracts`: typecheck sin errores y 5 pruebas en verde (1 nueva).
- Prueba de regresión en rojo: CP-E1-46 se ejecutó primero contra la imagen del motor sin el arreglo y falló exactamente en la segunda compilación.
- Copia del manuscrito real, por la API de la aplicación: `success`, 41 páginas (las mismas que el PDF original), 0 errores y 14 avisos (13 de la última pasada y 1 de BibTeX). Primera compilación 22,7 s; las siguientes, unos 8 s. El único archivo añadido al proyecto es el PDF junto al principal.
- Copia real, en el navegador, hacia las 21:35: «Compilado en 7,7 s», vista previa «Página 1 de 41», panel «Problemas (14)» con una tarjeta por aviso. Al entrar en el editor, en las dos copias (estructura real y plana), se abre una sola pestaña y es la del principal, con `\documentclass` a la vista.
- Referencias de la copia real: la bibliografía compartida con 249 entradas y 0 citas sin resolver.
- Regresión del recorrido del PRD 22, repetido después del cambio del editor: **63 de 63 comprobaciones en verde**.
- Consola del navegador: solo los errores previos (React #418 de hidratación y el 404 del icono) y el 500 de Plantillas, que sigue pendiente.
- Limpieza: ninguna fila ni copia de prueba (`zz-prueba-*`). El repositorio original del manuscrito solo se leyó.

## Trabajo en paralelo

Otra sesión del agente trabajó antes en el panel Git sobre el mismo árbol: su último commit es `5c4a6f1` (20:08:33) y desde entonces no cambió ningún archivo. Aun así, antes de cada reconstrucción y de cada reemplazo de contenedor se volvió a comprobar (archivos modificados, commits, contenedores). `Editor.tsx` es un archivo compartido: se editó por fragmentos, volviéndolo a leer antes.

## Desviaciones respecto del plan (PRD 23)

1. **Línea alargada al compilar.** El plan decía «líneas partidas recompuestas al leerlas»; `max_print_line` lo evita en el origen.
2. **`latexmk -g`** no estaba en el plan: requisito nuevo RF-E1-43, con su prueba CP-E1-46.
3. **Avisos de BibTeX** no estaban en el plan: requisito nuevo RF-E1-44, con su prueba CP-E1-47.
4. **«Se abre el primer archivo alfabético» era una carrera de estado**, no solo una cuestión de elegir mejor: la corrección del plan (elegir el principal) ya estaba y fallaba igual.
5. **Archivos del diagnóstico respecto del proyecto.** Para lo que encuentra por las rutas de búsqueda, TeX escribe una ruta absoluta; con un principal en subcarpeta, `main.tex` a secas era el de la raíz. RF-E1-38 quedó ampliado.
6. **«Abrir proyecto existente» y la migración se separan** en el PRD 24, con sus propios requisitos y pruebas; en el PRD 23 quedaron anotados como trasladados.

## Hallazgos previos, sin corregir

- **La biblioteca de plantillas no tiene volumen** (PRD 23, hallazgo H1): listarlas responde 500 y la pantalla muestra «a is not iterable». Pendiente de su etapa B.
- **No se puede entrar un proyecto que ya existe**: «Importar ZIP» responde 404 porque importa antes de crear el proyecto, y «Vincular carpeta» no encuentra el principal si está en una subcarpeta. Es la etapa 1 del PRD 24.
- **Diagnóstico y compilación, resto del PRD 23**: aviso «Aún no hay PDF», carpeta de compilación nombrada solo por el nombre del principal, sugerencia de «Añadir a las rutas de búsqueda» y edición de rutas desde el editor. La sincronización entre PDF y fuente con rutas de búsqueda no está comprobada.
- **La aplicación no trae icono** (404 de `/favicon.ico`) y **React #418** en la consola: anteriores a esta actualización.

## Próximos pasos

1. El usuario aprueba o ajusta el PRD 24 (decisiones D1 a D5) antes de escribir su código.
2. El usuario revisa el PRD 23 (etapa A) y decide cuándo se hacen la etapa B y el resto.
3. Confirmar los cambios cuando el usuario lo pida.
4. Las dos copias de prueba del manuscrito siguen en la instalación local; se quitan solo si el usuario lo pide.
