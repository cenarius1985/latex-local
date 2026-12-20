"""Biblioteca de plantillas: importar ZIP (por ejemplo de Overleaf),
detectar archivo principal y motor, usarlas en proyectos y compartirlas.

Las plantillas viven en LATEX_TEMPLATES_DIR (volumen app-data). Una carpeta
por plantilla con sus fuentes y un meta.json con sus metadatos; la vista
previa compilada y la miniatura se generan bajo demanda y se conservan.
"""
import io
import json
import re
import shutil
import uuid
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from safety import SafeStore, atomic_write

LIMITE_DESMPEGADO = 500_000_000
LIMITE_ARCHIVOS = 2000


class PlantillaError(Exception):
    pass


def carpeta_plantillas():
    base = Path(__import__('os').environ.get('LATEX_TEMPLATES_DIR', '/data/plantillas'))
    base.mkdir(parents=True, exist_ok=True)
    return base


def _carpeta(identificador: str) -> Path:
    if not re.fullmatch(r'[0-9a-f]{32}', identificador):
        raise PlantillaError('Identificador de plantilla inválido')
    return carpeta_plantillas() / identificador


def detectar_principal(carpeta: Path) -> list[str]:
    """Archivos .tex de la raíz con \\documentclass; el comentario mágico manda."""
    candidatos = []
    for tex in sorted(carpeta.glob('*.tex')):
        texto = tex.read_text(errors='replace')
        if re.search(r'\\documentclass', texto):
            candidatos.append(tex.name)
    magicos = [t for t in candidatos if re.match(r'\s*%\s*!TeX\s+root', (carpeta / t).read_text(errors='replace'))]
    return magicos or candidatos


def detectar_motor(carpeta: Path, principal: str) -> str:
    texto = (carpeta / principal).read_text(errors='replace') if (carpeta / principal).exists() else ''
    # La pista más fuerte: el comentario mágico % !TeX program.
    magico = re.search(r'%\s*!TeX\s+program\s*=\s*(\S+)', texto)
    if magico:
        programa = magico[1].lower()
        for motor in ('xelatex', 'lualatex', 'pdflatex'):
            if motor in programa:
                return motor
    todos = '\n'.join(p.read_text(errors='replace') for p in list(carpeta.rglob('*.tex'))[:50])
    if 'fontspec' in todos or re.search(r'\\setmainfont|\\setsansfont|\\newfontfamily', todos):
        return 'xelatex'
    if re.search(r'\\directlua|luacode|\\luaexec', todos):
        return 'lualatex'
    return 'pdflatex'


def _ignorable(nombre: str) -> bool:
    """Lo que agregan los compresores de escritorio y no es parte de la plantilla."""
    partes = Path(nombre).parts
    return partes[0] == '__MACOSX' or partes[-1] == '.DS_Store'


