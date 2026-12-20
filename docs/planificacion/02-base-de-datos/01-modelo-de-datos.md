# 🗄️ LaTeX Local — Modelo de datos

> Estado: 🔍 en revisión
> Proyecto: [LATEX-LOCAL-DATACEF](../README.md) · Documentos relacionados: [Arquitectura de software](../00-arquitectura/02-arquitectura-de-software.md) · [Diseño de sincronización](../00-arquitectura/09-diseno-de-sincronizacion.md) · [Autenticación, tokens y secretos](../01-seguridad/01-autenticacion-tokens-y-secretos.md) · [PRD Etapa 4](../00-arquitectura/15-prd-etapa-4-tablero.md)

## Objetivo

Definir las tablas de la base local, las de la nube y sus relaciones, de modo que cada etapa sepa qué encuentra ya definido y qué agrega.

## Alcance

Dentro: el esquema local organizado en migraciones numeradas, el esquema de nube, las relaciones, las reglas de integridad y las columnas que guardan datos sensibles. Fuera: las consultas concretas y el funcionamiento del motor de sincronización, que están en [Diseño de sincronización](../00-arquitectura/09-diseno-de-sincronizacion.md).

## Contenido

### Convenciones

- PostgreSQL 17. Las claves primarias son `uuid` generados con `gen_random_uuid()` y los tiempos son `timestamptz`.
- Los nombres van en español. Las tablas del tablero conservan el prefijo `tareas_` de DATA-TRACK para que el SQL y los tipos copiados necesiten los mínimos cambios.
- Las migraciones son archivos SQL numerados y acumulativos en `apps/web/migrations/`. Cada una se aplica una sola vez, queda registrada en la tabla `_migraciones` y va precedida de un respaldo de la base.
- Las tablas que se replican llevan las columnas comunes `version`, `actualizado_en`, `dispositivo_id` y `eliminado_en`.
- Las columnas con sufijo `_cifrado` o `_cifrada` guardan texto cifrado con AES-256-GCM. Las columnas `*_hash` guardan resúmenes irreversibles.

### Esquema local

#### `0001_acceso.sql` (Etapa 1)

| Tabla | Columnas principales | Para qué existe |
|---|---|---|
| `usuarios` | `id`, `correo` (único), `nombre`, `clave_hash` (Argon2id), `rol_instalacion` (`dueno`, `miembro`), `creado_en`, `actualizado_en`, `desactivado_en` | Cuentas de la instalación |
| `sesiones` | `id` (hash del token), `usuario_id`, `creado_en`, `expira_en`, `ultimo_uso_en`, `agente` | Sesiones activas |
| `claves_recuperacion` | `id`, `usuario_id`, `hash`, `usada_en`, `creada_en` | Clave de recuperación de un solo uso |
| `invitaciones` | `codigo_hash`, `creado_por`, `creado_en`, `expira_en`, `usado_por`, `usado_en` | Códigos para nuevos registros |

#### `0002_proyectos.sql` (Etapa 1)

`proyectos`: `id`, `nombre`, `carpeta` (ruta relativa dentro del volumen `projects`, única), `enlazada` (la carpeta ya existía), `archivo_principal`, `motor` (`pdflatex`, `xelatex`, `lualatex`), `archivado_en`, `creado_en`, `actualizado_en`, `ultimo_acceso_en`, `auto_commit` (`apagado`, `por_cambios`, `por_minutos`, `al_cerrar`; Etapa 2), `nube_id` (identificador del proyecto en la nube; Etapa 6).

El registro de proyectos del motor original se conserva tal como está, dentro del volumen, porque el motor sigue siendo el dueño de los archivos. La tabla `proyectos` guarda los datos propios de la aplicación y señala la carpeta.

#### `0003_ajustes.sql` (Etapas 1, 2, 5 y 6)

