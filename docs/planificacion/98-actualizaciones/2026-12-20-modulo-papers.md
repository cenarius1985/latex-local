# Actualización — LATEX-LOCAL-DATACEF: módulo Papers (migrado de MRI-US)

> Fecha: 2026-12-20 · Ecosistema: LaTeX Local (fork `cenarius1985/latex-local`, rama única `main`) · Vault: DATACEF
> Estado: ✅ ejecutado — implementado y verificado (web 133/133, typecheck limpio, recorrido en navegador completo)

## Objetivo

Migrar completo el módulo **Papers** del catálogo de investigación del proyecto **MRI-US** (repositorio local) a LaTeX Local, con la plantilla Horizon de la aplicación, la tabla incluida en las migraciones SQL (válidas para Supabase o Neon según `DATABASE_URL`) y **una excepción pedida por Fernando: el PDF de cada paper se guarda SOLO en el disco local** (`data/papers/` del host), nunca en buckets de nube — la capa gratuita no tiene espacio para archivos de 10–20 MB y una subida repetida agotaría la cuota del proyecto.

## Qué se entregó

| Pieza | Archivo | Qué hace |
|---|---|---|
| Tabla | `apps/web/migrations/0013_papers.sql` | `papers` (numero único, nombre, año, título, autores[], resumen, palabras_clave[], url_articulo, archivo_nombre, revista, volumen, páginas, DOI, fecha, categoría, estado) — SQL postgres llano, aplicable igual en Supabase/Neon. Incluye el seed del ejemplo real |
| Archivos locales | `apps/web/src/lib/papers-archivos.ts` + `app/api/papers/[id]/archivo/route.ts` | El PDF vive como `data/papers/{id}.pdf` (bind mount del host, sobrevive a reinicios); escritura atómica, límite 20 MB, solo `application/pdf`; GET lo sirve desde disco con `Cache-Control: no-store`; DELETE lo quita. La base guarda solo el nombre original |
| API del catálogo | `app/api/papers/route.ts` (GET/POST) y `[id]/route.ts` (PATCH/DELETE) | CRUD con sesión y CSRF; número duplicado → 409; borrar un paper quita también su PDF local. El UPDATE parcial usa el helper de updates dinámicos de postgres.js |
| Tipos y validación | `features/papers/tipos.ts` (puro) | Misma forma de datos y validaciones que MRI-US (número, año 1900…hoy+5, DOI, URL, solo PDF) con el tope subido a 20 MB; búsqueda de texto (nombre, título, revista, año, autor) |
| Interfaz | `features/papers/Papers{,Tabla,Formulario,Detalles}.tsx` + `app/(app)/papers/page.tsx` | Lista con búsqueda, filtros (año desde/hasta, categoría, estado, autor, revista), orden por columna y paginación; crear/editar con todos los campos; detalles con 🔗 artículo online y 📄 PDF local (subir/reemplazar/quitar); avisos SweetAlert2 con el estilo habitual; modo nocturno de la plantilla incluido |
| Sidebar | `AreaProtegida.tsx` | Enlace «Papers» (icono PDF) entre Archivados y Plantillas |
| Ejemplo real | seed en 0013 + `data/papers/` | El **primero de la página de MRI-US**: Majumdar 1997 (nº 1, Medicina, Publicado, resumen en español, revista J Bone Miner Res, DOI 10.1359/jbmr.1997.12.1.111, 🔗 PubMed 9240733). El PDF lo bajó Fernando de la nube y quedó copiado a `data/papers/{id}.pdf` (370 933 bytes, servido y verificado) |

## Verificación

- **Unitarias**: 8 pruebas nuevas en `apps/web/tests/papers.test.ts` (validación completa, campos requeridos, rango de años, DOI/URL mal formados, PDF no-PDF y >20 MB, separación de autores/palabras, fila→paper→formulario sin pérdidas, búsqueda por título/revista/autor/año). Vitest total **133/133**; typecheck limpio.
- **Recorrido en navegador** (`Temp/ll-e2e/papers.mjs`): enlace del sidebar → página Papers → el paper nº 1 en la tabla con 📄 → el PDF se sirve desde disco local (HTTP 200, `application/pdf`, cabecera `%PDF`, los mismos 370 933 bytes) → crear paper temporal → editar → eliminar → detalles con enlace al PDF. Capturas `papers-lista.png` y `papers-detalles.png`.
- La tabla `papers` quedó aplicada en la instalación real (migración registrada en `_migraciones`).

## Decisiones

- **PDF nunca en la nube** (excepción de Fernando): ni Supabase Storage ni el bucket S3 de Neon. La tabla guarda `archivo_nombre`; el binario vive en el disco del equipo. Si `DATABASE_URL` apunta a Supabase/Neon, los metadatos replican pero los PDFs siguen locales por diseño.
- **Sin tocar MRI-US**: solo lectura de su módulo y una consulta SELECT de lectura a su base Neon para traer el registro exacto del primer paper (y el PDF lo aportó Fernando).
- El resumen del seed es el de la página original; se corrigieron dos glitches de codificación («и» cirílica y una frase duplicada) para dejar el texto limpio.

## Checklist

- [x] Tabla en migraciones (Supabase/Neon compatibles) y aplicada en la instalación
- [x] CRUD completo + PDF solo local con límite 20 MB
- [x] Interfaz Horizon con búsqueda, filtros, orden, paginación, detalles y modo nocturno
- [x] Enlace «Papers» en el sidebar
- [x] Ejemplo real nº 1 (Majumdar 1997) con su PDF local servido
- [x] Pruebas y recorrido en navegador en verde; sin cambios en MRI-US
