# 🚢 LaTeX Local — Despliegue con Docker

> Estado: 📝 borrador — planificado; nada de lo que describe se ha ejecutado todavía. Se convierte en guía verificada al cerrar la Etapa 0.
> Proyecto: [LATEX-LOCAL-DATACEF](../README.md) · Documentos relacionados: [PRD Etapa 0](../00-arquitectura/11-prd-etapa-0-docker.md) · [Arquitectura de software](../00-arquitectura/02-arquitectura-de-software.md) · [Autenticación, tokens y secretos](../01-seguridad/01-autenticacion-tokens-y-secretos.md)

## Objetivo

Describir cómo se instala, se configura, se actualiza y se respalda LaTeX Local con Docker, para que la instalación sea "levantar el Docker y listo" como pidió el usuario, en Windows, macOS y Linux, y para que un equipo pueda desplegarla en un servidor.

## Alcance

Dentro: requisitos, instalación rápida, variables de entorno, volúmenes, puertos, perfiles, primer arranque, actualización, respaldo, restauración, migración desde 0.1.0, particularidades por sistema y despliegue con Coolify. Fuera: la construcción de las imágenes, que pertenece al repositorio.

## Contenido

### Requisitos

| Requisito | Mínimo | Recomendado |
|---|---|---|
| Docker | Docker Desktop (Windows y macOS) o Docker Engine con Compose v2 o superior (Linux) | Última versión de Docker Desktop |
| Memoria | 8 GB | 16 GB |
| Disco | 12 GB libres para las imágenes | 20 GB, más el espacio de los proyectos |
| Conexión | Solo para descargar las imágenes la primera vez | Ninguna después |

La imagen del motor con TeX Live completo pesa 2,81 GB comprimidos, de modo que la primera descarga tarda varios minutos; después no vuelve a descargarse hasta que cambia de versión.

### Instalación rápida

```bash
git clone https://github.com/cenarius1985/latex-local.git
cd latex-local
cp .env.example .env          # revisar los valores marcados como obligatorios
docker compose up -d
```

Después se abre `http://localhost:8765`, se registra el primer usuario y la aplicación está lista.

### Variables de entorno

| Variable | Obligatoria | Valor inicial | Para qué |
|---|---|---|---|
| `LATEX_PORT` | No | `8765` | Puerto de la aplicación en el computador |
| `LATEX_BIND` | No | `127.0.0.1` | Interfaz en la que se publica; `0.0.0.0` para acceder desde la red |
| `LATEX_URL` | No | `http://localhost:8765` | Dirección pública; con `https` activa la cookie segura |
| `LATEX_PROJECTS_DIR` | No | `./projects` | Carpeta del computador donde viven los proyectos |
| `LATEX_DATA_DIR` | No | `./data` | Plantillas, adjuntos y respaldos |
| `POSTGRES_USER` | No | `latex` | Usuario de la base de datos |
| `POSTGRES_PASSWORD` | Sí | generada | Contraseña de la base de datos |
| `POSTGRES_DB` | No | `latex_local` | Nombre de la base de datos |
| `APP_ENCRYPTION_KEY` | Sí | generada | Clave con la que se cifran las credenciales |
| `LATEX_ENGINE_TOKEN` | Sí | generada | Token de servicio entre la aplicación y el motor |
| `GITEA_PORT` | No | `3001` | Puerto del servidor Git del equipo (perfil `team`) |
| `LATEX_UID`, `LATEX_GID` | No | `1000` | Solo en Linux: hacen que los archivos montados pertenezcan al usuario |
| `TZ` | No | `America/Santiago` | Zona horaria de los vencimientos y los registros |

Los valores generados se crean con `openssl rand -base64 32`, o con el comando equivalente que indicará el `Makefile`. El archivo `.env` nunca se sube al repositorio.

### Puertos

| Puerto | Servicio | Cuándo se publica |
|---|---|---|
| `8765` | `web` | Siempre |
| `3001` | `gitea` | Solo con el perfil `team` |
| `11434` | `ollama` | Solo con el perfil `local-ai` |
| `5433` | `db` | Nunca por defecto; solo para depurar en el propio computador |

El motor no publica puertos: solo la aplicación lo alcanza, dentro de la red de Docker, con su token.

### Volúmenes y perfiles

Los volúmenes y los perfiles son los definidos en [Arquitectura de software](../00-arquitectura/02-arquitectura-de-software.md): `projects` y `data` son carpetas del computador, para que el usuario pueda respaldarlas y abrirlas con sus herramientas; la base de datos y los datos de Gitea y de Ollama son volúmenes con nombre.

