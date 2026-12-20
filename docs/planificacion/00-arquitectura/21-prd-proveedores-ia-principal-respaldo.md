# PRD — Proveedores de IA: principal y respaldo, llamada sin llave, modelos locales y catálogo vigente

> Estado: 🔍 en revisión — implementado y verificado el 2026-12-19 (recorrido en navegador 36/36; ver [la nota de actualización](../98-actualizaciones/2026-12-19-proveedores-ia-principal-respaldo.md))
> **Fecha:** 2026-12-19 · Relacionados: [PRD Etapa 5 IA](../00-arquitectura/16-prd-etapa-5-asistente-ia.md) (que este documento amplía) · [Asistente editorial](../00-arquitectura/20-prd-asistente-editorial.md) · [Mapeo de reutilización](../00-arquitectura/06-mapeo-de-reutilizacion.md) · [Seguridad](../01-seguridad/01-autenticacion-tokens-y-secretos.md) · [Modelo de datos](../02-base-de-datos/01-modelo-de-datos.md)

## 1. Problema

**Objetivo:** que Ajustes › Asistente de IA sea al menos tan completo como la pantalla `/plataforma/modelos` de datacaller y, además, permita usar modelos locales.

La pantalla de IA de LaTeX Local no dejaba decir quién es el proveedor **principal** ni cuál responde si ese falla; el modelo se tecleaba a mano en lugar de tomarse del catálogo vigente; no se podían agregar proveedores (un Ollama en otro puerto, llama.cpp, vLLM, Gemini, OpenRouter); y el chat fallaba en las conversaciones nuevas porque las creaba sin proveedor y el servidor las rechazaba. datacaller ya tiene las dos ranuras («Proveedor principal», «Proveedor de respaldo»), el estado «sin llave», «Guardar llave» y «Ver modelos vigentes», pero exige llave siempre y su agente nunca pasa al respaldo: no sirve para modelos locales.

## 2. Persona objetivo

El autor que combina un proveedor de nube con un modelo local en su propio equipo, y quiere que, si el de nube falla o se pasa del tope mensual, el local responda sin que él tenga que cambiar nada.

## 3. Recorrido de uso (feliz)

1. En Ajustes › Asistente de IA, dos ranuras arriba: «Proveedor principal» y «Proveedor de respaldo», cada una con su proveedor, su modelo vigente y su estado («sin llave», «llave …1234 · verificada 17:05», «con errores»).
2. Abre la fila de su servidor local, deja la llave vacía y pulsa «Ver modelos vigentes»: la lista sale del catálogo del servidor; «Activar» fija el modelo.
3. Lo asigna como respaldo. A su proveedor de nube lo deja de principal, le pega la llave (se verifica al guardar) y le fija un tope de 20 USD al mes.
4. En el chat deja «Automático: principal → respaldo». El principal responde con errores o agota su tope: contesta el respaldo, y bajo el mensaje se lee «Respuesta de X (proveedor de respaldo)».
5. En Referencias, el árbitro del validador también admite «Automático».

## 4. Alcance

### Incluye

