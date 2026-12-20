# 🔁 LaTeX Local — Diseño de sincronización

> Estado: 🔍 en revisión
> Proyecto: [LATEX-LOCAL-DATACEF](../README.md) · Documentos relacionados: [Modelo de datos](../02-base-de-datos/01-modelo-de-datos.md) · [PRD Etapa 6](../00-arquitectura/17-prd-etapa-6-sincronizacion-nube.md) · [Decisiones (ADR)](../00-arquitectura/05-decisiones-adr.md)

## Objetivo

Explicar cómo se intercambian las tarjetas del tablero y el avance del proyecto entre varias instalaciones de LaTeX Local a través de Neon o de Supabase, de modo que todas converjan al mismo estado en segundos y ninguna pierda cambios al desconectarse.

## Alcance

Dentro: el modelo local-first, la cola de salida, el registro numerado de cambios, la regla de conflictos, los marcadores de borrado, la identidad de los miembros y el aviso en vivo. Fuera: la pantalla de ajustes y los casos de prueba, que están en el PRD de la Etapa 6.

## Contenido

### Principios

1. **Local primero.** La aplicación siempre lee y escribe en su base local. La nube no es el dueño de los datos: es el registro compartido donde las instalaciones intercambian cambios.
2. **Un registro numerado.** La nube guarda cada cambio con un número consecutivo. Cada instalación recuerda hasta qué número leyó, de modo que leer cambios es una consulta simple y reanudable.
3. **Idempotencia.** Aplicar dos veces el mismo cambio no altera el resultado, porque cada registro lleva su versión y su sello de tiempo.
4. **Una regla de conflicto explícita.** Dos instalaciones pueden modificar la misma tarjeta mientras están desconectadas; la regla de la sección correspondiente decide cuál prevalece y conserva la otra para revisión.

### Qué se sincroniza

| Grupo | Tablas | Regla |
|---|---|---|
| Tablero | `tareas_tableros`, `tareas_listas`, `tareas_tarjetas`, `tareas_checklist`, `tareas_comentarios` | Última escritura gana por registro |
| Adjuntos | `tareas_adjuntos` | Solo los metadatos; el archivo queda en el equipo que lo subió (v1) |
| Avance | `avance_proyecto` | Documento único por proyecto, última escritura gana |
| Equipo (Etapa 7) | `equipo_anuncios`, `equipo_presencia` | Anuncios con acuse; la presencia expira sola |

Los documentos LaTeX no viajan por esta vía: viajan por Git (ADR-07). Las cuentas de usuario, las claves de IA y las de Git nunca salen de la instalación.

### Columnas comunes de las tablas replicadas

| Columna | Tipo | Para qué sirve |
|---|---|---|
| `id` | uuid | El mismo identificador en todas las instalaciones |
| `version` | integer | Crece en cada escritura; permite saber si un registro cambió |
| `actualizado_en` | timestamptz | Sello de tiempo con el que se decide un conflicto |
| `dispositivo_id` | text | Identifica a la instalación que hizo el cambio; evita eco y desempata |
| `eliminado_en` | timestamptz | Marcador de borrado: nulo si el registro sigue vivo |

### Escritura local y cola de salida

Cuando una acción del usuario modifica una tabla replicada, la aplicación escribe el cambio y, en la misma transacción, un disparador agrega una fila a `sync_outbox` con la tabla y el identificador del registro. Como ambas escrituras ocurren juntas, no existe el caso de un cambio guardado sin aviso a la nube. Si el proyecto no tiene sincronización activada, el disparador no hace nada y el tablero funciona igual.

```
 web: BEGIN
      UPDATE tareas_tarjetas …
      disparador: version = version + 1, actualizado_en = ahora, dispositivo_id = yo
      disparador: INSERT INTO sync_outbox (tabla, registro_id)
      COMMIT
```

La cola guarda solo la referencia, no el contenido. Si la misma tarjeta cambia cinco veces antes de que haya conexión, el worker lee su estado actual y lo envía una vez, con la versión más reciente.

### Envío (worker)

1. Toma hasta 200 filas pendientes con `FOR UPDATE SKIP LOCKED`, de modo que varios workers no se estorban.
2. Para cada registro, abre una transacción en la nube, fija el identificador del miembro (`SET LOCAL app.miembro_id`) y escribe con `INSERT … ON CONFLICT (id) DO UPDATE … WHERE` la condición de la regla de conflicto. La comparación ocurre dentro de la base de la nube, en una sola instrucción atómica, y así dos instalaciones que envían a la vez no se pisan por una carrera.
3. Un disparador en la nube agrega la fila a `sync_cambios` (con número consecutivo) y emite `pg_notify('sync_cambios', …)`.
4. Si la nube tenía una versión más reciente, el worker la copia a su base local, registra el conflicto en `sync_conflictos` con el contenido que perdió y sigue.
5. Marca las filas como enviadas. Si falla, reintenta con espera creciente (de 1 segundo hasta 5 minutos) y deja el error visible en el panel de sincronización.

