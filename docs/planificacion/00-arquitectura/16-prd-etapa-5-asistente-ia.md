# PRD — Etapa 5: Asistente de IA

> Estado: 📝 borrador
> **Fecha:** 2026-12-19 · Relacionados: [PRD general](../00-arquitectura/10-prd-general.md) · [PRD Etapa 1](../00-arquitectura/12-prd-etapa-1-plataforma-web.md) · [Autenticación, tokens y secretos](../01-seguridad/01-autenticacion-tokens-y-secretos.md) · [Decisiones (ADR)](../00-arquitectura/05-decisiones-adr.md)
> Ampliación (2026-12-19): [PRD de proveedores de IA: principal y respaldo](../00-arquitectura/21-prd-proveedores-ia-principal-respaldo.md) agrega los requisitos RF-E5-21 a RF-E5-34 y los casos CP-E5-13 a CP-E5-28 (roles, conmutación al respaldo, llamada sin llave, modelos locales, catálogo vigente, Google Gemini y OpenRouter).

## 1. Problema

Escribir un documento largo obliga a corregir errores de compilación, mejorar la redacción, resumir capítulos y ordenar referencias. Hoy eso se resuelve copiando y pegando en un chat externo, con dos problemas: el documento sale del computador sin control y cada proveedor se configura por separado. El usuario pidió un módulo de IA que acepte claves de API de Claude, GPT, DeepSeek, Kimi y GLM (Z.AI), que permita fijar la URL y las credenciales, y que también use modelos locales de Ollama o LM Studio, con o sin credenciales.

## 2. Persona objetivo

El autor que quiere ayuda puntual sin perder el control de su documento ni de su gasto, y el usuario con hardware propio que prefiere un modelo local para no enviar nada fuera de su computador.

## 3. Recorrido de uso (feliz)

1. En Ajustes, dentro de IA, pulsa "Agregar proveedor".
2. Elige el tipo, por ejemplo DeepSeek; la URL base viene rellenada y puede editarla; pega su clave (o la deja vacía si el proveedor es local); elige el modelo y fija un límite mensual.
3. Marca si autoriza a ese proveedor a recibir fragmentos del documento.
4. Con "Probar conexión" la aplicación lista los modelos disponibles.
5. En el editor selecciona un párrafo y elige "Mejorar redacción"; ve el aviso de qué se envía y a quién; la respuesta llega en streaming; la compara y la aplica.
6. Ante un error de compilación, usa "Explicar error" y recibe la corrección sugerida.
7. En el panel de uso consulta los tokens y el costo estimado del mes.

## 4. Alcance

### Incluye

- Proveedores preconfigurados: Anthropic (Claude), OpenAI (GPT), DeepSeek, Moonshot (Kimi), Z.AI (GLM), Ollama y LM Studio, más dos genéricos: "Otro compatible con OpenAI" y "Otro compatible con Anthropic".
- Campos por proveedor: nombre, tipo, URL base con valor inicial editable, credencial opcional, modelo predeterminado, lista de modelos, límite mensual en dólares y autorización para recibir fragmentos del documento.
- Acciones sobre el documento: explicar un error de compilación, corregir la redacción de la selección, reescribirla con un tono, resumir un capítulo, traducir y generar una entrada BibTeX.
- Panel de conversación por proyecto, con historial.
- Aplicar una sugerencia como un guardado más, con control de revisión.
- Respuesta en streaming por SSE.
- Aviso antes de cada envío con el tamaño y el proveedor; los proveedores locales van marcados.
- Registro de uso y límite de gasto por proveedor; al alcanzarlo, la acción se bloquea con un aviso.
- Validación de las direcciones según la política de seguridad.
- Manejo explícito de errores: sin conexión, límite de peticiones, contexto excedido y respuesta vacía.

### No incluye (en esta etapa)

- Agentes que editan el documento sin confirmación.
- Indexación de todo el proyecto para responder preguntas sobre él, generación de figuras y dictado por voz, que quedan en el backlog.

| ID | Requisito | Prioridad |
|---|---|---|
| RF-E5-01 | Agregar un proveedor de nube con URL editable y clave, y probar la conexión listando modelos | Must |
| RF-E5-02 | Agregar un proveedor local sin clave (Ollama, LM Studio) | Must |
| RF-E5-03 | Los cinco proveedores solicitados vienen preconfigurados | Must |
| RF-E5-04 | Las credenciales se guardan cifradas y nunca llegan al navegador | Must |
| RF-E5-05 | Autorización explícita por proveedor para enviar fragmentos del documento | Must |
| RF-E5-06 | Aviso con tamaño y proveedor antes de cada envío | Must |
| RF-E5-07 | Explicar un error de compilación a partir del registro | Must |
| RF-E5-08 | Corregir la redacción de la selección | Must |
| RF-E5-09 | Reescribir con un tono, resumir un capítulo, traducir y generar BibTeX | Should |
| RF-E5-10 | Respuesta en streaming | Must |
| RF-E5-11 | Aplicar una sugerencia pasa por `SafeStore` con control de revisión | Must |
| RF-E5-12 | Historial de conversaciones por proyecto | Should |
| RF-E5-13 | Contador de uso y límite mensual que bloquea al alcanzarse | Must |
| RF-E5-14 | Manejo explícito de errores de red y del proveedor | Must |
| RF-E5-15 | Las direcciones se validan según la política de seguridad | Must |
| RF-E5-16 | Los modelos del computador anfitrión se alcanzan desde Docker y ello está documentado | Must |
| RF-E5-17 | Sin proveedor configurado, el módulo explica cómo configurarlo | Should |
| RF-E5-18 | Eliminar un proveedor borra su credencial | Must |
| RF-E5-19 | Nada se envía sin una acción del usuario; no hay llamadas en segundo plano | Must |
| RF-E5-20 | La respuesta se escribe en el idioma del documento | Should |

