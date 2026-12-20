# PRD — Etapa 7: Trabajo en equipo

> Estado: 📝 borrador
> **Fecha:** 2026-12-19 · Relacionados: [PRD general](../00-arquitectura/10-prd-general.md) · [PRD Etapa 2](../00-arquitectura/13-prd-etapa-2-git.md) · [PRD Etapa 6](../00-arquitectura/17-prd-etapa-6-sincronizacion-nube.md) · [Flujos principales](../00-arquitectura/04-flujos-principales.md)

## 1. Problema

Un equipo no puede dividirse los capítulos ni revisar el trabajo de los demás: cada integrante tiene su copia y el líder recibe archivos sueltos. El usuario pidió que cada integrante instale el proyecto, copie el `main`, cree su propia rama, haga sus modificaciones a la espera de que el principal las apruebe y solo entonces se haga el merge. También pidió coordinar a los equipos, para lo que usó el nombre "datacefsync", que no corresponde a ninguna herramienta localizada (pregunta abierta 1 del PRD general).

## 2. Persona objetivo

El líder de equipo, que mantiene `main`, revisa y aprueba; y el integrante, que trabaja en su rama y espera la aprobación.

## 3. Recorrido de uso (feliz)

1. El líder sube el proyecto a GitHub o al Gitea del equipo y conecta la nube.
2. Agrega a los integrantes en Ajustes, dentro de Equipo.
3. Cada integrante instala la aplicación, configura la nube y clona el proyecto desde "Proyectos del equipo".
4. El integrante crea su rama desde `main` desde el panel Git, con un nombre guiado.
5. Trabaja, compila, hace commits y sube su rama.
6. Abre un pull request desde la aplicación, con título y descripción.
7. Al líder le aparece en el panel Revisión: ve los cambios por archivo, comenta, pide cambios o aprueba.
8. Aprueba y hace el merge; `main` queda actualizado en el repositorio remoto.
9. Los integrantes reciben el `main` actualizado, con instantáneas antes y después.
10. En el panel Equipo todos ven quién trabaja en qué rama, los anuncios del líder, las tarjetas asignadas y el avance.

## 4. Alcance

### Incluye

- Dos modos de trabajo. En el modo distribuido, cada integrante tiene su instalación y comparten la nube; es el que describió el usuario. En el modo de instalación compartida, el equipo entra a una sola aplicación desplegada con Coolify, y no necesita nube.
- Clonado de un proyecto del equipo desde la lista de proyectos compartidos.
- Miembros del proyecto con dos roles: `lider` y `miembro`.
- Ramas desde `main` con nombre guiado; la aplicación impide que un miembro publique en `main`.
- Pull requests desde la aplicación, en GitHub y en Gitea: crear, listar, ver cambios y comentar.
- Panel Revisión del líder: aprobar, pedir cambios y hacer el merge.
- Aviso de `main` actualizado y actualización asistida de la copia local.
- Resolución básica de conflictos al actualizar: aviso, instantánea y apertura del editor con los marcadores de conflicto.
- Asignación de tarjetas, habilitada solo en modo equipo.
- Panel Equipo: presencia (rama actual y última actividad), anuncios con acuse y avance del proyecto.
- Instalación compartida: cuentas con código de invitación y roles de proyecto.
- Guía para activar la protección de la rama `main` en GitHub y en Gitea.

### No incluye (en esta etapa)

- Edición simultánea del mismo archivo y comentarios anotados sobre el PDF, que quedan en el backlog.
- Reglas de aprobación avanzadas (varias aprobaciones obligatorias), que se configuran en GitHub o Gitea y no en la aplicación.
- Roles más finos que líder y miembro.

