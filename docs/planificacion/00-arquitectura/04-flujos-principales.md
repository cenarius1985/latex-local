# 🔁 LaTeX Local — Flujos principales

> Estado: 🔍 en revisión
> Proyecto: [LATEX-LOCAL-DATACEF](../README.md) · Documentos relacionados: [Arquitectura de software](../00-arquitectura/02-arquitectura-de-software.md) · [Diseño de sincronización](../00-arquitectura/09-diseno-de-sincronizacion.md) · [PRD general](../00-arquitectura/10-prd-general.md)

## Objetivo

Describir paso a paso los recorridos que sostienen el uso diario de la aplicación, indicando qué servicio interviene en cada paso y qué ocurre cuando algo falla, para que los PRD por etapa puedan apoyarse en ellos.

## Alcance

Dentro: nueve flujos, desde el guardado de un archivo hasta la actualización de la instalación. Fuera: los casos de prueba, que pertenecen a cada PRD, y el detalle del motor de sincronización, que está en [Diseño de sincronización](../00-arquitectura/09-diseno-de-sincronizacion.md).

## Contenido

### 1. Guardar un archivo y registrar un hito

Cada guardado conserva la versión anterior antes de escribir la nueva, y la comprueba contra la revisión que el editor tenía abierta, porque dos ventanas o un editor de escritorio pueden modificar el mismo archivo.

```
 editor                    web                         latex-engine                  carpeta del proyecto
 ──────                    ───                         ────────────                  ────────────────────
 guarda contenido
 y revisión ─────────────► PUT /proyectos/{id}/archivos
                             │ token de servicio
                             ├──────────────────────────► 1. comparar revisión con el archivo
                             │                              no coincide ──► 409 Conflicto
                             │                                             └─► el editor ofrece comparar y decidir
                             │                              coincide ▼
                             │                            2. respaldo de la versión anterior en .latex-local/
                             │                            3. escritura atómica (temporal + reemplazo)
                             ◄────────────────────────── 4. nueva revisión
 actualiza la
 revisión abierta ◄────────┘
                             │
                             └──► marca el proyecto con cambios pendientes
                                    worker: política de commit automático (Etapa 2)
                                    git add · git commit · git push si hay remoto
```

Si el respaldo del paso 2 falla, la escritura no se intenta y el usuario ve el error; esta es la garantía que ya ofrece `SafeStore` y que se conserva sin cambios.

### 2. Compilar y ver el PDF

```
 editor ──► compilar ──► web ──► latex-engine
                                 cola: un proceso por proyecto (los demás esperan su turno)
                                 se compila SIEMPRE el archivo principal configurado
                                 latexmk -pdf | -xelatex | -lualatex, en .latex-local/build/
          ◄── SSE: salida en vivo, diagnósticos, resultado ──
          éxito  ──► PDF nuevo en la carpeta, SyncTEX y lista de referencias
          fracaso ──► se conserva el PDF anterior y se muestran errores con archivo y línea
```

El tiempo máximo de compilación es configurable y, al agotarlo, el motor termina el proceso junto con sus hijos para que no quede un `pdflatex` colgado. El PDF anterior no se reemplaza cuando la compilación falla, de modo que el usuario nunca se queda sin una versión legible.

### 3. Registrarse e iniciar sesión

```
 abrir http://localhost:8765
   │
   ├─ no hay usuarios ──► registro ──► primer usuario = dueño de la instalación
   │                                     se muestra una clave de recuperación de un solo uso
   └─ ya hay usuarios ─► login ──► cookie httpOnly de sesión ──► lista de proyectos
   │
   └─ nuevo registro ───► exige código de invitación creado por el dueño
```

La contraseña se guarda como hash Argon2id, la sesión vive en una cookie que el navegador no puede leer por script y todas las operaciones que cambian algo comprueban que la petición viene de la propia aplicación. El detalle está en [Autenticación, tokens y secretos](../01-seguridad/01-autenticacion-tokens-y-secretos.md).

### 4. De una plantilla a un proyecto nuevo (Etapa 3)

```
 subir ZIP (descargado de Overleaf o propio)
   │
   ▼
 latex-engine: valida el ZIP antes de tocar nada
   (sin rutas que escapen, sin enlaces simbólicos, límite de tamaño)
   │
   ▼
 detectar archivo principal y motor
   raíz con \documentclass · comentario "% !TeX program" · paquetes de fuentes
   varios candidatos ──► el usuario elige en un diálogo
   │
   ▼
 worker: compila una vista previa en una carpeta temporal ──► miniatura
   │
   ▼
 biblioteca: plantilla guardada en el volumen app-data, lista para "Usar" o "Descargar"
   │
   ▼
 "Usar en proyecto nuevo"
   copia a la carpeta del proyecto ──► instantánea "al abrir" ──► git init (Etapa 2) ──► editor
```

