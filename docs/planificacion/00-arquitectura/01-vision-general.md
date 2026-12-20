# 🧾 LaTeX Local — Visión General

> Estado: 🔍 en revisión
> Proyecto: [LATEX-LOCAL-DATACEF](../README.md) · Documentos relacionados: [Arquitectura de software](../00-arquitectura/02-arquitectura-de-software.md) · [PRD general](../00-arquitectura/10-prd-general.md) · [Planificación de etapas](../00-arquitectura/07-planificacion-de-etapas.md)

## Objetivo

Describir qué es LaTeX Local, el problema que resuelve, sus actores y el sistema completo a vista de pájaro, de modo que los PRD y los documentos de arquitectura de este proyecto compartan un mismo marco de referencia.

## Alcance

Cubre la visión de conjunto del editor LaTeX autoalojado que nace del fork `cenarius1985/latex-local` (original de `efloresaraya/latex-local`, licencia MIT): instalación con Docker, editor y PDF, control de versiones con Git, plantillas, tablero de tareas, asistente de IA, sincronización con Neon o Supabase y trabajo en equipo. No entra en detalles de implementación, porque esos viven en los documentos de arquitectura y en los PRD por etapa.

Estado real al escribir este documento (2026-12-19): el fork está clonado en una carpeta local del anfitrión, sin modificar, en su versión 0.1.0. Todo lo que se describe a continuación es planificación; nada de lo nuevo está implementado todavía.

## Contenido

### El problema

latex-local 0.1.0 demuestra que la idea central funciona: editar LaTeX en el navegador con los documentos en su carpeta original, compilar con `latexmk`, guardar con respaldo verificado y volver a una versión anterior. Sin embargo, quedó corto en cinco frentes, y en cada uno obliga a trabajar fuera del editor o con herramientas separadas.

| Frente | Situación en 0.1.0 | Consecuencia |
|---|---|---|
| Instalación | Manual: Python, entorno virtual, TeX Live y `./start.sh`; solo macOS y Linux | No corre en Windows (el almacenamiento usa `fcntl`) y la instalación toma tiempo |
| Historial | Carpeta `.latex-local/` por proyecto, con una versión por guardado | No existen hitos, ramas ni una "versión entregada" a la que volver |
| Colaboración | Una sola persona, sin cuentas | Un equipo no puede dividirse capítulos ni revisar los cambios de los demás |
| Organización | Sin tareas, plantillas ni asistente | Las notas y los pendientes viven en otra herramienta y cada documento parte de cero |
| Movilidad de los datos | Todo local | El avance del tablero no se ve desde otro computador ni por el resto del equipo |

### Qué es el sistema

LaTeX Local pasa a ser una aplicación autoalojada que se instala con un solo comando, se abre en el navegador y funciona sin conexión a internet. A la editor y al visor PDF se suman cinco capacidades que se integran entre sí: control de versiones con Git (repositorio local, GitHub o un servidor Gitea propio), biblioteca de plantillas con importación de ZIP de Overleaf, tablero de tareas tipo Trello, asistente de IA con modelos locales o de nube, y sincronización casi en tiempo real con Neon o Supabase para que un equipo vea el mismo avance.

El criterio que ordena todas las decisiones es que nada de lo obligatorio dependa de un servicio externo. Por eso el login, el guardado, la compilación, Git y el tablero funcionan con los contenedores solos, y la nube solo aparece cuando el usuario la configura.

### Actores

- **Autor o autora individual** (persona principal): escribe tesis, artículos o informes largos. Necesita no perder nunca un avance y compilar sin pelear con la instalación.
- **Líder de equipo** (el "principal"): posee el proyecto, mantiene la rama `main`, revisa los cambios de los demás y hace el merge.
- **Integrante de equipo**: instala la aplicación, clona el proyecto, trabaja en su propia rama y espera la aprobación del líder.
- **Modelo de IA** (actor técnico): proveedor local (Ollama, LM Studio o cualquier servidor OpenAI-compatible) o de nube (Anthropic, OpenAI, DeepSeek, Moonshot, Z.AI). Nunca recibe el documento sin consentimiento explícito.
- **Servicio de nube** (actor técnico): Neon o Supabase para el tablero y el estado de avance; GitHub o Gitea para el código. Los documentos LaTeX solo viajan a GitHub o Gitea cuando el usuario conecta esos servicios.

### Panorama a vista de pájaro

