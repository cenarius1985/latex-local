"""Carpetas, subida de archivos y protección del archivo principal
(PRD 00-22; CP-E1-18 a CP-E1-27). Todo ocurre en proyectos temporales del registro de pruebas."""
import json
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'backend'))
import main
from projects import ProjectManager

PROYECTO = '/api/projects/prueba'
PNG = b'\x89PNG\r\n\x1a\n' + b'\x00' * 16


@pytest.fixture
def api(tmp_path, monkeypatch):
    pm = ProjectManager(tmp_path / 'registry')
    pm.create_project('prueba')
    monkeypatch.setattr(main, 'project_manager', pm)
    monkeypatch.setattr(main, 'active', set())
    monkeypatch.setattr(main, 'compile_locks', {})
    with TestClient(main.app) as client:
        yield client, pm


def _entradas(client):
    return {e['path']: e for e in client.get(PROYECTO + '/files', params={'folders': True}).json()}


def _subir(client, ruta, datos, tipo='text/plain'):
    return client.post(PROYECTO + '/assets', params={'path': ruta}, files={'file': (Path(ruta).name, datos, tipo)})


def _crear(client, ruta, texto=''):
    return client.put(PROYECTO + '/files/' + ruta, json={'content': texto, 'revision': 'missing'})


def _estado(client, ruta):
    return client.get(PROYECTO + '/file-state', params={'file': ruta}).json()


def _borrar_carpeta(client, ruta, archivos):
    return client.request('DELETE', PROYECTO + '/folders', params={'path': ruta, 'archivos': archivos})


def test_cp_e1_18_proyecto_nuevo_trae_carpetas_y_compila(api):
    client, pm = api
    planos = client.get(PROYECTO + '/files').json()
    assert [e['path'] for e in planos] == ['main.tex'], 'el listado plano no cambia'
    con_carpetas = client.get(PROYECTO + '/files', params={'folders': True}).json()
    assert sorted(e['path'] for e in con_carpetas if e['type'] == 'dir') == ['capitulos', 'imagenes']
    assert con_carpetas[0]['path'] == 'main.tex' and con_carpetas[0]['type'] == 'file', 'los archivos van primero'
    assert pm.list_files('prueba') == [dict(name='main.tex', path='main.tex', size=pm.list_files('prueba')[0]['size'])]
    compilado = client.post(PROYECTO + '/compile', json={})
    assert compilado.status_code == 200 and compilado.json()['success'], compilado.json()['log']


def test_cp_e1_19_crear_carpetas_y_rechazar_rutas_prohibidas(api):
    client, pm = api
    assert client.post(PROYECTO + '/folders', json={'path': 'capitulos/teoria'}).status_code == 200
    assert client.post(PROYECTO + '/folders', json={'path': 'capitulos\\practica'}).status_code == 200
    entradas = _entradas(client)
    assert entradas['capitulos/teoria']['type'] == 'dir' and entradas['capitulos/practica']['type'] == 'dir'
    assert client.post(PROYECTO + '/folders', json={'path': 'capitulos/teoria'}).status_code == 409
    assert client.post(PROYECTO + '/folders', json={'path': 'main.tex'}).status_code == 409, 'ya hay un archivo con ese nombre'
    for mala in ['../fuera', '.latex-local/x', '/absoluta', '.oculta', 'capitulos/../x', '   ']:
        assert client.post(PROYECTO + '/folders', json={'path': mala}).status_code == 400, mala
    assert client.post(PROYECTO + '/folders', json={}).status_code == 400
    assert not (pm.root / 'fuera').exists()


def test_cp_e1_20_subir_tex_y_figura_a_una_subcarpeta(api):
    client, pm = api
    client.post(PROYECTO + '/folders', json={'path': 'capitulos/teoria'})
    tex = _subir(client, 'capitulos/teoria/capitulo1.tex', '\\section{Teoría}\n'.encode(), 'text/x-tex')
    figura = _subir(client, 'imagenes/figuras/figura1.png', PNG, 'image/png')
    assert tex.status_code == 200 and figura.status_code == 200
    assert client.get(PROYECTO + '/files/capitulos/teoria/capitulo1.tex').json()['content'] == '\\section{Teoría}\n'
    entradas = _entradas(client)
    assert {'capitulos/teoria/capitulo1.tex', 'imagenes/figuras/figura1.png', 'imagenes/figuras'} <= set(entradas)
    assert entradas['imagenes/figuras']['type'] == 'dir'


