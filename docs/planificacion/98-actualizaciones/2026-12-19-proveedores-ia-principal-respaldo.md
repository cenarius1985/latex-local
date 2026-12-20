# Actualización — LATEX-LOCAL-DATACEF: proveedores de IA con principal, respaldo y modelos locales

> Fecha: 2026-12-19 · Ecosistema: LaTeX Local (fork `cenarius1985/latex-local`, rama `v2`) · Vault: DATACEF
> Estado: ✅ ejecutado — implementado y verificado: recorrido en navegador **36/36** sobre la instalación real con el modelo local, acciones del editor incluidas. El PRD queda 🔍 en revisión a la espera de tu aprobación; confirmado y publicado en `main` el 2026-12-19.

## Resumen

Ajustes › Asistente de IA quedó al nivel de la pantalla `/plataforma/modelos` de datacaller y admite modelos locales: dos ranuras (proveedor principal y de respaldo), conmutación real al respaldo, proveedores locales sin llave, catálogo vigente con «Activar», agregar y quitar proveedores, Google Gemini y OpenRouter, edición reservada al dueño y constancia de quién contestó cada mensaje. Todo está en el PRD [21-prd-proveedores-ia-principal-respaldo](../00-arquitectura/21-prd-proveedores-ia-principal-respaldo.md).

## Qué se entregó (código)

| Pieza | Archivo | Qué hace |
|---|---|---|
| Migración | `apps/web/migrations/0010_proveedores_ia_roles.sql` | `rol`, `estado`, `ultimo_error`, `ultima_prueba_en` y `preset_clave` en `proveedores_ia`; `tipo` admite `google`; `proveedor_id` y `rol_usado` en `mensajes_ia`. Aditiva: rellena `preset_clave` de los siete proveedores previos |
| Reglas puras | `apps/web/src/lib/ia-reglas.ts` | Orden de la cadena, cuándo conmutar, errores tipados, catálogos por tipo de API, pedido y respuesta de Gemini, depuración de mensajes, validación de direcciones |
| Llamada | `apps/web/src/lib/ia.ts` | `asistir()` resuelve la cadena, revisa el tope de cada proveedor y registra el gasto en quien contesta; errores con causa y estado HTTP; Gemini con la llave en cabecera; siembra de proveedores una sola vez por versión |
| API | `apps/web/src/app/api/ia/proveedores/route.ts`, `…/modelos/route.ts` | Acciones `crear`, `guardar`, `probar`, `rol`, `modelo`, `eliminar` y el catálogo; solo el dueño escribe |
| Pantalla | `apps/web/src/features/settings/ProveedoresIa.tsx`, `Ajustes.tsx` | Ranuras principal y respaldo, una fila plegable por proveedor, lista de modelos con buscador, formulario «Agregar proveedor»; los miembros ven solo lectura |
| Paneles | `features/ai/AsistenteIa.tsx`, `features/references/Referencias.tsx` | Selector «Automático: principal → respaldo»; el chat cita quién contestó y si fue el respaldo |
| Rutas | `apps/web/src/app/api/ia/[proyecto]/route.ts`, `apps/web/src/app/api/validar/[proyecto]/route.ts` | Chat y árbitro sobre `asistir()`; el chat ya no rechaza las conversaciones nuevas; las respuestas dicen quién contestó (`proveedor_usado`, `rol_usado`, `por_respaldo`) |
| Acciones del editor | `apps/web/src/app/api/ia/[proyecto]/acciones/route.ts`, `apps/web/src/features/editor/Editor.tsx` | Resolver un error y redactar pasan por `asistir()` con `conDocumento: true` y conservan su tope de tokens; el título de la propuesta avisa cuando contestó el proveedor de respaldo |
| Avisos | `apps/web/src/lib/client/avisos.ts`, `apps/web/src/features/settings/ProveedoresIa.tsx` | `avisoExito` (se cierra solo), `avisoError` (detalle y «Aceptar» en rojo) y `confirmarAccion`, con el estilo habitual de la aplicación |
| Infra | `docker-compose.yml` | `extra_hosts` en `web` para que `host.docker.internal` resuelva también en Linux |

## Decisiones

1. **Roles en el proveedor.** Un proveedor por rol. Para dos modelos del mismo servicio con roles distintos se agregan dos proveedores.
2. **Conmutación real.** Conmutan la red, el tiempo de espera, la respuesta vacía, 401, 403, 408, 409, 425, 429, los 5xx y el tope alcanzado. No conmutan 400, 404 ni 422: son errores de la petición.
3. **El consentimiento manda.** Con fragmentos del documento el respaldo solo entra si también está autorizado.
4. **Sin roles no cambia nada.** Una instalación sin roles usa el primer proveedor disponible, como antes.
5. **Solo el dueño edita.** Guardar llaves, asignar roles, probar, consultar el catálogo y eliminar.
6. **El modelo pedido a mano es del primero.** Cuando se elige proveedor y modelo (en el chat o en el editor), ese modelo solo se pide al primer proveedor de la cadena; si conmuta, el respaldo responde con su propio modelo vigente, porque cada tarjeta tiene el suyo y un servidor local no conoce los modelos de la nube.
7. **Un proveedor no ocupa los dos roles.** Elegir para un rol a un proveedor que ya tiene el otro se rechaza con 400 y un mensaje que explica cómo tener los dos (agregarlo otra vez con distinto modelo).

## Verificación (2026-12-19)

