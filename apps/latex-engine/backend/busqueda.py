"""Búsqueda en todo el proyecto: por nombre de archivo y por texto, literal y
sin distinguir mayúsculas ni acentos. Solo lee; nunca escribe."""
import re
import unicodedata
from pathlib import Path

from references import comments
from safety import TEXT_EXTENSIONS

MIN_QUERY = 2
MAX_QUERY = 200
MAX_FILES = 2000        # archivos revisados por búsqueda
MAX_BYTES = 200_000_000  # bytes de texto leídos por búsqueda
MAX_FILE_BYTES = 2_000_000
MAX_NAME_HITS = 200
MAX_LINE_HITS = 500
WINDOW = 300            # caracteres que se devuelven de una línea larga


def normalize(text):
    """Comparación sin mayúsculas ni acentos: NFKD, sin marcas combinantes y casefold."""
    decomposed = unicodedata.normalize('NFKD', text)
    return ''.join(ch for ch in decomposed if not unicodedata.combining(ch)).casefold()


def _fold_with_origin(text):
    """El texto normalizado y, para cada uno de sus caracteres, de qué carácter
    original viene. Solo hace falta para recortar una línea larga."""
    out, origin = [], []
    for index, ch in enumerate(text):
        folded = normalize(ch)
        out.append(folded)
        origin.extend([index] * len(folded))
    return ''.join(out), origin


def _line_text(line, terms):
    """La línea sin espacios de los extremos; si es larga, una ventana alrededor del primer acierto."""
    stripped = line.strip()
    if len(stripped) <= WINDOW:
        return stripped
    folded, origin = _fold_with_origin(stripped)
    hits = [folded.find(t) for t in terms]
    first = origin[min(h for h in hits if h >= 0)] if any(h >= 0 for h in hits) else 0
    start = max(0, min(first - WINDOW // 3, len(stripped) - WINDOW))
    return ('…' if start else '') + stripped[start:start + WINDOW] + ('…' if start + WINDOW < len(stripped) else '')


def search(store, query, limit_lines=MAX_LINE_HITS):
    terms = normalize(query).split()
    if not 2 <= len(''.join(terms)) <= MAX_QUERY:
        raise ValueError('Escribe entre 2 y 200 letras para buscar.')
    limit_lines = max(1, min(int(limit_lines), MAX_LINE_HITS))
    names, lines, read_bytes, truncated = [], [], 0, False
    files = sorted(store.files())
    if len(files) > MAX_FILES:
        files, truncated = files[:MAX_FILES], True
    for path in files:
        rel = path.relative_to(store.root).as_posix()
        if all(t in normalize(rel) for t in terms):
            if len(names) < MAX_NAME_HITS:
                names.append(dict(path=rel, size=path.stat().st_size))
            else:
                truncated = True
        if path.suffix.lower() not in TEXT_EXTENSIONS:
            continue
        size = path.stat().st_size
        if size > MAX_FILE_BYTES or read_bytes + size > MAX_BYTES:
            truncated = True
            continue
        read_bytes += size
        try:
            text = path.read_text(encoding='utf-8')
        except (UnicodeDecodeError, OSError):
            continue
        for number, line in enumerate(text.split('\n'), 1):
            if not all(t in normalize(line) for t in terms):
                continue
            if len(lines) >= limit_lines:
                truncated = True
                break
            lines.append(dict(path=rel, line=number, text=_line_text(line, terms)))
    return dict(names=names, lines=lines, truncated=truncated, files=len(files))


MAX_MENCIONES = 50


def donde_se_nombra(store, nombre, excluir=None, limit=MAX_MENCIONES):
    """Líneas de los archivos de texto que nombran `nombre` a la manera de LaTeX,
    sin extensión: \\input{capitulos/marco}, \\includegraphics{.../diagrama}. Tras
    mover o renombrar sirve para avisar de lo que quedó apuntando a la ruta
    anterior; los comentarios no cuentan."""
    # El nombre puede venir precedido de una ruta (\input{capitulos/marco}); lo que no
    # vale es que forme parte de otro nombre (teoria-marco, marco2).
    patron = re.compile(r'(?<![A-Za-z0-9_.\-])' + re.escape(nombre) + r'(?![A-Za-z0-9_\-])')
    hallazgos = []
    for path in sorted(store.files()):
        rel = path.relative_to(store.root).as_posix()
        if rel == excluir or path.suffix.lower() not in TEXT_EXTENSIONS or path.stat().st_size > MAX_FILE_BYTES:
            continue
        try:
            texto = path.read_text(encoding='utf-8')
        except (UnicodeDecodeError, OSError):
            continue
        # comments() conserva líneas y longitud: se busca en el texto sin comentarios.
        for (numero, linea), limpia in zip(enumerate(texto.split('\n'), 1), comments(texto).split('\n')):
            if patron.search(limpia):
                hallazgos.append(dict(path=rel, line=numero, text=linea.strip()[:WINDOW]))
                if len(hallazgos) >= limit:
                    return hallazgos
    return hallazgos


def menciones_de_carpeta(store, folder, limit=MAX_MENCIONES):
    """Lo que nombra alguno de los archivos de `folder` (cada acierto dice cuál)."""
    folder = store.path(folder)  # files() devuelve rutas absolutas
    hallazgos = []
    for path in sorted(store.files()):
        if not path.is_relative_to(folder):
            continue
        for hallazgo in donde_se_nombra(store, path.stem, None, limit - len(hallazgos)):
            hallazgos.append(dict(hallazgo, archivo=path.relative_to(store.root).as_posix()))
        if len(hallazgos) >= limit:
            break
    return hallazgos