def test_cp_e1_21_las_rutas_anidadas_arman_la_estructura(api):
    client, pm = api
    # Lo que envía el navegador al subir una carpeta: cada archivo con su ruta relativa.
    for ruta in ('capitulos/teoria/marco.tex', 'capitulos/teoria/estado.tex', 'imagenes/marco/diagrama.png'):
        assert _subir(client, ruta, b'contenido').status_code == 200, ruta
    carpetas = sorted(p for p, e in _entradas(client).items() if e['type'] == 'dir')
    assert carpetas == ['capitulos', 'capitulos/teoria', 'imagenes', 'imagenes/marco']


def test_cp_e1_22_reemplazar_un_archivo_existente_exige_su_revision(api):
    client, pm = api
    ruta = 'imagenes/figura1.png'
    assert _subir(client, ruta, PNG, 'image/png').status_code == 200
    assert _subir(client, ruta, b'NO', 'image/png').status_code == 409, 'sin revisión no pisa'
    assert client.get(PROYECTO + '/raw/' + ruta).content == PNG
    revision = _estado(client, ruta)['revision']
    obsoleta = client.post(PROYECTO + '/assets', params={'path': ruta, 'revision': '0' * 64},
                           files={'file': ('figura1.png', b'NO', 'image/png')})
    assert obsoleta.status_code == 409, 'revisión vencida'
    actual = client.post(PROYECTO + '/assets', params={'path': ruta, 'revision': revision},
                         files={'file': ('figura1.png', b'NUEVO', 'image/png')})
    assert actual.status_code == 200
    assert client.get(PROYECTO + '/raw/' + ruta).content == b'NUEVO'
    historia = client.get(PROYECTO + '/history', params={'file': ruta}).json()
    anterior = next(v for v in historia if v['reason'].startswith('antes de'))
    vuelta = client.post(PROYECTO + '/restore', json={'file': ruta, 'version': anterior['id'], 'revision': _estado(client, ruta)['revision']})
    assert vuelta.status_code == 200
    assert client.get(PROYECTO + '/raw/' + ruta).content == PNG, 'la versión anterior quedó en el historial'


def test_cp_e1_23_formato_no_admitido_o_demasiado_grande_no_escribe_nada(api):
    client, pm = api
    for ruta, datos, tipo in [('pagina.html', b'<p>x</p>', 'text/html'), ('programa.js', b'alert(1)', 'text/javascript'),
                              ('programa.exe', b'MZ', 'application/octet-stream'), ('lote.zip', b'PK', 'application/zip')]:
        assert _subir(client, ruta, datos, tipo).status_code == 400, ruta
    grande = _subir(client, 'imagenes/grande.png', b'\x89PNG' + b'\x00' * 50_000_000, 'image/png')
    assert grande.status_code == 400 and '50 MB' in grande.json()['detail']
    carpeta = pm.store('prueba').root
    assert not any((carpeta / n).exists() for n in ('pagina.html', 'programa.js', 'programa.exe', 'lote.zip', 'imagenes/grande.png'))
    assert not (carpeta / 'imagenes' / 'grande.png').exists()
    for ruta in ('notas.md', 'datos.csv', 'estilo.clo', 'fuente/dtx/archivo.dtx', 'config.cfg'):
        assert _subir(client, ruta, b'x').status_code == 200, ruta