- `npm run typecheck --workspace apps/web`: sin errores.
- `npx vitest run` en `apps/web`: 125 pruebas en verde; 40 corresponden a `ia-reglas.test.ts`. Vitest cuenta cada archivo dos veces porque `.next/standalone` guarda una copia de `tests/`.
- Migración `0010` en una base desechable dentro del contenedor de base de datos (nunca en la del usuario): sobre los siete proveedores previos, dos veces, conserva modelo, tope y autorización; en instalación nueva también se aplica dos veces; la siembra de los nueve proveedores no duplica; un solo proveedor por rol se exige desde la base; al borrar un proveedor sus mensajes se conservan y su gasto se elimina.
- Comprobación aparte de la marca de versión de la siembra con el controlador real (postgres.js dentro del contenedor, contra una base desechable): se escribe dos veces y queda una sola fila con valor 2. Se dejó en `to_jsonb($1::integer)`, que funciona también escrita como literal; la forma anterior (`$1::jsonb`) funcionaba igual, porque el parámetro viaja sin tipo. Una primera prueba con literales SQL hizo creer lo contrario.
- **Recorrido en navegador sobre la instalación real: 36 de 36 comprobaciones en verde** (CP-E5-20, 21, 23, 26, 27 y 32, entre otros), con el modelo local configurado en el equipo como servidor local y una llave falsa de OpenAI como principal. Cubre el alta de proveedor local sin llave, «Ver modelos vigentes», «Activar», la conmutación al respaldo en el chat, las acciones del editor (RF-E5-37: el principal falla y contesta el respaldo), el consentimiento del respaldo, la verificación que vuelve a «verificada» y la pantalla del miembro en solo lectura. La consola quedó limpia: el 404 de `/favicon.ico` es previo (la aplicación no trae icono) y se comprueba con una petición directa, porque el registro de respuestas del navegador no siempre ve la petición del favicon.
- La limpieza del recorrido devolvió la instalación a su estado: 9 proveedores del dueño intactos y 0 filas de prueba. La primera corrida del recorrido falló las comprobaciones del servidor local por apuntar a la dirección de retorno local del anfitrión (dentro del contenedor web esa dirección es el propio contenedor): la correcta para un servicio del anfitrión es `host.docker.internal`, como ya anticipaba RF-E5-32.

## Trabajo en paralelo

Otra sesión del agente trabajaba a la vez en el [Asistente editorial](../00-arquitectura/20-prd-asistente-editorial.md) sobre el mismo árbol. Reescribió `apps/web/src/lib/ia.ts` para que la API de proveedores compilara y corrigió, de paso, los roles que se enviaban a la API (iban en español); los cambios de esta actualización se aplicaron encima de esa versión, con ediciones puntuales y conservando su arreglo.

A las 17:50 esa sesión hizo el commit `74d08ed` («Asistente editorial en el editor + IA con roles, catálogo y verificación») con la identidad de git de Fernando. Incluye la mayor parte de esta actualización (migración 0010, reglas puras, `asistir()`, API de proveedores, pantalla, compose, pruebas y las rutas del chat y del validador) junto con su propio trabajo. Sobre ese commit quedaron sin confirmar los ajustes finales de esta sesión: la ruta de acciones del editor sobre `asistir()`, el aviso del respaldo en el editor, el modelo solo para el primer proveedor, el rechazo del rol contrario, los avisos con SweetAlert2 y su prueba. A las 18:14 la otra sesión reconstruyó `web` (la imagen incluye esos ajustes) y a las 18:15 hizo el commit `5c1a8bb`, que solo trae `coordinador.py` y el README. Dejó además una fila de proyecto archivado de su propia prueba (`zz-layout-prueba`), que no se tocó por no ser de esta sesión.

## Desviaciones respecto del plan

1. **La prueba de conexión tolera una respuesta vacía.** Los modelos que razonan gastan el tope de tokens de la prueba antes de escribir: la conexión está bien y se anota como correcta.
2. **Una respuesta vacía cuenta como fallo del proveedor** en las llamadas normales, y da paso al respaldo.
3. **La llave de Gemini va en la cabecera `x-goog-api-key`**, no en la dirección, para que no quede en registros.
4. **El chat guarda pregunta y respuesta juntas.** Si el proveedor falla, la conversación queda como estaba.
5. **El rol contrario se rechaza con 400.** El plan no decía qué pasaba al asignar a un proveedor un rol distinto del que ya tenía; la base lo rechazaba con un error 500 por el índice único. Ahora la API lo explica antes de llegar a la base.
6. **Los avisos de la pantalla usan SweetAlert2**, con el estilo habitual de la aplicación (lo que sale bien se cierra solo; el error se queda con su detalle y el botón rojo «Aceptar»; borrar pide confirmación), en lugar de un texto en línea bajo el formulario.
7. **El servidor local del equipo responde a cualquier nombre de modelo.** Las comprobaciones que esperaban un fallo por modelo inexistente se replantearon: el fallo se provoca con una dirección a la que nadie responde.

## Próximos pasos

1. El paso pendiente quedó hecho: `api/ia/[proyecto]/acciones/route.ts` usa `asistir()` con `conDocumento: true`, conserva su tope de tokens y el editor avisa cuando contesta el respaldo; el recorrido en navegador lo verifica.
2. Confirmar los cambios (commit y push) cuando el usuario lo pida; hasta entonces quedan sin confirmar en el árbol de trabajo.
3. La aprobación del [PRD 21](../00-arquitectura/21-prd-proveedores-ia-principal-respaldo.md) la da el usuario; mientras tanto queda 🔍 en revisión con su verificación completa.
