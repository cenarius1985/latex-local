# PRD — LaTeX Local 2.0: de editor local a plataforma autoalojada

> Estado: 📝 borrador — planificación entregada el 2026-12-19; pendiente de la aprobación del usuario antes de implementar cualquier etapa.
> **Fecha:** 2026-12-19 · Relacionados: [Visión general](../00-arquitectura/01-vision-general.md) · [Planificación de etapas](../00-arquitectura/07-planificacion-de-etapas.md) · [Decisiones (ADR)](../00-arquitectura/05-decisiones-adr.md)

## 1. Problema

latex-local 0.1.0 resuelve bien la edición individual, pero hoy no se instala sin conocimientos técnicos, no guarda hitos ni ramas, no permite trabajar en equipo y no integra las herramientas que rodean la escritura de un documento largo: tareas, plantillas y asistente de IA. El usuario pidió convertirlo en una plataforma autoalojada, modular y colaborativa. Su pedido, resumido sin interpretación y trazado al documento que lo especifica, es el siguiente.

| Pedido del usuario (2026-12-19) | Dónde se especifica |
|---|---|
| Pasar a tecnología Docker: solo levantar el Docker y listo | [Etapa 0](../00-arquitectura/11-prd-etapa-0-docker.md) |
| Front con Horizon UI, con login y register: al abrir se registra y listo | [Etapa 1](../00-arquitectura/12-prd-etapa-1-plataforma-web.md) |
| Módulo de IA: API key con Claude, GPT, DeepSeek, Kimi y GLM (Z.AI); modelo local con o sin credenciales (Ollama, LM Studio); configurar URL y credenciales | [Etapa 5](../00-arquitectura/16-prd-etapa-5-asistente-ia.md) |
| Conectar con Git para guardar los cambios del proyecto y poder volver atrás | [Etapa 2](../00-arquitectura/13-prd-etapa-2-git.md) |
| Ajustes para conectarlo con GitHub y guardar los cambios | Etapa 2 |
| Cargar plantillas descargadas de Overleaf (ZIP), usarlas, descargarlas y guardarlas en una página de plantillas para otros proyectos | [Etapa 3](../00-arquitectura/14-prd-etapa-3-plantillas.md) |
| Traer el sistema tipo Trello de DATA-TRACK, copiar y pegar, sin roles (aquí es un solo usuario) | [Etapa 4](../00-arquitectura/15-prd-etapa-4-tablero.md) |
| Clonar otro proyecto LaTeX y empezar a trabajar | Etapa 2 (clonar) y [Etapa 7](../00-arquitectura/18-prd-etapa-7-trabajo-en-equipo.md) |
| Trabajo en equipo: cada uno copia el `main`, crea su rama, modifica y espera que el principal apruebe y haga merge | Etapa 7 |
| Módulo que conecte con Neon y Supabase para intercambiar y actualizar las tarjetas, ver los avances y tenerlas en local casi en tiempo real | [Etapa 6](../00-arquitectura/17-prd-etapa-6-sincronizacion-nube.md) |
| "datacefsync" para coordinar a los equipos de trabajo | Etapas 6 y 7 (ver pregunta abierta 1) |
| Contenedores distintos para modularizar | [Arquitectura de software](../00-arquitectura/02-arquitectura-de-software.md) |
| Usar siempre las últimas versiones | [Stack tecnológico](../00-arquitectura/03-stack-tecnologico.md) y ADR-11 |
| Sugerir otras mejoras | [Backlog de mejoras](../00-arquitectura/19-backlog-mejoras-sugeridas.md) |

## 2. Persona objetivo

- **Autor o autora individual** (Fernando y cualquier persona que escriba documentos largos): quiere instalar sin fricción, no perder avances y tener tareas, plantillas e IA en el mismo lugar que el documento.
- **Líder de equipo** (el "principal"): mantiene la rama `main`, revisa y aprueba los cambios de los integrantes.
- **Integrante de equipo**: instala la aplicación, clona el proyecto, trabaja en su rama y consulta el tablero para saber qué le toca.

## 3. Recorrido de uso (feliz)

