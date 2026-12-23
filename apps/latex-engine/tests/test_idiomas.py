import json

from starlette.requests import Request
from idiomas import ingles, respuesta_error, _CATALOGO


def test_mensajes_motor():
    for clave, valor in _CATALOGO.items():
        assert clave.count('{}') == valor.count('{}')
        assert ingles(clave.replace('{}', '$archivo{1}.tex')) == valor.replace('{}', '$archivo{1}.tex')
    assert ingles('! LaTeX Error: undefined') == '! LaTeX Error: undefined'


def test_error_estructurado():
    detalle = {'mensaje': 'Hay varios candidatos a archivo principal', 'candidatos': ['Proyecto.tex']}
    for cookie, idioma, esperado in [('en', 'en', 'Multiple possible main files found'),
                                      ('es', 'es', detalle['mensaje']), ('xx', 'es', detalle['mensaje'])]:
        request = Request({'type': 'http', 'headers': [(b'cookie', ('latex_local_idioma=' + cookie).encode())]})
        respuesta = respuesta_error(request, detalle, 409)
        assert respuesta.status_code == 409 and respuesta.headers['content-language'] == idioma
        assert json.loads(respuesta.body) == {'detail': dict(detalle, mensaje=esperado)}
