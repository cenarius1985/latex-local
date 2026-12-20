# PRD — Etapa 6: Sincronización con la nube

> Estado: 📝 borrador
> **Fecha:** 2026-12-19 · Relacionados: [PRD general](../00-arquitectura/10-prd-general.md) · [PRD Etapa 4](../00-arquitectura/15-prd-etapa-4-tablero.md) · [Diseño de sincronización](../00-arquitectura/09-diseno-de-sincronizacion.md) · [PRD Etapa 7](../00-arquitectura/18-prd-etapa-7-trabajo-en-equipo.md)

## 1. Problema

El tablero y el avance viven en un solo computador. Un equipo en el que cada integrante tiene su propia instalación no ve lo que hacen los demás, y un autor con dos computadores no encuentra el mismo tablero en ambos. El usuario pidió un módulo que conecte con Neon y con Supabase para que las tarjetas se intercambien y se actualicen, que todos vean los avances del proyecto y que todo se actualice también en local, casi en tiempo real.

## 2. Persona objetivo

El líder de equipo, que quiere un tablero común para todos; el integrante, que necesita ver qué le toca; y el autor individual que trabaja en más de un computador.

## 3. Recorrido de uso (feliz)

1. El líder crea un proyecto en Neon o en Supabase con PostgreSQL 17.
2. En Ajustes, dentro de Nube, elige el proveedor; la aplicación genera el script SQL y él lo pega en el editor SQL del proveedor.
3. Pega la cadena de conexión y "Probar conexión" queda en verde.
4. En Ajustes, dentro de Equipo, agrega a los integrantes y cada uno recibe su token.
5. Marca el proyecto como compartido.
6. El integrante, en su propia instalación, pega la cadena de conexión y su token.
7. Ambos abren el tablero: una tarjeta movida en un equipo aparece en el otro en segundos.
8. En el panel de sincronización consultan el último envío, la última lectura, los errores y los conflictos por revisar.
9. Un equipo se queda sin internet durante una hora; al volver, todo converge.

## 4. Alcance

### Incluye

- Conexión con Neon y con Supabase mediante el script SQL generado (esquema, políticas RLS, disparadores y rol de aplicación).
- Ajustes de nube: proveedor, cadena de conexión cifrada, token de miembro, intervalo de sondeo, prueba de conexión y activación por proyecto.
- Miembros del equipo: alta, token de un solo uso y desactivación.
- Sincronización del tablero (tableros, listas, tarjetas, checklist, comentarios y metadatos de adjuntos) y del avance del proyecto.
- Envío inmediato después de cada cambio, lectura por sondeo (5 segundos por defecto) y acelerador `LISTEN/NOTIFY` cuando el proveedor lo permite.
- Aviso al navegador por SSE, para que el tablero se actualice sin recargar.
- Regla de conflictos con última escritura gana, corrección de reloj, marcadores de borrado y ventana de conflictos con restauración.
- Panel de sincronización con estado y errores.
- Purga programada de marcadores (90 días) y de la cola de salida (24 horas).
- Funcionamiento sin conexión, con la cola local reteniendo los cambios.

### No incluye (en esta etapa)

- Sincronizar los documentos LaTeX, que viajan por Git.
- Los archivos adjuntos en la nube: en la v1 solo viaja su metadato y el archivo queda en el equipo que lo subió.
- Un rol de PostgreSQL por integrante y el uso de Supabase Realtime, Auth o Storage, que quedan en el backlog.
- Sincronizar cuentas, claves de IA y credenciales de Git, que nunca salen de la instalación.

| ID | Requisito | Prioridad |
|---|---|---|
| RF-E6-01 | Conectar Neon con el script generado y probar la conexión | Must |
| RF-E6-02 | Conectar Supabase con el mismo script | Must |
| RF-E6-03 | Las credenciales van cifradas y las políticas impiden ver tablas ajenas al equipo | Must |
| RF-E6-04 | Miembros con token personal: alta y desactivación | Must |
| RF-E6-05 | Un cambio local llega a otra instalación en 5 segundos o menos con sondeo | Must |
| RF-E6-06 | Con aviso `LISTEN/NOTIFY`, en 2 segundos o menos | Should |
| RF-E6-07 | Sin conexión, la cola retiene los cambios y los envía al volver | Must |
| RF-E6-08 | Un conflicto lo gana el cambio más reciente y el otro queda en la ventana de conflictos | Must |
| RF-E6-09 | Un borrado se propaga mediante marcador | Must |
| RF-E6-10 | Restaurar un contenido perdido desde la ventana de conflictos | Should |
| RF-E6-11 | El avance del proyecto es visible para todos | Must |
| RF-E6-12 | El navegador recibe los cambios sin recargar la página | Must |
| RF-E6-13 | Panel de sincronización con estado y errores | Must |
| RF-E6-14 | Solo viajan las tablas del tablero y el avance; nunca credenciales ni documentos | Must |
| RF-E6-15 | Un cambio propio no se vuelve a procesar (sin eco) | Must |
| RF-E6-16 | Tras una interrupción, la lectura se reanuda sin duplicar | Must |
| RF-E6-17 | Intervalo de sondeo configurable entre 3 y 60 segundos | Should |
| RF-E6-18 | Guía para el líder: crear el proyecto en Neon o en Supabase | Must |