| ID | Requisito | Prioridad |
|---|---|---|
| RF-E7-01 | Clonar un proyecto del equipo desde la lista de proyectos compartidos | Must |
| RF-E7-02 | Invitar y dar de baja integrantes | Must |
| RF-E7-03 | Roles de proyecto: `lider` y `miembro` | Must |
| RF-E7-04 | Crear una rama desde `main` con nombre guiado | Must |
| RF-E7-05 | Un miembro no puede publicar en `main` desde la aplicación | Must |
| RF-E7-06 | Crear un pull request desde la aplicación, en GitHub y en Gitea | Must |
| RF-E7-07 | El líder ve los pull requests pendientes con sus cambios por archivo | Must |
| RF-E7-08 | Aprobar, pedir cambios y hacer el merge desde la aplicación | Must |
| RF-E7-09 | Los integrantes reciben el `main` actualizado, con instantáneas | Must |
| RF-E7-10 | Ante un conflicto al actualizar: aviso, instantánea y marcadores en el editor | Must |
| RF-E7-11 | Asignación de tarjetas en modo equipo | Should |
| RF-E7-12 | Panel Equipo: presencia, rama actual y anuncios con acuse | Should |
| RF-E7-13 | Instalación compartida sin nube: cuentas con invitación y roles de proyecto | Should |
| RF-E7-14 | Guía de protección de la rama `main` | Must |
| RF-E7-15 | Las operaciones que cambian archivos pasan por el motor con instantáneas | Must |
| RF-E7-16 | Las credenciales de GitHub y Gitea van cifradas | Must |
| RF-E7-17 | La misma interfaz funciona con GitHub y con Gitea | Must |
| RF-E7-18 | Desactivar a un integrante le quita el acceso a la nube y a la lista | Must |
| RF-E7-19 | "Proyectos del equipo" muestra solo los proyectos compartidos con quien mira | Must |
| RF-E7-20 | Bitácora de las operaciones de revisión y merge | Should |

### Dependencias

Etapa 2 (Git) y Etapa 6 (nube). Es la última etapa del plan.

### Riesgos

R-16 (diferencias entre las API de GitHub y Gitea) y R-18 (el término "datacefsync").

## 5. Diagrama — de la rama al merge

```
 líder                                integrante
 ────                                 ──────────
 sube el proyecto (GitHub o Gitea)
 agrega integrantes
    │
    ├────────────────────────────────► clona "Proyectos del equipo"
                                      crea rama feature/<nombre>-<tema> desde main
                                      trabaja · compila · commit · push de su rama
                                      abre pull request ─────────────────────┐
    ◄────────────────────────────────────────────────────────────────────────┘
 panel Revisión: cambios por archivo · comentarios
    aprobar · pedir cambios · merge ──► main actualizado en el remoto
    │
    └────────────────────────────────► aviso; actualización con instantáneas

 panel Equipo (ambos): presencia y rama · anuncios · tarjetas asignadas · avance
```

## 6. Casos de prueba

| # | Caso | Esperado | Evidencia |
|---|---|---|---|
| CP-E7-01 | Un integrante clona un proyecto del equipo | Aparece en su lista, compila y tiene el historial de `main` | Captura y `git log` |
| CP-E7-02 | Un integrante intenta publicar en `main` desde la aplicación | Se rechaza con explicación | Captura |
| CP-E7-03 | Crear una rama desde `main` y trabajar en ella | La rama existe en local y en el remoto | `git branch` |
| CP-E7-04 | Abrir un pull request desde la aplicación | Aparece en GitHub y en Gitea con título y descripción | Captura del remoto |
| CP-E7-05 | El líder pide cambios | El integrante ve la petición en su panel | Capturas |
| CP-E7-06 | El líder aprueba y hace el merge | `main` contiene los cambios en el remoto | `git log` del remoto |
| CP-E7-07 | Un integrante actualiza su copia después del merge | Recibe `main` con instantáneas antes y después | Historial fino |
| CP-E7-08 | Actualizar con un conflicto en un capítulo | Aviso, instantánea y marcadores de conflicto en el editor | Captura |
| CP-E7-09 | Repetir los casos 04 a 06 en Gitea | Mismo resultado que en GitHub | Capturas |
| CP-E7-10 | Asignar una tarjeta a un integrante en modo equipo | La asignación viaja por la sincronización y aparece en su tablero | Capturas |
| CP-E7-11 | Publicar un anuncio y verificar el acuse de cada integrante | El líder ve quién lo leyó | Captura |
| CP-E7-12 | Desactivar a un integrante | Su token deja de servir y desaparece de la lista | Capturas |
| CP-E7-13 | Instalación compartida: dos cuentas con invitación y roles de proyecto | El flujo completo funciona sin nube | Grabación |

## 7. Criterios de aceptación

- [ ] CP-E7-01 a CP-E7-13 ejecutados con evidencia, con GitHub y con Gitea.
- [ ] El flujo descrito por el usuario (copiar `main`, crear la rama, modificar, esperar aprobación, merge) funciona sin salir de la aplicación.
- [ ] Ningún integrante modifica `main` sin aprobación.
- [ ] El usuario resolvió qué es "datacefsync" o confirmó que el panel de coordinación lo cubre.
- [ ] La documentación del módulo, la guía de protección de rama y la actualización están publicadas en este vault.
- [ ] Este PRD pasa a ✅ aprobado.
