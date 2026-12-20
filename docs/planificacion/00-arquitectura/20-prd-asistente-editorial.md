# PRD — Asistente editorial en el editor: problemas de compilación y redacción con IA

> Estado: 🔍 en revisión
> **Fecha:** 2026-12-19 · Relacionados: [PRD Etapa 5 IA](../00-arquitectura/16-prd-etapa-5-asistente-ia.md) · [PRD Etapa 1](../00-arquitectura/12-prd-etapa-1-plataforma-web.md) · [este documento](../00-arquitectura/20-prd-asistente-editorial.md) · [Seguridad](../01-seguridad/01-autenticacion-tokens-y-secretos.md)

## 1. Problema

La vista previa en vivo compila mientras se escribe, pero cuando la compilación falla los diagnósticos quedan enterrados en el log, y corregir un error de LaTeX exige saber leerlo. Además, durante la redacción no hay ayuda: mejorar un párrafo o continuar una idea obliga a copiar el texto a otra ventana. El usuario pidió una barra lateral a la derecha que **liste los errores uno a uno** y los **resuelva con IA** (si está activada, con un botón por problema), y una asistencia de redacción **dentro del mismo editor**.

## 2. Persona objetivo

El autor que escribe en español con LaTeX y quiere que los errores se expliquen y se propongan corregidos sin salir del editor, y que quiere asistencia de redacción (mejorar, ampliar, corregir, traducir, continuar) con su propio modelo, local o de nube.

## 3. Recorrido de uso (feliz)

1. Escribe con la vista previa en vivo; una compilación falla y el botón «Problemas (2)» se enciende.
2. Abre la barra lateral derecha: dos errores con severidad, archivo:línea y mensaje legible.
3. Pulsa «Ir» en el primero: el editor abre el archivo y salta a la línea; el contexto queda resaltado.
4. Pulsa «Resolver con IA»: el modelo configurado recibe el error y el fragmento del documento (±12 líneas), propone un parche; la propuesta se muestra antes/después; «Aplicar» lo escribe en el editor, guarda y recompila.
5. «Resolver todos» recorre la lista en secuencia, marcando cada resultado.
6. En modo redacción: selecciona un párrafo → aparece una barra flotante sobre la selección (Mejorar · Gramática · Ampliar · Resumir · Inglés) → propuesta antes/después → Aplicar. Con el cursor al final de un párrafo, «Continuar» propone la siguiente frase.

## 4. Alcance

### Incluye

- Panel lateral derecho flotante con dos pestañas: **Problemas** y **Redacción**; botón de apertura con contador de errores.
- Lista de problemas desde los diagnósticos de la última compilación (errores y avisos), con «Ir» (salto a archivo:línea) y «Resolver con IA» por elemento y «Resolver todos» en secuencia.
- Contrato del resolvedor: el modelo recibe el mensaje de error, las líneas alrededor y el log cercano; debe responder **solo el fragmento corregido** (o «no pude»); nunca se aplica sin confirmación del usuario (vista antes/después). Consentimiento: exige proveedor autorizado para documentos.
- Asistencia de redacción: barra flotante sobre la selección con cinco acciones y «Continuar» al final de párrafo; propuesta con vista antes/después y Aplicar/Descartar.
- Selector de proveedor y modelo (los de Ajustes › IA); registro de uso en `uso_ia`; los envíos de fragmentos quedan auditados como `envio_autorizado`.
- Nada nuevo en el motor: el error ya sale del SSE de compilación; leer y escribir archivos ya existen (files/PUT con revisión).

### No incluye (esta pasada)

- Aplicación automática sin confirmación (siempre hay vista previa antes/después).
- Autocompletado fantasma continuo tipo Copilot mientras se escribe (queda en el backlog).
- Resolver errores de bibliografía (los atiende el validador DOI del panel Referencias).

| ID | Requisito | Prioridad |
|---|---|---|
| RF-AE-01 | Panel derecho con pestañas Problemas/Redacción, botón con contador de errores | Must |
| RF-AE-02 | Cada problema: severidad, archivo:línea, mensaje; «Ir» salta a la línea | Must |
| RF-AE-03 | «Resolver con IA» por problema y «Resolver todos» secuencial | Must |
| RF-AE-04 | Propuesta antes/después con Aplicar/Descartar; aplicar guarda y recompila | Must |
| RF-AE-05 | Solo proveedores autorizados para documentos; consentimiento por envío | Must |
| RF-AE-06 | Barra flotante sobre la selección con Mejorar/Gramática/Ampliar/Resumir/Inglés | Must |
| RF-AE-07 | «Continuar» propone la siguiente frase desde el final del párrafo | Should |
| RF-AE-08 | Selección de proveedor y modelo; uso registrado en `uso_ia` | Must |
| RF-AE-09 | Sin proveedor autorizado: botones deshabilitados con explicación | Must |
| RF-AE-10 | La edición nunca se bloquea mientras la IA trabaja | Must |

### Dependencias

Etapa 1 (editor y compilación SSE) y Etapa 5 (proveedores IA con claves cifradas y `autorizado_para_documentos`).

## 5. Diagrama — flujo de un problema resuelto

```
 compilación (SSE) ─► diagnostics[] ─► panel Problemas (derecha)
        │                                     │ «Resolver con IA»
        │                                     ▼
        │              POST /api/ia/[proyecto]/acciones {resolver_error}
        │                                     │ fragmento ±12 líneas + error + log
        │                                     ▼
        │                        modelo configurado (Ajustes › IA)
        │                                     │ propuesta (solo fragmento corregido)
        │                                     ▼
        └────────────── vista antes/después ──► Aplicar ─► PUT file ─► autosave ─► recompila
```

## 6. Casos de prueba

| # | Caso | Esperado |
|---|---|---|
| CP-AE-01 | Compilar con `\section{` sin cerrar | Panel lista el error con archivo:línea; botón enciende |
| CP-AE-02 | «Ir» | Abre el archivo y sitúa el cursor en la línea del error |
| CP-AE-03 | «Resolver con IA» sin proveedor | Botón deshabilitado con explicación |
| CP-AE-04 | «Resolver con IA» con Ollama local | Propuesta antes/después; Aplicar corrige y recompila OK |
| CP-AE-05 | «Resolver todos» con 2 errores | Los procesa en secuencia; cada uno aplicable por separado |
| CP-AE-06 | Selección de párrafo → Mejorar | Propuesta; Aplicar reemplaza la selección y conserva el resto |
| CP-AE-07 | «Continuar» al final de párrafo | Propone 1-3 frases coherentes; Aplicar las inserta |
| CP-AE-08 | Proveedor sin autorización para documentos | Botones de IA deshabilitados con el motivo |

## 7. Criterios de aceptación

- [x] CP-AE-01, 02, 04, 06, 07 y 08 ejecutados con evidencia en navegador con Bonsai-27B (2026-12-19; detalle en [actualización del día](../98-actualizaciones/2026-12-19-implementacion-2.0-y-validador-doi.md)). CP-AE-03 verificado por el mismo mecanismo de deshabilitado. CP-AE-05 pendiente con 2 errores independientes (por diseño «Resolver todos» se detiene en la primera propuesta).
- [x] Ningún envío a la IA sin proveedor autorizado; uso registrado en `uso_ia`.
- [x] La edición y la vista previa en vivo no se interrumpen mientras la IA trabaja.
- [x] Documento e índice publicados en el vault.
