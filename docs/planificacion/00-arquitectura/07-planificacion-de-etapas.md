# 📅 LaTeX Local — Planificación de etapas

> Estado: 🔍 en revisión
> Proyecto: [LATEX-LOCAL-DATACEF](../README.md) · Documentos relacionados: [PRD general](../00-arquitectura/10-prd-general.md) · [Decisiones (ADR)](../00-arquitectura/05-decisiones-adr.md) · [Estrategia de pruebas](../06-despliegue/01-estrategia-de-pruebas.md)

## Objetivo

Ordenar la transformación de latex-local 0.1.0 en la aplicación planificada, dividida en etapas que entreguen valor por sí solas e indiquen sus dependencias, sus entregables, la definición de terminado y sus riesgos.

## Alcance

Dentro: las ocho etapas de implementación (de la 0 a la 7) y el backlog de mejoras sugeridas. Fuera: las fechas de calendario y la asignación de personas, que se fijan cuando se aprueba el PRD de cada etapa.

## Contenido

### Criterios de ordenación

El orden no sigue la lista del pedido sino las dependencias reales entre módulos, porque instalar primero y construir después evita rehacer trabajo.

1. **Docker va primero (Etapa 0).** Al ejecutar el código actual dentro de un contenedor Linux desaparece de raíz el problema de Windows (`fcntl`, `fsync` de directorio y `os.killpg`), y todas las etapas siguientes se prueban en el mismo entorno que usará el usuario final.
2. **La plataforma web (Etapa 1) antecede a todo módulo nuevo.** Todos los módulos viven en la misma interfaz y comparten su autenticación, su lista de proyectos y su configuración.
3. **Git (Etapa 2) antecede al trabajo en equipo (Etapa 7).** Las ramas, las revisiones y los merge son operaciones de Git; sin ellas no hay flujo de aprobación.
4. **El tablero local (Etapa 4) antecede a la sincronización (Etapa 6).** No se puede sincronizar lo que todavía no existe, y el motor de sincronización necesita un modelo de datos estable.
5. **Plantillas (Etapa 3) y Asistente de IA (Etapa 5) son independientes.** Solo dependen de la plataforma web, de modo que pueden ejecutarse en paralelo o cambiarse de orden sin afectar al resto.

### Etapas

| Etapa | Nombre | Objetivo en una frase | Depende de | PRD |
|---|---|---|---|---|
| 0 | Instalación con Docker | Levantar la aplicación actual con un comando, en cualquier sistema operativo | — | [PRD Etapa 0](../00-arquitectura/11-prd-etapa-0-docker.md) |
| 1 | Plataforma web | Horizon UI con registro y login, y el editor actual reescrito en Next.js sin perder funciones | 0 | [PRD Etapa 1](../00-arquitectura/12-prd-etapa-1-plataforma-web.md) |
| 2 | Control de versiones con Git | Guardar hitos, volver atrás y conectar con GitHub | 1 | [PRD Etapa 2](../00-arquitectura/13-prd-etapa-2-git.md) |
| 3 | Plantillas | Importar ZIP de Overleaf, reutilizarlos y descargarlos desde una biblioteca | 1 | [PRD Etapa 3](../00-arquitectura/14-prd-etapa-3-plantillas.md) |
| 4 | Tablero de tareas | Tablero tipo Trello para notas y pendientes, con un solo usuario | 1 | [PRD Etapa 4](../00-arquitectura/15-prd-etapa-4-tablero.md) |
| 5 | Asistente de IA | Modelos locales o de nube configurables desde ajustes, con acciones sobre el documento | 1 | [PRD Etapa 5](../00-arquitectura/16-prd-etapa-5-asistente-ia.md) |
| 6 | Sincronización con la nube | Compartir tablero y avance en Neon o Supabase, casi en tiempo real | 4 | [PRD Etapa 6](../00-arquitectura/17-prd-etapa-6-sincronizacion-nube.md) |
| 7 | Trabajo en equipo | Clonar, crear ramas, abrir pull requests, aprobar y hacer merge | 2 y 6 | [PRD Etapa 7](../00-arquitectura/18-prd-etapa-7-trabajo-en-equipo.md) |

```
 E0 Docker ──► E1 Plataforma web ──┬─► E2 Git ─────────────────────┐
                                   ├─► E3 Plantillas               │
                                   ├─► E4 Tablero ──► E6 Sync ─────┴─► E7 Equipo
                                   └─► E5 Asistente IA
```

### Entregable y tamaño de cada etapa

El tamaño es relativo (S, M, L, XL) y refleja el volumen de código y de pruebas, no una fecha. Se calibra al aprobar cada PRD.

