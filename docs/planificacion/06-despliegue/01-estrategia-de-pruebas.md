# 🧪 LaTeX Local — Estrategia de pruebas

> Estado: 🔍 en revisión
> Proyecto: [LATEX-LOCAL-DATACEF](../README.md) · Documentos relacionados: [Planificación de etapas](../00-arquitectura/07-planificacion-de-etapas.md) · [Riesgos](../00-arquitectura/08-riesgos-y-plan-de-mitigacion.md) · [Despliegue con Docker](../06-despliegue/02-despliegue-con-docker.md)

## Objetivo

Definir cómo se verifica cada etapa, con qué herramientas, sobre qué datos y con qué evidencia, para que la definición de terminado se cumpla de la misma forma en todas.

## Alcance

Dentro: los niveles de prueba, la matriz por etapa, los datos de prueba, la integración continua y los presupuestos de rendimiento. Fuera: los casos de prueba concretos, que pertenecen a cada PRD.

## Contenido

### Principios

1. **Solo datos sintéticos y carpetas temporales.** Es la regla del repositorio: no se prueban funciones con documentos del usuario ni con sus registros.
2. **Todo dentro de los contenedores.** Las pruebas corren en el mismo entorno que usará el usuario, y por eso el resultado de la Etapa 0 vale para todas las demás.
3. **Ninguna etapa se cierra sin evidencia.** Cada caso de prueba (CP) de su PRD se ejecuta y se documenta; lo que no se ejecutó se declara como pendiente, no como aprobado.
4. **La pirámide habitual.** Muchas pruebas unitarias rápidas, pruebas de integración sobre bases y archivos reales dentro de Docker, y un conjunto acotado de recorridos de extremo a extremo.
5. **Nunca se toca `.latex-local/` a mano.** Las pruebas de restauración y de historial pasan por `SafeStore`, igual que la aplicación.

### Niveles de prueba

| Nivel | Herramienta | Qué cubre | Dónde corre |
|---|---|---|---|
| Unitarias de TypeScript | Vitest 5.1.2, Testing Library, jsdom | `packages/latex-logic` (casos migrados de `tests/*.cjs`), lógica del tablero (los 68 casos de DATA-TRACK), reglas de Git, resolución de conflictos de sincronización, cifrado y validación de direcciones | Integración continua, en cada cambio |
| Unitarias del motor | pytest 9.2.0 | La suite actual del motor y las funciones nuevas (Git, plantillas, token de servicio) | Integración continua, con TeX Live disponible |
| Integración web y base | postgres.js sobre PostgreSQL 17 real | Migraciones, repositorio del tablero, funciones `tareas_*`, disparadores e integridad | Compose de pruebas |
| Integración con el motor | Cliente del motor contra `latex-engine` real | `SafeStore` sobre carpetas montadas, compilación real, rechazo sin token (401), cola de compilación | Compose de pruebas |
| Integración de sincronización | Un segundo PostgreSQL 17 que hace de nube y dos instancias de la aplicación | Cola de salida, lectura reanudable, conflictos, borrados y retardo medido | Compose de pruebas |
| Integración de Git | Repositorio temporal y un Gitea de prueba | Commits, ramas, volver atrás con instantáneas, pull requests contra Gitea | Compose de pruebas; GitHub con respuestas grabadas y una prueba manual real |
| Extremo a extremo | Playwright 1.66.1 | Los recorridos completos de los PRD: registro, edición, compilación, tablero, ajustes, equipo | Compose completo, en CI o en las máquinas del equipo |

### Matriz por etapa

Cada caso de prueba lleva en su nombre su identificador (por ejemplo `CP-E4-05`), de modo que un script puede listar los casos que todavía no tienen prueba asociada.

