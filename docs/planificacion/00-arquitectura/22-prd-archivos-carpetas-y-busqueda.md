# PRD — Bibliografía con nombre estándar, carpetas, subida de archivos y búsqueda en todo el proyecto

> Estado: 🔍 en revisión
> **Fecha:** 2026-12-19 · Relacionados: [PRD Etapa 1: Plataforma web](../00-arquitectura/12-prd-etapa-1-plataforma-web.md) (que este documento amplía) · [PRD 21: Proveedores de IA](../00-arquitectura/21-prd-proveedores-ia-principal-respaldo.md) (avisos con el estilo de la aplicación) · [PRD 23: Adaptación a proyectos reales](../00-arquitectura/23-prd-adaptacion-a-proyectos-reales.md) (lo que enseñó un proyecto real) · [Mapeo de reutilización](../00-arquitectura/06-mapeo-de-reutilizacion.md)

## 1. Problema

**Objetivo:** que un proyecto de LaTeX Local se organice como un proyecto real: una carpeta para las figuras y otra para el contenido, subcarpetas fáciles de crear, subir archivos sueltos (`.tex`) y carpetas enteras conservando su estructura, encontrar cualquier archivo o contenido aunque no se sepa dónde está, y que Referencias use un nombre estándar cuando el documento no declara bibliografía.

Cuatro carencias detectadas por el usuario:

1. **Bibliografía.** Referencias respondía «El documento principal no declara una bibliografía .bib (usa \bibliography{nombre})» y se detenía.
2. **Archivos sueltos.** No se podían importar a un proyecto ya creado: solo existía la importación de un proyecto entero (ZIP o plantilla).
3. **Carpetas.** Todo caía suelto en la raíz: el motor no tenía «crear carpeta», sus carpetas vacías eran invisibles para el árbol y renombrar con `prompt()` era la única forma de mover un archivo.
4. **Búsqueda.** Solo existía la búsqueda dentro del archivo abierto.

Hallazgos que condicionaron el diseño:

- `SafeStore.files()` alimenta instantáneas, exportación, compilación, sync PDF y validador DOI leyendo cada entrada como archivo: **no puede recibir carpetas**. Las carpetas van por un listado aparte (`?folders=true`).
- `revision: bib.count` en `Referencias.tsx` enviaba el número de entradas en vez de la revisión y el motor la exige. Por lectura de código, incorporar una referencia desde esa pantalla fallaba con 400. Se corrigió aquí y se confirmó con prueba.
- El editor web no tiene WebSocket: tras cada operación se recarga el árbol.
- Renombrar o borrar el archivo principal dejaba `main_file` apuntando a un archivo inexistente, sin avisar.

## 2. Persona objetivo

El autor que escribe un documento largo por capítulos, con decenas de figuras, y que ya tiene parte del material en carpetas de su equipo.

## 3. Recorrido de uso (feliz)

1. Crea un proyecto: trae `capitulos/` e `imagenes/`.
2. En el árbol crea `capitulos/teoria` (varios niveles de una vez). Sube con «Subir archivos» un capítulo y una figura; con «Subir carpeta», una carpeta de figuras: conserva la estructura. Lo que ya existe se pregunta una sola vez.
3. Arrastra archivos sueltos a una carpeta del árbol.
4. `Ctrl+Mayús+F` busca en todo el proyecto por nombre de archivo y por contenido; `Entrar` abre el archivo y salta a la línea. El filtro de la cabecera reduce el árbol por nombre.
5. Renombra o mueve: la historia conserva los dos nombres; si algo sigue nombrando el nombre anterior, se le avisa sin reescribir nada.
6. En Referencias, un documento sin bibliografía ofrece «Crear referencias.bib»; también al añadir la primera referencia.
7. Todos los avisos con el estilo de la aplicación (SweetAlert2), sin cuadros del navegador.

## 4. Alcance

### Incluye

