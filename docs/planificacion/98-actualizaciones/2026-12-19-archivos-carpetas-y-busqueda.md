# Actualización — LATEX-LOCAL-DATACEF: carpetas, subida de archivos y búsqueda en todo el proyecto

> Fecha: 2026-12-19 · Ecosistema: LaTeX Local (fork `cenarius1985/latex-local`, rama `v2`) · Vault: DATACEF
> Estado: 🔍 en revisión — implementado y verificado con pruebas automatizadas y con un recorrido real en navegador sobre proyectos temporales; sin confirmar en git.

## Resumen

El editor organiza un proyecto como un proyecto real: una carpeta para las figuras y otra para el contenido, subcarpetas de varios niveles, subida de archivos sueltos (`.tex`) y de carpetas enteras conservando su estructura, movimiento y renombrado con historial, búsqueda en todo el proyecto por nombre de archivo y por contenido, y un nombre estándar para la bibliografía cuando el documento no la declara. Los avisos usan el estilo de la aplicación. Todo está en el PRD [22-prd-archivos-carpetas-y-busqueda](../00-arquitectura/22-prd-archivos-carpetas-y-busqueda.md); lo que enseñó un proyecto real al probarlo quedó en el [PRD 23](../00-arquitectura/23-prd-adaptacion-a-proyectos-reales.md), cuya etapa del motor se implementó el mismo día ([Actualización: compilar proyectos reales](../98-actualizaciones/2026-12-19-compilar-proyectos-reales.md)).

## Qué se entregó (código)

| Pieza | Archivo | Qué hace |
|---|---|---|
| Carpetas en `SafeStore` | `apps/latex-engine/backend/safety.py` | `folders()` (mismo recorrido y exclusiones que `files()`), `mkdir()`, `remove_tree()` y `move_tree()`; `files()` no cambia |
| Listado y proyectos nuevos | `apps/latex-engine/backend/projects.py` | `list_entries()` devuelve archivos y carpetas con su tipo; `create_project()` crea `imagenes/` y `capitulos/` |
| Rutas del motor | `apps/latex-engine/backend/main.py` | `GET …/files?folders=true`, `POST …/folders`, `DELETE …/folders`, `POST …/folders/move`, `POST …/assets` con revisión y más extensiones, `GET …/search`, `POST …/references/iniciar`; el archivo principal no se renombra ni se borra |
| Búsqueda | `apps/latex-engine/backend/busqueda.py` (nuevo) | Por nombre y por contenido, sin distinguir mayúsculas ni acentos; nunca dentro de `.latex-local`; límites con aviso |
| Bibliografía estándar | `apps/latex-engine/backend/references.py` | `ensure_bibliography()`: crea `referencias.bib` junto al principal y lo declara |
| Funciones puras del árbol | `apps/web/src/lib/client/archivos.ts` (nuevo) | Árbol con carpetas vacías, planificación de la subida, qué se recarga tras un reemplazo, rutas que viajan con una carpeta movida, resaltado, filtro y resúmenes |
| Árbol de archivos | `apps/web/src/features/editor/ArbolArchivos.tsx` | Cabecera con filtro y botones, carpeta seleccionada como destino, menús, arrastre, progreso y resumen |
| Búsqueda en el proyecto | `apps/web/src/features/editor/BuscadorProyecto.tsx` (nuevo) | Panel con dos grupos y navegación con teclado |
| Editor y referencias | `apps/web/src/features/editor/Editor.tsx`, `features/references/Referencias.tsx` | Pide el listado con carpetas, abre el archivo principal, monta la búsqueda, recarga lo reemplazado, envía la revisión vigente (antes el número de entradas) y crea `referencias.bib` |
| Avisos | `apps/web/src/lib/client/avisos.ts` | `pedirTexto()` para los nombres, sin cuadros del navegador |

El patrón de la subida de carpetas se copió de `MRI/estudio` (`subirCarpeta()`, commit `856a708`, licencia MIT), anotado en la cabecera de `archivos.ts` y en la fila 20 del [mapeo de reutilización](../00-arquitectura/06-mapeo-de-reutilizacion.md).

## Decisiones

1. **Las carpetas van por un listado aparte.** `SafeStore.files()` alimenta instantáneas, exportación, compilación, sync PDF y validador DOI leyendo cada entrada como archivo; no puede recibir carpetas. Sin `?folders=true` el listado sigue igual para CLI, MCP y frontend heredado.
2. **El destino se fija al pulsar.** El navegador entrega los archivos cuando el usuario termina de elegirlos; el destino se guarda en el momento del clic (botón, menú o arrastre).
3. **Nada se pisa en silencio.** Lo que ya existe se pregunta una sola vez y se reemplaza con la revisión vigente; la versión anterior queda en el historial.
4. **El archivo principal está protegido y se puede cambiar.** No se renombra, mueve ni borra, ni la carpeta que lo contiene; «Usar como archivo principal» lo asigna y la compilación sigue usando siempre el configurado.
5. **Mover o renombrar no reescribe ningún `.tex`.** La respuesta dice en qué archivos y líneas se sigue nombrando el nombre anterior y el editor lo avisa.
6. **Eliminar una carpeta exige el número que el usuario vio.** Si cambió, 409 y no se borra nada; cada archivo queda en el historial.
7. **La bibliografía se crea con una acción explícita.** `referencias.bib` junto al principal; con biblatex `\addbibresource` y `\printbibliography`, si no `\bibliography` con `\bibliographystyle{plain}`; un estilo ya escrito se respeta.

