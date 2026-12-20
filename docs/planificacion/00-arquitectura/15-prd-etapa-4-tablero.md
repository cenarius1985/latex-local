# PRD — Etapa 4: Tablero de tareas

> Estado: 📝 borrador
> **Fecha:** 2026-12-19 · Relacionados: [PRD general](../00-arquitectura/10-prd-general.md) · [PRD Etapa 1](../00-arquitectura/12-prd-etapa-1-plataforma-web.md) · [Mapeo de reutilización](../00-arquitectura/06-mapeo-de-reutilizacion.md) · [Modelo de datos](../02-base-de-datos/01-modelo-de-datos.md)

## 1. Problema

Las notas y los pendientes de un documento largo viven fuera del editor, en papel o en otra herramienta, de modo que el autor cambia de aplicación para saber qué le falta. El usuario pidió traer el sistema tipo Trello que ya tiene en DATA-TRACK, copiado y adaptado, sin roles porque aquí hay un solo usuario, y usarlo para las notas y los pendientes.

## 2. Persona objetivo

El autor individual que organiza capítulos, correcciones y pendientes de su tesis o de su informe, y quiere verlos junto al documento.

## 3. Recorrido de uso (feliz)

1. Abre su proyecto y entra a Tablero; al primer uso encuentra un tablero con tres listas: Por hacer, En curso y Hecho.
2. Crea tarjetas como "Corregir capítulo 3" o "Buscar referencias del estado del arte".
3. Arrastra una tarjeta de Por hacer a En curso.
4. Abre una tarjeta y le agrega descripción, prioridad, etiquetas, vencimiento, checklist y un adjunto.
5. Al terminarla la arrastra a Hecho y queda marcada como completada.
6. Crea un segundo tablero llamado "Notas" para las ideas que no son pendientes.
7. Configura que las tarjetas archivadas se purguen a los seis meses.

## 4. Alcance

### Incluye

- Varios tableros por proyecto, con pestañas y contadores de pendientes y vencidas.
- Hasta 20 listas por tablero, reordenables por arrastre.
- Tarjetas con título, descripción, prioridad, etiquetas, vencimiento, checklist, comentarios e historial de actividad.
- Etiquetas con catálogo por tablero (hasta 30) y una paleta de doce colores con contraste verificado.
- Arrastrar y soltar listas y tarjetas con `@hello-pangea/dnd`, con soporte de teclado, actualización optimista y recarga si el servidor rechaza.
- Archivo de tarjetas, listas y tableros, con panel para buscar, restaurar y vaciar.
- Configuración del archivado y de la purga automática.
- Filtros por vencidas, etiqueta y prioridad, con el estado reflejado en la URL.
- Adjuntos de hasta 5 MB en PDF, JPG o PNG, guardados en el volumen `app-data` y servidos por una ruta autenticada.
- Mantenimiento programado en el worker.
- Los diez ajustes del mapeo de reutilización, para pasar de "empresa con roles" a "proyecto con un solo usuario".
- Pruebas: los 68 casos de DATA-TRACK adaptados, pruebas del repositorio nuevo y una especificación de extremo a extremo, que DATA-TRACK no tiene.

### No incluye (en esta etapa)

- Roles, permisos y asignación de responsables, que vuelven con la Etapa 7 solo en modo equipo.
- Sincronización con la nube, que corresponde a la Etapa 6.
- Búsqueda de texto libre en tarjetas activas, que queda en el backlog (DATA-TRACK solo busca en el archivo).
- Un módulo de notas separado del tablero (pregunta abierta 2 del PRD general).

| ID | Requisito | Prioridad |
|---|---|---|
| RF-E4-01 | Tablero por proyecto, con un tablero inicial de tres listas | Must |
| RF-E4-02 | Varios tableros por proyecto con pestañas y contadores | Must |
| RF-E4-03 | Crear, renombrar, reordenar y eliminar listas, hasta 20 por tablero | Must |
| RF-E4-04 | Crear y editar tarjetas con todos sus campos | Must |
| RF-E4-05 | Arrastrar y soltar listas y tarjetas, también con el teclado | Must |
| RF-E4-06 | Mover una tarjeta a la lista de terminadas la marca como completada | Must |
| RF-E4-07 | Etiquetas con catálogo por tablero y contraste legible | Should |
| RF-E4-08 | Vencimientos con la zona horaria de la instalación y filtro de vencidas | Must |
| RF-E4-09 | Checklist dentro de las tarjetas | Must |
| RF-E4-10 | Comentarios e historial de actividad | Must |
| RF-E4-11 | Adjuntos de hasta 5 MB | Should |
| RF-E4-12 | Archivo con búsqueda, restauración y vaciado | Must |
| RF-E4-13 | Configuración de archivado y purga automática | Should |
| RF-E4-14 | Filtros con estado en la URL | Should |
| RF-E4-15 | Ninguna referencia a empresa, miembros ni roles | Must |
| RF-E4-16 | Los 68 casos de DATA-TRACK adaptados pasan y existe una especificación de extremo a extremo | Must |
| RF-E4-17 | Funciona sin conexión | Must |
| RF-E4-18 | Todas las acciones del tablero son alcanzables con el teclado | Must |