- **Nombre estándar (D1).** `referencias.bib` junto al documento principal. Con biblatex se declara `\addbibresource{referencias.bib}` (y `\printbibliography` si falta); sin él, `\bibliography{referencias}` con `\bibliographystyle{plain}`. Un `\bibliographystyle` ya escrito se respeta. Se inserta antes de `\end{document}` con control de conflictos y respaldo. La acción es explícita: el usuario confirma «Crear referencias.bib».
- **Carpetas visibles y con historia (D2).** Crear, mover y eliminar carpetas son métodos de `SafeStore`. Eliminar pide confirmación con el número de archivos, exige que siga siendo el mismo (409 si cambió) y guarda cada archivo en el historial antes de borrarlo. Mover renombra el directorio en un paso atómico y registra cada archivo bajo los dos nombres. La carpeta que contiene el archivo principal no se elimina ni se mueve.
- **Subida de archivos y carpetas (D3).** Botones «Subir archivos» y «Subir carpeta», «Subir aquí» en el menú de cada carpeta y arrastre sobre una carpeta o la zona vacía. Conserva la estructura relativa. Extensiones: las que LaTeX consume (`.tex .ltx .bib .bbl .bst .cls .sty .clo .fd .def .dtx .ins .cfg .tikz .txt .md .json .csv`) y figuras (`.png .jpg .jpeg .pdf .svg .webp .eps`); 50 MB por archivo y 500 archivos por operación. Lo que ya existe no se pisa en silencio: se pregunta una vez, se reemplaza con la revisión vigente y la versión anterior queda en el historial.
- **Proyectos nuevos ordenados (D4).** Las cuatro plantillas crean `imagenes/` y `capitulos/`. El texto de las plantillas no se toca.
- **Archivo principal protegido y asignable (D5).** No se renombra, mueve ni borra (mensaje que explica cómo cambiarlo). «Usar como archivo principal» en archivos `.tex`. La compilación sigue usando siempre el `main_file` configurado. Al mover o renombrar, la respuesta dice en qué archivos y líneas se nombra el nombre anterior y el editor lo avisa.
- **Búsqueda (D6).** Panel propio (`Ctrl+Mayús+F` y botones), dos grupos: nombres de archivo y contenido. Texto literal, sin distinguir mayúsculas ni acentos; varias palabras deben coincidir todas. Un clic abre el archivo y salta a la línea. Solo archivos de texto de hasta 2 MB; nunca dentro de `.latex-local`. Límites: 2 000 archivos o 200 MB por búsqueda y 500 líneas de resultado, con aviso de truncado. Filtro por nombre en la cabecera del árbol. Sin dependencias nuevas.
- **Avisos (D7).** Los `prompt()` y `confirm()` del árbol pasan a SweetAlert2: éxito que se cierra solo, error con detalle y «Aceptar» rojo, confirmación para borrar, diálogo de texto para nombres.

### No incluye

Actualización en vivo de los cambios de disco en el editor (requiere WebSocket), búsqueda con expresiones regulares, arrastrar dentro del árbol para mover y reescritura automática de `\input` o `\includegraphics` al mover un archivo. Abrir un proyecto existente desde una carpeta o un ZIP quedó para el [PRD 23](../00-arquitectura/23-prd-adaptacion-a-proyectos-reales.md).

| ID | Requisito | Prioridad |
|---|---|---|
| RF-E1-20 | Los proyectos nuevos traen `imagenes/` y `capitulos/` | Should |
| RF-E1-21 | Crear carpetas y subcarpetas, varios niveles de una vez; las carpetas vacías se ven en el árbol | Must |
| RF-E1-22 | Subir archivos sueltos y carpetas enteras a la carpeta elegida (botones, menú y arrastre) conservando la estructura; lo que ya existe se pregunta una vez y se reemplaza con la revisión vigente | Must |
| RF-E1-23 | Lo que no se sube se explica: formato, peso de más de 50 MB, ocultos y rutas que se escapan; más de 500 archivos se avisa | Must |
| RF-E1-24 | Mover y renombrar archivos y carpetas con historial bajo los dos nombres y aviso de dónde se sigue nombrando el nombre anterior, sin reescribir nada | Must |
| RF-E1-25 | Eliminar carpetas con confirmación del número de archivos; cada archivo queda en el historial; si el número cambió, 409 y no se borra nada | Must |
| RF-E1-26 | El archivo principal no se renombra, mueve ni borra; «Usar como archivo principal» lo cambia y se compila el nuevo | Must |
| RF-E1-27 | Con la carpeta vinculada no disponible, toda operación de archivos se detiene y nada se escribe en otra ubicación | Must |
| RF-E1-28 | Sin bibliografía declarada se crea `referencias.bib` y se declara en el documento | Must |
| RF-E1-29 | Crear la bibliografía es idempotente, respeta el estilo propio y, sin `\end{document}`, responde 400 sin tocar nada | Must |
| RF-E1-30 | Incorporar una referencia desde la pantalla usa la revisión vigente y la agrega una sola vez | Must |
| RF-E1-31 | Búsqueda en todo el proyecto por nombre y por contenido, con salto a la línea, y filtro por nombre en el árbol | Must |

### Dependencias

Etapa 1 (sesión, editor y motor) y Etapa 3 (plantillas, para las carpetas iniciales).

### Riesgos

R-04 (regresiones en el editor: `SafeStore.files()` no cambia y el listado plano sigue igual para CLI, MCP y frontend heredado) y R-15 (todo pasa por `SafeStore`, con respaldo y reemplazo atómico).