| Etapa | Entregable comprobable | Tamaño | Principal fuente de esfuerzo o de riesgo |
|---|---|---|---|
| 0 | `docker compose up -d` deja el editor 0.1.0 usable con compilación real | M | Imagen de TeX Live de 2,8 GB comprimidos; carpetas montadas desde Windows y macOS no emiten eventos de cambio |
| 1 | App Next.js con login, registro, editor, PDF, historial y referencias | XL | Es la etapa más grande: se reescribe toda la interfaz y se migran CodeMirror 5 a 6 y pdf.js a su versión 6 |
| 2 | Commits, ramas, restauración y GitHub desde ajustes | L | Archivos binarios y auxiliares; conflictos al combinar ramas |
| 3 | Biblioteca de plantillas con importación, uso y descarga | M | Detección del archivo principal y del motor dentro de un ZIP ajeno |
| 4 | Tablero funcionando en local, por proyecto | M | Portar el módulo de DATA-TRACK de "empresa con roles" a "proyecto con un usuario" |
| 5 | Asistente con proveedores configurables y acciones sobre el documento | L | Errores de red y de límites de los proveedores; privacidad del documento |
| 6 | Dos instalaciones convergen al mismo tablero en segundos | L | Es la de mayor riesgo técnico: conflictos, desconexiones y diferencias entre Neon y Supabase |
| 7 | Flujo completo rama → pull request → aprobación → merge | L | Diferencias entre la API de GitHub y la de Gitea |

### Definición de terminado (común a todas las etapas)

Una etapa termina solo cuando se cumplen estas seis condiciones, y ninguna se da por cumplida sin evidencia:

1. Todos los casos de prueba (CP) de su PRD están ejecutados, con la evidencia indicada en cada uno.
2. La suite completa pasa en el servidor de integración continua, dentro de los contenedores.
3. El documento del módulo, la actualización y los aprendizajes están publicados en este vault.
4. El repositorio no contiene secretos, rutas de usuario ni documentos personales; las pruebas usan documentos sintéticos.
5. El `README.md` y el `CHANGELOG.md` del repositorio reflejan el cambio.
6. El PRD de la etapa pasa a ✅ aprobado.

### Hitos

| Hito | Se alcanza cuando | Etapas |
|---|---|---|
| M0 | Cualquier persona levanta el editor con Docker en Windows, macOS o Linux | 0 |
| M1 | El editor nuevo cubre todo lo que hacía el 0.1.0, con login y registro | 1 |
| M2 | El usuario individual tiene Git, plantillas, tablero e IA | 2, 3, 4, 5 |
| M3 | Un equipo comparte tablero y avance en la nube | 6 |
| M4 | Un equipo trabaja con ramas, revisión y merge sin salir del editor | 7 |

### Riesgos principales

| Riesgo | Etapa | Efecto si ocurre | Mitigación |
|---|---|---|---|
| La imagen de TeX Live es grande | 0 | La primera instalación tarda varios minutos | Documentar el tamaño; evaluar una imagen reducida con los paquetes más usados |
| Sin eventos de cambio en carpetas montadas | 0, 1 | El editor no nota ediciones externas hechas en el escritorio | Vigilancia por sondeo y relectura al enfocar la ventana y antes de compilar |
| Regresiones al migrar editor y visor | 1 | Se pierden funciones que el 0.1.0 ya tenía | Pruebas extremo a extremo de paridad antes de dar la etapa por buena |
| Conflictos de sincronización | 6 | Tarjetas con contenido inesperado | Última escritura gana por tarjeta, marcadores de borrado y ventana para revisar conflictos |
| Fuga de credenciales o de documentos | 1, 2, 5, 6 | Exposición de claves o de trabajo privado | Cifrado en reposo, claves solo en el servidor, consentimiento explícito para IA y nube |
| "Siempre latest" rompe la construcción | todas | Una actualización automática deja de compilar | Versiones fijadas, actualización por automatización con pruebas obligatorias |
| Alcance total muy grande | todas | Nada termina | Etapas con valor propio y definición de terminado estricta |

### Cómo se avanza

Cada etapa sigue el mismo ciclo: se aprueba su PRD, se implementa por olas pequeñas, se verifican los CP con evidencia, se publica la actualización en el vault y solo entonces se abre la siguiente. Las etapas 3, 4 y 5 pueden correr en paralelo después de la Etapa 1.

## Ejemplos

- Si el usuario quisiera el asistente de IA antes que el tablero, basta con adelantar la Etapa 5: no modifica ninguna otra, porque solo depende de la plataforma web.
- Si el equipo usa GitHub y no quiere un servidor propio, la Etapa 7 se implementa solo con el proveedor de GitHub y el contenedor `gitea` no se levanta.

## Checklist de verificación

- [x] Cada etapa tiene objetivo, dependencia y PRD asociado.
- [x] El orden se justifica por dependencias y no por el orden del pedido.
- [x] La definición de terminado es verificable y común a todas las etapas.
- [x] Los riesgos tienen mitigación asignada.
- [ ] El usuario aprueba el orden de las etapas (pasa a ✅ aprobado).