### Lectura (worker)

1. Cada cierto intervalo (5 segundos por defecto, configurable entre 3 y 60) consulta `sync_cambios` con número mayor que el último leído, solo de los proyectos del usuario.
2. Aplica cada cambio en la base local si es más reciente que lo que ya tiene o si el registro local no está pendiente de envío. Omite los cambios hechos por su propio `dispositivo_id`, para no procesar su propio eco.
3. Guarda el último número leído. Si se interrumpe, retoma desde ahí sin perder ni repetir nada.
4. Al terminar, emite un aviso en la base local; la aplicación web lo recibe y lo retransmite al navegador por SSE, con la misma forma de resultado que producen las acciones locales. Así el tablero reutiliza el reductor de estado de DATA-TRACK sin distinguir entre un cambio propio y uno remoto.

### Acelerador en vivo

El sondeo es la base común a los dos proveedores. Cuando la conexión es directa y no pasa por un pooler en modo transacción, el worker mantiene además una conexión en espera con `LISTEN sync_cambios`; al recibir el aviso ejecuta una lectura inmediata (con una espera mínima de 300 ms para agrupar ráfagas). De esta forma el retardo típico baja a menos de un segundo y, si el proveedor no admite el aviso, no ocurre nada: el sondeo sigue funcionando.

### Regla de conflictos

- **Unidad:** cada registro. Dos ediciones de tarjetas distintas nunca chocan.
- **Ganador:** el registro con `actualizado_en` mayor. Si los sellos son iguales, gana el `dispositivo_id` mayor, para que todas las instalaciones elijan lo mismo sin necesidad de comunicarse.
- **Relojes:** los computadores no tienen la misma hora. En cada envío el worker compara su reloj con el de la nube (`now()`) y guarda la diferencia; los sellos que envía van corregidos con ella.
- **Orden de las tarjetas:** `orden` es un campo más del registro. Un reorden toca varias tarjetas y cada una viaja con su propio sello, de modo que prevalece el último reorden por tarjeta; después de cada lectura la aplicación renumera las posiciones para cerrar huecos.
- **Borrados:** con la sincronización activada nada se borra de verdad; se marca `eliminado_en`. Borrar una lista marca primero sus tarjetas, igual que hace `tareas_eliminar_lista` en DATA-TRACK. Los marcadores se purgan en la nube después de 90 días.
- **Revisión:** cada conflicto queda en `sync_conflictos` con el contenido que perdió, durante 30 días, y el panel de sincronización permite restaurarlo sobre el actual.

### Identidad de los miembros

La nube tiene una tabla `sync_miembros` (nombre, correo, rol, hash del token). El líder crea a los miembros desde la pantalla de equipo y la aplicación genera un token por persona, que se muestra una sola vez. Cada instalación guarda su token cifrado y lo presenta en cada conexión; la nube lo resuelve a un `miembro_id` que las políticas RLS emplean para mostrar solo los proyectos del equipo. En la v1 todos los miembros comparten el mismo rol de PostgreSQL, de modo que las políticas evitan accidentes pero no a un integrante malintencionado que conociera la clave; un rol por miembro queda en el backlog.

### Avance del proyecto

`avance_proyecto` guarda un documento por proyecto con lo que el equipo quiere ver de un vistazo: tarjetas por estado, tarjetas vencidas, último commit, ramas abiertas y, en la Etapa 7, pull requests pendientes y actividad por miembro. El worker lo recalcula después de cada ciclo y lo envía con la misma regla de conflicto. Como todas las instalaciones comparten el mismo tablero y el mismo repositorio Git, el avance que calcula cada una coincide.

### Puesta en marcha de la nube

La aplicación genera un script SQL a partir de la pestaña de ajustes "Nube". El líder lo pega en el editor SQL de Neon o de Supabase; el script crea el esquema, las políticas y un rol de aplicación con la clave que el líder elija. Después reparte a cada miembro la cadena de conexión y su token. El mismo script sirve para los dos proveedores, porque ambos son PostgreSQL 17 (ADR-10).

## Ejemplos

- Dos integrantes mueven la misma tarjeta estando desconectados. Al reconectar, prevalece el movimiento con el sello más reciente y el otro aparece en el panel de conflictos con la lista de destino que tenía.
- Una instalación se queda sin internet una hora: sus cambios esperan en `sync_outbox` y el tablero local sigue funcionando; al volver la conexión, todo se envía y se recibe en segundos.

## Checklist de verificación

- [x] La escritura local y la cola de salida comparten transacción.
- [x] La regla de conflictos es determinista y aplica igual en ambas direcciones.
- [x] El sondeo funciona sin el aviso en vivo.
- [x] Los borrados dejan marcador y hay ventana de revisión.
- [x] La identidad del miembro queda definida con su limitación declarada.
- [ ] El usuario aprueba el diseño de sincronización (pasa a ✅ aprobado).
