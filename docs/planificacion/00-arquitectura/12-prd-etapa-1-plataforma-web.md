# PRD — Etapa 1: Plataforma web

> Estado: 📝 borrador
> **Fecha:** 2026-12-19 · Relacionados: [PRD general](../00-arquitectura/10-prd-general.md) · [PRD Etapa 0](../00-arquitectura/11-prd-etapa-0-docker.md) · [Autenticación, tokens y secretos](../01-seguridad/01-autenticacion-tokens-y-secretos.md) · [Mapeo de reutilización](../00-arquitectura/06-mapeo-de-reutilizacion.md)

## 1. Problema

La interfaz de 0.1.0 es una página sin cuentas, sin una lista de proyectos y con el diseño original del proyecto, y sobre ella no hay dónde montar los módulos nuevos. El usuario pidió un front con Horizon UI, con login y registro, en el que "al abrir se registra y listo". La etapa debe entregar esa aplicación sin perder nada de lo que el editor ya hacía, porque recuperar funciones perdidas costaría más que construirlas bien desde el principio.

## 2. Persona objetivo

El autor individual, que quiere entrar con su cuenta y encontrar sus proyectos, y el equipo del proyecto, que necesita la base común sobre la que se montan Git, plantillas, tablero, IA y equipo.

## 3. Recorrido de uso (feliz)

1. Abre la aplicación, se registra y queda como dueño; anota la clave de recuperación que se le muestra.
2. Inicia sesión y llega a la lista de proyectos.
3. Crea un proyecto: vacío, importando un ZIP o vinculando una carpeta que ya tiene dentro de la carpeta montada.
4. Escribe en el editor, guarda, compila y consulta el PDF.
5. Abre el historial, compara dos versiones y restaura una.
6. Consulta las referencias, busca un DOI y ordena la bibliografía.
7. Cierra sesión y vuelve a entrar al día siguiente sin configurar nada.

## 4. Alcance

### Incluye

- Monorepo y aplicación Next.js 16 con Horizon UI (variante Chakra), copiando de DATA-TRACK el shell y las pantallas de acceso, con las versiones actualizadas.
- Autenticación local: registro, login, cierre de sesión, cierre en todos los equipos, clave de recuperación, códigos de invitación y bloqueo por intentos fallidos.
- El motor como servicio `latex-engine` con token de servicio, un cliente tipado y la salida de compilación en vivo por SSE.
- Base de datos PostgreSQL con las migraciones `0001` a `0003`.
- Migración de `frontend/vendor/local/*.js` a `packages/latex-logic` en TypeScript, con las mismas pruebas.
- Editor con CodeMirror 6 y árbol de archivos; guardado con control de revisión y diálogo de conflicto.
- Visor PDF con búsqueda, zoom y SyncTEX en ambos sentidos.
- Historial fino con comparación, restauración y respaldo ZIP.
- Referencias, citas, DOI y orden de la bibliografía.
- Importación y exportación de proyectos en ZIP.
- `docker-compose.yml` definitivo con `web`, `worker`, `db` y `latex-engine`; el motor deja de publicar puertos.
- Interfaz en español.

### No incluye (en esta etapa)

- Git, plantillas, tablero, asistente de IA, nube y equipo, que tienen su propia etapa.
- Edición colaborativa simultánea del mismo archivo.
- Verificación en dos pasos y portado de Chakra UI 3 y Tailwind 4, que quedan en el backlog.

| ID | Requisito | Prioridad |
|---|---|---|
| RF-E1-01 | El primer registro crea al dueño y muestra una clave de recuperación de un solo uso | Must |
| RF-E1-02 | Login, cierre de sesión, sesión de 30 días y cierre en todos los equipos | Must |
| RF-E1-03 | Los registros siguientes exigen un código de invitación | Must |
| RF-E1-04 | Cinco intentos fallidos bloquean el acceso durante 15 minutos | Must |
| RF-E1-05 | Ninguna credencial llega al navegador | Must |
| RF-E1-06 | Lista de proyectos: crear, importar ZIP, vincular carpeta dentro del volumen y archivar | Must |
| RF-E1-07 | Editor con resaltado de LaTeX y árbol de archivos (crear, renombrar, eliminar con confirmación, subir figuras) | Must |
| RF-E1-08 | Guardado con control de revisión; un conflicto abre un diálogo con la comparación | Must |
| RF-E1-09 | Compilación del archivo principal configurado, salida en vivo y conservación del PDF anterior si falla | Must |
| RF-E1-10 | SyncTEX del PDF al código y del código al PDF | Must |
| RF-E1-11 | Historial fino: versiones, comparación, restauración y respaldo ZIP | Must |
| RF-E1-12 | Referencias, citas, búsqueda de DOI y orden de la bibliografía | Must |
| RF-E1-13 | Lógica migrada a `packages/latex-logic` con sus pruebas originales | Must |
| RF-E1-14 | Todo funciona sin conexión a internet | Must |
| RF-E1-15 | Interfaz en español, navegable con teclado | Must |
| RF-E1-16 | Una edición externa se detecta al enfocar la ventana y antes de compilar | Must |
| RF-E1-17 | Toda función de 0.1.0 tiene equivalente (matriz de paridad) | Must |
| RF-E1-18 | Guardado en menos de 300 ms en local | Should |
| RF-E1-19 | Tema claro y oscuro de Horizon UI | Could |

