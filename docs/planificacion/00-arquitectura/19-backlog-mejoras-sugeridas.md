# 💡 LaTeX Local — Backlog de mejoras sugeridas

> Estado: 🔍 en revisión
> Proyecto: [LATEX-LOCAL-DATACEF](../README.md) · Documentos relacionados: [PRD general](../00-arquitectura/10-prd-general.md) · [Planificación de etapas](../00-arquitectura/07-planificacion-de-etapas.md) · [Decisiones (ADR)](../00-arquitectura/05-decisiones-adr.md)

## Objetivo

Responder a la pregunta del usuario sobre qué otras mejoras convendría al proyecto, ordenadas por el valor que aportan al autor y por su costo, para decidir con datos qué entra después de la versión 1.

## Alcance

Dentro: las mejoras que quedan fuera de las ocho etapas de la v1 y que el plan deja registradas. Fuera: lo que ya tienen etapa propia.

## Contenido

### Cómo leer la tabla

El esfuerzo es relativo (S, M, L). La prioridad sugiere el orden después de la v1: alta significa que conviene hacer pronto, porque amplía lo que el usuario puede hacer con la aplicación; media, que aporta pero no urge; baja, que es deseable o es deuda técnica que espera a su momento.

### Producto para el autor

| ID | Mejora | Qué aporta | Esfuerzo | Prioridad |
|---|---|---|---|---|
| B-01 | Edición colaborativa simultánea del mismo archivo (CRDT con Yjs) | Varios autores escriben a la vez el mismo capítulo | L | Alta |
| B-02 | Comentarios anclados al PDF | El revisor marca un punto del PDF y el comentario se vincula a la fuente por SyncTEX | M | Alta |
| B-03 | Contador de palabras y metas por capítulo | Seguimiento del avance diario de escritura | S | Alta |
| B-04 | Búsqueda de texto completo en tarjetas activas y entre proyectos | Encontrar una nota sin recordar dónde está | S | Alta |
| B-05 | Respaldo automático a almacenamiento remoto (S3, WebDAV o Google Drive) | Copia fuera del computador sin intervención | M | Alta |
| B-06 | Publicación de las imágenes en un registro (GHCR o Docker Hub) con notas de versión | Instalar sin construir la imagen localmente | S | Alta |
| B-07 | Corrector ortográfico y gramatical local | Subrayado de errores en el editor sin enviar datos | M | Media |
| B-08 | Dictado por voz con un modelo local | Escribir hablando, con la infraestructura que el usuario ya tiene | M | Media |
| B-09 | Comparación visual de dos PDF | Ver qué cambió entre dos versiones compiladas | M | Media |
| B-10 | Índice de todo el proyecto para preguntas a la IA | Preguntar sobre el documento completo, con un índice local | L | Media |
| B-11 | Integración con Zotero | Mantener la bibliografía al día desde el gestor de referencias | M | Media |
| B-12 | Exportación a DOCX y HTML | Entregar en formatos que piden algunas instituciones | M | Baja |
| B-13 | Generación de figuras y diagramas con IA | TikZ y diagramas a partir de una descripción | M | Baja |

### Colaboración

| ID | Mejora | Qué aporta | Esfuerzo | Prioridad |
|---|---|---|---|---|
| B-14 | Adjuntos en la nube | Que los archivos de las tarjetas lleguen a todo el equipo | M | Alta |
| B-15 | Un rol de PostgreSQL por integrante | Que las políticas de la nube resistan también a un integrante malintencionado | M | Media |
| B-16 | Descarga directa de plantillas desde Overleaf | Importar sin pasar por la descarga manual | M | Media |
| B-17 | Plantillas compartidas con el equipo | Un catálogo común de plantillas | S | Baja |
| B-18 | Aprobación múltiple obligatoria | Reglas de revisión más estrictas dentro de la aplicación | M | Baja |

### Plataforma y seguridad

| ID | Mejora | Qué aporta | Esfuerzo | Prioridad |
|---|---|---|---|---|
| B-19 | Verificación en dos pasos (TOTP) | Proteger la cuenta con un segundo factor; DATA-TRACK ya lo tiene implementado | S | Media |
| B-20 | Recuperación de clave por correo | Recuperar el acceso sin la clave impresa, si se configura SMTP | S | Media |
| B-21 | Aplicación instalable para tablets | Leer y revisar el documento desde una tablet | M | Baja |
| B-22 | Descubrimiento en la red local con TLS automático | Entrar desde el celular o la tablet sin escribir direcciones | M | Baja |

### Deuda técnica

| ID | Mejora | Condición para hacerla | Esfuerzo | Prioridad |
|---|---|---|---|---|
| B-23 | Migración a Chakra UI 3 | Después de alcanzar la paridad funcional | L | Baja |
| B-24 | Migración a Tailwind 4 | Junto con la anterior o cuando Horizon UI se porte | M | Baja |
| B-25 | Subir a TypeScript 7 | Cuando Next.js y `eslint-config-next` la validen | S | Baja |
| B-26 | Imagen reducida de TeX Live | Según la medición de la Etapa 0 | M | Media |
| B-27 | PostgreSQL 18 o superior | Cuando Neon y Supabase coincidan en esa versión | S | Baja |

### Qué se recomienda primero

Después de la v1, el orden que aporta más valor por esfuerzo es: publicación de imágenes (B-06), contador de palabras (B-03), búsqueda en tarjetas (B-04), adjuntos en la nube (B-14) y respaldo remoto (B-05). La edición colaborativa simultánea (B-01) es la mejora más deseada y también la más costosa, de modo que conviene abordarla cuando el flujo de equipo ya se use con regularidad.

## Ejemplos

- Si el usuario usa la aplicación sobre todo en su computador y sin equipo, B-06, B-03 y B-04 son las tres primeras; B-14 y B-01 pueden esperar.

## Checklist de verificación

- [x] Cada mejora queda fuera de las etapas de la v1 y tiene esfuerzo y prioridad.
- [x] Las excepciones de versiones del ADR-11 reaparecen aquí como deuda técnica con su condición.
- [ ] El usuario ordena el backlog a su gusto (pasa a ✅ aprobado).