def importar_zip(datos: bytes, nombre: str, descripcion: str = '', etiquetas=None) -> dict:
    """Valida el ZIP por completo antes de escribir nada (RF-E3-02)."""
    if not nombre.strip():
        raise PlantillaError('La plantilla necesita un nombre')
    etiquetas = etiquetas or []
    try:
        archivo = zipfile.ZipFile(io.BytesIO(datos))
    except zipfile.BadZipFile as error:
        raise PlantillaError('El archivo no es un ZIP válido') from error
    infos = [i for i in archivo.infolist() if not i.is_dir()]
    if sum(i.file_size for i in infos) > LIMITE_DESMPEGADO:
        raise PlantillaError('El ZIP excede 500 MB descomprimidos')
    # Se descartan antes de todo: si se contaran, la carpeta __MACOSX de un ZIP
    # hecho en macOS rompería la detección de la carpeta contenedora.
    infos = [i for i in infos if not _ignorable(i.filename)]
    if not infos:
        raise PlantillaError('El ZIP está vacío')
    if len(infos) > LIMITE_ARCHIVOS:
        raise PlantillaError('El ZIP contiene demasiados archivos (máximo 2000)')
    nombres = []
    for info in infos:
        ruta = Path(info.filename)
        if ruta.is_absolute() or '..' in ruta.parts:
            raise PlantillaError('El ZIP contiene rutas que escapan de su carpeta; no se importa')
        # Los enlaces simbólicos de un ZIP viajan como entradas externas: si la
        # información lo declara, se rechaza.
        if (info.external_attr >> 16) & 0o170000 == 0o120000:
            raise PlantillaError('El ZIP contiene enlaces simbólicos; no se importa')
        nombres.append(info.filename)

    identificador = uuid.uuid4().hex
    destino = carpeta_plantillas() / identificador
    destino.mkdir(parents=True)
    # La carpeta contenedora de Overleaf se disuelve: todo pasa a la raíz.
    # Solo es contenedora si hay archivos debajo de ella: un ZIP con un único
    # archivo suelto en la raíz no tiene carpeta que disolver.
    raiz_comun = Path(nombres[0]).parts[0] if nombres else ''
    es_contenedora = bool(raiz_comun) and all(n.startswith(raiz_comun + '/') or n == raiz_comun for n in nombres) \
        and any(n.startswith(raiz_comun + '/') for n in nombres)
    try:
        for info in infos:
            ruta = Path(info.filename)
            relativa = Path(*ruta.parts[1:]) if es_contenedora else ruta
            if not str(relativa):
                continue
            destino_final = destino / relativa
            destino_final.parent.mkdir(parents=True, exist_ok=True)
            destino_final.write_bytes(archivo.read(info))
    except Exception:
        shutil.rmtree(destino, ignore_errors=True)
        raise
    candidatos = detectar_principal(destino)
    if not candidatos:
        shutil.rmtree(destino, ignore_errors=True)
        raise PlantillaError('Ningún .tex de la raíz declara \\documentclass: no parece una plantilla LaTeX')
    principal = candidatos[0]
    motor = detectar_motor(destino, principal)
    meta = {
        'id': identificador,
        'nombre': nombre.strip(),
        'descripcion': descripcion.strip(),
        'etiquetas': etiquetas,
        'licencia': '',
        'origen': 'overleaf',
        'archivo_principal': principal,
        'motor': motor,
        'candidatos': candidatos,
        'archivos': len(nombres),
        'tamano_bytes': len(datos),
        'veces_usada': 0,
        'creado_en': datetime.now(timezone.utc).isoformat(),
    }
    atomic_write(destino / 'meta.json', json.dumps(meta, ensure_ascii=False, indent=2).encode())
    return meta


def listar() -> list[dict]:
    resultado = []
    for carpeta in sorted(carpeta_plantillas().iterdir()):
        meta = carpeta / 'meta.json'
        if meta.is_file():
            try:
                datos = json.loads(meta.read_text())
                datos['vista_previa'] = bool((carpeta / 'miniatura.png').is_file())
                resultado.append(datos)
            except (json.JSONDecodeError, OSError):
                continue
    return resultado


def ver(identificador: str) -> dict:
    meta = _carpeta(identificador) / 'meta.json'
    if not meta.is_file():
        raise FileNotFoundError('Plantilla no encontrada')
    return json.loads(meta.read_text())


def actualizar_meta(identificador: str, cambios: dict) -> dict:
    carpeta = _carpeta(identificador)
    datos = ver(identificador)
    for campo in ('nombre', 'descripcion', 'etiquetas', 'licencia', 'archivo_principal'):
        if campo in cambios and cambios[campo] is not None:
            datos[campo] = cambios[campo]
    atomic_write(carpeta / 'meta.json', json.dumps(datos, ensure_ascii=False, indent=2).encode())
    return datos


def eliminar(identificador: str) -> dict:
    shutil.rmtree(_carpeta(identificador))
    return {'ok': True}