### Matriz de paridad con 0.1.0

| Función de 0.1.0 | Dónde vive en la nueva aplicación |
|---|---|
| Crear, enlazar, importar y exportar proyectos | `features/projects` y el motor |
| Editar archivos y subir figuras sin sobrescribir | `features/editor` y el motor |
| Guardado con revisión y conflicto | `features/editor` y `SafeStore` |
| Compilación con salida en vivo y diagnósticos | `features/editor` (SSE) |
| PDF con SyncTEX | `features/editor` |
| Historial, comparación, restauración y respaldos | `features/history` |
| Referencias, DOI y bibliografía | `features/references` |
| Configuración del archivo principal y del motor | `features/projects` |
| CLI `latex-cli` y servidor MCP | `apps/latex-engine`, sin cambios |

### Dependencias

Etapa 0 (Docker). Aporta la base a todas las demás.

### Riesgos

R-02 (eventos de cambio), R-04 (regresiones), R-05 (salto de versiones de DATA-TRACK) y R-07 (secretos).

## 5. Diagrama — pantallas y servicios

```
 (auth)                        (app)
 /registro                     /proyectos ────────────────────────────────┐
 /login                        /proyectos/[id]/editor                     │
 /recuperar                    /proyectos/[id]/historial                  │
                               /proyectos/[id]/referencias (panel)        │
                               /ajustes/cuenta                             │
                               /ajustes (esqueleto de las demás secciones)│
                                                                           │
 navegador ──► web ──► db (usuarios, sesiones, proyectos, ajustes)         │
                  ──► latex-engine (archivos, SafeStore, compilación,      │
                                     SyncTEX, referencias)                │
                  ◄── SSE: salida de compilación y resultado ─────────────┘
```

## 6. Casos de prueba

| # | Caso | Esperado | Evidencia |
|---|---|---|---|
| CP-E1-01 | Instalación limpia: registrarse como primer usuario | Queda como dueño y ve su clave de recuperación | Captura y fila de `usuarios` |
| CP-E1-02 | Cerrar sesión y volver a entrar; repetir al día siguiente | La sesión se recupera sin errores | Capturas |
| CP-E1-03 | Intentar registrarse sin código de invitación con un usuario ya creado | Se rechaza con mensaje claro | Captura |
| CP-E1-04 | Recuperar el acceso con la clave de un solo uso | Fija una clave nueva y las sesiones anteriores dejan de servir | Captura y respuesta |
| CP-E1-05 | Fallar la clave cinco veces | Acceso bloqueado 15 minutos | Captura y registro |
| CP-E1-06 | Crear un proyecto, importar un ZIP y vincular una carpeta del volumen | Los tres aparecen en la lista y abren en el editor | Capturas |
| CP-E1-07 | Editar, subir una figura existente otra vez | La figura no se sobrescribe (409) y puede ver el historial | Respuesta HTTP |
| CP-E1-08 | Editar el mismo archivo en dos ventanas y guardar en ambas | La segunda recibe el diálogo de conflicto y elige | Captura |
| CP-E1-09 | Compilar un documento correcto y otro con error | PDF en el primer caso; diagnósticos y PDF anterior en el segundo | PDF y registro |
| CP-E1-10 | Ctrl+clic en el PDF y clic inverso desde el editor | El cursor salta al punto correspondiente en ambos sentidos | Capturas |
| CP-E1-11 | Comparar dos versiones y restaurar una anterior | La comparación es correcta y el archivo vuelve al contenido elegido | Captura y contenido |
| CP-E1-12 | Descargar el respaldo ZIP y verificar su manifiesto | Fuentes y figuras incluidas; sin auxiliares; resúmenes correctos | Contenido del ZIP |
| CP-E1-13 | Buscar un DOI e insertar la referencia; ordenar la bibliografía | La entrada aparece en el `.bib` y la bibliografía queda ordenada | Contenido del archivo |
| CP-E1-14 | Desconectar la red del computador y repetir el recorrido de edición | Todo funciona | Captura sin red |
| CP-E1-15 | Recorrer registro, proyectos y editor solo con el teclado | Todas las acciones son alcanzables | Grabación |
| CP-E1-16 | Revisar las respuestas de la API y el código del navegador | Ninguna clave ni hash viaja al cliente | Revisión de tráfico |
| CP-E1-17 | Ejecutar la suite de `packages/latex-logic` | Los casos originales pasan en TypeScript | Salida de Vitest |

## 7. Criterios de aceptación

- [ ] CP-E1-01 a CP-E1-17 ejecutados con evidencia.
- [ ] La matriz de paridad está verificada línea por línea.
- [ ] La suite completa pasa en integración continua, dentro de los contenedores.
- [ ] Las pantallas usan los componentes de Horizon UI y se parecen a las de referencia de DATA-TRACK.
- [ ] La documentación del módulo y la actualización están publicadas en este vault.
- [ ] Este PRD pasa a ✅ aprobado.
