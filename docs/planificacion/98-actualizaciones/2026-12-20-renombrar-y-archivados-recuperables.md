# Actualización — LATEX-LOCAL-DATACEF: renombrar proyectos y archivados recuperables

> Fecha: 2026-12-20 · Ecosistema: LaTeX Local (fork `cenarius1985/latex-local`, rama única `main`) · Vault: DATACEF
> Estado: ✅ ejecutado — implementado y verificado (motor 211/211 con 6 pruebas nuevas, web 125/125, recorrido en navegador con proyecto temporal)

## Objetivo

Que cada tarjeta de proyecto permita **cambiar el nombre** del proyecto y que lo archivado (🗃) sea **recuperable**: hasta hoy archivar escondía la tarjeta sin ninguna ruta para volverla a ver («se archiva y no tengo como recuperarlos», Fernando).

## Qué se entregó

| Pieza | Archivo | Qué hace |
|---|---|---|
| Renombrar | `projects.py` (`renombrar_proyecto`) + `main.py` (`POST /api/projects/{name}/renombrar`) + web `PATCH /api/proyectos/{nombre}` | La carpeta cambia de nombre dentro del registro; el historial (`.latex-local/`) viaja con ella; en un proyecto vinculado solo se renombra la tarjeta (la carpeta del usuario no se toca). La base actualiza `nombre` y `carpeta`; tablero, IA y git apuntan por id, así que su historia queda intacta. Si el nombre lo ocupa un proyecto archivado, 409 con la salida clara («restáuralo primero») |
| Botón ✏️ | `PaginaProyectos.tsx` | Diálogo SweetAlert2 (`pedirTexto`) con validación (letras, números, espacios, guiones; sin puntos ni barras); éxito que se cierra solo |
| Listado de archivados | `projects.py` (`listar_archivados`, `desarchivar`) + `main.py` (`GET /api/projects/archivados`, `POST /api/projects/archivados/restaurar`) | El archivado conserva la carpeta en `projects/.archived/{nombre}-{8hex}`; el listado muestra el nombre original (el sufijo se quita), su principal, motor y fecha del PDF; restaurar mueve la carpeta de vuelta y rechaza si el nombre está ocupado (409, sin mover nada) |
| Página Archivados | `app/(app)/proyectos/archivados/page.tsx` + `features/projects/Archivados.tsx` + `app/api/proyectos/archivados/route.ts` (GET/POST) | Tarjetas con la fecha de archivado (la guarda la base) y botón **Restaurar**; el POST reabre la fila de la base o la crea si no existía (regla dura: sin fila, IA/Tablero/Git dirían «Proyecto no encontrado») |
| Enlace en el sidebar | `AreaProtegida.tsx` | «Archivados» entre Proyectos y Plantillas (el sidebar lista todos los módulos, como pidió Fernando) |

## Verificación

- Motor: 6 pruebas nuevas en `tests/test_renombrar.py` (renombrar mueve y conserva la historia con `store.history()`, rechaza repetidos e inválidos, vinculado solo mueve la tarjeta, archivados se listan con nombre original, restaurar devuelve la historia, restaurar rechaza nombre ocupado). Suite completa: **211 passed** (205 + 6).
- Web: typecheck limpio, vitest **125/125**.
- Recorrido en navegador sobre un proyecto temporal `zz-*` (los reales no se tocan): crear → renombrar ✏️ → archivar 🗃 → Archivados en el sidebar lo muestra → Restaurar → vuelve a Mis proyectos → limpieza del temporal (carpeta y fila). Capturas en `Temp/ll-e2e/capturas/renombrar-ok.png` y `archivados.png`. La página real muestra los 4 archivados del usuario (Tesis MRI, Test, paper-mri-us-en, paper-mri-us-plano) — antes sin ninguna ruta de recuperación.

## Aprendizaje del borde detectado

Renombrar a un nombre cuyo **registro archivado** sigue en la base rompía con 500 (violación del UNIQUE de `carpeta`, porque la fila archivada conserva el nombre). El arreglo es preventivo: el PATCH consulta antes de mover y responde 409 con el mensaje claro. Registrado en [aprendizajes](../98-actualizaciones/aprendizajes.md).

## Checklist

- [x] Renombrar conserva historial y conversaciones (FK por id)
- [x] Proyectos vinculados: solo la tarjeta, la carpeta del usuario intacta
- [x] Archivados visibles y restaurables desde el sidebar
- [x] Restaurar reabre (o crea) la fila de la base
- [x] Pruebas motor y web en verde; recorrido real en navegador
- [x] Artefactos de prueba `zz-*` limpios (carpetas y filas)