## 5. Diagrama — una subida

```
 árbol de archivos (ArbolArchivos)
   │  carpeta de destino, fijada al pulsar el botón ('' es la raíz)
   ▼
 planificarSubida(archivos, destino, existentes)        ← función pura: tests/archivos.test.ts
   ├── nuevos ───────────────────────────────┐
   ├── existentes ─► «¿Reemplazarlos?» ──────┤  POST …/assets?path=…&revision=…   (409 si la revisión venció)
   └── rechazados, cada uno con su motivo ───┘
                                              ▼
                          SafeStore.write_bytes (respaldo verificado y reemplazo atómico)
                                              ▼
       recargar el árbol · expandir las carpetas · volver a leer lo abierto sin cambios propios · resumen
```

## 6. Casos de prueba

| # | Caso | Esperado | Evidencia |
|---|---|---|---|
| CP-E1-18 | Proyecto nuevo | `main.tex` compila; el listado con carpetas muestra `imagenes/` y `capitulos/`; el plano no cambia | Motor `test_cp_e1_18_…`; web «CP-E1-18 muestra las carpetas de un proyecto nuevo, vacías…»; recorrido en navegador |
| CP-E1-19 | Crear carpeta y subcarpeta; nombre repetido; ruta con `..` o `.latex-local` | Se crean y aparecen vacías; 409 si ya existe; 400 en rutas prohibidas | Motor `test_cp_e1_19_…`; web «CP-E1-19 una carpeta listada y la que se deduce…», «…ruta escrita a mano se valida…»; recorrido |
| CP-E1-20 | Subir `.tex` y una figura a una subcarpeta | Quedan en la ruta pedida, aparecen en el árbol y el `.tex` abre | Motor `test_cp_e1_20_…`; recorrido |
| CP-E1-21 | Subir una carpeta con subcarpetas | Conserva la estructura; resumen con el número de archivos | Motor `test_cp_e1_21_…`; web «CP-E1-21 conserva la estructura…», «…más de 500 archivos…», «…la ruta relativa…»; recorrido |
| CP-E1-22 | Subir un archivo que ya existe | Sin aceptar no se cambia y se informa; aceptando se reemplaza y la versión anterior queda en el historial; con revisión vencida, 409; lo abierto sin cambios propios se recarga | Motor `test_cp_e1_22_…`; web «CP-E1-22 … se recargan los abiertos sin cambios propios…»; recorrido |
| CP-E1-23 | Extensión no admitida o archivo de más de 50 MB | 400, sin escribir nada | Motor `test_cp_e1_23_…`; web «CP-E1-23 rechaza con su motivo…», «…hasta 50 MB…», resúmenes; recorrido |
| CP-E1-24 | Mover un archivo; mover una carpeta con contenido | Historial bajo los dos nombres; la compilación sigue; destino existente se rechaza; aviso de dónde se nombra; lo abierto dentro de la carpeta sigue abierto | Motor `test_cp_e1_24_…`; web «CP-E1-24 las carpetas abiertas dentro de la movida…», «…aviso de menciones…», «…más de seis sitios…»; recorrido |
| CP-E1-25 | Eliminar carpeta vacía y con archivos | Confirmación con el número; cada archivo queda en el historial; si el número cambió, 409 | Motor `test_cp_e1_25_…`; recorrido |
| CP-E1-26 | Renombrar, mover o borrar el principal; «Usar como principal» | Se rechaza con explicación; al asignar otro, se compila el nuevo | Motor `test_cp_e1_26_…`; recorrido |
| CP-E1-27 | Carpeta vinculada no disponible | Toda operación de archivos se detiene; nada se escribe en otra ubicación | Motor `test_cp_e1_27_…` |
| CP-E1-28 | Documento sin bibliografía | Se crea `referencias.bib`; `main.tex` declara `\bibliographystyle{plain}` y `\bibliography{referencias}` antes de `\end{document}`; compila | Motor `test_cp_e1_28_y_30_…`; recorrido |
| CP-E1-29 | Con biblatex; con `\bibliographystyle` propio; sin `\end{document}` | `\addbibresource` y `\printbibliography`; se respeta el estilo; 400 sin tocar nada | Motor `test_cp_e1_29_…`; recorrido |
| CP-E1-30 | Incorporar una referencia a un `.bib` existente desde Referencias | Se agrega una sola vez con la revisión vigente (cubre la corrección de `bib.count`) | Motor `test_cp_e1_28_y_30_…`; recorrido |
| CP-E1-31 | Búsqueda por nombre y por contenido con acentos y mayúsculas; dentro de `.latex-local` | Aciertos con ruta y línea; nada de `.latex-local`; consulta corta, 400; límites con aviso | Motor `test_cp_e1_31_…` (5 pruebas); web «CP-E1-31 …» (11 pruebas); recorrido |