def usar(identificador: str, nombre_proyecto: str, registro_proyectos: Path) -> dict:
    """Copia la plantilla sin modificarla a un proyecto nuevo (RF-E3-13)."""
    origen = _carpeta(identificador)
    datos = ver(identificador)
    destino = registro_proyectos / nombre_proyecto
    if destino.exists():
        raise PlantillaError('Ya existe un proyecto con ese nombre')
    shutil.copytree(
        origen, destino,
        ignore=shutil.ignore_patterns('meta.json', 'miniatura.png', 'preview.pdf', '.latex-local'),
    )
    (destino / 'config.json').write_text(json.dumps({
        'engine': datos['motor'],
        'mode': 'final',
        'passes': 1,
        'main_file': datos['archivo_principal'],
        'linked_path': '',
    }))
    SafeStore(destino).snapshot('creado desde plantilla ' + datos['nombre'], True)
    datos['veces_usada'] = datos.get('veces_usada', 0) + 1
    atomic_write(origen / 'meta.json', json.dumps(datos, ensure_ascii=False, indent=2).encode())
    return {'ok': True, 'nombre': nombre_proyecto, 'main_file': datos['archivo_principal'], 'motor': datos['motor']}


def anadir_a_proyecto(identificador: str, store: SafeStore, subcarpeta: str) -> dict:
    """Copia los archivos a una subcarpeta del proyecto, sin sobrescribir (RF-E3-07)."""
    origen = _carpeta(identificador)
    datos = ver(identificador)
    copiados, omitidos = [], []
    for ruta in sorted(origen.rglob('*')):
        if ruta.is_dir() or ruta.name in {'meta.json', 'miniatura.png', 'preview.pdf'}:
            continue
        relativa = subcarpeta.rstrip('/') + '/' + ruta.relative_to(origen).as_posix()
        try:
            store.write_bytes(relativa, ruta.read_bytes(), 'missing', 'añadido desde plantilla ' + datos['nombre'])
            copiados.append(relativa)
        except Exception:
            omitidos.append(relativa)
    return {'ok': True, 'copiados': copiados, 'omitidos': omitidos}


def guardar_desde_proyecto(store: SafeStore, nombre: str, descripcion: str, etiquetas=None) -> dict:
    """Convierte un proyecto propio en plantilla (RF-E3-09), sin auxiliares."""
    etiquetas = etiquetas or []
    identificador = uuid.uuid4().hex
    destino = carpeta_plantillas() / identificador
    destino.mkdir(parents=True)
    candidatos = []
    for ruta in store.files():
        relativa = ruta.relative_to(store.root).as_posix()
        (destino / relativa).parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(ruta, destino / relativa)
        if ruta.suffix == '.tex' and ruta.parent == store.root and re.search(r'\\documentclass', ruta.read_text(errors='replace')):
            candidatos.append(ruta.name)
    principal = candidatos[0] if len(candidatos) == 1 else 'main.tex'
    meta = {
        'id': identificador,
        'nombre': nombre.strip(),
        'descripcion': descripcion.strip(),
        'etiquetas': etiquetas,
        'licencia': '',
        'origen': 'propia',
        'archivo_principal': principal,
        'motor': detectar_motor(destino, principal),
        'candidatos': candidatos or [principal],
        'archivos': len(list(destino.rglob('*'))) ,
        'tamano_bytes': sum(p.stat().st_size for p in destino.rglob('*') if p.is_file()),
        'veces_usada': 0,
        'creado_en': datetime.now(timezone.utc).isoformat(),
    }
    atomic_write(destino / 'meta.json', json.dumps(meta, ensure_ascii=False, indent=2).encode())
    return meta


def exportar(identificador: str) -> bytes:
    """ZIP de la plantilla con sus fuentes, sin metadatos internos."""
    origen = _carpeta(identificador)
    datos = ver(identificador)
    bufer = io.BytesIO()
    with zipfile.ZipFile(bufer, 'w', zipfile.ZIP_DEFLATED) as archivo:
        for ruta in sorted(origen.rglob('*')):
            if ruta.is_dir() or ruta.name in {'meta.json', 'miniatura.png', 'preview.pdf'}:
                continue
            archivo.writestr(ruta.relative_to(origen).as_posix(), ruta.read_bytes())
        archivo.writestr(
            'PLANTILLA_MANIFIESTO.json',
            json.dumps({c: datos[c] for c in ('nombre', 'descripcion', 'archivo_principal', 'motor', 'origen')}, ensure_ascii=False, indent=2),
        )
    return bufer.getvalue()