### Dependencias

Etapa 4 (el tablero). Se recomienda tener la Etapa 2, porque el avance muestra el último commit y las ramas.

### Riesgos

R-07 (secretos), R-13 (conflictos) y R-14 (diferencias entre Neon y Supabase).

## 5. Diagrama — dos instalaciones y la nube

```
 instalación A (líder)                       instalación B (integrante)
 ┌──────────────────────────────┐            ┌──────────────────────────────┐
 │ web ──► db local + cola      │            │ web ──► db local + cola      │
 │ worker: envía y lee          │            │ worker: envía y lee          │
 └───────────┬──────────┬───────┘            └───────────┬──────────┬───────┘
             │ escribe   │ lee (sondeo / aviso)  escribe │          │ lee
             ▼           │                            ▼          │
        ┌─────────────────────────────────────────────────────────────┐
        │  nube (Neon o Supabase, PostgreSQL 17)                      │
        │  tablas replicadas · sync_cambios (numerado) · avance       │
        │  políticas RLS por miembro · NOTIFY sync_cambios            │
        └─────────────────────────────────────────────────────────────┘
             │ aviso interno                          │ aviso interno
             ▼                                        ▼
        SSE a los navegadores de A              SSE a los navegadores de B
```

## 6. Casos de prueba

| # | Caso | Esperado | Evidencia |
|---|---|---|---|
| CP-E6-01 | Generar el script, aplicarlo en un PostgreSQL 17 de pruebas y conectar | La prueba de conexión queda en verde | Captura |
| CP-E6-02 | Conectar a un proyecto real de Neon y a uno de Supabase | Ambos en verde con el mismo script | Capturas |
| CP-E6-03 | Intentar leer una tabla de otro proyecto con el rol de aplicación | Acceso denegado por las políticas | Mensaje de la base |
| CP-E6-04 | Crear un miembro, usar su token en otra instalación y desactivarlo | El token deja de servir al desactivarlo | Capturas |
| CP-E6-05 | Mover una tarjeta en A y medir hasta que aparece en B | 5 segundos o menos con sondeo | Mediciones de diez intentos |
| CP-E6-06 | Repetir con el aviso en vivo activo | 2 segundos o menos | Mediciones |
| CP-E6-07 | Cortar la red de A, mover cinco tarjetas, restaurar la red | Las cinco llegan a B y nada se duplica | Capturas y conteo |
| CP-E6-08 | Sin red, editar la misma tarjeta en A y en B; reconectar | Gana la edición posterior y la otra queda en conflictos | Ventana de conflictos |
| CP-E6-09 | Restaurar el contenido perdido desde la ventana | La tarjeta recupera el contenido | Captura |
| CP-E6-10 | Archivar y vaciar una tarjeta en A | Desaparece en B sin errores posteriores | Captura |
| CP-E6-11 | Interrumpir el worker durante una lectura y reiniciarlo | Retoma desde el último número, sin duplicados | Registros y conteo |
| CP-E6-12 | Dejar el tablero abierto en A y cambiar algo en B | El navegador de A se actualiza sin recargar | Grabación |
| CP-E6-13 | Verificar el tráfico hacia la nube | Solo tablas del tablero y avance | Registro de consultas |
| CP-E6-14 | Provocar un error de conexión | El panel muestra el error y el tablero local sigue funcionando | Captura |

## 7. Criterios de aceptación

- [ ] CP-E6-01 a CP-E6-14 ejecutados con evidencia, con ambos proveedores.
- [ ] El retardo medido cumple la meta (5 segundos con sondeo) y quedó registrado.
- [ ] Ningún cambio local se pierde por una desconexión.
- [ ] La documentación del módulo, la guía del líder y la actualización están publicadas en este vault.
- [ ] Este PRD pasa a ✅ aprobado.
