# LaTeX Local

Un editor LaTeX en tu navegador, con tus documentos en su carpeta original.

Pensado para tesis, artículos y documentos largos: código y PDF juntos, historial de versiones, respaldos y herramientas bibliográficas. La interfaz está en español y se sirve desde tu propio computador, sin CDN.

![Editor y PDF con el proyecto de ejemplo](docs/editor.png)

**Versión 2.0.0 (en desarrollo, rama `v2`) · Windows, macOS y Linux con Docker · licencia MIT**

La planificación completa del proyecto —PRD por etapa, arquitectura, decisiones y registro de actualizaciones— está en [docs/planificacion/](docs/planificacion/README.md).

## Qué incluye

- Editor con pestañas, autocompletado de citas y referencias, árbol de archivos y esquema del documento.
- Sugerencias automáticas de comandos LaTeX: clic, Enter o Tab insertan el comando y sitúan el cursor dentro de su primer argumento; Esc cierra la lista.
- Compilación mediante `latexmk`, con pdfLaTeX, XeLaTeX, LuaLaTeX y la ruta LaTeX/DVIPS. Compila el documento principal aunque estés editando un capítulo.
- PDF junto al código y navegación desde el PDF a la fuente con doble clic mediante SyncTeX.
- Guardado automático, recuperación de borradores en el navegador y detección de cambios externos.
- Historial con fecha, hora local y comparación de líneas agregadas y eliminadas. Restauración con respaldo del estado anterior.
- Versiones antes y después de las escrituras, instantáneas ZIP y exportación del proyecto.
- Búsqueda de DOI: primero en los `.bib` locales; opcionalmente, en Crossref y DataCite. Detecta duplicados y muestra el comando `\cite{clave}`.
- Incorporación de BibTeX y organización de entradas citadas y sin citar, con vista previa.
- Unión de N citas simples contiguas o anidadas, sin repetir claves.
- Indicador discreto de etiquetas `\label` sin referencias detectadas.
- Conversión de acentos al escribir en `.tex` y botón para convertir los existentes con vista previa.
- CLI y servidor MCP opcional para integraciones.

## Demostraciones animadas

[Ver las seis demostraciones](docs/funcionalidades.md): agrupar citas, detectar DOI duplicados, marcar etiquetas sin llamadas, comparar versiones y convertir tildes y ñ.

![Unión de citas contiguas y anidadas, sin repetir claves](docs/animations/agrupar-citas.gif)

Las capturas muestran la aplicación funcionando con documentos ficticios. La galería también incluye imágenes estáticas.

## Instalación

### Vía recomendada: el coordinador (Windows, Linux y macOS)

`coordinador.py` instala y opera toda la pila con solo Python 3 estándar (sin dependencias). La opción 1 hace **todo**: verifica que Docker esté instalado — si falta, muestra cómo instalarlo para tu sistema y **se detiene**; si está pero el demonio no corre, intenta abrirlo y espera —, crea las carpetas `projects/` y `data/` si faltan, escribe el `.env` **completo** con secretos aleatorios cortos (letras y números) y la cuenta inicial del dueño (si ya existe un `.env`, completa solo las claves vacías sin tocar el resto), construye las imágenes, levanta los contenedores, espera la salud real de base de datos, motor LaTeX e interfaz, y al final verifica las migraciones, que `latexmk` compile y deja creada la cuenta inicial si no hay ningún dueño.

```bash
python coordinador.py 1        # instalación completa (lo hace todo)
python coordinador.py          # menú interactivo
python coordinador.py 1 --si   # sin preguntas (salvo la de BORRAR)
```

| Opción | Acción |
|---|---|
| 1 | **Instalación completa** (Docker → `.env` completo y carpetas → build → arranque → salud → verificación → cuenta inicial) |
| 2 | Reiniciar servicios y esperar que la web responda |
| 3 | Restablecer credenciales del dueño (super admin): usa el par `SUPER_ADMIN_LATEX_USER` / `SUPER_ADMIN_LATEX_PASS` del `.env` o lo pide por teclado; crea o reactiva la cuenta y cierra sus sesiones. Si restablece la clave inicial `latexlocal`, la aplicación vuelve a pedir cambiarla al entrar |
| 4 | **Eliminar volúmenes**: borra datos reales de la base, Gitea y Ollama; exige escribir `BORRAR`. Tus carpetas `projects/` y `data/` del host **no** se tocan |
| 5 | Estado y diagnóstico: contenedores, sondas de los 3 servicios, migraciones, cuentas dueño y si alguna tiene pendiente cambiar la clave inicial |

