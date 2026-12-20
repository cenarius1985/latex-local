"""Migrar y ordenar con verificación por compilación (PRD 00-24, etapa 3;
CP-E8-21 a CP-E8-26 y CP-E8-29). La compuerta D3 compara original y resultado
compilados con el mismo motor; el original nunca se escribe."""
import sys
import zipfile
import io
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'backend'))
import main
from projects import ProjectManager

MAIN = ('\\documentclass{article}\n\\begin{document}\n'
        '\\section{Introducción}\nContenido del artículo de prueba.\n'
        '\\input{capitulos/metodo}\n'
        '\\end{document}\n')
METODO = '\\section{Método}\nTexto del método.\n'


def _zip(entradas: dict) -> bytes:
    con = io.BytesIO()
    with zipfile.ZipFile(con, 'w', zipfile.ZIP_DEFLATED) as z:
        for ruta, datos in entradas.items():
            z.writestr(ruta, datos)
    return con.getvalue()


def _meter_en_zona(client, entradas: dict) -> str:
    llegada = client.post('/api/cargar/zip', files={'file': ('origen.zip', _zip(entradas), 'application/zip')}).json()
    return llegada['token']


@pytest.fixture
def api(tmp_path, monkeypatch):
    pm = ProjectManager(tmp_path / 'registro')
    monkeypatch.setattr(main, 'project_manager', pm)
    monkeypatch.setattr(main, 'PROJECTS_DIR', tmp_path / 'registro')
    monkeypatch.setattr(main, 'active', set())
    monkeypatch.setattr(main, 'compile_locks', {})
    with TestClient(main.app) as client:
        yield client, pm, tmp_path / 'registro'


def _archivos(client, nombre):
    return {a['path'] for a in client.get(f'/api/projects/{nombre}/files').json()}


def _resumen(client, nombre):
    config = client.get(f'/api/projects/{nombre}/config').json()
    return config['main_file'], config['engine']


def test_cp_e8_21_migracion_verificada_se_entrega(api):
    client, pm, registro = api
    token = _meter_en_zona(client, {'articulo/main.tex': MAIN, 'articulo/capitulos/metodo.tex': METODO})
    elegido = client.post(f'/api/cargar/{token}/ordenar/vista', json=dict(main_file='main.tex')).json()
    assert elegido['principal_nuevo'] == 'main.tex'
    assert any(m['de'] == 'capitulos/metodo.tex' and m['a'] == 'capitulos/metodo.tex' for m in elegido['movimientos'])
    respuesta = client.post(f'/api/cargar/{token}/ordenar', json=dict(
        main_file='main.tex', nombre='articulo-ordenado', engine='pdflatex'))
    assert respuesta.status_code == 200, respuesta.text
    cuerpo = respuesta.json()
    assert cuerpo['name'] == 'articulo-ordenado'
    informe = cuerpo['informe']
    assert informe['compilacion_origen']['success'] and informe['compilacion']['success']
    assert informe['compilacion_origen']['paginas'] == informe['compilacion']['paginas']
    assert informe['paginas_distintas'] == []
    principal, engine = _resumen(client, 'articulo-ordenado')
    assert principal == 'main.tex' and engine == 'pdflatex'
    assert 'main.tex' in _archivos(client, 'articulo-ordenado')
    assert 'capitulos/metodo.tex' in _archivos(client, 'articulo-ordenado')
    # La zona de espera queda limpia tras una migración entregada.
    assert not (registro / '.zona' / token).exists()
    # El informe queda guardado con el proyecto y se puede reabrir (RF-E8-16).
    guardado = client.get('/api/projects/articulo-ordenado/informe').json()
    assert guardado['tipo'] == 'migración'


def test_cp_e8_22_referencia_que_el_plan_no_sigue_no_se_entrega(api):
    client, pm, registro = api
    main_con_macro = MAIN.replace('\\input{capitulos/metodo}\n', '\\def\\ruta{capitulos}\n\\input{\\ruta/metodo}\n')
    token = _meter_en_zona(client, {'articulo/main.tex': main_con_macro,
                                    'articulo/capitulos/metodo.tex': METODO})
    respuesta = client.post(f'/api/cargar/{token}/ordenar', json=dict(
        main_file='main.tex', nombre='con-macro', engine='pdflatex'))
    assert respuesta.status_code == 409
    detalle = respuesta.json()['detail']
    assert 'no se entrega' in detalle['motivo']
    # El original sí compiló; lo que falló fue el resultado (la referencia que el
    # plan no siguió dejó fuera el capítulo).
    assert detalle['compilacion_origen']['success'] is True
    assert not detalle['compilacion'].get('success') or \
        detalle['compilacion_origen']['paginas'] != detalle['compilacion'].get('paginas')
    assert not (registro / 'con-macro').exists(), 'el proyecto quedó creado pese a no coincidir'
    # La zona sigue intacta para «Cargar sin ordenar» (RF-E8-08).
    assert (registro / '.zona' / token).exists()
    sin_ordenar = client.post('/api/projects/con-macro-sin-ordenar/cargar', json=dict(
        token=token, main_file='main.tex', engine='pdflatex', search_paths=[]))
    assert sin_ordenar.status_code == 200