| Tabla | Columnas principales | Para qué existe |
|---|---|---|
| `ajustes_generales` | `clave` (primaria), `valor` jsonb | Preferencias: idioma, zona horaria, política de commit, identificador del dispositivo; `ia_presets_version` marca la última siembra de proveedores de IA (desde `0010`) |
| `conexiones_git` | `id`, `proveedor` (`local`, `github`, `gitea`), `nombre`, `url_base`, `usuario`, `token_cifrado`, `creado_en`, `ultimo_uso_en` | Credenciales de GitHub o Gitea (Etapa 2) |
| `proveedores_ia` | `id`, `nombre`, `tipo` (`anthropic`, `openai`, `openai_compatible`, `google`), `url_base`, `es_local`, `credencial_cifrado` (admite nulo), `modelo_predeterminado`, `limite_mensual_usd`, `autorizado_para_documentos`, `creado_en`; desde `0010`: `rol`, `estado`, `ultimo_error`, `ultima_prueba_en`, `preset_clave` | Proveedores del asistente (Etapa 5) |
| `conexiones_nube` | `id`, `proveedor` (`neon`, `supabase`), `nombre`, `cadena_cifrada`, `token_cifrado`, `miembro_id`, `intervalo_sondeo_seg`, `ultimo_envio_en`, `ultimo_pull_en`, `ultimo_error`, `ultimo_error_en`, `creado_en` | Conexión con Neon o Supabase (Etapa 6) |

#### `0004_git.sql` (Etapa 2)

`git_operaciones`: `id`, `proyecto_id`, `usuario_id`, `tipo` (`commit`, `rama`, `etiqueta`, `restaurar`, `push`, `pull`, `merge`), `referencia`, `mensaje`, `estado` (`ok`, `error`, `revertida`), `detalle` jsonb, `creado_en`. Es la bitácora de lo que la aplicación hizo con Git, y permite explicarlo y auditarlo.

#### `0005_plantillas.sql` (Etapa 3)

`plantillas`: `id`, `nombre`, `descripcion`, `origen` (`overleaf`, `propia`, `demostracion`), `licencia` (texto libre), `etiquetas` text[], `archivo_principal`, `motor`, `carpeta` (relativa a `app-data/plantillas`), `vista_previa` (ruta de la miniatura), `tamano_bytes`, `contenido_hash`, `veces_usada`, `creado_en`, `actualizado_en`, `eliminado_en`.

#### `0006_tablero.sql` (Etapa 4)

Adaptación de `0103_tareas.sql` de DATA-TRACK a la unidad "proyecto con un solo usuario".

| Tabla | Columnas principales |
|---|---|
| `tareas_tableros` | `id`, `proyecto_id`, `nombre` (único por proyecto entre los activos, máximo 120), `descripcion`, `etiquetas` jsonb (catálogo de `{id, nombre, color}`), `archivado_en`, columnas comunes |
| `tareas_listas` | `id`, `tablero_id`, `nombre` (único por tablero, máximo 80), `orden`, `completa` (lista de terminadas), columnas comunes |
| `tareas_tarjetas` | `id`, `tablero_id` (inmutable), `lista_id` (nulo si está archivada), `titulo` (máximo 300), `descripcion`, `orden`, `vence_en`, `prioridad` (`baja`, `normal`, `alta`, `urgente`), `etiqueta_ids` uuid[], `asignados` uuid[] (oculto hasta la Etapa 7), `completada_en`, `archivada_en`, `archivada_motivo` (`manual`, `auto`, `lista`, `tablero`), `ultima_actividad_en`, columnas comunes |
| `tareas_checklist` | `id`, `tarjeta_id`, `titulo`, `hecho`, `orden`, `hecho_en`, columnas comunes |
| `tareas_comentarios` | `id`, `tarjeta_id`, `autor_id`, `texto` (máximo 5000), `editado_en`, columnas comunes |
| `tareas_adjuntos` | `id`, `tarjeta_id`, `nombre`, `tipo`, `tamano_bytes`, `clave` (ruta relativa en `app-data/adjuntos`), `subido_por`, columnas comunes |
| `tareas_actividad` | `id` bigint identidad, `tarjeta_id`, `usuario_id`, `tipo`, `detalle` jsonb, `creado_en` (solo escritura por disparadores; no se replica) |

Reglas de integridad que se conservan, resueltas por disparadores igual que en DATA-TRACK:

1. Una tarjeta no cambia de tablero ni de proyecto.
2. Una tarjeta viva pertenece a una lista de su tablero.
3. `completada_en` se fija solo cuando la tarjeta entra en la lista de terminadas y se limpia al salir.
4. `tareas_actividad` recibe una fila por cada cambio de tarjeta.
5. Las etiquetas de una tarjeta pertenecen al catálogo de su tablero.

Índices: `tareas_tarjetas (lista_id)`, índice parcial de tarjetas no archivadas e índice GIN sobre `etiqueta_ids`.

#### `0007_asistente_ia.sql` (Etapa 5)

