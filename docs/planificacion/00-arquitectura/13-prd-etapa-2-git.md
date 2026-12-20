# PRD — Etapa 2: Control de versiones con Git

> Estado: 📝 borrador
> **Fecha:** 2026-12-19 · Relacionados: [PRD general](../00-arquitectura/10-prd-general.md) · [PRD Etapa 1](../00-arquitectura/12-prd-etapa-1-plataforma-web.md) · [PRD Etapa 7](../00-arquitectura/18-prd-etapa-7-trabajo-en-equipo.md) · [Decisiones (ADR)](../00-arquitectura/05-decisiones-adr.md)

## 1. Problema

El historial fino recupera cualquier borrador, pero no conoce hitos con nombre, ramas ni una copia fuera del computador. Si falla el disco se pierde todo el proyecto, y no existe una "versión entregada" a la que volver con seguridad. El usuario pidió conectar Git para guardar los cambios del proyecto, poder volver atrás y guardarlos en GitHub desde una pantalla de ajustes.

## 2. Persona objetivo

El autor individual que quiere hitos con nombre y una copia en GitHub, y el integrante de equipo que necesita clonar un proyecto LaTeX para empezar a trabajar.

## 3. Recorrido de uso (feliz)

1. En el proyecto, activa Git; la aplicación crea el repositorio con un `.gitignore` adecuado a LaTeX.
2. Deja la política de commit automático como prefiera y, cuando corresponde, guarda un hito con un mensaje.
3. En el panel Git consulta el historial, compara un commit con el actual y vuelve a ese punto.
4. Marca una etiqueta con el nombre de la entrega.
5. En Ajustes, dentro de Git, pega su token de GitHub, elige el repositorio remoto y sube el proyecto.
6. Más adelante clona ese proyecto en otro computador desde la aplicación.

## 4. Alcance

### Incluye

- Interfaz `GitProvider` con las implementaciones local, GitHub y Gitea.
- Activación de Git en el proyecto, con `.gitignore` generado.
- Commits manuales con mensaje y commits automáticos según una política de cuatro modos: apagado, por número de cambios, por minutos o al cerrar.
- Historial de commits con diferencias por archivo, y etiquetas.
- Volver atrás en tres formas: restaurar el proyecto a un commit (como un commit nuevo), restaurar un solo archivo y deshacer el último commit conservando los cambios.
- Ramas: crear, cambiar y comparar con `main`.
- Conexión con GitHub mediante token de grano fino, con subida y bajada.
- Conexión con Gitea mediante token, con subida y bajada.
- Clonado de un repositorio por URL HTTPS, con detección del archivo principal.
- Bitácora de operaciones en `git_operaciones`.
- Avisos antes de subir archivos grandes o archivos que parezcan contener secretos.

### No incluye (en esta etapa)

- Pull requests, revisión y fusión, que forman el flujo de equipo de la Etapa 7.
- Conexión por SSH y soporte de submódulos y Git LFS, que quedan en el backlog.

| ID | Requisito | Prioridad |
|---|---|---|
| RF-E2-01 | Activar Git crea el repositorio y un `.gitignore` que excluye `.latex-local/` y los archivos auxiliares | Must |
| RF-E2-02 | Commit manual con mensaje obligatorio | Must |
| RF-E2-03 | Política de commit automático en cuatro modos, ejecutada por el worker | Must |
| RF-E2-04 | Historial de commits con diferencias por archivo | Must |
| RF-E2-05 | Volver a un commit crea un commit nuevo y queda registrado como reversible | Must |
| RF-E2-06 | Restaurar un archivo a una versión anterior a través de `SafeStore` | Must |
| RF-E2-07 | Etiquetas para marcar entregas | Should |
| RF-E2-08 | Crear y cambiar de rama sin perder cambios pendientes | Must |
| RF-E2-09 | Conectar GitHub con token cifrado y sincronizar con push y pull | Must |
| RF-E2-10 | Conectar Gitea con token y sincronizar con push y pull | Should |
| RF-E2-11 | Clonar por URL dentro de la carpeta de proyectos, con detección del archivo principal | Must |
| RF-E2-12 | Ninguna operación de Git cambia archivos del proyecto sin instantánea previa | Must |
| RF-E2-13 | Aviso antes de subir archivos de más de 50 MB y exclusión de archivos de secretos | Must |
| RF-E2-14 | Git local funciona sin conexión | Must |
| RF-E2-15 | Bitácora de operaciones de Git | Should |
| RF-E2-16 | Un proyecto clonado recibe su instantánea de apertura y su historial propio | Must |