def vista_previa(identificador: str, directorio_temporal: Path) -> dict:
    """Compila la plantilla en una carpeta temporal, sin tocar proyectos.

    Devuelve `success`, `vista_previa` (si quedó imagen para la tarjeta) y la
    cola del registro para explicar un fallo."""
    import asyncio
    from compiler import compile_latex

    origen = _carpeta(identificador)
    datos = ver(identificador)
    trabajo = directorio_temporal / identificador
    if trabajo.exists():
        shutil.rmtree(trabajo)
    shutil.copytree(origen, trabajo, ignore=shutil.ignore_patterns('meta.json', 'miniatura.png', 'preview.pdf', '.latex-local'))
    principal = datos['archivo_principal']
    if not (trabajo / principal).exists() and datos.get('candidatos'):
        principal = datos['candidatos'][0]
    try:
        resultado = asyncio.run(compile_latex(trabajo, principal, datos['motor'], 'final', 1))
        if resultado.success:
            # El PDF compilado se publica junto al principal, dentro de la copia de trabajo.
            shutil.copyfile(trabajo / (Path(principal).stem + '.pdf'), origen / 'preview.pdf')
            _miniatura(origen)
        else:
            # Una vista previa vieja no debe seguir diciendo que la plantilla compila.
            for viejo in ('preview.pdf', 'miniatura.png'):
                (origen / viejo).unlink(missing_ok=True)
    finally:
        shutil.rmtree(trabajo, ignore_errors=True)
    return {'success': resultado.success, 'vista_previa': resultado.success,
            'log': resultado.log[-4000:], 'diagnostics': resultado.diagnostics}


def _miniatura(carpeta: Path) -> None:
    import pymupdf

    pdf = carpeta / 'preview.pdf'
    if not pdf.is_file():
        return
    with pymupdf.open(pdf) as documento:
        pagina = documento.load_page(0)
        pix = pagina.get_pixmap(matrix=pymupdf.Matrix(0.5, 0.5))
        pix.save(carpeta / 'miniatura.png')


DEMOSTRACIONES = {
    'articulo': (r"""\documentclass[12pt,a4paper]{article}
\usepackage[utf8]{inputenc}
\usepackage[T1]{fontenc}
\usepackage[spanish]{babel}
\usepackage{amsmath,amssymb}
\usepackage{graphicx}
\usepackage[margin=2.5cm]{geometry}

\title{Título del artículo}
\author{Nombre Apellido}
\date{\today}

\begin{document}
\maketitle
\begin{abstract}
Resumen del artículo.
\end{abstract}
\section{Introducción}
Escribe aquí tu introducción.
\section{Metodología}
\section{Resultados}
\section{Conclusiones}
\end{document}
""", 'Artículo estándar con resumen y secciones.'),
    'tesis': (r"""\documentclass[12pt,a4paper,oneside]{report}
\usepackage[utf8]{inputenc}
\usepackage[T1]{fontenc}
\usepackage[spanish]{babel}
\usepackage{amsmath,amssymb}
\usepackage{graphicx}
\usepackage[margin=2.5cm]{geometry}
\usepackage{hyperref}

\title{Tesis: título provisional}
\author{Nombre Apellido}

\begin{document}
\maketitle
\begin{abstract}
Resumen de la tesis.
\end{abstract}
\tableofcontents
\chapter{Introducción}
\section{Motivación}
\chapter{Marco teórico}
\chapter{Metodología}
\chapter{Resultados}
\chapter{Conclusiones}
\bibliographystyle{plain}
\bibliography{referencias}
\end{document}
""", 'Estructura de tesis por capítulos con bibliografía.'),
    'informe': (r"""\documentclass[11pt,a4paper]{article}
\usepackage[utf8]{inputenc}
\usepackage[T1]{fontenc}
\usepackage[spanish]{babel}
\usepackage[margin=2cm]{geometry}
\usepackage{graphicx}
\usepackage{booktabs}

\title{Informe técnico}
\author{Equipo}
\date{\today}

\begin{document}
\maketitle
\section{Objetivo}
\section{Alcance}
\section{Desarrollo}
\begin{tabular}{ll}
\toprule
Dato & Valor \\
\midrule
A & 1 \\
B & 2 \\
\bottomrule
\end{tabular}
\section{Conclusiones}
\end{document}
""", 'Informe técnico con tablas.'),
    'presentacion': (r"""\documentclass{beamer}
\usetheme{Madrid}
\usepackage[utf8]{inputenc}
\usepackage[spanish]{babel}

\title{Mi presentación}
\author{Autor}
\date{\today}

\begin{document}
\begin{frame}
\titlepage
\end{frame}
\begin{frame}{Contenido}
\tableofcontents
\end{frame}
\section{Introducción}
\begin{frame}{Introducción}
\begin{itemize}
\item Primer punto
\item Segundo punto
\end{itemize}
\end{frame}
\end{document}
""", 'Presentación Beamer lista para usar.'),
}


