"""Localiza únicamente mensajes del motor, nunca el contenido de los archivos."""
import json
from pathlib import Path

from fastapi.responses import JSONResponse

_CATALOGO = json.loads(Path(__file__).with_name('errores.en.json').read_text(encoding='utf-8'))
_PLANTILLAS = [(k.split('{}'), v) for k, v in _CATALOGO.items() if '{}' in k]


def ingles(texto):
    if not isinstance(texto, str):
        return texto
    if texto in _CATALOGO:
        return _CATALOGO[texto]
    for partes, traduccion in _PLANTILLAS:
        inicio, fin = partes[0], partes[-1]
        if not texto.startswith(inicio) or not texto.endswith(fin) or len(texto) < len(inicio) + len(fin):
            continue
        valor = texto[len(inicio):len(texto) - len(fin)]
        valores = valor.split(partes[1], 1) if len(partes) == 3 else [valor]
        if len(valores) == len(partes) - 1:
            return traduccion.format(*valores)
    return texto


def respuesta_error(request, detalle, estado, headers=None):
    idioma = request.cookies.get('latex_local_idioma')
    if idioma not in ('es', 'en'):
        idioma = request.headers.get('x-latex-language', 'es')
    if idioma == 'en':
        if isinstance(detalle, dict):
            detalle = {k: ingles(v) if k in ('mensaje', 'motivo', 'detail') else v for k, v in detalle.items()}
        else:
            detalle = ingles(detalle)
    respuesta = JSONResponse({'detail': detalle}, status_code=estado, headers=headers)
    respuesta.headers['Content-Language'] = 'en' if idioma == 'en' else 'es'
    respuesta.headers['Cache-Control'] = 'no-store'
    return respuesta