- **Dos ranuras.** Columna `rol` en `proveedores_ia` (`principal`, `respaldo`, `ninguno`); un solo proveedor por rol, exigido por un índice único. Un proveedor no ocupa los dos roles: para GPT caro y GPT barato se agregan dos tarjetas.
- **Cadena real.** Si el principal falla antes de responder, se intenta una vez con el respaldo y la respuesta dice quién contestó. Sin roles asignados se conserva el comportamiento anterior (el primer proveedor disponible), así las instalaciones existentes no cambian.
- **El modelo pedido a mano es del primero.** Cuando el usuario elige proveedor y modelo (en el chat o en el editor), ese modelo solo se pide al primer proveedor de la cadena; si conmuta, el respaldo responde con su propio modelo vigente, porque cada tarjeta tiene el suyo y un servidor local no conoce los modelos de la nube.
- **El consentimiento manda.** Cuando el envío lleva fragmentos del documento, el respaldo solo entra si también está autorizado para documentos.
- **Sin llave.** Los proveedores locales se llaman sin clave; la clave pasa a ser opcional (servidores que exigen un token). Los de nube siguen exigiendo clave. «sin llave» es también el estado de la ranura.
- **Catálogo vigente.** «Ver modelos vigentes» consulta el catálogo real del proveedor y deja activar un modelo.
- **Agregar y quitar proveedores.** Lista conocida con dirección prellenada (Anthropic, OpenAI, Google Gemini, OpenRouter, DeepSeek, Moonshot, Z.AI, Ollama, LM Studio, «Servidor local compatible con OpenAI», «Otro compatible con OpenAI», «Otro compatible con Anthropic»). Los agregados a mano se eliminan; los preconfigurados no.
- **Solo el dueño edita.** Guardar llaves, asignar roles, probar, consultar el catálogo y eliminar queda para el dueño de la instalación. Los miembros ven el estado enmascarado.
- **Un proveedor no ocupa los dos roles.** Elegir para un rol a un proveedor que ya tiene el otro se rechaza con un mensaje que explica cómo tener los dos (agregarlo otra vez con distinto modelo), en lugar de un error de la base.
- **Estado de verificación.** Cada proveedor guarda el resultado de su última comprobación y el motivo del error, sin la llave.
- **Modelos locales.** Espera de 300 s para proveedores locales (120 s en nube) y `host.docker.internal` resuelve al equipo anfitrión también en Linux.
- **Quién contestó.** Cada respuesta del chat guarda el proveedor y el carácter con que contestó (principal, respaldo, elegido a mano, automático). En el editor, el título de la propuesta avisa cuando respondió el proveedor de respaldo.
- **Avisos con el estilo de la aplicación.** Lo que sale bien se cierra solo y el error se queda con su detalle y el botón rojo «Aceptar» (SweetAlert2, helpers en `apps/web/src/lib/client/avisos.ts`); borrar un proveedor pide confirmación con el mismo estilo.

### No incluye (esta pasada)

Respuesta en streaming, historial de verificaciones por credencial, costo real por modelo (se mantiene la tarifa estimada), herramientas o *function calling*, proveedores por usuario.

| ID | Requisito | Prioridad |
|---|---|---|
| RF-E5-21 | Dos ranuras, principal y respaldo; un proveedor por rol; sin roles, el proveedor disponible de antes | Must |
| RF-E5-22 | Si el principal falla antes de responder (red, tiempo de espera, respuesta vacía, 401, 403, 408, 409, 425, 429, 5xx o tope alcanzado) contesta el respaldo y la respuesta lo indica | Must |
| RF-E5-23 | 400, 404 y 422 no pasan al respaldo: son errores de la petición y se corrigen en Ajustes | Must |
| RF-E5-24 | Con fragmentos del documento, el respaldo solo entra si también está autorizado | Must |
| RF-E5-25 | Un proveedor elegido a mano que no es el principal no tiene respaldo | Must |
| RF-E5-26 | Proveedores locales sin llave; llave opcional para servidores que exigen token; nube exige llave | Must |
| RF-E5-27 | «Ver modelos vigentes»: catálogo real, lista ordenada con buscador, «Activar» fija el modelo | Must |
| RF-E5-28 | Agregar proveedor con dirección prellenada y eliminar los agregados a mano | Must |
| RF-E5-29 | Solo el dueño guarda llaves, asigna roles, prueba, consulta el catálogo y elimina; los miembros ven el estado enmascarado | Must |
| RF-E5-30 | Estado de la última verificación por proveedor, con el motivo del error sin la llave | Should |
| RF-E5-31 | Google Gemini (nativo, llave en cabecera) y OpenRouter entre los proveedores conocidos | Should |
| RF-E5-32 | Espera de 300 s para modelos locales; `host.docker.internal` resuelve también en Linux | Must |
| RF-E5-33 | Cada respuesta del chat guarda qué proveedor la dio y con qué carácter | Should |
| RF-E5-34 | El chat funciona en conversaciones nuevas, sin proveedor fijo | Must |
| RF-E5-35 | El modelo elegido a mano solo se pide al primer proveedor de la cadena; el respaldo responde con su propio modelo vigente | Must |
| RF-E5-36 | Avisos de la pantalla con el estilo habitual (éxito que se cierra solo, error con detalle y «Aceptar» en rojo) y confirmación del mismo estilo antes de eliminar | Should |
| RF-E5-37 | Las acciones del editor (resolver un error, redactar) pasan por la misma cadena, respetan el consentimiento y conservan su tope de tokens | Must |