### Dependencias

Etapa 1. La Etapa 6 se construye sobre el modelo de datos que esta etapa deja estable.

### Riesgos

R-10 (dependencias ocultas de la empresa y los roles en el código copiado).

## 5. Diagrama — tablero y capas

```
 Proyecto › Tablero
 ┌──────────────┬──────────────┬──────────────┐   pestañas: [Tesis] [Notas]
 │ Por hacer (3)│ En curso (1) │ Hecho        │   filtros: vencidas · etiqueta · prioridad
 │ tarjeta      │ tarjeta      │ tarjeta      │   Archivo · Configuración
 │ tarjeta      │              │              │
 └──────────────┴──────────────┴──────────────┘
        │ arrastrar y soltar (@hello-pangea/dnd), también con teclado
        ▼
 componentes copiados de DATA-TRACK ──► acciones de servidor ──► repositorio local (postgres.js)
                                          resultado de la acción ──► reductor de estado
                                                                      │
                                                              db (migración 0006_tablero)
                                                              app-data/adjuntos
```

## 6. Casos de prueba

| # | Caso | Esperado | Evidencia |
|---|---|---|---|
| CP-E4-01 | Entrar a Tablero en un proyecto sin tableros | Se crea el tablero con Por hacer, En curso y Hecho | Captura y filas |
| CP-E4-02 | Crear un segundo tablero y alternar entre pestañas | Cada tablero conserva sus listas y contadores | Capturas |
| CP-E4-03 | Crear, renombrar y reordenar listas por arrastre | El orden se conserva al recargar | Captura antes y después |
| CP-E4-04 | Crear una tarjeta con todos los campos y editarla | Los cambios se conservan y aparecen en la actividad | Captura de la tarjeta |
| CP-E4-05 | Mover una tarjeta con el mouse y otra solo con el teclado | Ambas llegan a la lista de destino | Grabación |
| CP-E4-06 | Mover una tarjeta a Hecho y sacarla de nuevo | `completada_en` se fija y se limpia según la lista | Valor del campo |
| CP-E4-07 | Un movimiento que el servidor rechaza | El tablero vuelve al estado real y avisa | Captura |
| CP-E4-08 | Fijar vencimiento en ayer y aplicar el filtro de vencidas | La tarjeta aparece como vencida y el filtro la encuentra | Captura |
| CP-E4-09 | Agregar checklist, comentario y adjunto a una tarjeta | Los tres se muestran y el adjunto se descarga | Captura y descarga |
| CP-E4-10 | Intentar subir un adjunto de 6 MB o de un tipo no permitido | Se rechaza con mensaje | Captura |
| CP-E4-11 | Archivar una tarjeta, buscarla en Archivo y restaurarla | Vuelve a su lista original | Capturas |
| CP-E4-12 | Archivar un tablero y restaurarlo | El tablero y sus tarjetas vuelven | Capturas |
| CP-E4-13 | Ejecutar el mantenimiento con la purga configurada | Solo se purgan las tarjetas que superan el plazo | Filas antes y después |
| CP-E4-14 | Desconectar la red y repetir los casos 01 a 06 | Todo funciona | Captura sin red |
| CP-E4-15 | Ejecutar la suite del tablero y la especificación de extremo a extremo | Todo en verde | Salida de Vitest y Playwright |
| CP-E4-16 | Buscar en el código del módulo "empresa", "rol", "authz" y "project_members" | Sin resultados | Resultado de la búsqueda |

## 7. Criterios de aceptación

- [ ] CP-E4-01 a CP-E4-16 ejecutados con evidencia.
- [ ] El tablero se comporta como el de DATA-TRACK en lo funcional, sin roles.
- [ ] Las notas y los pendientes se pueden organizar en tarjetas, listas y tableros.
- [ ] La documentación del módulo y la actualización están publicadas en este vault.
- [ ] Este PRD pasa a ✅ aprobado.
