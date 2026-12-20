# PRD — Etapa 0: Instalación con Docker

> Estado: 📝 borrador
> **Fecha:** 2026-12-19 · Relacionados: [PRD general](../00-arquitectura/10-prd-general.md) · [Planificación de etapas](../00-arquitectura/07-planificacion-de-etapas.md) · [Despliegue con Docker](../06-despliegue/02-despliegue-con-docker.md) · [Estrategia de pruebas](../06-despliegue/01-estrategia-de-pruebas.md)

## 1. Problema

Instalar latex-local 0.1.0 exige Python 3, un entorno virtual, TeX Live y ejecutar `./start.sh`, y solo funciona en macOS y Linux. En Windows falla en el arranque por tres llamadas exclusivas de los sistemas Unix (`fcntl` para bloquear el almacenamiento, el vaciado de directorios antes de reemplazar un archivo y `os.killpg` para terminar una compilación) y por la unión de rutas de búsqueda con el separador `:`. Mientras siga así, quien no sepa preparar un entorno de desarrollo no puede usar el editor, y el propio equipo del proyecto no dispone de un entorno común para las etapas siguientes.

## 2. Persona objetivo

El autor individual que quiere probar el editor en su computador sin configurar nada, y el equipo del proyecto, que necesita que todas las etapas se prueben en el mismo entorno que usará el usuario final.

## 3. Recorrido de uso (feliz)

1. El usuario instala Docker Desktop.
2. Clona el fork y copia `.env.example` a `.env`.
3. Ejecuta `docker compose up -d --build`.
4. Abre `http://localhost:8765` y usa el editor actual: crea un proyecto, escribe y compila.
5. Sus proyectos quedan en la carpeta `projects/` (ignorada por Git) o en la carpeta que haya indicado en `.env`.

## 4. Alcance

### Incluye

- Imagen del motor: `texlive/texlive` con Python 3.15.3 y `git`, usuario sin privilegios y comprobación de estado.
- `docker-compose.yml` con el servicio `latex-engine`, que publica `${LATEX_PORT:-8765}` y monta la carpeta de proyectos en `/data/projects`.
- Las rutas que hoy están fijas en el código pasan a variables de entorno.
- `.env.example`, `Makefile` (levantar, detener, registros, pruebas) y `scripts/test.sh` ejecutable dentro del contenedor.
- Integración continua: construcción de la imagen y suite de pytest con TeX disponible.
- `README.md` con la instalación por Docker como vía principal.
- Guion de migración para proyectos creados con 0.1.0.
- Medición de tamaño de imagen, tiempo de construcción y tiempo de la primera compilación.

### No incluye (en esta etapa)

- La interfaz nueva, los usuarios y la base de datos, que llegan con la Etapa 1.
- Una imagen reducida de TeX Live: solo se valora a partir de la medición.

| ID | Requisito | Prioridad |
|---|---|---|
| RF-E0-01 | `docker compose up -d` levanta el editor actual en Windows, macOS y Linux | Must |
| RF-E0-02 | La compilación real, con bibliografía, funciona dentro del contenedor | Must |
| RF-E0-03 | Los proyectos persistecen fuera del contenedor y sobreviven a `docker compose down` | Must |
| RF-E0-04 | El puerto y la carpeta de proyectos se configuran por variables de entorno | Must |
| RF-E0-05 | La suite existente pasa dentro del contenedor sin modificar pruebas | Must |
| RF-E0-06 | La imagen se construye de forma reproducible, con versiones fijadas y usuario sin privilegios | Must |
| RF-E0-07 | Un proyecto de 0.1.0 con carpeta enlazada recibe un mensaje claro y un camino de migración | Should |
| RF-E0-08 | Una edición externa en la carpeta montada se detecta al guardar y produce un conflicto, no una sobrescritura | Must |
| RF-E0-09 | La CLI `latex-cli` y el servidor MCP se ejecutan dentro del contenedor | Should |
| RF-E0-10 | El contenedor funciona detrás de un proxy con las cabeceras de origen | Could |

### Dependencias

Ninguna. Es la base de todas las demás etapas.

### Riesgos

R-01 (tamaño de la imagen), R-02 (sin eventos de cambio en carpetas montadas) y R-03 (rutas absolutas de 0.1.0), según el registro de riesgos.

## 5. Diagrama — la instalación de la Etapa 0

```
 Docker Desktop (Windows · macOS · Linux)
 ┌────────────────────────────────────────────────────────────┐
 │  contenedor latex-engine                                   │
 │  TeX Live completo + Python 3.15 + FastAPI (0.1.0)         │
 │  uvicorn main:app ──► :8765 ──► publicado en el host       │
 │                                                            │
 │  /data/projects ◄──────── montaje ───────► carpeta del    │
 │  (proyectos + .latex-local/)               host: projects/ │
 └────────────────────────────────────────────────────────────┘
                    │
        navegador: http://localhost:8765
```

En esta etapa el motor publica el puerto porque todavía no existe la aplicación web; a partir de la Etapa 1 ese puerto pasa a `web` y el motor queda solo en la red interna.

## 6. Casos de prueba

| # | Caso | Esperado | Evidencia |
|---|---|---|---|
| CP-E0-01 | En Windows con Docker Desktop, ejecutar `docker compose up -d` y abrir `http://localhost:8765` | El editor carga y permite crear un proyecto | Captura y salida de `docker compose ps` |
| CP-E0-02 | Crear un proyecto con bibliografía y compilar | Se genera el PDF y el archivo `.bbl` | PDF y registro de compilación |
| CP-E0-03 | Compilar un documento con un error | Falla con diagnósticos y conserva el PDF anterior | Registro de compilación |
| CP-E0-04 | Ejecutar `docker compose down` y volver a levantar | Proyectos, historial y ajustes siguen en su lugar | Lista antes y después |
| CP-E0-05 | Ejecutar la suite dentro del contenedor | Todo en verde, incluida la compilación real | Salida de pytest |
| CP-E0-06 | Editar un archivo desde el escritorio (Windows y macOS) y guardar después desde el navegador | Respuesta 409 con ambas versiones; nada se sobrescribe | Respuesta HTTP y captura |
| CP-E0-07 | Abrir un proyecto de 0.1.0 cuya carpeta enlazada no está montada | Mensaje claro y opción de re-vincular; la operación se detiene | Captura |
| CP-E0-08 | Construir la imagen dos veces en máquinas distintas | Mismas versiones de Python, TeX Live y dependencias | `pip freeze` y versión de TeX Live |
| CP-E0-09 | Revisar el repositorio al cerrar la etapa | Sin secretos, rutas de usuario ni documentos personales | Prueba de distribución y revisión |
| CP-E0-10 | Ejecutar `docker compose run --rm latex-engine latex-cli list` y arrancar el servidor MCP | Ambos responden | Salida de terminal |

## 7. Criterios de aceptación

- [ ] CP-E0-01 a CP-E0-10 ejecutados con evidencia en Windows, y los casos 01, 02 y 05 repetidos en macOS y Linux.
- [ ] El `README.md` documenta la instalación por Docker como vía principal.
- [ ] La medición de la imagen (tamaño, tiempo de construcción, primera compilación) está registrada en este vault.
- [ ] La suite pasa en integración continua dentro del contenedor.
- [ ] [Despliegue con Docker](../06-despliegue/02-despliegue-con-docker.md) y [Estrategia de pruebas](../06-despliegue/01-estrategia-de-pruebas.md) pasan de "planificado" a verificado.
- [ ] Este PRD pasa a ✅ aprobado.