1. El usuario ejecuta `docker compose up -d` y abre `http://localhost:8765`.
2. Se registra con correo y clave; como es la primera cuenta, queda como dueño de la instalación.
3. Crea su primer proyecto desde una plantilla o clona un repositorio LaTeX existente.
4. Escribe en el editor, compila y ve el PDF; cada guardado conserva su historial fino y Git guarda los hitos.
5. Abre el tablero del proyecto y anota notas y pendientes en tarjetas.
6. Configura su modelo de IA (local o de nube) en ajustes y lo usa para corregir un error de compilación.
7. Conecta GitHub en ajustes para respaldar el proyecto y volver a un commit anterior.
8. Si trabaja en equipo, conecta Neon o Supabase: el tablero se comparte y todos ven el avance en segundos.
9. Cada integrante crea su rama desde `main`, sube sus cambios y abre un pull request; el líder lo aprueba y hace el merge desde la aplicación.

## 4. Alcance

### Incluye (v1: etapas 0 a 7)

- Instalación con Docker Compose y perfiles opcionales (IA local, equipos).
- Plataforma web con Horizon UI, registro, login, recuperación de sesión y cierre de sesión.
- Editor LaTeX, visor PDF, SyncTeX, historial con comparación, respaldos ZIP, referencias y DOI (paridad con 0.1.0).
- Git local automático, manual y con GitHub; clonado de proyectos.
- Biblioteca de plantillas con importación de ZIP de Overleaf.
- Tablero de tareas por proyecto con un solo usuario local.
- Asistente de IA con proveedores locales y de nube.
- Sincronización del tablero y del avance con Neon o Supabase.
- Flujo de equipo con ramas, pull requests, aprobación y merge.
- CLI y servidor MCP conservados.

### No incluye (v1)

- Edición colaborativa simultánea del mismo archivo (texto compartido): queda en el backlog.
- Exposición directa a Internet: para equipos se despliega detrás de Coolify o de un proxy con TLS.
- Aplicación móvil nativa.
- Descarga automática desde la galería de Overleaf: el usuario descarga el ZIP y lo sube.
- Sincronización de los documentos LaTeX mediante la base de datos de nube: los documentos viajan por Git.
- Roles granulares en el tablero: en local hay un solo usuario y en equipo solo tres roles de proyecto.
- Facturación, planes, telemetría o cuentas de servicio.

### Requisitos transversales

| ID | Requisito | Cómo se verifica |
|---|---|---|
| RT-01 | Todo lo obligatorio funciona sin conexión a internet | E2E con la red de nube bloqueada |
| RT-02 | Misma experiencia en Windows, macOS y Linux | Pruebas de humo en los tres sistemas con Docker Desktop |
| RT-03 | Instalación en un comando y primer proyecto en menos de cinco minutos tras descargar las imágenes | Cronometraje en el runbook de instalación |
| RT-04 | El repositorio no contiene secretos, rutas de usuario ni documentos personales | Prueba de distribución existente y revisión de secretos en CI |
| RT-05 | Ningún documento sale al exterior sin consentimiento explícito | Pruebas unitarias y E2E de los avisos de IA y nube |
| RT-06 | Toda escritura de archivo pasa por `SafeStore` | Revisión de código y pruebas de concurrencia existentes |
| RT-07 | Interfaz en español y términos técnicos en inglés | Revisión en cada entrega |
| RT-08 | Editor y tablero utilizables solo con teclado | Casos E2E con teclado |
| RT-09 | Guardado en menos de 300 ms; tablero sincronizado entre equipos en menos de 5 s en condiciones normales | Pruebas de rendimiento por etapa |
| RT-10 | Última versión estable, fijada y actualizada por automatización | Política de versiones (ADR-11) |
| RT-11 | Todo proyecto conserva historial fino, Git y respaldo ZIP | Pruebas de restauración |
| RT-12 | La IA informa el consumo y respeta un límite de gasto configurado | Pruebas unitarias del contador y del límite |

### Métricas de éxito

