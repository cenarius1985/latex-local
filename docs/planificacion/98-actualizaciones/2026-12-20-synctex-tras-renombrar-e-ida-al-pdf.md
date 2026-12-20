# Actualización — LATEX-LOCAL-DATACEF: SyncTeX tras renombrar y salto del editor al PDF

> Fecha: 2026-12-20 · Ecosistema: LaTeX Local (fork `cenarius1985/latex-local`, rama única `main`) · Vault: DATACEF
> Estado: ✅ ejecutado — implementado y verificado (motor 212/212 con la prueba nueva, web sin errores de tipos, recorrido en navegador en el proyecto real renombrado)

## Objetivo

Dos cosas reportadas por Fernando en el editor: (1) el doble clic en el PDF fallaba con «No se encontró una línea editable para ese punto. Prueba sobre el texto cercano.» — y avisa que **el nombre del proyecto se actualiza (se renombra)**, con eso hay que contar; (2) quería también el camino inverso, **del editor ir al PDF** sin hoja por hoja.

## Diagnóstico y arreglo del doble clic

SyncTeX graba en su paquete **rutas absolutas** de la compilación. El paquete viaja dentro de `.latex-local/synctex/` con la carpeta del proyecto; al renombrar el proyecto, las rutas grabadas apuntan a la carpeta vieja (`/data/projects/<nombre-anterior>/…`), `parse_results` no las hacía caer dentro del registro actual, descartaba todos los candidatos y respondía el aviso reportado.

Arreglo (`apps/latex-engine/backend/pdf_sync.py`): nueva `_candidata_rel` — primero resuelve contra el registro actual como siempre; si no cae dentro, **empareja por sufijo de ruta relativa** con lo registrado en el paquete (el sufijo más largo gana, para que `main.tex` no tape a `capitulos/main.tex`), verificando que el archivo exista hoy. La existencia se comprueba contra el archivo actual (no contra la ruta vieja). Cubierto por `test_a_bundle_compilado_before_renaming_still_finds_the_source` (candidato inexistente se descarta sin bloquear a los demás; la línea correcta se encuentra). Motor: **212/212**.

## Salto del editor al PDF (ida)

Ya existía pero era invisible: **Ctrl+Alt+clic** sobre el texto del editor. Ahora además hay un botón **→ PDF** junto a Compilar que usa la línea del cursor, y el título del botón anuncia el atajo. El visor (SyncTeX directo) ya no solo cambia de página: tras dibujar la página de destino **desplaza la zona hasta el punto exacto** (centrado; acotado a 0 cuando el punto queda arriba a la izquierda).

## Verificación en navegador (proyecto real `paper-mri-us`, renombrado, paquete viejo, sin recompilar)

- Doble clic sobre el título de la página 1 → respuesta 200 con `main.tex`, línea 24 (el punto exacto probado antes con el `synctex` de la imagen) y sin el aviso de error.
- Botón «→ PDF» con el cursor en esa línea → 200 con página 1 y coordenadas; el visor quedó en la página 1. Capturas `synctex-vuelta.png` y `synctex-ida.png`.

## Checklist

- [x] Doble clic funciona aunque el proyecto haya sido renombrado después de compilar
- [x] Prueba nueva del motor; suite 212/212
- [x] Botón «→ PDF» desde el cursor y Ctrl+Alt+clic documentado en su título
- [x] El visor centra el punto exacto, no solo la página
- [x] Verificado en el proyecto real del usuario (solo lectura, sin compilar)