### Dependencias

Etapa 1. A su vez, la Etapa 7 depende de esta etapa.

### Riesgos

R-07 (secretos) y R-08 (archivos grandes o auxiliares en el repositorio).

## 5. Diagrama — panel Git y recorrido de las operaciones

```
 panel Git del proyecto
 ├── Estado: cambios pendientes · "Guardar hito"
 ├── Historial: commits y etiquetas ──► diferencias ──► "Volver a este punto"
 ├── Ramas: crear · cambiar · comparar con main
 └── Remoto: conectar en Ajustes › Git · push · pull

 lectura del repositorio y commits (no tocan archivos)
 web · worker ──(simple-git)──► .git de la carpeta del proyecto

 operaciones que cambian archivos (cambiar de rama, volver atrás, traer cambios)
 web ──► latex-engine: instantánea ──► git ──► instantánea ──► historial indexado

 worker ──► política de commit automático
```

La división respeta la regla del proyecto original de que toda escritura pase por `SafeStore`: lo que solo agrega commits se ejecuta directamente, y lo que reescribe archivos lo hace el motor, acompañado de instantáneas.

## 6. Casos de prueba

| # | Caso | Esperado | Evidencia |
|---|---|---|---|
| CP-E2-01 | Activar Git en un proyecto con archivos auxiliares | El repositorio se crea y los auxiliares y `.latex-local/` quedan fuera | `git status` y `.gitignore` |
| CP-E2-02 | Guardar un hito con mensaje | El commit aparece en el historial con sus archivos | `git log` |
| CP-E2-03 | Configurar commit automático por número de cambios y editar | Se crea el commit al llegar al número configurado | `git log` y captura |
| CP-E2-04 | Configurar commit automático apagado | No se crea ningún commit automático | `git log` vacío de commits automáticos |
| CP-E2-05 | Modificar un proyecto, volver a un commit anterior y arrepentirse | El contenido vuelve al commit y la instantánea permite recuperar lo posterior | Contenido de archivos e historial |
| CP-E2-06 | Crear una rama y cambiar de ella con cambios sin guardar | La aplicación avisa o guarda antes de cambiar; nada se pierde | Captura y `git status` |
| CP-E2-07 | Conectar GitHub con un repositorio de prueba y subir | Los commits aparecen en el remoto | Captura del remoto |
| CP-E2-08 | Clonar el repositorio desde otra instalación | El proyecto aparece con su historial y compila | Captura y `git log` |
| CP-E2-09 | Conectar Gitea (perfil `team`) y sincronizar | Igual que con GitHub | Captura |
| CP-E2-10 | Intentar subir una figura de más de 50 MB | Recibe un aviso antes de subir | Captura |
| CP-E2-11 | Verificar que la operación de volver atrás dejó instantáneas antes y después | Ambas instantáneas están en el historial fino | Lista del historial |
| CP-E2-12 | Desconectar la red y repetir los casos 01 a 06 | Todo funciona en local | Captura sin red |

## 7. Criterios de aceptación

- [ ] CP-E2-01 a CP-E2-12 ejecutados con evidencia, con un repositorio de prueba.
- [ ] La pantalla de ajustes de Git permite conectar GitHub y guardar los cambios sin salir de la aplicación.
- [ ] Ninguna escritura del proyecto evade `SafeStore` ni sus instantáneas.
- [ ] La documentación del módulo y la actualización están publicadas en este vault.
- [ ] Este PRD pasa a ✅ aprobado.
