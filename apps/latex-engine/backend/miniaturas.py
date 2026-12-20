"""Miniatura de la primera página del PDF de un proyecto, para la vista de proyectos.

La imagen se genera con PyMuPDF a partir del PDF compilado del archivo principal
y se guarda en una caché temporal fuera del proyecto: un proyecto nunca recibe
un archivo por culpa de la vista previa, y nada de esto entra en sus respaldos.
La caché se rehace cuando cambia el PDF (fecha y tamaño) y se pierde sin daño
si el contenedor se reinicia.
"""
import hashlib
import os
import tempfile
from pathlib import Path

import pymupdf

ANCHO = 480  # píxeles; la tarjeta la muestra recortada y a este ancho no se ve borrosa


def carpeta_cache() -> Path:
    base = Path(tempfile.gettempdir()) / 'latex-miniaturas'
    base.mkdir(parents=True, exist_ok=True)
    return base


def miniatura(pdf: Path) -> Path | None:
    """PNG de la primera página, o None si el PDF no se puede leer."""
    try:
        estado = pdf.stat()
    except OSError:
        return None
    carpeta = carpeta_cache()
    prefijo = hashlib.sha1(str(pdf.resolve()).encode('utf-8')).hexdigest()[:16]
    destino = carpeta / f'{prefijo}-{estado.st_mtime_ns}-{estado.st_size}.png'
    if destino.is_file():
        return destino
    # Se escribe aparte y se pone en su sitio de una vez: dos tarjetas que piden
    # la misma miniatura a la vez nunca leen un archivo a medias. El nombre lleva
    # punto inicial para que la limpieza de abajo no lo tome por versión vieja.
    temporal = destino.with_name(f'.{destino.name}.{os.getpid()}.tmp.png')
    try:
        with pymupdf.open(pdf) as documento:
            pagina = documento.load_page(0)
            zoom = ANCHO / pagina.rect.width
            pixmap = pagina.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), alpha=False)
            pixmap.save(temporal)
        temporal.replace(destino)
    except Exception:
        # Un PDF a medias (compilación interrumpida) no es un fallo de la vista.
        temporal.unlink(missing_ok=True)
        return None
    # La versión anterior del mismo PDF ya no se va a pedir.
    for viejo in carpeta.glob(f'{prefijo}-*.png'):
        if viejo != destino:
            viejo.unlink(missing_ok=True)
    return destino
