"""Búsqueda en todo el proyecto: nombres de archivo y contenido
(PRD 00-22; CP-E1-31). Solo lee, y nunca dentro de .latex-local."""
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'backend'))
import main
from busqueda import normalize
from projects import ProjectManager

PROYECTO = '/api/projects/prueba'
TEORIA = '% Configuración pendiente\n\\section{Configuración del sistema}\n\\includegraphics{imagenes/diagrama.png}\n'
PNG_CON_TEXTO = b'\x89PNG\r\n\x1a\n' + b'configuracion' + b'\x00' * 16


@pytest.fixture
def api(tmp_path, monkeypatch):
    pm = ProjectManager(tmp_path / 'registry')
    pm.create_project('prueba')
    monkeypatch.setattr(main, 'project_manager', pm)
    monkeypatch.setattr(main, 'active', set())
    with TestClient(main.app) as client:
        yield client, pm


def _buscar(client, consulta, **extras):
    return client.get(PROYECTO + '/search', params={'q': consulta, **extras})


def test_cp_e1_31_la_normalizacion_quita_mayusculas_y_acentos():
    assert normalize('Configuración DEL Sistema') == 'configuracion del sistema'
    assert normalize('Ñandú') == normalize('nandu') == 'nandu'
    assert normalize('ﬁgura') == 'figura', 'las ligaduras se deshacen'


def test_cp_e1_31_encuentra_nombres_y_contenido(api):
    client, pm = api
    client.put(PROYECTO + '/files/capitulos/teoria.tex', json={'content': TEORIA, 'revision': 'missing'})
    client.put(PROYECTO + '/files/notas.md', json={'content': 'El Ñandú corre por el campo\nLínea sin nada\n', 'revision': 'missing'})
    client.post(PROYECTO + '/assets', params={'path': 'imagenes/diagrama.png'}, files={'file': ('diagrama.png', PNG_CON_TEXTO, 'image/png')})

    por_contenido = _buscar(client, 'CONFIGURACIÓN').json()
    assert por_contenido['names'] == []
    assert [(r['path'], r['line']) for r in por_contenido['lines']] == [('capitulos/teoria.tex', 1), ('capitulos/teoria.tex', 2)], 'un comentario % también es texto del archivo'
    assert por_contenido['lines'][1]['text'] == '\\section{Configuración del sistema}'
    assert por_contenido['truncated'] is False

    por_nombre = _buscar(client, 'Diagrama').json()
    assert [r['path'] for r in por_nombre['names']] == ['imagenes/diagrama.png']
    assert [(r['path'], r['line']) for r in por_nombre['lines']] == [('capitulos/teoria.tex', 3)]

    solo_nombre = _buscar(client, 'IMAGENES').json()
    assert [r['path'] for r in solo_nombre['names']] == ['imagenes/diagrama.png']
    assert [(r['path'], r['line']) for r in solo_nombre['lines']] == [('capitulos/teoria.tex', 3)], 'el nombre también aparece escrito en el .tex'

    acentos = _buscar(client, 'ñandú CORRE').json()
    assert [(r['path'], r['line'], r['text']) for r in acentos['lines']] == [('notas.md', 1, 'El Ñandú corre por el campo')], 'todas las palabras en la misma línea'
    separadas = _buscar(client, 'corre nada').json()
    assert separadas['lines'] == [], 'las palabras deben coincidir en una misma línea'
    binario = _buscar(client, 'configuracion').json()
    assert all(r['path'] != 'imagenes/diagrama.png' for r in binario['lines']), 'un binario no se lee como texto'
    assert _buscar(client, 'zzz-no-existe').json() == dict(names=[], lines=[], truncated=False, files=4)


def test_cp_e1_31_no_revisa_respaldos_ni_ocultos(api):
    client, pm = api
    raiz = pm.store('prueba').root
    (raiz / '.latex-local' / 'history').mkdir(parents=True, exist_ok=True)
    (raiz / '.latex-local' / 'history' / 'secreto.tex').write_text('palabrasecreta')
    (raiz / '.oculto.tex').write_text('palabrasecreta')
    (raiz / 'main.log').write_text('palabrasecreta')
    (raiz / 'build').mkdir()
    (raiz / 'build' / 'nota.bbl').write_text('palabrasecreta')
    resultado = _buscar(client, 'palabrasecreta').json()
    assert [r['path'] for r in resultado['lines']] == ['build/nota.bbl'], 'solo lo que el proyecto guarda como archivo propio'
    assert _buscar(client, 'secreto').json()['names'] == []


def test_cp_e1_31_consulta_invalida_y_limites(api, monkeypatch):
    client, pm = api
    for corta in ['', 'a', ' ']:
        assert _buscar(client, corta).status_code == 400, corta
    assert _buscar(client, 'x' * 201).status_code == 400
    assert client.get(PROYECTO + '/search').status_code == 422, 'la consulta es obligatoria'
    for i in range(5):
        client.put(PROYECTO + '/files/c' + str(i) + '.tex', json={'content': 'termcomun linea\n', 'revision': 'missing'})
    limitado = _buscar(client, 'termcomun', limit=2).json()
    assert len(limitado['lines']) == 2 and limitado['truncated'] is True
    completo = _buscar(client, 'termcomun').json()
    assert len(completo['lines']) == 5 and completo['truncated'] is False
    monkeypatch.setattr(main.busqueda, 'MAX_FILES', 2)
    pocos = _buscar(client, 'termcomun').json()
    assert pocos['files'] == 2 and pocos['truncated'] is True
    assert client.get('/api/projects/no-existe/search', params={'q': 'algo'}).status_code == 404


def test_cp_e1_31_linea_larga_devuelve_una_ventana(api):
    client, pm = api
    linea = 'a' * 900 + 'agujamedia' + 'b' * 900
    client.put(PROYECTO + '/files/largo.tex', json={'content': linea + '\n', 'revision': 'missing'})
    (texto,) = [r['text'] for r in _buscar(client, 'agujamedia').json()['lines']]
    assert 'agujamedia' in texto and len(texto) <= 302 and texto.startswith('…') and texto.endswith('…')