def test_cp_e8_23_original_que_no_compila_no_se_ordena(api):
    client, pm, registro = api
    roto = MAIN.replace('\\section{Introducción}\n', '\\comandoQueNoExiste\n')
    token = _meter_en_zona(client, {'articulo/main.tex': roto, 'articulo/capitulos/metodo.tex': METODO})
    respuesta = client.post(f'/api/cargar/{token}/ordenar', json=dict(
        main_file='main.tex', nombre='roto-ordenado', engine='pdflatex'))
    assert respuesta.status_code == 409
    detalle = respuesta.json()['detail']
    assert 'no compila' in detalle['motivo']
    assert detalle['compilacion_origen']['success'] is False
    assert not (registro / 'roto-ordenado').exists()


def test_cp_e8_24_texto_distinto_con_mismas_paginas_no_bloquea(api):
    client, pm, registro = api
    # El principal se renombra (articulo.tex -> main.tex): \\jobname cambia de
    # forma legítima entre el original y el ordenado, como \\today (D3).
    con_nombre = ('\\documentclass{article}\n\\begin{document}\n'
                  'Documento compilado como \\jobname.\n'
                  '\\input{capitulos/metodo}\n'
                  '\\end{document}\n')
    token = _meter_en_zona(client, {'articulo/articulo.tex': con_nombre, 'articulo/capitulos/metodo.tex': METODO})
    respuesta = client.post(f'/api/cargar/{token}/ordenar', json=dict(
        main_file='articulo.tex', nombre='con-nombre', engine='pdflatex'))
    assert respuesta.status_code == 200, respuesta.text
    informe = respuesta.json()['informe']
    assert informe['compilacion_origen']['paginas'] == informe['compilacion']['paginas']
    assert len(informe['paginas_distintas']) >= 1, 'una página con texto legítimamente distinto se informa sin bloquear'


def _bytes_de_carpeta(carpeta: Path) -> dict:
    """Los bytes de los archivos del proyecto, sin la casa de LaTeX Local (que
    crecen con los respaldos sin tocar los documentos)."""
    return {p.relative_to(carpeta).as_posix(): p.read_bytes()
            for p in carpeta.rglob('*') if p.is_file() and '.latex-local' not in p.parts}


def test_cp_e8_25_ordenar_un_proyecto_ya_cargado_conserva_el_original(api):
    client, pm, registro = api
    pm.create_project('cargado', sin_plantilla=True)
    pm.store('cargado').write_bytes('main.tex', MAIN.encode(), None, 'prueba')
    pm.store('cargado').write_bytes('capitulos/metodo.tex', METODO.encode(), None, 'prueba')
    pm.save_config('cargado', dict(main_file='main.tex', engine='pdflatex', mode='final', passes=2))
    antes = _bytes_de_carpeta(registro / 'cargado')
    respuesta = client.post('/api/projects/cargado/ordenar', json=dict())
    assert respuesta.status_code == 200, respuesta.text
    assert respuesta.json()['name'] == 'cargado-ordenado'
    despues = _bytes_de_carpeta(registro / 'cargado')
    assert antes == despues, 'el proyecto original cambió al ordenarlo'
    principal, _ = _resumen(client, 'cargado-ordenado')
    assert principal == 'main.tex'


def test_cp_e8_26_ordenar_un_proyecto_vinculado_no_toca_su_carpeta(api):
    client, pm, registro = api
    carpeta = registro / 'Vinculado'
    carpeta.mkdir()
    (carpeta / 'main.tex').write_text(MAIN, encoding='utf-8')
    (carpeta / 'capitulos').mkdir()
    (carpeta / 'capitulos' / 'metodo.tex').write_text(METODO, encoding='utf-8')
    # La referencia base se toma DESPUÉS de vincular: vincular ya escribe su
    # config.json y su primera instantánea; lo que no debe escribir nada es la
    # MIGRACIÓN (CP-E8-26).
    vinculada = client.post('/api/projects/from-path', json=dict(path=str(carpeta), main_file='main.tex'))
    assert vinculada.status_code == 200, vinculada.text
    antes = _bytes_de_carpeta(carpeta)
    respuesta = client.post('/api/projects/Vinculado/ordenar', json=dict())
    assert respuesta.status_code == 200, respuesta.text
    despues = _bytes_de_carpeta(carpeta)
    assert antes == despues, 'la carpeta vinculada recibió una escritura de la migración'
    assert 'main.tex' in _archivos(client, 'Vinculado-ordenado')


def test_cp_e8_29_archivar_el_ordenado_deja_el_original_y_nada_a_medias(api):
    client, pm, registro = api
    token = _meter_en_zona(client, {'articulo/main.tex': MAIN, 'articulo/capitulos/metodo.tex': METODO})
    entregada = client.post(f'/api/cargar/{token}/ordenar', json=dict(
        main_file='main.tex', nombre='para-archivar', engine='pdflatex'))
    assert entregada.status_code == 200
    archivada = client.delete('/api/projects/para-archivar')
    assert archivada.status_code == 200
    assert not (registro / 'para-archivar').exists()
    assert not any((registro / '.zona').exists() and list((registro / '.zona').iterdir()) or []), \
        'quedó algo en la zona de espera'
