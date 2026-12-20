# Actualización — LATEX-LOCAL-DATACEF: planificación y arquitectura 2.0

> Fecha: 2026-12-19 · Ecosistema: LaTeX Local (fork `cenarius1985/latex-local`) · Vault: DATACEF
> Estado: ✅ ejecutado — planificación y arquitectura entregadas. La implementación no ha comenzado y espera la aprobación del usuario.

## Resumen

Se transformó el pedido del usuario (Docker, Horizon UI con login y registro, asistente de IA con varios proveedores, Git, plantillas, el tablero de DATA-TRACK, sincronización con Neon y Supabase, trabajo en equipo, contenedores separados y versiones recientes) en un plan completo de arquitectura y producto: veintiséis documentos, ocho etapas con sus PRD y sus casos de prueba, trece decisiones registradas, un registro de riesgos, un mapeo de reutilización con commit de origen y las guías de seguridad, datos, pruebas y despliegue. No se modificó ninguna línea del repositorio, porque esta fase se pidió solo de planificación y arquitectura.

## Qué se entregó

| Grupo | Documentos | Estado asignado |
|---|---|---|
| Arquitectura | [Visión](../00-arquitectura/01-vision-general.md), [arquitectura de software](../00-arquitectura/02-arquitectura-de-software.md), [stack](../00-arquitectura/03-stack-tecnologico.md), [flujos](../00-arquitectura/04-flujos-principales.md), [ADR](../00-arquitectura/05-decisiones-adr.md), [reutilización](../00-arquitectura/06-mapeo-de-reutilizacion.md), [etapas](../00-arquitectura/07-planificacion-de-etapas.md), [riesgos](../00-arquitectura/08-riesgos-y-plan-de-mitigacion.md), [sincronización](../00-arquitectura/09-diseno-de-sincronizacion.md), [backlog](../00-arquitectura/19-backlog-mejoras-sugeridas.md) | 🔍 en revisión |
| PRD | [PRD general](../00-arquitectura/10-prd-general.md) y los PRD de las ocho etapas: [0 Docker](../00-arquitectura/11-prd-etapa-0-docker.md), [1 Plataforma web](../00-arquitectura/12-prd-etapa-1-plataforma-web.md), [2 Git](../00-arquitectura/13-prd-etapa-2-git.md), [3 Plantillas](../00-arquitectura/14-prd-etapa-3-plantillas.md), [4 Tablero](../00-arquitectura/15-prd-etapa-4-tablero.md), [5 Asistente IA](../00-arquitectura/16-prd-etapa-5-asistente-ia.md), [6 Sincronización](../00-arquitectura/17-prd-etapa-6-sincronizacion-nube.md), [7 Equipo](../00-arquitectura/18-prd-etapa-7-trabajo-en-equipo.md) | 📝 borrador |
| Seguridad y datos | [Autenticación, tokens y secretos](../01-seguridad/01-autenticacion-tokens-y-secretos.md) · [Modelo de datos](../02-base-de-datos/01-modelo-de-datos.md) | 🔍 en revisión |
| Despliegue | [Estrategia de pruebas](../06-despliegue/01-estrategia-de-pruebas.md) · [Despliegue con Docker](../06-despliegue/02-despliegue-con-docker.md) | 🔍 en revisión y 📝 borrador |
| Índice y registro | [Índice del proyecto](../README.md) · [Aprendizajes](../98-actualizaciones/aprendizajes.md) | — |

## Hallazgos que cambiaron el plan

1. **El tablero está en DATA-TRACK.** El usuario lo corrigió a mitad del análisis: el sistema tipo Trello es el módulo "tareas" de `Datacef/DATA-TRACK` (rama `main`, commit 9cfff89), con 68 pruebas unitarias. De ahí sale el plan de copiarlo con diez ajustes.
2. **DATA-TRACK no tiene sincronización.** Su tablero solo se actualiza al recargar la página y no usa tiempo real, de modo que la sincronización no se copia: se diseñó desde cero.
3. **"datacefsync" no se localizó.** No existe con ese nombre en los repositorios revisados ni en este vault; quedó como pregunta abierta y se cubre la coordinación de equipos con un panel propio.
4. **"Siempre latest" necesita tres excepciones.** Para copiar el tablero tal cual, Chakra UI se queda en la línea 2, junto con Tailwind 3 y TypeScript 5; cada excepción tiene escrita su condición de subida.
5. **PostgreSQL 17 es el común denominador.** Neon admite de la 14 a la 19 y Supabase solo documenta la 15 y la 17.
6. **Docker resuelve Windows de raíz.** Las tres llamadas POSIX que impedían ejecutar la versión 0.1.0 dejan de ser un problema dentro de un contenedor Linux.

## Decisiones que esperan aprobación

- Tomar DATA-TRACK como base de la interfaz, con la variante Chakra de Horizon UI.
- Autenticación local sin Supabase Auth, con el primer registro como dueño y códigos de invitación después.
- Gitea como servidor Git opcional para equipos sin GitHub.
- Los adjuntos de las tarjetas no viajan a la nube en la v1.
- Las notas se interpretan como tarjetas de una lista del tablero.
- La recuperación de clave se hace con una clave de un solo uso, sin correo.

## Pendientes y preguntas abiertas

Las cinco preguntas del PRD general siguen abiertas: qué es "datacefsync", si las notas son tarjetas o un módulo aparte, qué nube se prueba primero, cómo recuperar la clave si se desea correo y si se quiere Gitea o solo GitHub. Solo bloquean a la etapa que mencionan.

## Próximos pasos

1. Responder las preguntas abiertas.
2. Revisar los documentos en revisión y aprobarlos o devolverlos.
3. Abrir la Etapa 0 (Docker) en una rama del fork, siguiendo su PRD y la estrategia de pruebas.
