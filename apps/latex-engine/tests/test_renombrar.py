"""Renombrar proyectos y archivados recuperables: la tarjeta cambia de nombre
sin perder el historial (.latex-local/ viaja con la carpeta), y lo archivado
se lista y se restaura con su nombre original (solicitud del usuario del
2026-12-20: «archiva y no tengo como recuperarlos»). Todo en registros
temporales, sin compilar."""
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'backend'))
import main
from projects import ProjectManager
from safety import ConflictError

TEX_MAIN = '\\documentclass{article}\n\\begin{document}\nHola\n\\end{document}\n'


@pytest.fixture
def api(tmp_path, monkeypatch):
    pm = ProjectManager(tmp_path / 'registro')
    monkeypatch.setattr(main, 'project_manager', pm)
    monkeypatch.setattr(main, 'PROJECTS_DIR', tmp_path / 'registro')
    monkeypatch.setattr(main, 'active', set())
    monkeypatch.setattr(main, 'compile_locks', {})
    with TestClient(main.app) as client:
        yield client, pm, tmp_path / 'registro'


def _proyecto(pm, nombre):
    pm.create_project(nombre, 'blank')
    pm.write_file(nombre, 'main.tex', TEX_MAIN)
    return pm.store(nombre)


def test_renombrar_mueve_la_carpeta_y_conserva_la_historia(tmp_path):
    pm = ProjectManager(tmp_path / 'registro')
    store = _proyecto(pm, 'tesis')
    store.snapshot('primera version', force=True)
    assert (tmp_path / 'registro' / 'tesis' / '.latex-local').is_dir()
    nuevo = pm.renombrar_proyecto('tesis', 'tesis-doctoral')
    assert nuevo == 'tesis-doctoral'
    vieja = tmp_path / 'registro' / 'tesis'
    nueva = tmp_path / 'registro' / 'tesis-doctoral'
    assert not vieja.exists() and nueva.is_dir()
    assert (nueva / 'main.tex').read_text() == TEX_MAIN
    # El historial viaja con la carpeta: las versiones siguen accesibles.
    assert (nueva / '.latex-local').is_dir()
    versiones = pm.store('tesis-doctoral').history('main.tex')
    assert versiones, 'la historia se perdió al renombrar'


def test_renombrar_rechaza_repetido_y_nombres_invalidos(tmp_path):
    pm = ProjectManager(tmp_path / 'registro')
    _proyecto(pm, 'uno')
    _proyecto(pm, 'dos')
    with pytest.raises(ConflictError):
        pm.renombrar_proyecto('uno', 'dos')
    with pytest.raises(ValueError):
        pm.renombrar_proyecto('uno', '')
    # Caracteres raros se limpian igual que al crear; sin nada válido, error.
    assert pm.renombrar_proyecto('uno', 'otro..') == 'otro'
    assert (tmp_path / 'registro' / 'otro').is_dir()


def test_renombrar_vinculado_solo_mueve_la_tarjeta(tmp_path):
    pm = ProjectManager(tmp_path / 'registro')
    _proyecto(pm, 'vinculado')
    ajena = tmp_path / 'carpeta-ajena'
    ajena.mkdir()
    pm.save_config('vinculado', {'linked_path': str(ajena)})
    pm.renombrar_proyecto('vinculado', 're-vinculado')
    # La carpeta del usuario no se toca; el acceso conserva su linked_path.
    assert ajena.is_dir()
    assert pm.get_config('re-vinculado')['linked_path'] == str(ajena.resolve())


def test_archivados_se_listan_con_su_nombre_original(api):
    client, pm, registro = api
    store = _proyecto(pm, 'borrador')
    store.snapshot('antes de archivar proyecto', force=True)
    client.delete('/api/projects/borrador')
    archivados = client.get('/api/projects/archivados').json()
    assert len(archivados) == 1
    fila = archivados[0]
    assert fila['nombre'] == 'borrador'
    assert fila['carpeta'].startswith('borrador-') and fila['carpeta'] != fila['nombre']
    assert fila['archivo_principal'] == 'main.tex' and fila['motor'] == 'pdflatex'
    assert client.get('/api/projects').json() == []


def test_desarchivar_restaura_con_historia(api):
    client, pm, registro = api
    store = _proyecto(pm, 'borrador')
    store.snapshot('antes de archivar proyecto', force=True)
    client.delete('/api/projects/borrador')
    respuesta = client.post('/api/projects/archivados/restaurar', json={'carpeta': pm.listar_archivados()[0]['carpeta']})
    assert respuesta.status_code == 200, respuesta.text
    assert respuesta.json()['name'] == 'borrador'
    assert (registro / 'borrador' / '.latex-local').is_dir()
    assert not any((registro / '.archived').iterdir())


def test_desarchivar_rechaza_si_el_nombre_esta_ocupado(api):
    client, pm, registro = api
    _proyecto(pm, 'borrador')
    store = pm.store('borrador')
    store.snapshot('antes de archivar proyecto', force=True)
    archivado = client.delete('/api/projects/borrador')
    assert archivado.status_code == 200
    _proyecto(pm, 'borrador')  # otro proyecto ocupa el nombre original
    ocupado = client.post('/api/projects/archivados/restaurar', json={'carpeta': pm.listar_archivados()[0]['carpeta']})
    assert ocupado.status_code == 409
    # El archivado sigue intacto: nada se movió.
    assert len(pm.listar_archivados()) == 1