### Valores iniciales de las direcciones

Son valores iniciales editables. Se contrastan con la documentación de cada proveedor al inicio de la etapa, y si alguno difiere se corrige esta tabla antes de implementar.

| Proveedor | Tipo en la aplicación | URL base inicial |
|---|---|---|
| Anthropic (Claude) | `anthropic` | `https://api.anthropic.com` |
| OpenAI (GPT) | `openai` | `https://api.openai.com/v1` |
| DeepSeek | `openai_compatible` | `https://api.deepseek.com/v1` |
| Moonshot (Kimi) | `openai_compatible` | `https://api.moonshot.ai/v1` |
| Z.AI (GLM) | `openai_compatible` | `https://api.z.ai/api/paas/v4` (alternativa: `https://open.bigmodel.cn/api/paas/v4`) |
| Ollama | `openai_compatible`, local | `http://host.docker.internal:11434/v1` |
| LM Studio | `openai_compatible`, local | `http://host.docker.internal:1234/v1` |

### Dependencias

Etapa 1.

### Riesgos

R-07 (secretos), R-11 (cambios en la API de un proveedor) y R-12 (envío accidental a un modelo de nube).

## 5. Diagrama — ajustes y asistente

```
 Ajustes › IA                                  Editor › Asistente
 ┌───────────────────────────────┐             ┌────────────────────────────────┐
 │ proveedores en tarjetas       │             │ acciones sobre la selección    │
 │  nombre · tipo · URL base     │             │ conversación con historial     │
 │  credencial · modelo          │             │ aviso: "N caracteres a X"      │
 │  límite mensual · autorización│             │ respuesta en streaming         │
 │  probar conexión              │             │ "Aplicar" ──► guardado         │
 └───────────────┬───────────────┘             └───────────────┬────────────────┘
                 │ credencial cifrada (db)                     │
                 ▼                                             ▼
           web (servidor) ──► AI SDK ──► Anthropic · OpenAI · compatible con OpenAI
                                   (Ollama · LM Studio · DeepSeek · Moonshot · Z.AI)
                                   ◄─── streaming ───► navegador (SSE)
```

## 6. Casos de prueba

| # | Caso | Esperado | Evidencia |
|---|---|---|---|
| CP-E5-01 | Agregar cada proveedor de nube con una clave de prueba y pulsar "Probar conexión" | Se listan los modelos de los cinco proveedores | Capturas |
| CP-E5-02 | Agregar Ollama y LM Studio sin clave, con modelos en el computador anfitrión | La conexión funciona desde Docker | Captura |
| CP-E5-03 | Revisar el tráfico del navegador y las respuestas de la API | La clave nunca aparece | Revisión de tráfico |
| CP-E5-04 | Intentar "Mejorar redacción" con un proveedor sin autorización para documentos | Se pide autorizar antes de enviar | Captura |
| CP-E5-05 | Ejecutar una acción y leer el aviso previo | Indica el tamaño y el proveedor | Captura |
| CP-E5-06 | Compilar con error y usar "Explicar error" | Recibe una explicación y una corrección sugerida | Captura |
| CP-E5-07 | Aplicar una sugerencia sobre un archivo que cambió entre medias | Se abre el diálogo de conflicto; nada se sobrescribe | Captura |
| CP-E5-08 | Fijar un límite muy bajo y superar el uso | La acción se bloquea con el aviso de límite | Captura y contador |
| CP-E5-09 | Simular error 429 y una red desconectada | Mensaje claro en cada caso; sin texto parcial aplicado | Capturas |
| CP-E5-10 | Configurar una URL hacia `db:5432` o hacia la dirección de metadatos | Se rechaza la configuración | Captura |
| CP-E5-11 | Eliminar un proveedor | Su credencial desaparece de la base | Consulta a `proveedores_ia` |
| CP-E5-12 | Dejar la aplicación abierta diez minutos sin acciones | Ninguna petición sale a un proveedor | Registro de tráfico vacío |

## 7. Criterios de aceptación

- [ ] CP-E5-01 a CP-E5-12 ejecutados con evidencia.
- [ ] Los cinco proveedores pedidos y los dos locales funcionan desde la pantalla de ajustes, con URL y credenciales configurables.
- [ ] Ningún fragmento del documento se envía sin autorización y sin aviso.
- [ ] La documentación del módulo y la actualización están publicadas en este vault.
- [ ] Este PRD pasa a ✅ aprobado.