La plantilla original nunca se modifica, de modo que puede reutilizarse en tantos proyectos como se quiera.

### 5. Asistente de IA sobre el documento (Etapa 5)

```
 seleccionar texto o abrir el registro de compilación
   │
   ▼
 elegir acción: explicar error · corregir · reescribir · resumir capítulo
   │
   ▼
 aviso: "se enviarán N caracteres a <proveedor>"
   proveedor local ──► sin aviso adicional, marcado "no sale de tu computador"
   │
   ▼
 web: arma el prompt (solo lo anunciado) ──► proveedor ──► respuesta en streaming (SSE)
   │
   ▼
 el usuario ve la sugerencia ──► "Aplicar"
   │
   ▼
 la sugerencia entra como un guardado más: pasa por SafeStore con control de revisión
```

Nada se escribe en el documento sin que el usuario lo acepte, y ninguna escritura evita el control de revisión.

### 6. Tablero y sincronización con la nube (Etapas 4 y 6)

```
 usuario mueve una tarjeta en el equipo A
   │
   ▼
 web: escribe en la base local en una transacción
      tabla del tablero + fila en sync_outbox (mismo commit)
   │                                    │
   │                                    ▼
   │                    worker: lee la cola (SKIP LOCKED) ──► nube (Neon o Supabase)
   │                                    │                        escribe y registra en sync_cambios
   │                                    ▼                        NOTIFY sync_cambios
   │                    marca la fila como enviada                 │
   │                                                             ▼
 │                                              equipo B: recibe el aviso (o sondea cada 5 s)
   │                                                             │
   ▼                                                             ▼
 SSE al navegador del equipo A            pulls de sync_cambios desde su último número
 "tarjeta actualizada"                    aplica en su base local ──► SSE a sus navegadores
```

Si la nube no responde, la fila queda en la cola y el tablero local sigue funcionando con normalidad; el worker reintenta con espera progresiva. Dos cambios sobre la misma tarjeta se resuelven con la regla explicada en [Diseño de sincronización](../00-arquitectura/09-diseno-de-sincronizacion.md).

### 7. Trabajo en equipo: rama, pull request y merge (Etapa 7)

```
 líder: sube el proyecto a GitHub o Gitea y conecta la nube
   │
   ▼
 integrante: "Clonar proyecto del equipo" ──► copia de main en su instalación
   │
   ▼
 crea su rama desde main: feature/<nombre>-<tema>
   │
   ▼
 trabaja, compila, hace commits y push de su rama
   │
   ▼
 abre pull request desde el panel Git
   │
   ▼
 líder: panel Revisión ──► ve los cambios ──► aprueba ──► merge
   │
   ▼
 integrantes: reciben el main actualizado (con instantánea antes y después)
```

El integrante nunca escribe sobre `main`; sus cambios entran únicamente cuando el líder los aprueba, tal como pidió el usuario.

### 8. Volver atrás: dos historiales que se complementan

| Necesidad | Dónde se vuelve | Qué se conserva |
|---|---|---|
| Recuperar un párrafo de hace cinco minutos | Historial fino (`.latex-local/`) | Una versión por guardado, con comparación |
| Volver a la "versión entregada" de la semana pasada | Git (etiquetas y commits) | Hitos con nombre y mensaje |
| Recuperar todo tras un desastre | Respaldo ZIP instantáneo | Fuentes, figuras y PDF de un momento dado |

Restaurar un commit de Git reescribe varios archivos a la vez, de modo que la operación la ejecuta el motor tomando una instantánea antes y otra después. Así la vuelta atrás es en sí misma reversible.

### 9. Respaldo diario y actualización

```
 cada día el worker:   pg_dump ──► data/backups/<fecha>/base.sql
                        copia de plantillas ──► data/backups/<fecha>/plantillas/
                        conserva los últimos N días

 actualizar:  git pull · docker compose up -d --build
              la aplicación ejecuta las migraciones pendientes al arrancar
              respaldo automático de la base antes de migrar
```

Los documentos del usuario no se tocan en la actualización, porque viven en su propio volumen y ninguna migración los modifica.

## Ejemplos

- Un usuario edita `capitulo3.tex` en el navegador mientras su editor de texto de escritorio guardó otra versión: la aplicación responde 409, muestra ambas versiones y deja elegir, en vez de sobrescribir en silencio.
- El equipo B está sin internet durante una hora: sus tarjetas cambiadas quedan en la cola local y se envían cuando vuelve la conexión.

## Checklist de verificación

- [x] Cada flujo nombra los servicios que intervienen y el punto de fallo.
- [x] Ningún flujo escribe en el proyecto por fuera de `SafeStore`.
- [x] Los flujos 4 a 7 indican la etapa en que aparecen.
- [ ] El usuario revisa los flujos y aprueba (pasa a ✅ aprobado).