## 7. Criterios de aceptación — checklist de verificación

- [x] Motor: 153 pruebas en verde con TeX disponible (136 anteriores y 17 nuevas), cada una con su identificador en el nombre.
- [x] `npm run typecheck --workspace apps/web` sin errores.
- [x] Web: 99 pruebas en verde en 6 archivos (`archivos.test.ts` aporta 25).
- [x] CP-E1-18 a CP-E1-31 ejecutados en el navegador sobre un proyecto temporal, con capturas.

Evidencia del recorrido (2026-12-19, 20:40): **63 de 63 comprobaciones en verde** — 19 por la API del motor y 44 por la interfaz (incluidas la consola, la compilación final y la limpieza), sobre `zz-prueba-archivos-api-*` y `zz-prueba-archivos-ui-*`. Historia del mismo recorrido, que es la historia de sus defectos: 44 de 53 → 38 de 52 (el guion fijaba los archivos en la entrada oculta y se saltaba el clic que fija el destino) → 54 de 59 (dos defectos reales: carpetas abiertas al mover, Esc en la búsqueda) → 46 de 55 (el cuadro de búsqueda quedó abierto y bloqueó el resto) → 62 de 63 (404 de `/favicon.ico`: la aplicación no trae icono, previo) → 63 de 63, con el icono anotado aparte. Consola: solo lo previo (React #418 de hidratación, icono ausente) y lo provocado a propósito (400 al renombrar o borrar el principal, 404 del PDF antes de la primera compilación). Ningún `prompt()` ni `confirm()` del navegador. El guion y su registro quedan fuera del repositorio, en la carpeta temporal de la sesión.

- [x] Ningún documento real se tocó: el recorrido usó proyectos `zz-prueba-archivos-*`, borrados al terminar (copia archivada y fila incluidas).
- [ ] Este PRD pasa a ✅ aprobado.

## Estado de implementación (2026-12-19)

| Pieza | Archivo | Estado |
|---|---|---|
| Carpetas en `SafeStore` | `apps/latex-engine/backend/safety.py` | `folders()`, `mkdir()`, `remove_tree()`, `move_tree()` |
| Listado con carpetas y carpetas iniciales | `apps/latex-engine/backend/projects.py` | `list_entries()`; `create_project()` crea `imagenes/` y `capitulos/` |
| Rutas de carpetas, subida con revisión, búsqueda, inicio de biblioteca, guardas del principal | `apps/latex-engine/backend/main.py`, `busqueda.py` (nuevo), `references.py` | Hechos |
| Funciones puras del árbol | `apps/web/src/lib/client/archivos.ts` (nuevo) | `armarArbol`, `planificarSubida`, `abiertosARecargar`, `trasladarAbiertas`, `resaltar`, `filtrarArbol`, `aplanarResultados`, resúmenes |
| Árbol de archivos | `apps/web/src/features/editor/ArbolArchivos.tsx` | Hecho: cabecera con filtro y botones, menús, arrastre, progreso y resumen |
| Búsqueda en el proyecto | `apps/web/src/features/editor/BuscadorProyecto.tsx` (nuevo) | Hecho |
| Editor y referencias | `apps/web/src/features/editor/Editor.tsx`, `features/references/Referencias.tsx` | Ediciones puntuales: `?folders=true`, primer archivo al abrir, `BuscadorProyecto`, `recargarReemplazados`, `revision: bib.revision`, crear `referencias.bib` |
| Avisos | `apps/web/src/lib/client/avisos.ts` | `pedirTexto()` |

## Desviaciones respecto del plan

1. **El destino se fija al pulsar el botón.** El navegador entrega los archivos más tarde y para entonces la carpeta elegida pudo cambiar: el clic sobre «Subir aquí» burbujeaba hasta la zona vacía del árbol, que vuelve a la raíz. Ahora el destino queda fijado en el momento del clic y el menú no deja pasar el clic.
2. **Tras un reemplazo se vuelve a leer lo abierto.** Sin cambios propios se recarga; si tiene un borrador se conserva y al guardar aparece el conflicto. Sin esto, renombrar el archivo daba 409 con una revisión que ya no existía.
3. **Al mover una carpeta, lo que estaba abierto dentro sigue abierto**, ahora bajo la ruta nueva (antes se plegaba).
4. **Esc cierra la búsqueda aunque el foco esté fuera del panel** (abierto con la lupa y Esc en seguida, o un clic en el panel fuera del campo).
5. **La zona vacía del árbol es la raíz** al soltar, digan lo que digan las carpetas por las que pasó el arrastre.