La primera construcción descarga la imagen de TeX Live (cerca de 3 GB): solo ocurre una vez. Al terminar, abre **http://127.0.0.1:8765** y entra con la cuenta inicial **admin@latex.cl** / **latexlocal**. Esa clave es pública, así que la aplicación te lleva de inmediato a cambiarla y, hasta hacerlo, no deja usar nada más; después entras con tu clave nueva. En una instalación que ya tiene cuentas nada cambia: siguen valiendo.

### Vía manual (Docker Compose)

```bash
git clone https://github.com/cenarius1985/latex-local.git
cd latex-local
cp .env.example .env      # completa POSTGRES_PASSWORD y LATEX_ENGINE_TOKEN, y APP_ENCRYPTION_KEY
                          # (32 caracteres alfanuméricos o 32 bytes en base64)
mkdir -p data/plantillas   # la biblioteca de plantillas; en Linux, como tu usuario
docker compose up -d --build
```

Por esta vía la cuenta del dueño se crea al abrir la aplicación (el primer usuario registrado es el dueño) o con `python coordinador.py 3`.

Para detenerlo: `docker compose down`; los proyectos quedan en la carpeta `projects/` y sobreviven a reinicios y actualizaciones.

Atajos equivalentes: `make up`, `make down`, `make logs`, `make test`.

### Sin Docker (macOS y Linux)