- Tiempo entre `docker compose up` y el primer PDF compilado en una instalación limpia.
- Porcentaje de casos de prueba verificados con evidencia por etapa.
- Cero sobrescrituras silenciosas: un conflicto nunca pisa el contenido anterior.
- Retardo mediano y percentil 95 de la sincronización del tablero entre dos instalaciones.

## 5. Diagrama — mapa de módulos y pantallas

```
                         ┌──────────────┐
                         │  Login/      │
                         │  Registro    │
                         └──────┬───────┘
                                │
        ┌───────────────────────┼───────────────────────────────┐
        │                       │                               │
 ┌──────┴───────┐        ┌──────┴──────┐                 ┌──────┴──────┐
 │ Proyectos    │        │ Proyecto    │                 │ Ajustes     │
 │ · nuevo      │        │ · Editor+PDF│                 │ · cuenta    │
 │ · clonar     │──────► │ · Historial │                 │ · Git       │
 │ · plantilla  │        │ · Git       │                 │ · IA        │
 │ · importar   │        │ · Tablero   │                 │ · Nube      │
 └──────┬───────┘        │ · IA        │                 │ · Equipo    │
        │                └──────┬──────┘                 └──────┬──────┘
 ┌──────┴───────┐               │                               │
 │ Plantillas   │               ▼                               ▼
 │ · importar   │        web ──► latex-engine           Neon · Supabase
 │ · usar       │        web ──► db · worker            GitHub · Gitea
 │ · descargar  │        worker ──► Git
 └──────────────┘
```

## 6. Casos de prueba (de producto, extremo a extremo)

| # | Caso | Esperado |
|---|---|---|
| CP-G01 | Instalación limpia en Windows con Docker Desktop: `docker compose up -d` y abrir la aplicación | La aplicación responde y permite registrarse |
| CP-G02 | Registrarse como primer usuario, cerrar sesión y volver a entrar | Queda como dueño; la sesión se recupera sin errores |
| CP-G03 | Crear un proyecto desde plantilla, editar y compilar | El PDF aparece y el historial registra el guardado |
| CP-G04 | Desconectar la red y repetir el recorrido completo de edición y compilación | Todo lo local sigue funcionando |
| CP-G05 | Dos instalaciones conectadas a la nube mueven la misma tarjeta | Ambas muestran el mismo estado en menos de 5 s |
| CP-G06 | Un integrante crea una rama, abre un pull request y el líder lo aprueba | El merge actualiza el `main` de todos |
| CP-G07 | Ejecutar la suite completa dentro de los contenedores | Todo en verde, sin documentos reales |

## 7. Criterios de aceptación

- [ ] El usuario aprueba este PRD general y el orden de las etapas.
- [ ] Cada etapa tiene su PRD con casos de prueba y criterios de aceptación.
- [ ] Las preguntas abiertas están resueltas o asignadas a su etapa antes de empezarla.
- [ ] Los requisitos transversales aparecen verificados en la etapa que los introduce.
- [ ] CP-G01 a CP-G07 ejecutados con evidencia al cierre de la Etapa 7.

### Preguntas abiertas

Solo bloquean a la etapa que mencionan; el resto del plan puede avanzar.

1. **"datacefsync".** No existe con ese nombre ningún repositorio, módulo ni documento en las cuentas `cenarius1985` y `Datacef`, ni en este vault, ni en la configuración del agente. Hace falta que el usuario confirme si es una herramienta existente (y dónde) o si es la funcionalidad de coordinación de equipos, que este plan cubre en las Etapas 6 y 7.
2. **Notas.** Se interpreta que las notas son tarjetas de una lista del tablero. Si el usuario espera un módulo de notas independiente, se agrega un PRD.
3. **Nube prioritaria.** El plan trata Neon y Supabase como iguales. Hace falta confirmar cuál se prueba primero.
4. **Recuperación de clave sin correo.** v1 entrega una clave de recuperación de un solo uso mostrada al registrarse. Si se desea correo, hace falta un servidor SMTP.
5. **Servidor Git de equipo.** El plan incluye Gitea como opción para equipos sin GitHub. Hace falta confirmar si se desea o si basta con GitHub.
