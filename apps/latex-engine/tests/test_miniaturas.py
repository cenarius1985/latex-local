"""Miniatura de la primera página del PDF en la vista de proyectos (PRD 25, etapa B;
CP-E1-48 y CP-E1-49). Todo ocurre en proyectos temporales del registro de pruebas."""
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'backend'))
import main
import miniaturas
from projects import ProjectManager

PNG = b'\x89PNG\r\n\x1a\n'
PRUEBA = '/api/projects/prueba'


@pytest.fixture
def api(tmp_path, monkeypatch):
    pm = ProjectManager(tmp_path / 'registry')
    monkeypatch.setattr(main, 'project_manager', pm)
    monkeypatch.setattr(main, 'active', set())
    monkeypatch.setattr(main, 'compile_locks', {})
    with TestClient(main.app) as client:
        yield client, pm


def _dentro(pm, nombre):
    """Todo lo que hay en la carpeta del proyecto y sus fechas: prueba de que la
    miniatura no escribe nada en él."""
    raiz = pm._project_dir(nombre)
    return sorted((p.relative_to(raiz).as_posix(), p.stat().st_mtime_ns) for p in raiz.rglob('*'))


def test_cp_e1_48_miniatura_solo_cuando_hay_pdf_y_sin_escribir_en_el_proyecto(api, tmp_path):
    client, pm = api
    pm.create_project('prueba')
    pm.create_project('sinpdf')
    # Un proyecto vinculado a una carpeta que dejó de estar disponible no se puede leer.
    pm.create_project('enlazado')
    vinculada = tmp_path / 'vinculada-de-prueba'
    vinculada.mkdir()
    pm.save_config('enlazado', {'linked_path': str(vinculada)})
    vinculada.rmdir()
    assert client.post(PRUEBA + '/compile', json={}).json()['success'] is True

    lista = {p['name']: p['pdf'] for p in client.get('/api/projects').json()}
    assert isinstance(lista['prueba'], int) and lista['sinpdf'] is None and lista['enlazado'] is None

    antes = _dentro(pm, 'prueba')
    imagen = client.get(PRUEBA + '/miniatura')
    assert imagen.status_code == 200 and imagen.headers['content-type'] == 'image/png'
    assert imagen.content.startswith(PNG), 'es un PNG de verdad'
    assert _dentro(pm, 'prueba') == antes, 'la miniatura no deja ningún archivo en el proyecto'

    sin_pdf = client.get('/api/projects/sinpdf/miniatura')
    assert sin_pdf.status_code == 404 and sin_pdf.json()['detail'] == 'Aún no hay un PDF compilado'
    assert client.get('/api/projects/enlazado/miniatura').status_code == 404, 'carpeta no disponible: nada se lee de otra ubicación'
    assert client.get('/api/projects/noexiste/miniatura').status_code == 404


def test_cp_e1_49_la_miniatura_cambia_cuando_cambia_el_pdf(api):
    client, pm = api
    pm.create_project('prueba')
    client.post(PRUEBA + '/compile', json={})
    pdf = pm.pdf_path('prueba')
    primera = miniaturas.miniatura(pdf)
    assert client.get(PRUEBA + '/miniatura').content == primera.read_bytes()

    # Un documento más largo da otro PDF: la imagen anterior no puede seguir sirviéndose.
    estado = client.get(PRUEBA + '/file-state', params={'file': 'main.tex'}).json()
    nuevo = estado['content'].replace('\\end{document}', 'Segundo párrafo tras volver a compilar.\n\\end{document}')
    assert client.put(PRUEBA + '/files/main.tex', json={'content': nuevo, 'revision': estado['revision']}).status_code == 200
    assert client.post(PRUEBA + '/compile', json={}).json()['success'] is True
    segunda = miniaturas.miniatura(pdf)
    assert segunda != primera and not primera.exists(), 'la versión anterior se retira de la caché'
    assert client.get(PRUEBA + '/miniatura').content == segunda.read_bytes()
    assert miniaturas.miniatura(Path(pm.root / 'prueba' / 'no-hay.pdf')) is None


def test_cp_e1_48_un_pdf_ilegible_no_rompe_la_vista(api):
    client, pm = api
    pm.create_project('prueba')
    # Un PDF a medias, como el que deja una compilación interrumpida.
    (pm._project_dir('prueba') / 'main.pdf').write_bytes(b'%PDF-roto')
    respuesta = client.get(PRUEBA + '/miniatura')
    assert respuesta.status_code == 422 and 'vuelve a compilar' in respuesta.json()['detail']