### Dependencias

Etapa 5 (tablas de IA y cifrado de credenciales) y Etapa 1 (sesión y rol de instalación).

### Riesgos

R-07 (secretos), R-11 (cambios en la API de un proveedor) y R-12 (envío accidental a un modelo de nube).

## 5. Diagrama — cadena principal → respaldo

```
 chat · árbitro del validador · acciones del editor
        │  asistir({ proveedorId?, conDocumento, mensajes, modelo?, max_tokens? })
        ▼
   candidatos = proveedores listos y, si la petición lleva documento, autorizados para documentos
        │
        ├── elegido a mano ──► solo ese (con su respaldo si es el principal)
        │
        └── automático ──► principal ── fallo ──► respaldo ── fallo ──► error 502 con los dos motivos
                                  │ ok                  │ ok
                                  ▼                     ▼
                        tope mensual ──► llamar ──► registrar el gasto en quien contestó

 conmuta al respaldo: red · tiempo de espera · respuesta vacía · 401 · 403 · 408 · 409 · 425 · 429 · 5xx · tope
 no conmuta:          400 · 404 · 422 (error de la petición; se corrige en Ajustes)
 modelo a mano:       solo al primero de la cadena; el respaldo usa su modelo vigente
```

Las reglas de la cadena viven en `apps/web/src/lib/ia-reglas.ts`, un módulo puro (sin base de datos ni cifrado) que se prueba aparte; `asistir()` en `apps/web/src/lib/ia.ts` es el único punto de entrada de las funciones con IA.

## 6. Casos de prueba

| # | Caso | Esperado | Evidencia |
|---|---|---|---|
| CP-E5-13 | El principal responde | No se llama al respaldo; el gasto se registra en el principal | Automatizada |
| CP-E5-14 | El principal falla (429, 5xx, red, tiempo o respuesta vacía) | Contesta el respaldo; la respuesta lo indica; el gasto se registra en el respaldo | Automatizada |
| CP-E5-15 | Fallan los dos | Un solo error con los dos motivos; nunca texto parcial | Automatizada |
| CP-E5-16 | Respaldo sin autorización y envío con fragmento | No se llama al respaldo; error claro | Automatizada |
| CP-E5-17 | Principal por sobre su tope | Pasa al respaldo; con los dos sobre el tope responde 429 | Automatizada |
| CP-E5-18 | Elegido a mano que no es el principal | Sin respaldo | Automatizada |
| CP-E5-19 | Instalación sin roles | El primer proveedor listo, igual que antes | Automatizada |
| CP-E5-20 | Ollama, LM Studio u otro servidor local sin llave | Cuenta como disponible; el catálogo lista sus modelos; la llamada va sin `Authorization` | Reglas automatizadas; llamada real pendiente de navegador |
| CP-E5-21 | Servidor local con token | La llave opcional se envía como `Bearer` | Pendiente de navegador |
| CP-E5-22 | Proveedor de nube sin llave | No cuenta como disponible | Automatizada |
| CP-E5-23 | Guardar una llave errónea | Estado «con errores» y el motivo; la llave nunca se muestra entera ni aparece en el mensaje | Depuración automatizada; recorrido pendiente de navegador |
| CP-E5-24 | Direcciones | `http://host.docker.internal:…/v1` se acepta en local y se rechaza en nube; `db`, `latex-engine`, `web`, `worker` y metadatos de la nube se rechazan siempre | Automatizada |
| CP-E5-25 | Catálogos de OpenAI, Anthropic, Gemini y compatibles (respuestas simuladas) | Lista ordenada, sin repeticiones y sin modelos que no generan texto | Automatizada |
| CP-E5-26 | Un miembro intenta guardar o cambiar roles | 403 | Pendiente de navegador |
| CP-E5-27 | Conversación nueva del chat sin proveedor | Contesta la cadena principal → respaldo | Pendiente de navegador |
| CP-E5-28 | Migración `0010` sobre una base con los siete proveedores previos, dos veces, y sobre una instalación nueva | Filas intactas, roles en «ninguno», proveedores nuevos una sola vez | Base desechable, 2026-12-19 |
| CP-E5-29 | Principal de nube con modelo elegido a mano y llave que falla, respaldo local | Contesta el respaldo con su propio modelo; el modelo de nube nunca se le pide | Recorrido real, 2026-12-19 |
| CP-E5-30 | Asignar el rol de principal a un proveedor que ya es el respaldo | 400 con un mensaje que explica cómo tener los dos roles; los roles no cambian | Recorrido real, 2026-12-19 |
| CP-E5-31 | Acción del editor con el principal fallando | Contesta el respaldo autorizado; la respuesta trae `por_respaldo` y `proveedor_usado` | Recorrido real, 2026-12-19 |