def test_cp_e1_24_mover_archivo_y_carpeta_con_historial(api):
    client, pm = api
    assert _crear(client, 'capitulos/teoria/marco.tex', 'A').status_code == 200
    apuntes = 'Ver \\input{capitulos/teoria/marco} para la teoría.\n% \\input{marco} en un comentario\nFigura \\includegraphics{capitulos/graficos/diagrama}\n'
    assert _crear(client, 'apuntes.md', apuntes).status_code == 200
    movido = client.post(PROYECTO + '/rename', json={'from': 'capitulos/teoria/marco.tex', 'to': 'capitulos/resumen.tex',
                                                     'revision': _estado(client, 'capitulos/teoria/marco.tex')['revision']})
    assert movido.status_code == 200, movido.text
    # Se avisa de dónde se nombra el nombre anterior (sin comentarios); ningún archivo se reescribe.
    assert movido.json()['menciona'] == [dict(path='apuntes.md', line=1, text='Ver \\input{capitulos/teoria/marco} para la teoría.')]
    assert client.get(PROYECTO + '/files/apuntes.md').json()['content'] == apuntes
    motivos_viejo = [v['reason'] for v in client.get(PROYECTO + '/history', params={'file': 'capitulos/teoria/marco.tex'}).json()]
    motivos_nuevo = [v['reason'] for v in client.get(PROYECTO + '/history', params={'file': 'capitulos/resumen.tex'}).json()]
    assert any(m.startswith('renombrado a') for m in motivos_viejo) and any(m.startswith('renombrado desde') for m in motivos_nuevo)
    assert 'capitulos/resumen.tex' in _entradas(client) and 'capitulos/teoria/marco.tex' not in _entradas(client)

    def mover(origen, destino, archivos):
        return client.post(PROYECTO + '/folders/move', json={'from': origen, 'to': destino, 'archivos': archivos})

    assert _subir(client, 'capitulos/graficos/diagrama.png', PNG, 'image/png').status_code == 200
    assert mover('capitulos', 'contenido', 1).status_code == 409, 'el número de archivos cambió'
    assert 'capitulos/resumen.tex' in _entradas(client)
    movida = mover('capitulos', 'contenido', 2)
    assert movida.status_code == 200, movida.text
    assert movida.json()['menciona'] == [dict(path='apuntes.md', line=3, text='Figura \\includegraphics{capitulos/graficos/diagrama}', archivo='contenido/graficos/diagrama.png')], \
        'lo que nombra algún archivo de la carpeta, diciendo cuál y dónde quedó'
    assert mover('capitulos', 'contenido', 2).status_code == 404, 'la carpeta de origen ya no existe'
    entradas = _entradas(client)
    assert 'contenido/resumen.tex' in entradas and 'capitulos' not in entradas and 'contenido' in entradas
    assert client.get(PROYECTO + '/files/contenido/resumen.tex').json()['content'] == 'A'
    assert any(v['reason'].startswith('renombrado desde') for v in client.get(PROYECTO + '/history', params={'file': 'contenido/resumen.tex'}).json())
    assert mover('contenido', 'imagenes', 2).status_code == 400, 'el destino ya existe'
    assert mover('contenido', 'contenido/adentro', 2).status_code == 400, 'dentro de sí misma'
    for mala in [('contenido', '../fuera', 2), ('contenido', '.latex-local/x', 2), ('no-existe', 'otra', 0)]:
        assert mover(*mala).status_code in (400, 404), mala
    assert mover('contenido', 'x', None).status_code == 400, 'sin el número de archivos'
    compilado = client.post(PROYECTO + '/compile', json={})
    assert compilado.json()['success'], 'el proyecto sigue compilando'
    # Con el archivo principal dentro, la carpeta no se mueve ni se borra.
    assert client.put(PROYECTO + '/config', json={'main_file': 'contenido/resumen.tex'}).status_code == 200
    principal = client.put(PROYECTO + '/files/contenido/resumen.tex', json={'content': '\\documentclass{article}\\begin{document}B\\end{document}',
                                                                          'revision': _estado(client, 'contenido/resumen.tex')['revision']})
    assert principal.status_code == 200
    assert mover('contenido', 'otra', 2).status_code == 400 and 'archivo principal' in mover('contenido', 'otra', 2).json()['detail']
    assert _borrar_carpeta(client, 'contenido', 2).status_code == 400
    assert 'contenido/resumen.tex' in _entradas(client)