## Verificación (2026-12-19)

- Motor: 153 pruebas en verde con TeX disponible (136 anteriores y 17 nuevas: `test_carpetas.py` 10, `test_busqueda.py` 5 y 2 añadidas a `test_references.py`), cada una con su identificador en el nombre. Las `.cjs` de la interfaz se omiten en ese contenedor porque no tiene Node.
- `npm run typecheck --workspace apps/web`: sin errores.
- `npx vitest run` en `apps/web`: 99 pruebas en verde en 6 archivos (`archivos.test.ts` 25).
- Recorrido en navegador, a las 20:40, sobre `zz-prueba-archivos-api-*` y `zz-prueba-archivos-ui-*`: **63 de 63 comprobaciones en verde** (19 por la API y 44 por la interfaz), con capturas. Historia: 44 de 53 → 38 de 52 → 54 de 59 → 46 de 55 → 62 de 63 → 63 de 63; cada salto corresponde a una de las desviaciones de abajo.
- Consola: solo errores previos (React #418 de hidratación y el 404 de `/favicon.ico`, porque la aplicación no trae icono) y los provocados a propósito por el recorrido.
- Ningún `prompt()` ni `confirm()` del navegador en todo el recorrido.
- Limpieza: los proyectos temporales se archivaron y borraron con su copia; no quedó ninguna fila ni copia de prueba.
- Ningún documento real se tocó.

## Trabajo en paralelo

Otra sesión del agente trabajaba a la vez en el panel Git sobre el mismo árbol. A las 20:08:33 hizo el commit `5c4a6f1` («Panel Git arreglado y con historial de archivos recuperables»), que toca `PanelGit.tsx`, `git.ts` y `web.Dockerfile`; después quedó en calma. `Editor.tsx` y `Referencias.tsx` son archivos compartidos: se editaron por fragmentos, volviendo a leerlos antes. Las tres reconstrucciones de `web` y `worker` (20:14, 20:28 y 20:35) se hicieron después de comprobar que no había cambios ni compilaciones en curso. Su proyecto `zz-git-prueba` y la nota de actualización que ella escribió en el vault no se tocaron. Todo lo de esta actualización está sin confirmar, sobre ese commit.

## Desviaciones respecto del plan

1. **El destino se fija al pulsar el botón.** El clic sobre «Subir aquí» burbujeaba hasta la zona vacía del árbol, que vuelve a la raíz, y la subida caía en otro sitio.
2. **Tras un reemplazo se vuelve a leer lo abierto.** Sin cambios propios se recarga; si tiene un borrador se conserva y al guardar aparece el conflicto. Sin esto, el siguiente guardado o renombrado daba 409 con una revisión que ya no existía.
3. **Al mover una carpeta, lo que estaba abierto dentro sigue abierto**, ahora bajo la ruta nueva (antes quedaba plegado).
4. **Esc cierra la búsqueda aunque el foco esté fuera del panel** (abierta con la lupa y Esc en seguida, o un clic en el panel fuera del campo). Un cuadro que no se cierra bloquea todo lo que viene después.
5. **La zona vacía del árbol es la raíz** al soltar, digan lo que digan las carpetas por las que pasó el arrastre.

## Resuelto después de esta actualización

- **Un proyecto real no compilaba con su estructura original**: probado con una copia de un artículo con estilos propios en subcarpetas; la misma copia «en plano» compiló y dio 41 páginas, y con su estructura fallaba por rutas de búsqueda. Resuelto el mismo día en la etapa A del PRD 23: la copia compila sin tocar ninguno de sus archivos ([Actualización: compilar proyectos reales](../98-actualizaciones/2026-12-19-compilar-proyectos-reales.md)). Lo que sigue pendiente es cargar y ordenar esos proyectos desde la aplicación ([PRD 24](../00-arquitectura/24-prd-cargar-y-ordenar-proyectos-existentes.md), sin código todavía).

## Hallazgos previos, sin corregir

- **La aplicación no trae icono**: cada página pide `/favicon.ico` y recibe 404. Es anterior a esta actualización y no afecta su funcionamiento; se anota por si se quiere añadir uno.

## Próximos pasos

1. Confirmar los cambios cuando el usuario lo pida.
2. Revisar el PRD 23 (adaptación a proyectos reales) y aprobar o ajustar el PRD 24 (cargar y ordenar proyectos existentes) antes de escribir su código.
3. Opcional: añadir un icono a la aplicación.
4. Opcional: llevar el recorrido del árbol de archivos al repositorio como prueba de extremo a extremo; hoy el guion y su registro viven fuera.
