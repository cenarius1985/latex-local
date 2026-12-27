<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/capturas/logo-claro.png">
  <img src="docs/capturas/logo-oscuro.png" alt="LaTeX Local" width="340">
</picture>

# LaTeX Local

**Escribe en LaTeX y Markdown desde tu computador o con tu equipo en una red local.**

LaTeX Local reúne el código y el PDF en una misma pantalla. Puedes importar un ZIP de Overleaf, organizar los proyectos por categoría y revisar una propuesta de cambios antes de incorporarla al documento oficial. En Windows puedes usar el instalador con Kiri. Para compartir la instalación con tu equipo, configura el acceso por red.

¿Buscas la versión administrada con Coolify y Neon? Consulta [Datacef/latex-editor](https://github.com/Datacef/latex-editor).

[![CI](https://github.com/cenarius1985/latex-local/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/cenarius1985/latex-local/actions/workflows/ci.yml)
![Versión 2.0.0](https://img.shields.io/badge/versi%C3%B3n-2.0.0-422AFB?labelColor=1B254B)
![Licencia MIT](https://img.shields.io/badge/licencia-MIT-A195FD?labelColor=1B254B)
![Windows, macOS y Linux](https://img.shields.io/badge/Windows%20%C2%B7%20macOS%20%C2%B7%20Linux-Docker-2496ED?labelColor=1B254B)
[![Idea original: efloresaraya/latex-local](https://img.shields.io/badge/idea%20original-efloresaraya%2Flatex--local-8171FC?labelColor=1B254B)](https://github.com/efloresaraya/latex-local)

**[Descargar para Windows 11 x64 · Beta 6 (.exe) · Español / English](https://github.com/cenarius1985/latex-local/releases/download/windows-v2.0.0-beta.6/LaTeX-Local-Setup.exe)** · [Instalación manual con Docker](#docker)

<sub>Docker Compose · Next.js · FastAPI · TeX Live · PostgreSQL</sub>

<img src="docs/capturas/editor.png" alt="Editor de LaTeX Local: main.tex a la izquierda y el PDF compilado a la derecha" width="100%">

<sub><b>Editor + PDF</b> · <code>main.tex</code> y su documento lado a lado, con SyncTeX en los dos sentidos, árbol de archivos y compilación automática.</sub>

<p>
  <a href="#instalacion"><b>Instalación</b></a> ·
  <a href="#red">Red local</a> ·
  <a href="#equipo">Colaboración</a> ·
  <a href="#cli">MCP y CLI</a> ·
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
    <td width="25%" align="center" valign="top"><b>🔒 Archivos locales</b><br><sub>Los proyectos viven en carpetas del servidor. Tras instalar, puedes editar, compilar y coordinar reuniones sin Internet.</sub></td>
    <td width="25%" align="center" valign="top"><b>🛡 Revisión editorial</b><br><sub>Trabaja en un borrador, resuelve diferencias y compara los PDF antes de aprobar la integración.</sub></td>
    <td width="25%" align="center" valign="top"><b>🧠 IA a tu manera</b><br><sub>Proveedor principal y de respaldo: Anthropic, OpenAI, Google o cualquier servidor compatible con OpenAI (Ollama, LM Studio…).</sub></td>
    <td width="25%" align="center" valign="top"><b>🔌 Con tus herramientas</b><br><sub>Git por proyecto, ZIP de Overleaf, Neon o Supabase para compartir el avance, CLI y servidor MCP.</sub></td>
  </tr>
</table>

## <a name="instalacion"></a>🚀 Instalación

### Windows 11 x64 con Kiri · Beta 6 · Español / English

**[Descargar LaTeX-Local-Setup.exe](https://github.com/cenarius1985/latex-local/releases/download/windows-v2.0.0-beta.6/LaTeX-Local-Setup.exe)** · [Notas y SHA-256](https://github.com/cenarius1985/latex-local/releases/tag/windows-v2.0.0-beta.6) · [Guía de Windows](https://github.com/cenarius1985/latex-local/blob/windows-v2.0.0-beta.6/windows/README.md)

**English is available in Windows Beta 6.** [Download the installer](https://github.com/cenarius1985/latex-local/releases/download/windows-v2.0.0-beta.6/LaTeX-Local-Setup.exe), select **English** for the setup wizard and the app, then click **Install**. Change the interface language anytime in **Settings → Interface language** or use the **ES / EN** selector. No restart is required.

El instalador prepara WSL2, Ubuntu, Kiri y los servicios del editor. Necesitas Internet, virtualización habilitada y una carpeta NTFS local. Windows puede pedir permisos y un reinicio.

1. Elige por separado el **idioma del instalador** y el **idioma inicial de la aplicación**. Selecciona una carpeta vacía para los datos, acepta los componentes y pulsa **Instalar**.
2. Abre **LaTeX Local** desde el escritorio. En una instalación nueva, entra en [Proyectos](http://localhost:18765/proyectos) con `admin@latex.cl` y cambia la clave inicial `latexlocal`.
3. Para cambiar entre español e inglés, usa **Ajustes → Idioma de la interfaz** o **ES / EN**. Las pestañas de ese navegador se actualizan sin recargar el editor. Los documentos mantienen su idioma.

**Nuevo en la Beta 6.** Escribe `\cite{` y busca por autor, año, título, DOI o clave. Con `\ref{` puedes buscar figuras, tablas y secciones de otros capítulos. Usa `\eqref{` para priorizar ecuaciones. Pulsa **Ctrl + Espacio** para reabrir las sugerencias, **Enter** para aceptar o **Esc** para cerrar. El buscador utiliza las fuentes del proyecto y funciona sin Internet.

**New in Beta 6.** Type `\cite{` to search by author, year, title, DOI or key. Type `\ref{` for labels across chapters or `\eqref{` for equations. Press **Ctrl + Space** to reopen suggestions, **Enter** to insert or **Esc** to dismiss.

**Carpeta de proyectos.** Desde la cuenta dueña, abre **Ajustes → Carpeta de proyectos → Cambiar carpeta de proyectos** en el equipo Windows. Guarda el trabajo de todos los usuarios y elige una carpeta NTFS local vacía. El asistente pausa los servicios, copia `projects` y `data`, verifica los archivos con SHA-256 y conserva los originales. Mantén el disco original conectado porque allí siguen WSL y PostgreSQL.

**Project folder.** Open **Settings → Project folder → Change project folder** on the Windows host. Choose an empty local NTFS folder. The original files stay in place as a backup. Keep the original drive connected for WSL and PostgreSQL.

**Git privado.** El botón **Traer (pull)** usa el token configurado en Ajustes → Git para descargar la rama activa de GitHub privado. Si hay cambios incompatibles o ramas divergentes, conserva el trabajo local y avisa.

**Actualizaciones.** Si ya tienes la Beta 1, descarga la Beta 6 y selecciona la carpeta original **sin desinstalar**. Desde la Beta 2, el acceso directo busca versiones nuevas en GitHub y ofrece **Actualizar** o **Más tarde**.

> [!WARNING]
> **Desinstalar la Beta 6 elimina la base local**, incluidas las cuentas y los volúmenes de la distribución privada. Conserva las carpetas `projects` y `data` con documentos, PDF, plantillas y respaldos. Guarda una copia independiente antes de probarla. El ejecutable aún no tiene firma digital y falta validar el ciclo completo en Windows limpio.

### <a name="docker"></a>Instalación manual con Docker

Instala **Git, Python 3.10 o superior y Docker con Compose v2 o posterior** en el equipo que alojará los documentos. Puedes usar Docker Desktop en Windows y macOS o Docker Engine con Compose en Linux. La primera construcción necesita Internet para descargar las imágenes y TeX Live. Si tu sistema usa `python3`, sustituye `python` por `python3` en los ejemplos.

```bash
git clone https://github.com/cenarius1985/latex-local.git
cd latex-local
python coordinador.py 1
```

El coordinador verifica Docker, prepara las carpetas y el archivo `.env`, construye las imágenes y comprueba que la base, el motor y la web respondan.

En una instalación nueva, abre [LaTeX Local](http://127.0.0.1:8765) **en el servidor**. Entra con `admin@latex.cl` y la clave inicial `latexlocal`. La clave es pública y debes cambiarla antes de compartir el acceso.

| Quiero… | Siguiente paso |
|---|---|
| Escribir o importar mi primer artículo | [Primeros pasos](#primeros-pasos) |
| Entrar desde otro computador o celular | [Configurar la red local](#red) |
| Invitar a alguien a un solo proyecto | [Invitaciones y permisos](#equipo) |
| Editar archivos desde un cliente de IA | [Configurar el MCP por proyecto](#cli) |

### Actualizar una instalación existente

Desde la raíz del repositorio, con tus cambios locales guardados y la rama `main` activa, ejecuta lo siguiente.

```bash
git pull --ff-only origin main
python coordinador.py 1
```

El coordinador conserva los valores existentes del `.env`. Al iniciar, la web aplica las migraciones pendientes. Comprueba el resultado con `python coordinador.py 5`. Antes de actualizar, conserva un [respaldo de los datos](#respaldos).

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
| 4 | **Eliminar volúmenes**. Exige escribir `BORRAR`. Puedes perder cuentas, datos de PostgreSQL y volúmenes de servicios opcionales. Las carpetas `projects/` y `data/` se conservan. |
| 5 | Consultar el estado, las migraciones y, en modo LAN por HTTP, la IPv4 de acceso detectada |
| 6 | Configurar el acceso por HTTP o HTTPS en la red local, o volver al modo local |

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

### <a name="primeros-pasos"></a>Primeros pasos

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

## <a name="red"></a>🌐 Acceso desde otros equipos

El servidor debe permanecer encendido con Docker activo. Elige **una** modalidad y sustituye `editor.local` por un nombre que los dispositivos de tu red puedan resolver. El coordinador configura Caddy y los enlaces de la aplicación. La resolución del nombre depende del DNS de la red o de mDNS.

| Modalidad | Comando en el servidor | Acceso del equipo |
|---|---|---|
| HTTPS con certificado local | `python coordinador.py 6 https://editor.local:8766` | `https://editor.local:8766/proyectos` |
| HTTP en una red de confianza | `python coordinador.py 6 http://editor.local:8766` | `http://editor.local:8766/proyectos` |
| Desactivar el acceso LAN | `python coordinador.py 6 local` | El servidor conserva el acceso por `http://127.0.0.1:8765` |

> [!WARNING]
> HTTP transmite credenciales y documentos sin cifrar. Usa HTTPS para trabajar con información sensible. Limita el puerto LAN a tu subred en el firewall y mantén PostgreSQL y el motor LaTeX dentro de Docker.

### Confiar en el certificado HTTPS

Después de activar HTTPS, exporta el certificado público de la autoridad local desde el servidor.

```bash
docker compose --profile lan cp lan:/data/caddy/pki/authorities/local/root.crt ./latex-local-ca.crt
```

Distribuye únicamente el certificado público por un canal de confianza. Verifica su huella con el administrador antes de instalarlo en cada dispositivo. La clave privada permanece en el volumen `lan-tls`. Abre la dirección con el nombre configurado para el certificado.

### Si el celular no conecta

| Síntoma | Qué comprobar |
|---|---|
| El navegador muestra `DNS_PROBE_FINISHED_NXDOMAIN` | Comprueba que el móvil resuelva el nombre del servidor. En HTTP, ejecuta `python coordinador.py 5` y prueba la URL por IP que muestra. |
| La dirección por IP abre el inicio de sesión | La conexión funciona. Revisa DNS o mDNS. Si usas DHCP, la IP puede cambiar. |
| La IP también da `ERR_ADDRESS_UNREACHABLE` o se agota el tiempo | Compara la subred y la puerta de enlace de ambos equipos. Revisa la red de invitados, el aislamiento Wi-Fi, la VPN y el permiso de entrada al puerto LAN. |
| El servidor tiene varias interfaces | Comprueba que la IPv4 detectada pertenezca a la red del móvil. Puedes elegir una interfaz con `LATEX_LAN_BIND`. |

## <a name="funcionalidades"></a>✨ Funcionalidades

### 📂 Mis proyectos

- **Vista previa** muestra la primera página del PDF. **Detalles** añade archivo principal, motor y fecha del último PDF. **Lista** concentra los proyectos y sus acciones en filas compactas.
- Busca por nombre, archivo, motor o categoría. Ordena los resultados y elige entre 4, 8, 12, 24 o 48 proyectos por página.
- Marca varios proyectos y pulsa **Nueva categoría**. Usa **Organizar** para añadirlos o quitarlos de otras categorías. Pulsa una categoría para filtrar, renombrarla o eliminarla.
- **Agrupar por categoría** organiza la página actual. Un proyecto puede aparecer en varios grupos y cuenta una sola vez al paginar. Las categorías son personales y conservan las carpetas y permisos originales.

Si un proyecto ya existe en disco y aparece **Registrar para el equipo**, usa esa acción para incorporarlo al catálogo local y habilitar las funciones compartidas.

### 📝 Markdown e imágenes

Abre **Markdown** en el menú lateral, selecciona un proyecto y pulsa **Nuevo archivo** o abre un `.md` existente. Guarda con <kbd>Ctrl</kbd>+<kbd>S</kbd>. También puedes abrir Markdown desde el árbol del editor LaTeX.

En el selector de imágenes, busca un archivo del proyecto o arrastra, pega o sube una imagen PNG, JPEG o WebP de hasta 50 MB. Ajusta el texto alternativo, el ancho y la alineación. Las rutas son relativas al archivo Markdown. La vista previa bloquea recursos externos.

### ✍️ Editor y PDF, juntos

- **Editor CodeMirror 6** con pestañas, autocompletado de comandos LaTeX, de `\cite` y de `\ref`, árbol de archivos con carpetas, filtro por nombre y **búsqueda en todo el proyecto** (<kbd>Ctrl</kbd><kbd>Shift</kbd><kbd>F</kbd>).
- **Compila con `latexmk`**: pdfLaTeX, XeLaTeX, LuaLaTeX o la ruta LaTeX/DVIPS. Siempre compila el documento principal configurado, aunque tengas abierto un capítulo; el motor, el modo (borrador o final) y el archivo principal se eligen por proyecto.
- **Visor PDF paginado**, con zoom y ajuste de página.
- **SyncTeX en los dos sentidos**: doble clic en el PDF lleva a la línea del código, y **→ PDF** (o <kbd>Ctrl</kbd><kbd>Alt</kbd>+clic en el editor) lleva al punto exacto del documento. Sigue funcionando aunque renombres el proyecto.
- **Guardado sin sorpresas**: cada escritura comprueba la revisión del archivo; si cambió en el disco, la aplicación muestra tu borrador junto al del servidor y tú decides.
- Acentos y ñ al escribir, y conversión de los ya escritos con vista previa. Diagnóstico de problemas de compilación en el propio editor.

### <a name="respaldos"></a>🛡 Historial y respaldos

- **Historial por archivo**: cada escritura conserva la versión anterior; el historial compara líneas agregadas y eliminadas y restaura con respaldo del estado previo.
- **Respaldo completo en ZIP**, verificado al crearlo y con manifiesto de integridad: se genera al abrir un proyecto que cambió desde el último respaldo y en cada operación que reordena sus archivos (ramas, fusiones y vueltas atrás de Git, migración, archivado, carga de un proyecto existente). Desde **Historial** puedes crear uno cuando quieras, descargar cualquiera o llevarte el proyecto entero en un ZIP.
- El historial de cada proyecto se guarda en su carpeta `.latex-local/`. Los borradores y las revisiones del equipo se guardan por separado en `projects/.reviews/`.
- Para respaldar la instalación completa, conserva `projects/` con sus carpetas ocultas, `data/`, la base PostgreSQL y las claves de cifrado mediante un gestor seguro. El worker conserva los siete respaldos diarios más recientes de la base en `data/backups/`. Incluye también los volúmenes opcionales que uses.

### 🌿 Git, sin salir del editor

- Un repositorio Git por proyecto, activado con un clic: **hitos** con mensaje, ramas, restauración de un archivo o vuelta a un punto anterior.
- Remotos por HTTPS (GitHub, GitLab, Bitbucket…) y un **Gitea local** opcional para trabajar en red sin salir de tu computador. Clona proyectos desde una URL.
- El módulo Git distingue entre líder y miembro. Para trabajar con borradores y aprobar cambios desde la interfaz, usa **Revisiones**.

## <a name="equipo"></a>👥 Colaboración por proyecto

### Invitar a una persona

En **Mis proyectos**, pulsa **Invitar a colaborar** en la fila o tarjeta del proyecto. Elige el método e introduce el correo. Si la persona ya tiene cuenta, conserva su contraseña al recibir acceso a otro proyecto.

| Método | Qué recibe la persona |
|---|---|
| Código de registro | Le compartes el enlace y un código de un solo uso. Dispone de siete días para registrarse con el correo indicado y elegir su clave. |
| Clave provisional | Le compartes por privado el enlace y la clave. Tiene siete días para entrar y cambiarla. Tras la cuenta regresiva, debe ingresar de nuevo. |
| Enviar por correo | El servidor envía las instrucciones personalizadas. Esta opción aparece al habilitar [SMTP y HTTPS](#correo). |

> [!IMPORTANT]
> Las cuentas creadas mediante **Invitar a colaborar** ven los proyectos que se les asignan. **Ajustes → Crear código general** da acceso a todos los proyectos de la instalación. Las cuentas generales existentes conservan su alcance.

### Revisar y publicar cambios

El dueño edita la versión oficial y administra los permisos en **Revisiones → Permisos del equipo**. El lector consulta el documento. Los miembros y revisores trabajan en borradores privados. Pasa el cursor sobre un avatar para ver quién está conectado, qué archivo tiene abierto y en qué línea trabaja.

1. El colaborador guarda su borrador, pulsa **Enviar a revisión** y resume los cambios.
2. El dueño u otro revisor compara los archivos, deja comentarios y resuelve los conflictos. También puede pedir correcciones.
3. Pulsa **Compilar integración**, compara los PDF y elige **Aprobar y fusionar**. Si cambia la propuesta o el documento oficial, vuelve a revisar y compilar.

Consulta la [guía de revisión editorial](docs/revision-editorial.md) para conocer el flujo de aprobación y reversión.

### Coordinar reuniones

Abre **Reuniones → Nueva reunión**, elige el proyecto, las fechas, el intervalo horario y la duración. Pulsa **Convocar al equipo**. Cada integrante marca sus bloques y elige **Guardar disponibilidad** o **No puedo en estos horarios**. El organizador o el dueño puede confirmar un horario o cancelar la convocatoria.

La campana reúne las convocatorias, las confirmaciones, las cancelaciones y los cambios pendientes de revisión. **Compartir enlace** permite distribuir la convocatoria manualmente. Estas funciones operan dentro de la red local aunque el correo esté desactivado.

### <a name="correo"></a>Correo opcional

Para enviar invitaciones y avisos de reunión, configura una URL HTTPS accesible por el equipo y completa estas variables en el `.env` del servidor.

| Variable | Valor |
|---|---|
| `LATEX_SMTP_ACTIVO` | `1` para habilitar el envío. Por defecto está desactivado. |
| `LATEX_SMTP_HOST` y `LATEX_SMTP_PORT` | Servidor SMTP y puerto. Usa `465` para TLS directo o `587` para STARTTLS. |
| `LATEX_SMTP_USER` y `LATEX_SMTP_PASS` | Dirección del remitente y contraseña SMTP |
| `LATEX_SMTP_CA_BASE64` | Certificado de la autoridad privada en base64, si corresponde |

Aplica los cambios con `python coordinador.py 1`. Las convocatorias se encolan automáticamente para los demás integrantes activos del proyecto. Para una invitación individual, elige **Enviar por correo**.

## Herramientas de investigación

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

El coordinador genera el `.env` del servidor. Consulta [las variables disponibles](.env.example). Desde **Ajustes** puedes configurar los proveedores de IA y la sincronización opcional con Neon o Supabase. La colaboración en una misma instalación utiliza PostgreSQL local.

| Variable | Para qué| Variable | Para qué | Valor de ejemplo |
|---|---|---|
| `LATEX_PORT` | Puerto de la interfaz | `8765` |
| `LATEX_BIND` | Interfaz de escucha: `127.0.0.1` solo en este computador | `127.0.0.1` |
| `LATEX_URL` | URL con la que llega el navegador (cookies seguras) | `http://localhost:8765` |
| `LATEX_LAN_URL` · `LATEX_LAN_PORT` | Dirección y puerto del equipo, gestionados con la opción 6 | `https://editor.local:8766` · `8766` |
| `LATEX_LAN_BIND` | Interfaz IPv4 del perfil LAN | `0.0.0.0` |
| `POSTGRES_USER`| `POSTGRES_USER` · `POSTGRES_PASSWORD` · `POSTGRES_DB` | Base de datos local | `latex` · — · `latex_local` |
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

Compose incluye tres perfiles opcionales. El coordinador administra `lan` con la opción 6. Puedes activar los otros dos por separado.

```bash
docker compose --profile team up -d      # Gitea local: Git en tu propia red
docker compose --profile local-ai up -d # Ollama: modelos de IA en tu equipo
```

El perfil `local-ai` publica Ollama en `127.0.0.1:11434`; añade el proveedor en **Ajustes › Asistente de IA** con la dirección `http://host.docker.internal:11434/v1`.

</details>

## <a name="arquitectura"></a>🧱 Arquitectura

~~~text
Navegador local ────────────────────┐
                                    ├─ web ── latex-engine ── projects/
Navegador del equipo ── Caddy (LAN) ┘   │
                                        ├─ PostgreSQL ── worker
                                        └─ data/          └─ respaldos, Git y avisos
~~~

| Pieza | Tecnología | Qué hace |
|---|---|---|
| `web` | Next.js 16 · React 19 | Cuentas, proyectos, edición, revisiones, reuniones y API de terminal |
| `latex-engine` | Python · FastAPI · TeX Live | Escritura de documentos, compilación, SyncTeX y comparación de borradores |
| `worker` | Node.js | Respaldos, commits automáticos, sincronización y cola de correo opcional |
| `db` | PostgreSQL 17 | Cuentas, permisos, categorías, reuniones y datos de la aplicación |
| `lan` | Caddy | Acceso opcional desde otros equipos por HTTP o HTTPS |

**SafeStore** es la puerta única a los archivos del proyecto: comprueba la revisión antes de escribir, guarda el respaldo de cada versión y reemplaza el archivo de forma atómica. Un conflicto nunca provoca una sobrescritura silenciosa.

## <a name="privacidad"></a>🔒 Privacidad y seguridad

- **Local por defecto.** La web escucha en `127.0.0.1`. Usa la [opción de red](#red) para compartir el acceso.
- **Sin CDN.** Las fuentes, el editor y el visor PDF se sirven desde tu instalación.
- **Servicios opcionales.** Las consultas de DOI, la IA remota, Git remoto, el correo y la sincronización externa pueden enviar datos a los servicios configurados. Revisa sus permisos antes de compartir documentos sensibles.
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

Con Docker puedes usar `make cli CMD="list"`. El [MCP del motor clásico](docs/mcp.md) y el [MCP por proyecto](skills/latex-local-proyecto/SKILL.md) ofrecen dos formas de integración.

### MCP por proyecto

1. Abre el artículo y elige **MCP** en el menú lateral. Crea una clave para ese proyecto con lectura, escritura o compilación. Elige entre 1 y 365 días de vigencia y entre 1 y 120 solicitudes por minuto. Guarda la clave al crearla. Como colaborador necesitas aprobación y trabajas en un borrador privado.
2. Descarga el script y el perfil para Codex, Claude Code, Cursor u otro cliente MCP. Integra el fragmento en tu configuración y guarda el secreto en la variable individual indicada en el panel. Los perfiles descargados no incluyen claves. Activa solo el perfil del artículo que vas a editar.
3. Desde **MCP** puedes revocar el acceso y consultar las últimas 50 operaciones. Las claves antiguas conservan sus permisos y vigencia. Para cambiar los permisos crea otra clave y revoca la anterior.

#### Archivos, Git y revisión por MCP

El panel ofrece permisos adicionales desactivados por defecto. Las claves anteriores no los reciben automáticamente. Para habilitarlos crea una clave nueva, actualiza el script del cliente y revoca la anterior cuando hayas comprobado la conexión.

| Permiso adicional | Operaciones |
|---|---|
| Imágenes | Crear y reemplazar PNG, JPEG, WebP y PDF de hasta 20 MiB mediante `upload_image` |
| Eliminar archivos | `delete_file` exige la revisión y devuelve el identificador de respaldo. El archivo principal está protegido. |
| Git lectura | Estado, diferencias, commits y ramas del proyecto |
| Git escritura | Crear y activar ramas, commit y push. Requiere lectura de Git y escritura de archivos. Para cambiar a otra rama o hacer pull añade imágenes y eliminación. |
| Propuestas y pull requests | El colaborador envía su borrador a revisión. El administrador puede abrir y consultar PR de GitHub del remoto `origin` del proyecto. |
| Aprobar y fusionar | Requiere los permisos anteriores y escritura. Para integrar propuestas internas habilita también compilación. |

Con escritura puedes crear carpetas con `create_folder`. Para incorporar una imagen nueva usa `revision="missing"`. Para reemplazarla o eliminarla obtén primero la revisión mediante `file_state`. Envía el contenido en base64 o define `LATEX_MCP_UPLOAD_DIR` en el cliente con una carpeta exclusiva de imágenes. El argumento `source` es relativo a esa carpeta.

El administrador debe activar Git en el proyecto. Los cambios de rama afectan al equipo. Revisa `git_status` y `git_diff` antes de `git_commit`, que incluye todos los cambios. `git_push` publica la rama actual y `git_pull` solo permite avance rápido con el árbol limpio. Para crear un PR publica primero la rama, configura GitHub por HTTPS y autoriza los permisos necesarios en ese repositorio. Tras fusionar en GitHub sincroniza la rama de destino. El motor rechaza por MCP cambios de configuración, enlaces y repositorios vinculados a carpetas externas.

Los colaboradores trabajan en borradores privados. Usa `submit_proposal` para enviarlos al administrador, que compara los cambios, resuelve conflictos, compila y aprueba. No se les concede acceso directo al repositorio oficial.

**Configuración manual sin perfil**

1. Crea la clave desde el proyecto.
2. En el equipo donde se ejecuta tu cliente MCP, instala `python -m pip install "mcp[cli]==2.4.0"`. Configura el cliente para ejecutar `python` con la ruta absoluta de [tools/mcp_local.py](tools/mcp_local.py).
3. Define `LATEX_LOCAL_API_KEY` en el entorno del cliente. En Windows también puedes usar la credencial genérica `latex-local-proyecto` con `win32cred` disponible. El destino predeterminado es `http://127.0.0.1:8765`. Desde otro equipo define `LATEX_LOCAL_URL` con HTTPS y un certificado de confianza.

El cliente lee la revisión antes de guardar y compila el archivo principal configurado. Consulta la [skill y el ejemplo de configuración](skills/latex-local-proyecto/SKILL.md) para usar las herramientas.

## <a name="desarrollo"></a>🧑‍💻 Desarrollo

El repositorio organiza las aplicaciones y sus módulos compartidos de esta forma.

```
apps/latex-engine   motor: backend/, editor clásico, CLI, MCP y pruebas
apps/web            aplicación Next.js (features/ por módulo, app/api/ por recurso)
apps/worker         trabajos en segundo plano
packages/           contracts · latex-logic · sync · tablero-logic · correo
infra/              Dockerfiles y composición
coordinador.py      instalación y operación de toda la pila
```

```bash
npm ci
npm run typecheck
npm test
bash scripts/test.sh                 # coordinador y motor con Python, Node y TeX
node scripts/test-equipo.cjs         # PostgreSQL temporal en Docker y correo simulado
python scripts/test-mcp-local.py     # cliente MCP frente a un servidor de prueba
```

La CI ejecuta la suite en Ubuntu con TeX Live instalado y construye la imagen del motor en cada cambio. Las reglas del proyecto: todo guardado pasa por `SafeStore`, las pruebas usan carpetas temporales y datos sintéticos, las dependencias de interfaz se sirven localmente y nunca se incorporan documentos personales al repositorio. Detalle en [CONTRIBUTING.md](CONTRIBUTING.md).

## <a name="documentacion"></a>📚 Documentación

| Documento | Contenido |
|---|---|
| [docs/planificacion/](docs/planificacion/README.md) | Planificación completa del rediseño 2.0: visión, arquitectura, decisiones (ADR), riesgos, PRD por etapa y registro de actualizaciones |
| [docs/funcionalidades.md](docs/funcionalidades.md) | Demostraciones animadas de las herramientas bibliográficas y del historial |
| [Revisión editorial](docs/revision-editorial.md) | Permisos, conflictos, aprobación y reversión |
| [Migración desde Coolify](docs/migracion-coolify-local.md) | Adaptaciones por commit y pruebas reproducibles |
| [MCP por proyecto](skills/latex-local-proyecto/SKILL.md) | Cliente con clave revocable |
| [docs/mcp.md](docs/mcp.md) | Servidor MCP |
| [docs/catalog.md](docs/catalog.md) | Catálogo opcional de referencias BibTeX |
| [docs/privacy.md](docs/privacy.md) · [docs/publishing.md](docs/publishing.md) | Revisión de privacidad de la distribución y guía para publicar tu propia copia |
| [`.env.example`](.env.example) · [CONTRIBUTING.md](CONTRIBUTING.md) | Variables de la instalación y reglas para contribuir |

## <a name="agradecimientos"></a>🙏 Agradecimientos

- **Emilio ([@efloresaraya](https://github.com/efloresaraya))** tuvo la idea de LaTeX Local y construyó el proyecto original, [`efloresaraya/latex-local`](https://github.com/efloresaraya/latex-local): el motor en Python, el editor clásico, SafeStore, las herramientas bibliográficas y sus demostraciones animadas. Este repositorio parte de ahí y conserva su licencia. **Gracias, Emilio: sin tu idea nada de esto existiría.**
- **Fernando Ramírez ([@cenarius1985](https://github.com/cenarius1985))** mantiene este fork: el rediseño 2.0 (Docker, plataforma web, Git, plantillas, tablero, asistente de IA, carga y migración de proyectos, Papers) y su documentación de planificación.
- El validador de DOI proviene del proyecto **Validador DOI2BIB** (MIT).
- LaTeX Local se apoya en el trabajo de muchas comunidades: [TeX Live](https://www.tug.org/texlive/) y `latexmk`, [CodeMirror 6](https://codemirror.net/), [PDF.js](https://mozilla.github.io/pdf.js/), [Next.js](https://nextjs.org/), [React](https://react.dev/), [Horizon UI](https://horizon-ui.com/), [Tailwind CSS](https://tailwindcss.com/), [FastAPI](https://fastapi.tiangolo.com/), [PostgreSQL](https://www.postgresql.org/), [Docker](https://www.docker.com/), [PyMuPDF](https://pymupdf.readthedocs.io/), [SweetAlert2](https://sweetalert2.github.io/), [Crossref](https://www.crossref.org/) y [DataCite](https://datacite.org/), [Neon](https://neon.tech/), [Supabase](https://supabase.com/), [Gitea](https://gitea.com/), [Ollama](https://ollama.com/), [Caddy](https://caddyserver.com/) y [EasyMDE](https://github.com/Ionaru/easy-markdown-editor).

## 📄 Licencia

[MIT](LICENSE) · © 2026 LaTeX Local contributors. La idea y el proyecto original son de Emilio ([@efloresaraya](https://github.com/efloresaraya)); este fork mantiene la licencia y la atribución. Las bibliotecas incluidas conservan sus [licencias originales](THIRD_PARTY_NOTICES.md).