| Tabla | Columnas principales | Para qué existe |
|---|---|---|
| `conversaciones_ia` | `id`, `proyecto_id`, `titulo`, `proveedor_id`, `modelo`, `creado_en`, `actualizado_en` | Conversaciones por proyecto |
| `mensajes_ia` | `id`, `conversacion_id`, `rol` (`usuario`, `asistente`), `contenido`, `tokens_entrada`, `tokens_salida`, `costo_estimado_usd`, `envio_autorizado`, `creado_en`; desde `0010`: `proveedor_id`, `rol_usado` | Historial y registro de lo enviado |
| `uso_ia` | `proveedor_id`, `periodo` (`AAAA-MM`), `tokens_entrada`, `tokens_salida`, `costo_estimado_usd`, `envios` | Contador del límite de gasto |

#### `0008_sincronizacion.sql` (Etapa 6)

| Tabla | Columnas principales | Para qué existe |
|---|---|---|
| `sync_outbox` | `id` bigint identidad, `proyecto_id`, `tabla`, `registro_id`, `intentos`, `estado` (`pendiente`, `enviada`, `error`), `ultimo_error`, `creado_en`, `enviada_en` | Cola de salida; las filas enviadas se purgan a las 24 horas |
| `sync_estado` | `proyecto_id` (primaria), `ultimo_seq`, `ultimo_envio_en`, `ultimo_pull_en`, `ultimo_error`, `ultimo_error_en` | Punto de lectura y estado del proyecto |
| `sync_conflictos` | `id`, `proyecto_id`, `tabla`, `registro_id`, `contenido_perdido` jsonb, `contenido_aplicado` jsonb, `resuelto` (`pendiente`, `descartado`, `restaurado`), `creado_en` | Ventana de revisión de conflictos |

Además, dos disparadores sobre cada tabla replicada: uno actualiza `version`, `actualizado_en` y `dispositivo_id`, y otro agrega la fila a `sync_outbox` en la misma transacción.

#### `0009_equipo.sql` (Etapa 7)

`proyecto_miembros`: `proyecto_id`, `usuario_id`, `rol` (`lider`, `miembro`), `creado_en`. Se usa en la instalación compartida, donde todo el equipo entra a la misma aplicación.

#### `0010_proveedores_ia_roles.sql` (Etapa 5)

Ampliación del [PRD de proveedores de IA](../00-arquitectura/21-prd-proveedores-ia-principal-respaldo.md). Es aditiva y se puede aplicar dos veces: sobre una instalación con los siete proveedores anteriores rellena `preset_clave` por nombre y deja los roles en «ninguno», de modo que el comportamiento no cambia hasta que el dueño asigna uno.

| Cambio | Detalle |
|---|---|
| `proveedores_ia.tipo` | Admite `google`; la restricción anterior se reemplaza buscando su definición, no su nombre generado |
| `proveedores_ia.rol` | `principal`, `respaldo` o `ninguno` (por omisión). Índice único parcial: un solo proveedor por rol |
| `proveedores_ia.estado`, `ultimo_error`, `ultima_prueba_en` | Resultado de la última verificación (`sin_probar`, `ok`, `error`) con el motivo depurado, sin la llave |
| `proveedores_ia.preset_clave` | Identifica a los proveedores preconfigurados (índice único); nulo en los agregados a mano, que son los únicos que se eliminan |
| `mensajes_ia.proveedor_id`, `rol_usado` | Quién contestó cada respuesta y con qué carácter (`principal`, `respaldo`, `elegido`, `automatico`) |

### Esquema de nube (`infra/sql/nube/`)

| Tabla | Columnas principales | Para qué existe |
|---|---|---|
| `sync_miembros` | `id`, `nombre`, `correo`, `rol`, `token_hash`, `creado_en`, `desactivado_en` | Identidad de cada integrante |
| `sync_proyectos` | `id`, `nombre`, `repositorio_url`, `creado_en` | Proyectos compartidos |
| Tablas replicadas | La misma forma que en local; `autor_id` y `subido_por` guardan el `miembro_id` | Tablero y anuncios compartidos |
| `sync_cambios` | `seq` bigint identidad (primaria), `proyecto_id`, `tabla`, `registro_id`, `operacion` (`upsert`, `delete`), `datos` jsonb, `miembro_id`, `dispositivo_id`, `creado_en` | Registro numerado de cambios |
| `avance_proyecto` | `proyecto_id` (primaria), `datos` jsonb, `actualizado_en`, `dispositivo_id` | Avance visible por todo el equipo |
| `equipo_anuncios`, `equipo_anuncios_lecturas`, `equipo_presencia` | `id`, `proyecto_id`, `autor_id`, `texto` y columnas comunes; lecturas con `anuncio_id`, `miembro_id`, `leido_en`; presencia con `miembro_id`, `rama_actual`, `ultima_actividad_en` | Coordinación del equipo (Etapa 7) |