| Etapa | Unitarias | Integración | Extremo a extremo | Verificación manual por sistema |
|---|---|---|---|---|
| 0 Docker | Suite actual del motor | Construcción de imagen y compilación real | Instalación completa desde cero | Windows, macOS y Linux: levantar, editar, compilar |
| 1 Plataforma web | Lógica migrada, autenticación, cifrado | Migraciones, sesiones, cliente del motor | Registro, acceso, editor, historial, referencias | Editor externo sobre carpeta montada (Windows y macOS) |
| 2 Git | `.gitignore`, política de commit | Repositorio temporal, instantáneas | Commit, volver atrás, ramas, clonar | Conexión real con GitHub |
| 3 Plantillas | Detección de archivo principal y de motor | ZIP seguros y maliciosos, vista previa | Importar, usar, descargar | Un ZIP real de Overleaf |
| 4 Tablero | 68 casos adaptados y repositorio | Funciones `tareas_*`, disparadores, adjuntos | Crear, mover, archivar, restaurar | Ninguna |
| 5 Asistente IA | Prompts, avisos, límite de gasto, validación de direcciones | Proveedor local de prueba con respuestas grabadas | Configurar, probar, aplicar una sugerencia | Los cinco proveedores reales con claves de prueba |
| 6 Sincronización | Regla de conflictos, corrección de reloj | Dos instancias y una base que hace de nube, con retardo medido | Mover tarjetas entre dos navegadores | Neon real y Supabase real |
| 7 Equipo | Nombres de rama, permisos | Gitea de prueba, merge con instantáneas | Rama, pull request, aprobación, merge | GitHub real y Gitea real |

### Datos de prueba

- `examples/` contiene documentos sintéticos escritos para el proyecto: un artículo mínimo con bibliografía, un informe con figuras, una presentación con Beamer y un proyecto con varios archivos.
- Se agregan fixtures construidos para las pruebas: un ZIP de plantilla con varios archivos candidatos, un ZIP con una ruta `../` y otro con un enlace simbólico, y una figura que supera el límite de tamaño.
- Las pruebas crean sus proyectos en carpetas temporales que se eliminan al terminar, como hace hoy la suite del motor.
- Nunca se agregan al repositorio documentos personales, rutas de usuario ni claves.

### Integración continua

En cada push y en cada pull request, sobre GitHub Actions, con los mismos trabajos que DATA-TRACK ya usa y tres nuevos:

| Trabajo | Qué hace |
|---|---|
| `motor` | pytest dentro de una imagen con TeX Live, con la imagen en caché para no reinstalarla |
| `web` | lint, typecheck, Vitest y build |
| `integracion` | Compose de pruebas: base, motor y una base que hace de nube |
| `e2e` | Compose completo más Playwright, guardando trazas y capturas como artefactos |
| `seguridad` | Escaneo de secretos, auditoría de dependencias y revisión de que no haya rutas de usuario |
| `imagenes` | Construcción de las imágenes; publicación solo en etiquetas de versión |

Linux corre en los servidores de integración continua. Windows y macOS se verifican en máquinas del equipo con Docker Desktop, porque la instalación y las carpetas montadas se comportan de forma distinta en cada sistema.

### Presupuestos de rendimiento

Son metas iniciales; se calibran con las mediciones de la Etapa 0.

| Operación | Meta |
|---|---|
| Guardado de un archivo (percentil 95) | Menos de 300 ms |
| Abrir el editor con un proyecto mediano | Menos de 2 s |
| Cargar un tablero con 500 tarjetas | Menos de 500 ms |
| Primera compilación del documento de demostración | Menos de 15 s, incluido el arranque de `latexmk` |
| Compilaciones siguientes del mismo documento | Menos de 5 s |
| Sincronización del tablero entre dos instalaciones | 5 s o menos con sondeo; 2 s o menos con aviso en vivo |
| Construcción de la imagen web | Menos de 5 minutos con caché |

### Evidencia y trazabilidad

- La evidencia de cada caso (captura, salida de terminal, grabación) se adjunta a la actualización de la etapa en este vault, sin datos personales, o se enlaza a la ejecución de integración continua.
- Una prueba fallida bloquea el cierre de la etapa; no se marca como aprobada.
- La suite completa dentro de los contenedores es el caso CP-G07 del PRD general y se repite al cierre de cada etapa.

## Ejemplos

```bash
docker compose run --rm latex-engine ./scripts/test.sh   # suite del motor
docker compose run --rm web npm test                      # unitarias de la interfaz
docker compose -f docker-compose.test.yml up -d           # pila de integración
npx playwright test --project=e2e                         # recorridos completos
```

## Checklist de verificación

- [x] Cada etapa tiene los cuatro niveles de verificación asignados.
- [x] Los datos de prueba son sintéticos y las carpetas, temporales.
- [x] La integración continua cubre motor, interfaz, integración, extremo a extremo, seguridad e imágenes.
- [x] Existen presupuestos de rendimiento medibles.
- [ ] El usuario aprueba la estrategia (pasa a ✅ aprobado).
