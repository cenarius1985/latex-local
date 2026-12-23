<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/capturas/logo-claro.png">
  <img src="docs/capturas/logo-oscuro.png" alt="LaTeX Local" width="340">
</picture>

**Tus documentos LaTeX, en tu computador y en tu carpeta.**

Editor LaTeX autoalojado para tesis, artículos y documentos largos: código y PDF juntos, historial de versiones con respaldos verificados, Git, plantillas, tablero de tareas, asistente de IA y herramientas bibliográficas. Se instala con un solo comando y tus archivos nunca salen de tu carpeta.

[![CI](https://github.com/cenarius1985/latex-local/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/cenarius1985/latex-local/actions/workflows/ci.yml)
![Versión 2.0.0](https://img.shields.io/badge/versi%C3%B3n-2.0.0-422AFB?labelColor=1B254B)
![Licencia MIT](https://img.shields.io/badge/licencia-MIT-A195FD?labelColor=1B254B)
![Windows, macOS y Linux](https://img.shields.io/badge/Windows%20%C2%B7%20macOS%20%C2%B7%20Linux-Docker-2496ED?labelColor=1B254B)
[![Idea original: efloresaraya/latex-local](https://img.shields.io/badge/idea%20original-efloresaraya%2Flatex--local-8171FC?labelColor=1B254B)](https://github.com/efloresaraya/latex-local)

<sub>Instalación con un comando · Docker Compose · Next.js · FastAPI · TeX Live · PostgreSQL</sub>

<img src="docs/capturas/editor.png" alt="Editor de LaTeX Local: main.tex a la izquierda y el PDF compilado a la derecha" width="100%">

<sub><b>Editor + PDF</b> · <code>main.tex</code> y su documento lado a lado, con SyncTeX en los dos sentidos, árbol de archivos y compilación automática.</sub>

<p>
  <a href="#instalacion"><b>Instalación</b></a> ·
  <a href="#funcionalidades"><b>Funcionalidades</b></a> ·
  <a href="#recorrido">Recorrido</a> ·
  <a href="#configuracion">Configuración</a> ·
  <a href="#arquitectura">Arquitectura</a> ·
  <a href="#desarrollo">Desarrollo</a> ·
  <a href="#agradecimientos">Agradecimientos</a>
</p>

</div>

> [!IMPORTANT]
> **La idea es de Emilio.** LaTeX Local nació de una idea de **Emilio** — [**@efloresaraya**](https://github.com/efloresaraya) —, quien la materializó en el proyecto original [`efloresaraya/latex-local`](https://github.com/efloresaraya/latex-local) (licencia MIT). Este repositorio es un **fork** de ese trabajo: hereda la idea, el motor y el editor clásico, y los mejora y amplía con la versión 2.0. Si LaTeX Local te sirve, la primera parte del mérito es suya: [agradecimientos](#agradecimientos).

<table>
  <tr>
    <td width="25%" align="center" valign="top"><b>🔒 Tuyo, de verdad</b><br><sub>Tus proyectos son carpetas normales de tu disco. Los documentos no se suben a servidores ajenos y todo funciona sin internet.</sub></td>
    <td width="25%" align="center" valign="top"><b>🛡 Nada se pierde</b><br><sub>Cada escritura pasa por SafeStore: control de revisión, respaldo verificado y reemplazo atómico, con historial y comparación de versiones.</sub></td>
    <td width="25%" align="center" valign="top"><b>🧠 IA a tu manera</b><br><sub>Proveedor principal y de respaldo: Anthropic, OpenAI, Google o cualquier servidor compatible con OpenAI (Ollama, LM Studio…).</sub></td>
    <td width="25%" align="center" valign="top"><b>🔌 Con tus herramientas</b><br><sub>Git por proyecto, ZIP de Overleaf, Neon o Supabase para compartir el avance, CLI y servidor MCP.</sub></td>
  </tr>
</table>

## <a name="instalacion"></a>🚀 Instalación

**Necesitas** Docker con Compose v2 (Docker Desktop en Windows y macOS; Docker Engine con el complemento de Compose en Linux), Python 3 y Git. La primera construcción descarga TeX Live (cerca de 3 GB): ocurre una sola vez.

```bash
git clone https://github.com/cenarius1985/latex-local.git
cd latex-local
python coordinador.py 1
```

`coordinador.py` usa solo la biblioteca estándar de Python y **lo hace todo**: comprueba Docker, crea `projects/` y `data/`, escribe un `.env` completo con secretos aleatorios, construye las imágenes, levanta los servicios, espera a que estén sanos y crea la cuenta inicial.

| Al terminar | |
|---|---|
| Abre | **http://127.0.0.1:8765** |
| Usuario | `admin@latex.cl` |
| Clave | `latexlocal` — es pública, así que la aplicación te pide cambiarla antes de hacer nada más |

<details>
<summary><b>Operación diaria: el menú del coordinador</b></summary>
<br>

```bash
python coordinador.py          # menú interactivo
python coordinador.py 1 --si   # instalación completa sin preguntas
```

| Opción | Acción |
|---|---|
| 1 | **Instalación completa**: Docker → `.env` y carpetas → build → arranque → salud → verificación → cuenta inicial. También sirve para **actualizar** después de un `git pull` |
| 2 | Reiniciar los servicios y esperar a que la web responda |
| 3 | Restablecer la clave del dueño con `SUPER_ADMIN_LATEX_USER` / `SUPER_ADMIN_LATEX_PASS` del `.env` |
| 4 | **Eliminar volúmenes**: borra datos reales de la base, de Gitea y de Ollama. Exige escribir `BORRAR`. Tus carpetas `projects/` y `data/` no se tocan |
| 5 | Estado y diagnóstico: contenedores, salud de los tres servicios, migraciones y cuentas |

</details>

<details>
<summary><b>Vía manual con Docker Compose</b></summary>
<br>

```bash
git clone https://github.com/cenarius1985/latex-local.git
cd latex-local
cp .env.example .env          # completa POSTGRES_PASSWORD, LATEX_ENGINE_TOKEN y APP_ENCRYPTION_KEY
mkdir -p data/plantillas      # la biblioteca de plantillas (en Linux, como tu usuario)
docker compose up -d --build
```

Por esta vía la cuenta del dueño se crea con el primer registro, o con `python coordinador.py 3`. Para detener la aplicación: `docker compose down`; los proyectos quedan en `projects/` y sobreviven a reinicios y actualizaciones. Atajos equivalentes: `make up`, `make down`, `make logs`, `make test`.

</details>

### Primeros pasos

1. Entra y cambia la clave inicial.
2. **Nuevo proyecto → Desde una plantilla** (Básico, Artículo, Presentación o Vacío), o abre **Plantillas** y usa una de las demostraciones.
3. Escribe y compila: <kbd>Ctrl</kbd>+<kbd>S</kbd> guarda, **Compilar** genera el PDF y **Auto** recompila solo. Haz doble clic sobre el PDF para volver a su línea en el código.
4. ¿Ya tienes tu documento? **Nuevo proyecto → Cargar un proyecto existente** (ZIP o carpeta) o **Migrar y ordenar** para llevarlo a la estructura recomendada con una vista previa de los cambios.

<details>
<summary><b>Sin Docker: solo el editor clásico</b></summary>
<br>

El motor también corre directo sobre Python 3.10+ y una distribución TeX con `latexmk`, BibTeX y SyncTeX (MacTeX en macOS, TeX Live en Linux). Así se obtiene el editor clásico de la versión 0.1, sin las cuentas ni los módulos de la 2.0.

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r apps/latex-engine/requirements.txt
./apps/latex-engine/start.sh
```

</details>

## <a name="funcionalidades"></a>✨ Funcionalidades

### ✍️ Editor y PDF, juntos

- **Editor CodeMirror 6** con pestañas, autocompletado de comandos LaTeX, de `\cite` y de `\ref`, árbol de archivos con carpetas, filtro por nombre y **búsqueda en todo el proyecto** (<kbd>Ctrl</kbd><kbd>Shift</kbd><kbd>F</kbd>).
- **Compila con `latexmk`**: pdfLaTeX, XeLaTeX, LuaLaTeX o la ruta LaTeX/DVIPS. Siempre compila el documento principal configurado, aunque tengas abierto un capítulo; el motor, el modo (borrador o final) y el archivo principal se eligen por proyecto.
- **Visor PDF paginado**, con zoom y ajuste de página.
- **SyncTeX en los dos sentidos**: doble clic en el PDF lleva a la línea del código, y **→ PDF** (o <kbd>Ctrl</kbd><kbd>Alt</kbd>+clic en el editor) lleva al punto exacto del documento. Sigue funcionando aunque renombres el proyecto.
- **Guardado sin sorpresas**: cada escritura comprueba la revisión del archivo; si cambió en el disco, la aplicación muestra tu borrador junto al del servidor y tú decides.
- Acentos y ñ al escribir, y conversión de los ya escritos con vista previa. Diagnóstico de problemas de compilación en el propio editor.

### 🛡 Historial y respaldos

- **Historial por archivo**: cada escritura conserva la versión anterior; el historial compara líneas agregadas y eliminadas y restaura con respaldo del estado previo.
- **Respaldo completo en ZIP**, verificado al crearlo y con manifiesto de integridad: se genera al abrir un proyecto que cambió desde el último respaldo y en cada operación que reordena sus archivos (ramas, fusiones y vueltas atrás de Git, migración, archivado, carga de un proyecto existente). Desde **Historial** puedes crear uno cuando quieras, descargar cualquiera o llevarte el proyecto entero en un ZIP.
- Todo vive en `.latex-local/`, **dentro de la carpeta del proyecto**: el historial viaja con tu carpeta.

### 🌿 Git, sin salir del editor

- Un repositorio Git por proyecto, activado con un clic: **hitos** con mensaje, ramas, restauración de un archivo o vuelta a un punto anterior.
- Remotos por HTTPS (GitHub, GitLab, Bitbucket…) y un **Gitea local** opcional para trabajar en red sin salir de tu computador. Clona proyectos desde una URL.
- **Equipo**: invitaciones por correo y dos roles (líder y miembro) para colaborar en un proyecto.

### Equipo local y reuniones

Instala una vez en el servidor Docker con `python coordinador.py 1` y cambia la contraseña inicial desde el servidor. Los demás equipos solo necesitan navegador. PostgreSQL, los borradores y las reuniones se mantienen en esa instalación. Neon y Supabase siguen siendo opcionales para la sincronización existente.

1. Elige un nombre que resuelvan los demás equipos en tu DNS local o mediante mDNS. Sustituye `editor.local` en los ejemplos. El coordinador no crea registros DNS. Con DHCP usa un nombre que se actualice al cambiar la dirección.
2. Para una red de confianza ejecuta `python coordinador.py 6 http://editor.local:8766`. La web original sigue en el puerto 8765 de localhost. Si el teléfono no resuelve el nombre, consulta la IPv4 actual con `python coordinador.py 5`. La dirección alternativa solo se habilita en HTTP. En servidores con varias redes verifica que la IP corresponda a la red del móvil. El perfil LAN de Caddy escucha por IPv4 en el puerto elegido, verifica el nombre y solo atiende direcciones privadas. Limita el puerto a tu subred en el firewall del servidor, especialmente si Docker usa NAT. Puedes fijar una interfaz con `LATEX_LAN_BIND` en el entorno. HTTP transmite las credenciales sin cifrar.
3. Para HTTPS ejecuta `python coordinador.py 6 https://editor.local:8766`. Obtén el certificado público con `docker compose --profile lan cp lan:/data/caddy/pki/authorities/local/root.crt ./latex-local-ca.crt`. Distribuye solo ese certificado mediante el administrador de la red y verifica su huella antes de confiar en él. La clave privada queda dentro del volumen `lan-tls`. También puedes usar tu proxy con TLS y configurar `LATEX_URL` con el dominio. No publiques la base ni el motor.
4. Para desactivar la publicación ejecuta `python coordinador.py 6 local`. Si cambias de servidor vuelve a configurar el nombre antes de compartir enlaces.

En **Proyectos**, usa **Registrar para el equipo** cuando una carpeta existente aún no esté en la base. **Invitar a colaborar** asigna el proyecto si la cuenta existe. Para una cuenta nueva comparte por privado el enlace y el código de un uso válido por siete días. La persona debe registrarse con el correo indicado. El código general de Ajustes mantiene el acceso de instalación y los usuarios anteriores conservan sus permisos.

En **Reuniones** elige el proyecto y las fechas. Los participantes reciben avisos en la campana al entrar en el servidor. Pueden marcar su disponibilidad y ver coincidencias. El organizador o el dueño confirma o cancela. **Compartir enlace** permite enviar la convocatoria manualmente. Por defecto las reuniones funcionan sin correo ni Internet.

**Contraseña provisional.** Desde Mis proyectos también puedes elegir una clave provisional en lugar de un código. Comparte esa clave en privado. Vence en siete días y debe cambiarse al entrar. Una segunda asignación no reemplaza la clave vigente.

**Correo opcional.** Configura una URL HTTPS accesible por el equipo. Para habilitar SMTP establece `LATEX_SMTP_ACTIVO=1`, `LATEX_SMTP_HOST`, `LATEX_SMTP_USER` (remitente), `LATEX_SMTP_PASS` y `LATEX_SMTP_PORT` en el .env del servidor. El puerto 465 usa TLS directo y el 587 requiere STARTTLS. Para una autoridad privada puedes indicar `LATEX_SMTP_CA_BASE64`. Aplica los cambios con `python coordinador.py 1`. Las convocatorias se encolan automáticamente para los demás miembros del proyecto. Para altas individuales elige **Enviar por correo**.

**Acceso de terminal.** El dueño crea una clave revocable en Ajustes → Claves API para MCP. Consulta la [skill local](skills/latex-local-proyecto/SKILL.md) para conectar el cliente al servidor. Usa HTTPS para administrar o usar claves desde otros equipos. La configuración de Coolify se mantiene separada.

Consulta el [registro de migración por commit](docs/migracion-coolify-local.md) para ver el alcance y las pruebas.

**Markdown** permite editar archivos e imágenes del proyecto. **Proyectos** incluye búsqueda, categorías personales, selección múltiple, paginación y vistas previa, lista y detalles. La [revisión editorial](docs/revision-editorial.md) detalla la presencia, los borradores y la aprobación con compilación.

### 🗂 Tablero de tareas

- Un tablero tipo Trello por proyecto: listas, tarjetas con prioridad, vencimiento y descripción, tarjetas archivadas, etiquetas y búsqueda. Arrastrar y soltar.

### 🧠 Asistente de IA

- Proveedores **principal** y de **respaldo**: Anthropic, OpenAI, Google o cualquier endpoint compatible con OpenAI (Ollama, LM Studio, vLLM…). Si el principal falla, responde el respaldo.
- Conversaciones por proyecto con acceso autorizado a sus fuentes LaTeX. Los documentos largos se recorren por bloques de párrafos y se sintetiza su contexto antes de responder. En el editor, selecciona texto, escribe una instrucción de redacción o traducción y revisa la propuesta antes de aprobarla o rechazarla.
- Todo se configura en **Ajustes › Asistente de IA**, con las llaves cifradas en la base local. Con un perfil opcional de Compose se levanta Ollama con modelos que nunca salen de tu equipo.

### 📚 Referencias y BibTeX

- Busca un **DOI** en tus `.bib` y, si quieres, en Crossref o DataCite; incorpora la entrada BibTeX o pega la tuya. Solo se envía el DOI, nunca el contenido del documento.
- Agrupa citas contiguas sin repetir claves, ordena las entradas citadas y sin citar, y avisa de etiquetas `\label` sin referencia.
- **Validador de DOI**: compara título, autores, año, volumen y páginas de tu `.bib` con el registro oficial. Nada se inventa; el informe se guarda en el proyecto y la siguiente corrida retoma donde quedó.

### 📁 Plantillas y proyectos existentes

- **Biblioteca de plantillas**: importa un ZIP de Overleaf o uno propio, mira su vista previa compilada, úsala en un proyecto nuevo o añádela a uno existente y descárgala cuando quieras.
- **Cargar un proyecto existente** tal cual (ZIP, carpeta o carpeta del servidor) o **migrarlo y ordenarlo**: vista previa de la estructura, rutas reescritas y compilación comparada antes de tocar nada.
- Renombra, archiva y restaura proyectos; la miniatura de cada tarjeta es la primera página de su PDF. Modo nocturno y menú lateral plegable.

### 📄 Papers

- Catálogo de papers de tu investigación: número, título, autores, revista, año, categoría y estado, con su PDF a un clic. Los PDF se guardan **solo en tu disco**.

## <a name="recorrido"></a>🖼 Recorrido por la interfaz

<sub>Las capturas muestran proyectos de demostración con datos ficticios.</sub>

<table>
  <tr>
    <td width="50%" valign="top" align="center"><img src="docs/capturas/proyectos.png" alt="Mis proyectos: tarjetas con la miniatura del PDF y el menú lateral con todos los módulos" loading="lazy"><br><sub><b>Mis proyectos</b> · cada tarjeta muestra la primera página de su PDF; el menú lateral reúne todos los módulos.</sub></td>
    <td width="50%" valign="top" align="center"><img src="docs/capturas/nuevo-proyecto.png" alt="Diálogo Nuevo proyecto con sus tres caminos: desde una plantilla, cargar un proyecto existente o migrar y ordenar" loading="lazy"><br><sub><b>Nuevo proyecto</b> · desde una plantilla, cargando uno existente o migrándolo y ordenándolo.</sub></td>
  </tr>
  <tr>
    <td width="50%" valign="top" align="center"><img src="docs/capturas/tablero.png" alt="Tablero del proyecto con las listas Por hacer, En curso y Hecho y sus tarjetas" loading="lazy"><br><sub><b>Tablero</b> · listas, prioridades y vencimientos de las tareas del proyecto.</sub></td>
    <td width="50%" valign="top" align="center"><img src="docs/capturas/plantillas.png" alt="Biblioteca de plantillas con las demostraciones de artículo, tesis y presentación" loading="lazy"><br><sub><b>Plantillas</b> · biblioteca con vista previa compilada; importa ZIP de Overleaf.</sub></td>
  </tr>
  <tr>
    <td width="50%" valign="top" align="center"><img src="docs/capturas/historial.png" alt="Historial de main.tex con la comparación de dos versiones" loading="lazy"><br><sub><b>Historial</b> · diferencias entre dos versiones, lista de versiones y respaldos ZIP.</sub></td>
    <td width="50%" valign="top" align="center"><img src="docs/capturas/referencias.png" alt="Panel de referencias con la validación de DOI contra Crossref y DataCite" loading="lazy"><br><sub><b>Referencias</b> · tu bibliografía, el validador de DOI y la incorporación de BibTeX.</sub></td>
  </tr>
  <tr>
    <td width="50%" valign="top" align="center"><img src="docs/capturas/git.png" alt="Panel Git del proyecto con un hito y la lista de archivos que puede restaurar" loading="lazy"><br><sub><b>Git</b> · hitos del proyecto y restauración archivo por archivo.</sub></td>
    <td width="50%" valign="top" align="center"><img src="docs/capturas/papers.png" alt="Catálogo de papers con una búsqueda y tres entradas" loading="lazy"><br><sub><b>Papers</b> · catálogo de la investigación, con los PDF guardados en local.</sub></td>
  </tr>
</table>

<details>
<summary><b>Más capturas: entrada y menú lateral</b></summary>
<br>

<img src="docs/capturas/login.png" alt="Pantalla de inicio de sesión de LaTeX Local" loading="lazy">
<br><br>
<img src="docs/capturas/editor-sidebar.png" alt="Editor con el menú lateral abierto: Proyectos, Archivados, Papers, Plantillas, Ajustes y los módulos del proyecto" loading="lazy">

</details>

## <a name="configuracion"></a>⚙️ Configuración

Toda la configuración vive en `.env`, que **nunca se versiona**. El coordinador lo escribe completo con secretos generados en tu equipo; a mano, parte de [`.env.example`](.env.example).

| Variable | Para qué | Valor de ejemplo |
|---|---|---|
| `LATEX_PORT` | Puerto de la interfaz | `8765` |
| `LATEX_BIND` | Interfaz de escucha: `127.0.0.1` solo en este computador | `127.0.0.1` |
| `LATEX_URL` | URL con la que llega el navegador (cookies seguras) | `http://localhost:8765` |
| `LATEX_ALLOWED_HOSTS` | Hosts adicionales aceptados por el motor | — |
| `POSTGRES_USER` · `POSTGRES_PASSWORD` · `POSTGRES_DB` | Base de datos local | `latex` · — · `latex_local` |
| `APP_ENCRYPTION_KEY` | Clave maestra que cifra las credenciales guardadas | 32 caracteres o 32 bytes en base64 |
| `LATEX_ENGINE_TOKEN` | Token de servicio entre la web y el motor | secreto |
| `LATEX_PROJECTS_DIR` | Carpeta del host con los proyectos | `./projects` |
| `LATEX_DATA_DIR` | Datos de la aplicación | `./data` |
| `LATEX_UID` · `LATEX_GID` | Usuario del contenedor en Linux | `1000` · `1000` |
| `TZ` | Zona horaria | `America/Santiago` |
| `GITEA_PORT` | Puerto de Gitea (perfil `team`) | `3001` |
| `SUPER_ADMIN_LATEX_USER` · `SUPER_ADMIN_LATEX_PASS` | Cuenta inicial del dueño | `admin@latex.cl` · `latexlocal` |
| `VERSION` | Etiqueta de las imágenes | `2.0.0` |

<details>
<summary><b>Opcionales: Gitea local y Ollama</b></summary>
<br>

Compose trae dos perfiles que no se levantan por defecto:

```bash
docker compose --profile team up -d      # Gitea local: Git en tu propia red
docker compose --profile local-ai up -d # Ollama: modelos de IA en tu equipo
```

El perfil `local-ai` publica Ollama en `127.0.0.1:11434`; añade el proveedor en **Ajustes › Asistente de IA** con la dirección `http://host.docker.internal:11434/v1`.

</details>

## <a name="arquitectura"></a>🧱 Arquitectura

```
                      navegador  →  http://127.0.0.1:8765
                          │
┌─────────────────────────▼──────────────────────────────────────────────┐
│  Docker Compose                                                         │
│                                                                         │
│   ┌──────────────────────┐          ┌───────────────────────────────┐   │
│   │  web · Next.js 16    │   SQL    │  db · PostgreSQL 17           │   │
│   │  React 19 · Horizon  │◄────────►│  cuentas · tableros · papers  │   │
│   └──────────┬───────────┘          └───────────────▲───────────────┘   │
│              │ token de servicio                    │ SQL               │
│              ▼                                      │                   │
│   ┌──────────────────────┐          ┌───────────────┴───────────────┐   │
│   │  latex-engine        │          │  worker                       │   │
│   │  FastAPI · SafeStore │          │  respaldos de la base         │   │
│   │  SyncTeX · BibTeX    │          │  commits automáticos          │   │
│   │  Git · TeX Live      │          │  sincronización con la nube   │   │
│   └──────────┬───────────┘          └───────────────────────────────┘   │
│              │                                                           │
└──────────────┼───────────────────────────────────────────────────────────┘
               │ bind mounts
    ┌──────────┴──────────────┐
    ▼                         ▼
 projects/                  data/
 un proyecto por carpeta     plantillas/ · papers/ · backups/
 └─ .latex-local/            (+ la base vive en un volumen)
     historial · ZIP · build
```

| Pieza | Tecnología | Qué hace |
|---|---|---|
| `web` | Next.js 16 · React 19 · Horizon UI | La aplicación: cuentas, editor, tablero, Git, plantillas, IA |
| `latex-engine` | Python · FastAPI · TeX Live | Guarda, compila y sincroniza los documentos; es el único que escribe en los proyectos |
| `worker` | Node.js | Trabajos en segundo plano: respaldo diario de la base, política de commits, sincronización |
| `db` | PostgreSQL 17 | Datos de la aplicación; se respalda a diario con siete días de retención |

**SafeStore** es la puerta única a los archivos del proyecto: comprueba la revisión antes de escribir, guarda el respaldo de cada versión y reemplaza el archivo de forma atómica. Un conflicto nunca provoca una sobrescritura silenciosa.

## <a name="privacidad"></a>🔒 Privacidad y seguridad

- **Local por defecto.** La interfaz escucha en `127.0.0.1`; para publicarla en un dominio, ponla detrás de un proxy con TLS (`LATEX_BIND=0.0.0.0` y `LATEX_URL`).
- **Sin CDN.** Las fuentes, el editor y el visor PDF se sirven desde tu propia instalación: funciona sin conexión.
- **Tus archivos no salen.** Solo se envía afuera lo que tú decidas: un DOI al consultar Crossref o DataCite, o el texto que mandas a un proveedor de IA. Con un modelo local, nada sale.
- **Los PDF de Papers se guardan solo en tu disco**, nunca en la nube.
- **Secretos en sitio.** El `.env` se genera en tu equipo, está en `.gitignore` y no se copia a ningún otro archivo. Las llaves de IA y de nube se cifran en la base local.
- **Historial portátil.** Cada proyecto es una carpeta con su `.latex-local/`: puedes copiarla, sincronizarla con tu disco externo o versionarla como quieras.

## <a name="cli"></a>🧰 Línea de comandos y MCP

```bash
./latex-cli new /ruta/a/mi-documento --name MiDocumento --main main.tex
./latex-cli list
./latex-cli tree MiDocumento
./latex-cli compile MiDocumento
```

Con Docker: `make cli CMD="list"`. El servidor MCP opcional permite leer, escribir y compilar desde tu cliente de IA favorito: [docs/mcp.md](docs/mcp.md).

## <a name="desarrollo"></a>🧑‍💻 Desarrollo

Monorepo con tres aplicaciones y cuatro paquetes compartidos:

```
apps/latex-engine   motor: backend/, editor clásico, CLI, MCP y pruebas
apps/web            aplicación Next.js (features/ por módulo, app/api/ por recurso)
apps/worker         trabajos en segundo plano
packages/           contracts · latex-logic · sync · tablero-logic
infra/              Dockerfiles y composición
coordinador.py      instalación y operación de toda la pila
```

```bash
npm install                                                             # web y paquetes
npm run typecheck                                                       # TypeScript
npm test                                                                # vitest
docker compose build latex-engine
docker compose run --rm --no-deps latex-engine bash scripts/test.sh    # motor: pytest + interfaz
./scripts/test.sh                                                       # coordinador + motor, sin Docker (Python, Node y TeX)
```

La CI ejecuta la suite en Ubuntu con TeX Live instalado y construye la imagen del motor en cada cambio. Las reglas del proyecto: todo guardado pasa por `SafeStore`, las pruebas usan carpetas temporales y datos sintéticos, las dependencias de interfaz se sirven localmente y nunca se incorporan documentos personales al repositorio. Detalle en [CONTRIBUTING.md](CONTRIBUTING.md).

## <a name="documentacion"></a>📚 Documentación

| Documento | Contenido |
|---|---|
| [docs/planificacion/](docs/planificacion/README.md) | Planificación completa del rediseño 2.0: visión, arquitectura, decisiones (ADR), riesgos, PRD por etapa y registro de actualizaciones |
| [docs/funcionalidades.md](docs/funcionalidades.md) | Demostraciones animadas de las herramientas bibliográficas y del historial |
| [docs/mcp.md](docs/mcp.md) | Servidor MCP |
| [docs/catalog.md](docs/catalog.md) | Catálogo opcional de referencias BibTeX |
| [docs/privacy.md](docs/privacy.md) · [docs/publishing.md](docs/publishing.md) | Revisión de privacidad de la distribución y guía para publicar tu propia copia |
| [`.env.example`](.env.example) · [CONTRIBUTING.md](CONTRIBUTING.md) | Variables de la instalación y reglas para contribuir |

## <a name="agradecimientos"></a>🙏 Agradecimientos

- **Emilio ([@efloresaraya](https://github.com/efloresaraya))** tuvo la idea de LaTeX Local y construyó el proyecto original, [`efloresaraya/latex-local`](https://github.com/efloresaraya/latex-local): el motor en Python, el editor clásico, SafeStore, las herramientas bibliográficas y sus demostraciones animadas. Este repositorio parte de ahí y conserva su licencia. **Gracias, Emilio: sin tu idea nada de esto existiría.**
- **Fernando Ramírez ([@cenarius1985](https://github.com/cenarius1985))** mantiene este fork: el rediseño 2.0 (Docker, plataforma web, Git, plantillas, tablero, asistente de IA, carga y migración de proyectos, Papers) y su documentación de planificación.
- El validador de DOI proviene del proyecto **Validador DOI2BIB** (MIT).
- LaTeX Local se apoya en el trabajo de muchas comunidades: [TeX Live](https://www.tug.org/texlive/) y `latexmk`, [CodeMirror 6](https://codemirror.net/), [PDF.js](https://mozilla.github.io/pdf.js/), [Next.js](https://nextjs.org/), [React](https://react.dev/), [Horizon UI](https://horizon-ui.com/), [Tailwind CSS](https://tailwindcss.com/), [FastAPI](https://fastapi.tiangolo.com/), [PostgreSQL](https://www.postgresql.org/), [Docker](https://www.docker.com/), [PyMuPDF](https://pymupdf.readthedocs.io/), [SweetAlert2](https://sweetalert2.github.io/), [Crossref](https://www.crossref.org/) y [DataCite](https://datacite.org/), [Neon](https://neon.tech/), [Supabase](https://supabase.com/), [Gitea](https://gitea.com/) y [Ollama](https://ollama.com/).

## 📄 Licencia

[MIT](LICENSE) · © 2026 LaTeX Local contributors. La idea y el proyecto original son de Emilio ([@efloresaraya](https://github.com/efloresaraya)); este fork mantiene la licencia y la atribución. Las bibliotecas incluidas conservan sus [licencias originales](THIRD_PARTY_NOTICES.md).
