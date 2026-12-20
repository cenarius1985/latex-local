> Copia de lectura pública de la planificación del proyecto. La versión viva, con su
> historial y enlaces de Obsidian, vive en el vault DATACEF (`DOCUMENTACION-PROYECTOS/LATEX-LOCAL-DATACEF`).

# 📚 LaTeX Local — Índice de documentación

> **Proyecto:** LaTeX Local 2.0, el editor LaTeX autoalojado que se instala con un solo comando y reúne editor y PDF, Git, plantillas, tablero de tareas, asistente de IA, sincronización con Neon o Supabase y trabajo en equipo.
> **Stack previsto:** Docker Compose · Next.js 16 con Horizon UI · PostgreSQL 17 · Python 3.15 con FastAPI y TeX Live · AI SDK · Neon y Supabase.
> **Código:** fork `cenarius1985/latex-local` (idea original de Emilio, [@efloresaraya](https://github.com/efloresaraya), en `efloresaraya/latex-local`; licencia MIT). Estado real al 2026-12-20: versión 2.0.0 implementada en la rama única `main`, con la CI en verde y el repositorio público con su README propio; el estado de cada etapa se detalla en la fila de su PRD y en las notas de actualización.

## Estructura

```
LATEX-LOCAL-DATACEF/
├── README.md                          # este índice
├── 00-arquitectura/
│   ├── 01-vision-general.md
│   ├── 02-arquitectura-de-software.md
│   ├── 03-stack-tecnologico.md
│   ├── 04-flujos-principales.md
│   ├── 05-decisiones-adr.md
│   ├── 06-mapeo-de-reutilizacion.md
│   ├── 07-planificacion-de-etapas.md
│   ├── 08-riesgos-y-plan-de-mitigacion.md
│   ├── 09-diseno-de-sincronizacion.md
│   ├── 10-prd-general.md
│   ├── 11-prd-etapa-0-docker.md
│   ├── 12-prd-etapa-1-plataforma-web.md
│   ├── 13-prd-etapa-2-git.md
│   ├── 14-prd-etapa-3-plantillas.md
│   ├── 15-prd-etapa-4-tablero.md
│   ├── 16-prd-etapa-5-asistente-ia.md
│   ├── 20-prd-asistente-editorial.md
│   ├── 21-prd-proveedores-ia-principal-respaldo.md
│   ├── 22-prd-archivos-carpetas-y-busqueda.md
│   ├── 23-prd-adaptacion-a-proyectos-reales.md
│   ├── 24-prd-cargar-y-ordenar-proyectos-existentes.md
│   ├── 25-prd-plantillas-vista-previa-y-primera-credencial.md
│   ├── 17-prd-etapa-6-sincronizacion-nube.md
│   ├── 18-prd-etapa-7-trabajo-en-equipo.md
│   └── 19-backlog-mejoras-sugeridas.md
├── 01-seguridad/
│   └── 01-autenticacion-tokens-y-secretos.md
├── 02-base-de-datos/
│   └── 01-modelo-de-datos.md
├── 06-despliegue/
│   ├── 01-estrategia-de-pruebas.md
│   └── 02-despliegue-con-docker.md
└── 98-actualizaciones/
    ├── 2026-12-19-planificacion-y-arquitectura.md
    ├── 2026-12-19-proveedores-ia-principal-respaldo.md
    ├── 2026-12-19-archivos-carpetas-y-busqueda.md
    ├── 2026-12-19-compilar-proyectos-reales.md
    ├── 2026-12-19-implementacion-2.0-y-validador-doi.md
    ├── 2026-12-19-plantillas-vista-previa-y-primera-credencial.md
    ├── 2026-12-20-migrar-y-ordenar-proyectos.md
    ├── 2026-12-20-renombrar-y-archivados-recuperables.md
    ├── 2026-12-20-modulo-papers.md
    ├── 2026-12-20-synctex-tras-renombrar-e-ida-al-pdf.md
    ├── 2026-12-20-readme-publico-y-paridad-de-respaldos.md
    └── aprendizajes.md
```

## Convenciones

| Convención | Valor |
|---|---|
| Idioma | Español; código y términos técnicos en inglés |
| Archivos | kebab-case con prefijo numérico de orden |
| Estados | ⬜ pendiente · 📝 borrador · 🔍 en revisión · ✅ aprobado |
| Fuente de verdad | Si un documento contradice al código, prevalece el código y se corrige el documento |
| PRD | Secciones 1 a 7: Problema, Persona, Recorrido, Alcance, Diagrama, Casos de prueba, Criterios de aceptación |
| Identificadores | Requisitos `RF-E<etapa>-<número>`; casos de prueba `CP-E<etapa>-<número>`; riesgos `R-<número>`; mejoras `B-<número>` |
| Diagramas | ASCII en bloques de código; sin Mermaid |
| Secretos | Nunca se documentan valores; solo nombres de variables |

## Fase 0 — Planificación y arquitectura (2026-12-19)

**Visión, arquitectura y decisiones**

| # | Documento | Descripción | Estado |
|---|---|---|---|
| 00-01 | [Visión general](00-arquitectura/01-vision-general.md) | Problema, actores, panorama y módulos | 🔍 en revisión |
| 00-02 | [Arquitectura de software](00-arquitectura/02-arquitectura-de-software.md) | Contenedores, volúmenes, red y estructura de carpetas | 🔍 en revisión |
| 00-03 | [Stack tecnológico](00-arquitectura/03-stack-tecnologico.md) | Versiones verificadas, criterio "latest" y excepciones | 🔍 en revisión |
| 00-04 | [Flujos principales](00-arquitectura/04-flujos-principales.md) | Nueve recorridos con sus puntos de fallo | 🔍 en revisión |
| 00-05 | [Decisiones (ADR)](00-arquitectura/05-decisiones-adr.md) | Trece decisiones con alternativas descartadas | 🔍 en revisión |
| 00-06 | [Mapeo de reutilización](00-arquitectura/06-mapeo-de-reutilizacion.md) | Qué código se copia, de dónde y con qué ajustes | 🔍 en revisión |
| 00-07 | [Planificación de etapas](00-arquitectura/07-planificacion-de-etapas.md) | Ocho etapas, dependencias, hitos y definición de terminado | 🔍 en revisión |
| 00-08 | [Riesgos y mitigación](00-arquitectura/08-riesgos-y-plan-de-mitigacion.md) | Registro de dieciocho riesgos | 🔍 en revisión |
| 00-09 | [Diseño de sincronización](00-arquitectura/09-diseno-de-sincronizacion.md) | Cola de salida, registro numerado y regla de conflictos | 🔍 en revisión |
| 00-10 | [PRD general](00-arquitectura/10-prd-general.md) | Pedido del usuario trazado a su etapa y requisitos transversales | 📝 borrador |
| 00-19 | [Backlog de mejoras](00-arquitectura/19-backlog-mejoras-sugeridas.md) | Veintisiete mejoras sugeridas después de la v1 | 🔍 en revisión |

**PRD por etapa**

| # | Documento | Descripción | Estado |
|---|---|---|---|
| 00-11 | [Etapa 0: Docker](00-arquitectura/11-prd-etapa-0-docker.md) | Instalación con un comando en cualquier sistema | 📝 borrador |
| 00-12 | [Etapa 1: Plataforma web](00-arquitectura/12-prd-etapa-1-plataforma-web.md) | Horizon UI, registro y login, editor con paridad total | 📝 borrador |
| 00-13 | [Etapa 2: Git](00-arquitectura/13-prd-etapa-2-git.md) | Hitos, vuelta atrás, GitHub, Gitea y clonado | 📝 borrador |
| 00-14 | [Etapa 3: Plantillas](00-arquitectura/14-prd-etapa-3-plantillas.md) | ZIP de Overleaf: importar, usar, descargar, reutilizar · la corrige y completa el PRD 25 (biblioteca persistente, vista previa y avisos de la aplicación) | 📝 borrador |
| 00-15 | [Etapa 4: Tablero](00-arquitectura/15-prd-etapa-4-tablero.md) | Tablero tipo Trello por proyecto, sin roles | 📝 borrador |
| 00-16 | [Etapa 5: Asistente IA](00-arquitectura/16-prd-etapa-5-asistente-ia.md) | Proveedores locales y de nube configurables | 📝 borrador |
| 00-20 | [Asistente editorial](00-arquitectura/20-prd-asistente-editorial.md) | Problemas de compilación y redacción asistida con IA en el editor | 📝 borrador |
| 00-21 | [Proveedores de IA: principal y respaldo](00-arquitectura/21-prd-proveedores-ia-principal-respaldo.md) | Dos ranuras, conmutación al respaldo, llamada sin llave, modelos locales y catálogo vigente · verificado en navegador con el modelo local (36/36) | 🔍 en revisión |
| 00-22 | [Archivos, carpetas y búsqueda](00-arquitectura/22-prd-archivos-carpetas-y-busqueda.md) | Carpetas y subcarpetas, subida de archivos y carpetas, historial al mover, búsqueda en todo el proyecto y bibliografía con nombre estándar | 🔍 en revisión |
| 00-23 | [Adaptación a proyectos reales](00-arquitectura/23-prd-adaptacion-a-proyectos-reales.md) | Lo que enseñó un artículo con estructura real: rutas de búsqueda, diagnóstico completo y biblioteca de plantillas; la etapa del motor está hecha y el artículo compila sin tocar sus archivos | 🔍 en revisión |
| 00-24 | [Cargar un proyecto existente y ordenarlo](00-arquitectura/24-prd-cargar-y-ordenar-proyectos-existentes.md) | Cargar tal cual (ZIP, carpeta o carpeta del servidor) o migrar a la convención: vista previa, rutas reescritas y compuerta por compilación comparada, sin tocar el original · verificado con la copia real (41/41 páginas) | 🔍 en revisión |
| 00-25 | [Plantillas reales, vista previa y primera credencial](00-arquitectura/25-prd-plantillas-vista-previa-y-primera-credencial.md) | Plantilla de Overleaf de punta a punta, miniatura de la primera página en Proyectos y primera credencial del dueño: `.env` completo generado, cuenta inicial escrita en las plantillas y cambio obligatorio al entrar | 🔍 en revisión |
| 00-17 | [Etapa 6: Sincronización](00-arquitectura/17-prd-etapa-6-sincronizacion-nube.md) | Tablero y avance compartidos en Neon o Supabase | 📝 borrador |
| 00-18 | [Etapa 7: Equipo](00-arquitectura/18-prd-etapa-7-trabajo-en-equipo.md) | Ramas, pull requests, aprobación y merge | 📝 borrador |

**Seguridad, datos y despliegue**

| # | Documento | Descripción | Estado |
|---|---|---|---|
| 01-01 | [Autenticación, tokens y secretos](01-seguridad/01-autenticacion-tokens-y-secretos.md) | Cuentas, sesiones, cifrado y política de direcciones de IA | 🔍 en revisión |
| 02-01 | [Modelo de datos](02-base-de-datos/01-modelo-de-datos.md) | Esquema local por migraciones y esquema de nube | 🔍 en revisión |
| 06-01 | [Estrategia de pruebas](06-despliegue/01-estrategia-de-pruebas.md) | Niveles, matriz por etapa, CI y presupuestos | 🔍 en revisión |
| 06-02 | [Despliegue con Docker](06-despliegue/02-despliegue-con-docker.md) | Instalación, variables, respaldo y Coolify | 📝 borrador (planificado) |

**Registro**

| # | Documento | Descripción | Estado |
|---|---|---|---|
| 98-01 | [Actualización 2026-12-19](98-actualizaciones/2026-12-19-planificacion-y-arquitectura.md) | Qué se entregó en esta fase y qué queda pendiente | ✅ ejecutado |
| 98-02 | [Aprendizajes](98-actualizaciones/aprendizajes.md) | Lecciones del proyecto, en registro continuo | 🔍 en revisión |
| 98-03 | [Actualización: proveedores de IA](98-actualizaciones/2026-12-19-proveedores-ia-principal-respaldo.md) | Qué se entregó y cómo se verificó, con el recorrido en navegador incluido (36/36) | ✅ ejecutado |
| 98-04 | [Actualización: archivos, carpetas y búsqueda](98-actualizaciones/2026-12-19-archivos-carpetas-y-busqueda.md) | Qué se entregó, cómo se verificó en navegador y qué enseñó un proyecto real | 🔍 en revisión |
| 98-05 | [Actualización: compilar proyectos reales](98-actualizaciones/2026-12-19-compilar-proyectos-reales.md) | Cómo se hizo que un proyecto con estructura real compile sin tocar sus archivos, cómo se verificó y qué queda pendiente | 🔍 en revisión |
| 98-06 | [Actualización: plantillas, vista previa y primera credencial](98-actualizaciones/2026-12-19-plantillas-vista-previa-y-primera-credencial.md) | Plantilla de Overleaf cargada, miniaturas en Proyectos y primera credencial del dueño, verificados sobre una instalación nueva aislada (48/48) y sobre la real | ✅ ejecutado |
| 98-07 | [Actualización: migrar y ordenar proyectos](98-actualizaciones/2026-12-20-migrar-y-ordenar-proyectos.md) | Carga de proyectos existentes, migración con vista previa y compuerta por compilación, perfiles de convención y modo nocturno del editor y las hojas; verificado con la copia real | ✅ ejecutado |
| 98-08 | [Actualización: renombrar proyectos y archivados recuperables](98-actualizaciones/2026-12-20-renombrar-y-archivados-recuperables.md) | Botón ✏️ en la tarjeta (el historial viaja con la carpeta) y ruta Archivados en el sidebar para restaurar lo archivado con 🗃; verificado en navegador | ✅ ejecutado |
| 98-09 | [Actualización: módulo Papers (migrado de MRI-US)](98-actualizaciones/2026-12-20-modulo-papers.md) | Catálogo de papers con la plantilla Horizon, tabla en migraciones (Supabase/Neon) y PDF SOLO local en data/papers (cuota de nube); ejemplo real nº 1 cargado con su PDF | ✅ ejecutado |
| 98-10 | [Actualización: SyncTeX tras renombrar e ida al PDF](98-actualizaciones/2026-12-20-synctex-tras-renombrar-e-ida-al-pdf.md) | El doble clic PDF→fuente sobrevive al renombre del proyecto (mapeo por sufijo) y el editor gana el botón «→ PDF» con salto al punto exacto | ✅ ejecutado |
| 98-11 | [Actualización: implementación 2.0 y validador DOI](98-actualizaciones/2026-12-19-implementacion-2.0-y-validador-doi.md) | Las ocho etapas del rediseño 2.0 implementadas y el Validador DOI2BIB del autor incorporado al motor; panel Git, paginación del visor y validación reanudable | ✅ ejecutado |
| 98-12 | [Actualización: README público y paridad de respaldos](98-actualizaciones/2026-12-20-readme-publico-y-paridad-de-respaldos.md) | README nuevo con capturas y agradecimiento a Emilio, historial revisado, `.gitignore` y contribución al día; título con tilde de las demostraciones, `npm test` limpio y respaldos de Historial (crear, descargar proyecto) verificados en navegador (15/15) | ✅ ejecutado |

## Siguiente paso

Las ocho etapas del rediseño 2.0 están implementadas en `main`, con la CI en verde y el repositorio público, con su README propio. Lo que queda abierto:

1. **Visto bueno final de Fernando** a los documentos en 🔍 revisión (arquitectura, seguridad, datos, pruebas y los PRD 21 a 25); al aprobarlos se marca su Estado y, en su caso, se anotan los cambios pendientes.
2. **CI de la web**: el flujo de GitHub ejecuta la suite del motor y construye su imagen, pero todavía no ejecuta `npm run typecheck` ni `npm test`.
3. **Respaldos automáticos opcionales**: hoy un respaldo ZIP nace al abrir un proyecto que cambió, en las operaciones que reordenan sus archivos y a petición desde Historial. Añadir uno antes de cada compilación manual, o cada diez minutos en proyectos activos, queda a decisión de Fernando.