Se mantienen CP-E5-03 (la clave nunca aparece) y CP-E5-12 (nada sale sin acción del usuario) del [PRD Etapa 5](../00-arquitectura/16-prd-etapa-5-asistente-ia.md).

## 7. Criterios de aceptación — checklist de verificación

- [x] Reglas de la cadena, catálogos, direcciones y depuración de mensajes cubiertas por 40 pruebas en `apps/web/tests/ia-reglas.test.ts`.
- [x] `npm run typecheck --workspace apps/web` sin errores.
- [x] CP-E5-28: migración aplicada dos veces en una base desechable, con los siete proveedores previos y en instalación nueva.
- [x] CP-E5-20, 21, 26 y 27 ejecutados en el navegador con un modelo local — recorrido sobre la instalación real, **36/36** (2026-12-19, ver [la nota](../98-actualizaciones/2026-12-19-proveedores-ia-principal-respaldo.md)); también CP-E5-23 y CP-E5-32.
- [x] Las acciones del editor (resolver un error, redactar) usan también la cadena principal → respaldo — verificadas en el mismo recorrido (RF-E5-37).
- [ ] Este PRD pasa a ✅ aprobado.

## Estado de implementación (2026-12-19)

| Pieza | Archivo | Estado |
|---|---|---|
| Migración aditiva | `apps/web/migrations/0010_proveedores_ia_roles.sql` | Hecha y probada dos veces |
| Reglas puras y sus pruebas | `apps/web/src/lib/ia-reglas.ts`, `apps/web/tests/ia-reglas.test.ts` | Hechas |
| Llamada a proveedores, cadena y `asistir()` | `apps/web/src/lib/ia.ts` | Hechas |
| API de proveedores y catálogo | `apps/web/src/app/api/ia/proveedores/route.ts`, `…/proveedores/modelos/route.ts` | Hechas |
| Pantalla de Ajustes | `apps/web/src/features/settings/ProveedoresIa.tsx`, `Ajustes.tsx` | Hechas |
| Chat y árbitro del validador | `apps/web/src/app/api/ia/[proyecto]/route.ts`, `apps/web/src/app/api/validar/[proyecto]/route.ts`, `features/ai/AsistenteIa.tsx`, `features/references/Referencias.tsx` | Hechas |
| Acceso al equipo anfitrión desde Linux | `docker-compose.yml` (`extra_hosts` en `web`) | Hecho |
| Acciones del editor sobre la cadena | `apps/web/src/app/api/ia/[proyecto]/acciones/route.ts` | Hechas: `asistir()` con `conDocumento: true`, validación del identificador y `por_respaldo` / `proveedor_usado` en la respuesta |
| Aviso en el editor cuando contesta el respaldo | `apps/web/src/features/editor/Editor.tsx` | Hecho: el título de la propuesta lo dice |
| Avisos de la pantalla con el estilo de la aplicación | `apps/web/src/lib/client/avisos.ts`, `apps/web/src/features/settings/ProveedoresIa.tsx`, `apps/web/tests/avisos-pantallas.test.ts` | Hechos |

El recorrido en navegador quedó ejecutado sobre la instalación real con el modelo local del equipo: **36 de 36 comprobaciones en verde** (incluidas las acciones del editor y la conmutación al respaldo), con la limpieza devolviendo los 9 proveedores del dueño y 0 filas de prueba. El PRD queda 🔍 en revisión a la espera de la aprobación del usuario; el trabajo está confirmado y publicado en `main` (2026-12-19).