Necesitas Python 3.10+ y una distribución TeX con `latexmk`, BibTeX y SyncTeX (en macOS, MacTeX; en Linux, TeX Live).

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r apps/latex-engine/requirements.txt
./start.sh
```

### Proyectos de una instalación 0.1.0

El registro de proyectos sigue siendo una carpeta con una subcarpeta por proyecto y su `.latex-local/`: al montar la misma carpeta (o copiarla a `projects/`), el editor la reconoce sin cambios. Las carpetas *vinculadas* con una ruta absoluta del sistema de anfitrión (por ejemplo `D:\tesis`) no son visibles dentro del contenedor: el editor lo indica y la operación se detiene sin guardar en otro lugar. La solución es mover o copiar la carpeta dentro de `projects/` y volver a vincularla, o montar su carpeta con `LATEX_PROJECTS_DIR`.

### Probar con un ejemplo

En otra terminal, desde el repositorio:

```bash
./latex-cli new examples/minimal --name Ejemplo --main main.tex
./latex-cli compile Ejemplo
```

Recarga la página y abre `Ejemplo`. Este material es una demostración; no contiene tesis, artículos privados ni datos experimentales.

### Abrir tus documentos

Usa **Proyectos → Vincular una carpeta existente** e introduce la ruta completa de tu proyecto. También puedes hacerlo desde la terminal:

```bash
./latex-cli new /ruta/a/mi-documento --name MiDocumento --main main.tex
./latex-cli config MiDocumento
./latex-cli compile MiDocumento
```

Los cambios se guardan directamente en la carpeta vinculada. Puedes seleccionar el archivo principal y el motor desde la interfaz. Si una carpeta vinculada deja de estar disponible, el editor detiene las operaciones sobre ella.

## Historial y respaldos

Cada proyecto conserva su historial en **`.latex-local/` dentro de su propia carpeta**. Las escrituras pasan por un almacenamiento con comprobación de revisión, respaldo verificado y reemplazo atómico. Si el archivo cambió desde que se leyó, la API devuelve un conflicto y conserva el borrador para comparar.

Las instantáneas ZIP se generan al abrir la sesión, antes de compilar y periódicamente cada diez minutos para proyectos activos; se evitan instantáneas idénticas. También puedes solicitar un respaldo desde la interfaz. Los auxiliares de compilación van a `.latex-local/build/`; el último PDF compilado correctamente queda junto al archivo principal.

No borres ni edites manualmente `.latex-local/`. Los respaldos ocupan espacio y no tienen una política automática de purga. Al estar en el mismo disco, conviene complementar este historial con una copia externa de tus documentos.

## Referencias

Declara tu bibliografía en el documento, por ejemplo:

```tex
\bibliographystyle{plain}
\bibliography{references}
```

En **Incorporar referencias**, busca un DOI o pega una entrada BibTeX. Revisa los metadatos antes de incorporarlos. Si desmarcas la consulta externa, la búsqueda funciona solo con los archivos locales y el catálogo opcional. Cuando se consulta un servicio externo se envía el DOI, no el contenido del documento; el servicio también recibe los datos normales de conexión.

**Organizar bibliografía** permite colocar las entradas sin citar al final con una vista previa. La numeración final la determina el estilo bibliográfico: con IEEEtran sigue la primera aparición de las citas, no la posición física del `.bib`.

El catálogo inicial está vacío. Para compartir referencias entre proyectos, consulta [el formato del catálogo](docs/catalog.md). Los registros de las pruebas son sintéticos.

## Configuración opcional

Todas las variables viven en `.env` (copia `.env.example`); ninguna se versiona con valores sensibles.

| Variable | Uso | Predeterminado |
| --- | --- | --- |
| `LATEX_PORT` | Puerto publicado en el host | `8765` |
| `LATEX_BIND` | Interfaz de escucha del puerto | `127.0.0.1` |
| `LATEX_ALLOWED_HOSTS` | Hosts adicionales aceptados por el motor (coma separada) | solo locales |
| `LATEX_PROJECTS_DIR` | Carpeta del host con los proyectos | `./projects` |
| `LATEX_DATA_DIR` | Datos de la aplicación (desde la Etapa 1) | `./data` |
| `LATEX_UID` / `LATEX_GID` | Usuario del contenedor (Linux) | `1000` / `1000` |
| `TZ` | Zona horaria | `UTC` |
| `LATEX_PYTHON` | Ejecutable Python (instalación sin Docker) | `.venv` o `python3` |
| `LATEX_CONFIG_FILE` | Archivo de preferencias | `workspace.json` junto a los proyectos |
| `LATEX_REFERENCE_CATALOG` | Catálogo BibTeX opcional | Catálogo vacío incluido |

En el contenedor, `LATEX_PROJECTS_DIR` apunta siempre a `/data/projects`, que es la carpeta montada; las carpetas vinculadas deben estar dentro de ella.

La cuenta inicial del dueño vive en la sección **super admin** del `.env` (`SUPER_ADMIN_LATEX_USER` / `SUPER_ADMIN_LATEX_PASS`, con `admin@latex.cl` / `latexlocal` de fábrica): la instalación la crea y la opción 3 del coordinador la restablece. Como esa clave es pública, la aplicación obliga a cambiarla en el primer ingreso; después se cambia cuando quieras desde **Ajustes › Cuenta**.

## Uso desde terminal e integraciones

```bash
./latex-cli --help
./latex-cli list
./latex-cli tree MiDocumento
./latex-cli read MiDocumento main.tex
```

La escritura por CLI reemplaza el archivo completo y conserva versiones. Lee primero el contenido; la API web exige además la revisión de origen para evitar sobrescrituras por concurrencia. El servidor MCP es opcional: [configuración](docs/mcp.md).

## Desarrollo y pruebas

El código vive en un monorepo: el motor LaTeX está en `apps/latex-engine` (Python), la aplicación web en `apps/web` (desde la Etapa 1) y la lógica compartida en `packages/`. La vía simple es ejecutar la suite dentro del contenedor:

```bash
make test          # pytest y pruebas de interfaz dentro del motor
```

Sin Docker, necesitas Node.js 18+ para las pruebas de los módulos del navegador y una instalación TeX con IEEEtran para las pruebas de integración:

```bash
source .venv/bin/activate
python -m pip install -r apps/latex-engine/requirements-dev.txt
./scripts/test.sh
```

Las pruebas ejercitan respaldos, conflictos, restauración, referencias, compilación real, SyncTeX, citas, acentos y detección de etiquetas. Usan directorios temporales y un catálogo sintético. El workflow incluido (`.github/workflows/ci.yml`) ejecuta la suite en Ubuntu y construye la imagen del motor. Consulta [CONTRIBUTING.md](CONTRIBUTING.md).

## Alcance y publicación

Esta es una aplicación local para una persona, sin cuentas ni colaboración simultánea. El lanzador escucha en `127.0.0.1`; no está preparada para exponerse a Internet ni a una red compartida. El analizador de citas y etiquetas cubre comandos habituales y no sustituye la expansión completa de macros de TeX.

Este repositorio distribuye únicamente el editor, documentación, bibliotecas de interfaz y ejemplos. No incluye proyectos personales, registros, preferencias, respaldos ni bibliografías de investigación. Antes de publicar tu propia copia, revisa [la guía de publicación](docs/publishing.md).

## Licencia

[MIT](LICENSE), copyright 2026 LaTeX Local contributors. Las bibliotecas incluidas conservan sus [licencias originales](THIRD_PARTY_NOTICES.md).