# Título con el que se muestra cada demostración: la clave sola queda sin tilde.
TITULOS_DEMOSTRACION = {'articulo': 'Artículo', 'informe': 'Informe',
                        'presentacion': 'Presentación', 'tesis': 'Tesis'}


def _corregir_titulo_demostracion(destino: Path, clave: str) -> None:
    """Pone la tilde a una demostración sembrada por una versión anterior
    («Articulo», «Presentacion»). Solo si conserva el título que aquella versión
    escribía: un título cambiado a mano se respeta."""
    meta = destino / 'meta.json'
    try:
        datos = json.loads(meta.read_text(encoding='utf-8'))
    except (json.JSONDecodeError, OSError):
        return
    if datos.get('origen') == 'demostracion' and datos.get('nombre') == 'Demostración · ' + clave.capitalize():
        datos['nombre'] = 'Demostración · ' + TITULOS_DEMOSTRACION[clave]
        atomic_write(meta, json.dumps(datos, ensure_ascii=False, indent=2).encode())


def crear_demostraciones() -> list[dict]:
    """Escribe las plantillas de demostración del proyecto si no hay ninguna.

    Cada una nace con su vista previa compilada: la biblioteca se ve con
    imágenes desde la primera visita (RF-E3-22). Las que ya existen no se
    reescriben; solo se corrige el título sin tilde de las más antiguas."""
    creadas = []
    import tempfile
    for clave, (texto, descripcion) in DEMOSTRACIONES.items():
        identificador = uuid.uuid5(uuid.NAMESPACE_URL, 'latex-local-demo-' + clave).hex
        destino = carpeta_plantillas() / identificador
        if destino.exists():
            _corregir_titulo_demostracion(destino, clave)
            continue
        destino.mkdir(parents=True)
        (destino / 'main.tex').write_text(texto, encoding='utf-8')
        meta = {
            'id': identificador,
            'nombre': 'Demostración · ' + TITULOS_DEMOSTRACION[clave],
            'descripcion': descripcion,
            'etiquetas': ['demostración'],
            'licencia': 'MIT (proyecto LaTeX Local)',
            'origen': 'demostracion',
            'archivo_principal': 'main.tex',
            'motor': detectar_motor(destino, 'main.tex'),
            'candidatos': ['main.tex'],
            'archivos': 1,
            'tamano_bytes': len(texto.encode()),
            'veces_usada': 0,
            'creado_en': datetime.now(timezone.utc).isoformat(),
        }
        atomic_write(destino / 'meta.json', json.dumps(meta, ensure_ascii=False, indent=2).encode())
        try:
            vista_previa(identificador, Path(tempfile.gettempdir()) / 'latex-plantillas')
        except (OSError, PlantillaError):
            # Sin vista previa la tarjeta ofrece compilarla; la demostración sigue disponible.
            pass
        creadas.append(meta)
    return creadas