```bash
docker compose up -d                          # instalación base
docker compose --profile local-ai up -d       # con un modelo local dentro del Docker
docker compose --profile team up -d           # con servidor Git propio
```

### Primer arranque

1. La aplicación aplica las migraciones pendientes antes de aceptar peticiones, después de respaldar la base si ya existía.
2. El primer registro crea al dueño de la instalación y muestra la clave de recuperación.
3. Los registros siguientes necesitan un código de invitación, que el dueño crea en Ajustes.

### Operación diaria

```bash
docker compose ps                 # estado
docker compose logs -f web       # registros de un servicio
docker compose down              # detener sin borrar datos
make backup                      # respaldo manual
docker compose run --rm latex-engine latex-cli list
```

### Actualización

```bash
git pull
docker compose up -d --build      # o `docker compose pull` cuando se usen imágenes publicadas
```

La aplicación respalda la base y aplica las migraciones al arrancar. Los documentos del usuario no se tocan: viven en su propio volumen y ninguna migración los modifica.

### Respaldo y restauración

El worker hace cada día un volcado de la base y una copia de las plantillas en `data/backups/<fecha>/`, y conserva los últimos días configurados. Para una copia completa fuera del computador se copian tres cosas: la carpeta de proyectos, la carpeta `data` y el archivo `.env`.

```bash
make backup                      # respaldo manual inmediato
make restore FECHA=2026-12-19    # restaura base y plantillas de esa fecha
```

La restauración detiene la aplicación, reemplaza la base y las plantillas por la copia y vuelve a levantar. La clave `APP_ENCRYPTION_KEY` no está en los respaldos, porque sin ella los archivos cifrados no sirven; debe guardarse aparte, junto con el respaldo pero no dentro del repositorio.

### Migración desde la versión 0.1.0

1. Detener la versión anterior.
2. Copiar cada proyecto (su carpeta, incluida `.latex-local/`) dentro de la carpeta indicada en `LATEX_PROJECTS_DIR`.
3. Levantar Docker y vincular cada proyecto desde la lista de proyectos.

Un proyecto que en 0.1.0 tenía una carpeta enlazada por su ruta absoluta del escritorio verá que la ruta no existe dentro del contenedor. La aplicación lo avisa y permite volver a vincular; la operación se detiene hasta hacerlo, en lugar de crear archivos en un lugar equivocado.

### Particularidades por sistema

| Sistema | Qué hay que saber |
|---|---|
| Windows | Docker Desktop con WSL 2. Conviene que la carpeta de proyectos esté en un disco local. El editor del escritorio guarda con `CRLF` o `LF` según su configuración; el motor respeta el contenido tal como llega |
| macOS | Docker Desktop. Las carpetas montadas no emiten eventos de cambio, así que la aplicación sondea. Para usar un Ollama instalado en el Mac se escribe `host.docker.internal` en su dirección |
| Linux | Docker Engine. Definir `LATEX_UID` y `LATEX_GID` con el identificador del usuario (`id -u`, `id -g`) para que los archivos creados por los contenedores le pertenezcan |
| Cualquiera | Un modelo local instalado en el computador se alcanza con `host.docker.internal`, no con `localhost`, porque `localhost` dentro del contenedor es el propio contenedor |

### Despliegue para equipos con Coolify

1. Crear la aplicación en Coolify desde el repositorio, con el Dockerfile de la interfaz como fuente de construcción y el `docker-compose.yml` del proyecto como origen de servicios.
2. Definir `LATEX_BIND=0.0.0.0` y `LATEX_URL` con la dirección HTTPS que entregue el proxy, para activar la cookie segura.
3. Montar volúmenes persistentes para `projects` y `data`.
4. Activar los perfiles `team` o `local-ai` solo si el equipo los usa.
5. Configurar la actualización automática desde la rama principal; las migraciones se aplican al arrancar.

## Ejemplos

- Un autor individual instala Docker Desktop, ejecuta los cuatro comandos de la instalación rápida y en menos de cinco minutos después de descargar las imágenes está compilando su primer documento.
- Un equipo de tres personas usa la instalación compartida: el líder la despliega con Coolify, crea dos códigos de invitación y nadie necesita configurar la nube.

## Checklist de verificación

- [ ] La instalación rápida se ejecutó en Windows, macOS y Linux (Etapa 0).
- [ ] Las variables de entorno coinciden con el `.env.example` del repositorio.
- [ ] El respaldo y la restauración se probaron con una instalación real.
- [ ] La migración desde 0.1.0 se probó con un proyecto de prueba.
- [ ] El despliegue con Coolify se probó en un servidor de prueba (Etapa 7).
- [ ] Este documento pasa de 📝 borrador a ✅ aprobado.