def test_cp_e1_25_eliminar_carpeta_vacia_y_con_archivos(api):
    client, pm = api
    client.post(PROYECTO + '/folders', json={'path': 'capitulos/teoria'})
    vacia = _borrar_carpeta(client, 'capitulos/teoria', 0)
    assert vacia.status_code == 200 and vacia.json()['files'] == 0
    assert 'capitulos/teoria' not in _entradas(client) and 'capitulos' in _entradas(client)
    _crear(client, 'capitulos/a.tex', 'A')
    _crear(client, 'capitulos/sub/b.tex', 'B')
    (pm.store('prueba').root / 'capitulos' / 'a.aux').write_text('generado')
    cambiada = _borrar_carpeta(client, 'capitulos', 1)
    assert cambiada.status_code == 409 and 'cambió' in cambiada.json()['detail']
    assert 'capitulos/a.tex' in _entradas(client) and 'capitulos/sub/b.tex' in _entradas(client)
    borrada = _borrar_carpeta(client, 'capitulos', 2)
    assert borrada.status_code == 200 and borrada.json()['files'] == 2
    assert not (pm.store('prueba').root / 'capitulos').exists(), 'la carpeta desaparece con sus restos de compilación'
    for ruta, texto in [('capitulos/a.tex', 'A'), ('capitulos/sub/b.tex', 'B')]:
        eliminada = next(v for v in client.get(PROYECTO + '/history', params={'file': ruta}).json() if 'eliminación de la carpeta' in v['reason'])
        vuelta = client.post(PROYECTO + '/restore', json={'file': ruta, 'version': eliminada['id'], 'revision': 'missing'})
        assert vuelta.status_code == 200
        assert client.get(PROYECTO + '/files/' + ruta).json()['content'] == texto, 'cada archivo se puede restaurar'
    assert _borrar_carpeta(client, 'no-existe', 0).status_code == 404
    assert _borrar_carpeta(client, 'main.tex', 0).status_code == 404, 'no es una carpeta'
    for mala in ['.latex-local', '../fuera']:
        assert _borrar_carpeta(client, mala, 0).status_code == 400
    assert client.post(PROYECTO + '/compile', json={}).status_code == 200


def test_cp_e1_26_archivo_principal_protegido_y_reasignable(api):
    client, pm = api
    revision = _estado(client, 'main.tex')['revision']
    renombrado = client.post(PROYECTO + '/rename', json={'from': 'main.tex', 'to': 'otro.tex', 'revision': revision})
    assert renombrado.status_code == 400 and 'archivo principal' in renombrado.json()['detail']
    borrado = client.delete(PROYECTO + '/files/main.tex?revision=' + revision)
    assert borrado.status_code == 400 and 'archivo principal' in borrado.json()['detail']
    assert 'main.tex' in _entradas(client)
    _crear(client, 'capitulos/informe.tex', '\\documentclass{article}\\begin{document}Informe\\end{document}')
    cambiar = client.put(PROYECTO + '/config', json={'main_file': 'capitulos/informe.tex'})
    assert cambiar.status_code == 200
    assert client.get(PROYECTO + '/config').json()['main_file'] == 'capitulos/informe.tex'
    compilado = client.post(PROYECTO + '/compile', json={})
    assert compilado.json()['success'] and compilado.json()['main_file'] == 'capitulos/informe.tex'
    # Ya sin ser el principal, el archivo anterior se puede renombrar.
    libre = client.post(PROYECTO + '/rename', json={'from': 'main.tex', 'to': 'capitulos/viejo.tex', 'revision': revision})
    assert libre.status_code == 200, libre.text
    assert client.put(PROYECTO + '/config', json={'main_file': '../fuera.tex'}).status_code == 400


def test_cp_e1_27_carpeta_vinculada_no_disponible_detiene_toda_operacion(tmp_path, monkeypatch):
    pm = ProjectManager(tmp_path / 'registry')
    vinculado = tmp_path / 'tesis'
    vinculado.mkdir()
    (vinculado / 'main.tex').write_text('\\documentclass{article}')
    stub = pm.root / 'documento'
    stub.mkdir()
    (stub / 'config.json').write_text(json.dumps({'linked_path': str(vinculado)}))
    monkeypatch.setattr(main, 'project_manager', pm)
    (vinculado / 'main.tex').unlink()
    vinculado.rmdir()
    with TestClient(main.app) as client:
        base = '/api/projects/documento'
        peticiones = [
            ('POST', base + '/folders', dict(json={'path': 'imagenes'})),
            ('POST', base + '/assets?path=imagenes/a.png', dict(files={'file': ('a.png', PNG, 'image/png')})),
            ('DELETE', base + '/folders?path=imagenes&archivos=0', {}),
            ('POST', base + '/folders/move', dict(json={'from': 'a', 'to': 'b', 'archivos': 0})),
            ('GET', base + '/search?q=algo', {}),
            ('GET', base + '/files?folders=true', {}),
            ('POST', base + '/references/iniciar', {}),
        ]
        for metodo, url, kwargs in peticiones:
            respuesta = client.request(metodo, url, **kwargs)
            assert respuesta.status_code == 404, (metodo, url, respuesta.text)
            assert 'carpeta vinculada no está disponible' in respuesta.json()['detail'].lower(), (metodo, url)
    assert [p.name for p in stub.iterdir()] == ['config.json'], 'no se escribió nada en otra ubicación'