```
 Navegador (Horizon UI)                      Servidor local: docker compose
┌───────────────────────────────┐          ┌───────────────────────────────────────────────┐
│ login · editor LaTeX · PDF     │          │ web        Next.js: autenticación, proyectos, │
│ tablero · plantillas · asist.  │◄───────► │            tablero, plantillas, IA, Git       │
│ IA · Git · ajustes             │  HTTP    ├───────────────────────────────────────────────┤
└───────────────────────────────┘          │ worker     sincronización, respaldos, Git      │
         ▲                                  ├───────────────────────────────────────────────┤
         │ PDF ↔ fuente (SyncTEX)           │ db         PostgreSQL: datos de la aplicación  │
         │                                  ├───────────────────────────────────────────────┤
         │                                  │ latex-engine  FastAPI + TeX Live: archivos,  │
         │                                  │               SafeStore, latexmk, SyncTEX    │
         │                                  ├───────────────────────────────────────────────┤
         │                                  │ gitea (opcional, equipos)                     │
         │                                  │ ollama (opcional, IA local)                   │
         │                                  └───────────────────────────────────────────────┘
     Visor PDF                     Carpeta del proyecto (volumen)      Nube opcional
                                    .latex-local/ + .git/              Neon · Supabase · GitHub
```

### Módulos y servicios

| Módulo | Qué aporta | Contenedor | Etapa |
|---|---|---|---|
| Instalación | Un comando levanta todo; misma experiencia en Windows, macOS y Linux | todos | 0 |
| Plataforma web | Horizon UI, registro y login, editor LaTeX, PDF, historial, referencias | `web`, `db`, `latex-engine` | 1 |
| Git | Commits, ramas, vuelta atrás, conexión con GitHub y clonado de proyectos | `web`, `worker`, `gitea` (opcional) | 2 |
| Plantillas | Importar ZIP de Overleaf, biblioteca reutilizable, descargar | `web`, `latex-engine` | 3 |
| Tablero | Listas y tarjetas tipo Trello para notas y pendientes | `web`, `db` | 4 |
| Asistente de IA | Proveedores locales y de nube configurables, acciones sobre el documento | `web`, `ollama` (opcional) | 5 |
| Sincronización | Tablero y avance compartidos en Neon o Supabase, casi en tiempo real | `worker`, `db` | 6 |
| Trabajo en equipo | Ramas, pull requests, aprobación y merge; coordinación del equipo | `web`, `gitea`, `worker` | 7 |

### Qué se conserva del proyecto original

El motor LaTeX en Python (`backend/safety.py`, `compiler.py`, `pdf_sync.py`, `references.py`, `doi_lookup.py`, `bibliography_order.py`, `projects.py`) y sus pruebas se conservan como el servicio `latex-engine`. La razón es que es la parte más delicada del sistema y ya está verificada: respaldo antes de cada escritura, comprobación de revisión para no sobrescribir, reemplazo atómico, compilación del archivo principal y navegación del PDF a la fuente. Los módulos de lógica del navegador (`frontend/vendor/local/*.js`), junto con sus pruebas, se migran a TypeScript sin cambiar su comportamiento. La interfaz vanilla (`index.html` más `app.js`) se reemplaza por la aplicación Next.js con Horizon UI.

## Ejemplos

- **Autor individual:** instala con `docker compose up -d`, abre `http://localhost:8765`, se registra y vincula su carpeta de tesis. A partir de ese momento cada guardado conserva su historial fino y, además, Git guarda hitos con los que puede volver atrás.
- **Equipo de tres personas:** el líder sube el proyecto a GitHub (o al Gitea del equipo) y conecta Neon para el tablero. Cada integrante clona el proyecto desde la aplicación, trabaja en su rama y abre un pull request; el líder lo aprueba y hace el merge sin salir del editor.
- **IA local:** un usuario configura Ollama en `http://host.docker.internal:11434` sin clave, elige su modelo y pide que explique un error del registro de compilación. El documento no sale de su computador.

## Checklist de verificación

- [x] El problema está descrito a partir del estado real del fork (0.1.0, sin modificar).
- [x] Los actores cubren los dos modos de uso: individual y equipo.
- [x] Cada módulo solicitado aparece en la tabla con su contenedor y su etapa.
- [x] Queda explícito qué se conserva del proyecto original y por qué.
- [ ] El usuario revisa y aprueba la visión (pasa a ✅ aprobado).