Las políticas RLS limitan la lectura y la escritura a los registros cuyo `proyecto_id` pertenece a un proyecto compartido con el miembro identificado por `current_setting('app.miembro_id', true)`. La tabla `sync_cambios` es de solo lectura para el rol de aplicación y `sync_miembros` no es accesible para ese rol, porque los tokens se resuelven dentro de una función marcada como segura.

### Relaciones principales

```
 usuarios ──< sesiones               proyectos ──< tareas_tableros ──< tareas_listas ──< tareas_tarjetas
    ├──< claves_recuperacion            │                                                   ├──< tareas_checklist
    ├──< invitaciones                   ├──< plantillas (sin clave foránea)                 ├──< tareas_comentarios
    └──< proyecto_miembros >──── proyectos├──< conversaciones_ia ──< mensajes_ia          ├──< tareas_adjuntos
                                          ├──< git_operaciones                              └──< tareas_actividad
 proveedores_ia ──< conversaciones_ia    ├──< sync_outbox · sync_estado · sync_conflictos
 proveedores_ia ──< uso_ia               └──< avance_proyecto (en la nube)
 proveedores_ia ──< mensajes_ia
 conexiones_git · conexiones_nube (una activa a la vez)
```

### Reglas de borrado

- Un usuario no se borra: se desactiva. Un proyecto no se borra mientras tenga tableros: se archiva.
- Tableros, listas y tarjetas se archivan y se restauran, como en DATA-TRACK; `tareas_vaciar_archivo` es la única operación que los elimina de verdad.
- Con la sincronización activada no hay `DELETE` físico sobre las tablas replicadas: se marca `eliminado_en` y la nube purga los marcadores después de 90 días.
- Los proveedores de IA preconfigurados no se eliminan: pueden quedarse sin rol y sin llave. Al borrar uno agregado a mano, sus conversaciones y sus mensajes se conservan sin referencia a él y su contador de gasto (`uso_ia`) se elimina.
- Al asignar un rol de proveedor, se le quita antes a quien lo tuviera, en la misma transacción.

### Columnas con datos sensibles

| Columna | Forma en que se guarda | Observación |
|---|---|---|
| `usuarios.clave_hash` | Argon2id | Irreversible |
| `sesiones.id`, `claves_recuperacion.hash`, `invitaciones.codigo_hash` | Resumen SHA-256 | El valor original solo existe en el navegador o en poder del usuario |
| `conexiones_git.token_cifrado` | AES-256-GCM | Solo lo lee el servidor |
| `proveedores_ia.credencial_cifrado` | AES-256-GCM | Nulo en proveedores locales sin clave |
| `proveedores_ia.ultimo_error` | Texto plano | Se guarda depurado: la llave se sustituye antes de escribirse |
| `conexiones_nube.cadena_cifrada`, `token_cifrado` | AES-256-GCM | Solo lo lee el servidor |

Los respaldos de la base contienen estas columnas cifradas, y la clave que las descifra vive únicamente en el archivo `.env` de la instalación. Por eso el respaldo y la clave deben guardarse por separado, como se explica en [Despliegue con Docker](../06-despliegue/02-despliegue-con-docker.md).

## Ejemplos

- Al crear el primer tablero de un proyecto, la función `tareas_crear_tablero` inserta el tablero y tres listas ("Por hacer", "En curso", "Hecho"), igual que en DATA-TRACK. La lista "Hecho" queda marcada con `completa`, de modo que una tarjeta arrastrada hasta allí recibe `completada_en` por disparador.

## Checklist de verificación

- [x] Cada tabla tiene migración, etapa y columnas principales.
- [x] Las tablas del tablero declaran su origen y sus diferencias con DATA-TRACK.
- [x] El esquema de nube y sus políticas están definidos.
- [x] Las columnas sensibles están identificadas con su forma de guarda.
- [ ] El usuario aprueba el modelo de datos (pasa a ✅ aprobado).
