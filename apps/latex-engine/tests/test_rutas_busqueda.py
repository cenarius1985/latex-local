"""Proyectos reales: rutas de búsqueda, diagnóstico de la última pasada y Referencias con lo
compartido (PRD 00-23; CP-E1-32 a CP-E1-40, CP-E1-46 y CP-E1-47). Todo ocurre en proyectos
temporales del registro de pruebas: un proyecto cuya raíz guarda lo que el principal, en una
subcarpeta, comparte."""
import json
import struct
import sys
import zlib
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'backend'))
import main
from compiler import _latexmk_plan
from projects import ProjectManager

PROYECTO = '/api/projects/prueba'
BIB = b'@book{una,\n  author = {Autor, Ana},\n  title = {Libro},\n  year = {2020}\n}\n'
PRINCIPAL = ('\\documentclass{article}\n\\usepackage{graphicx}\n\\usepackage{estilopropio}\n'
             '\\begin{document}\n\\typeout{MARCAMIA=\\marcadelpaper}\n\\input{capitulos/intro}\n'
             '\\includegraphics[width=1cm]{FIGURA}\n\\end{document}\n')


@pytest.fixture
def api(tmp_path, monkeypatch):
    pm = ProjectManager(tmp_path / 'registry')
    pm.create_project('prueba')
    monkeypatch.setattr(main, 'project_manager', pm)
    monkeypatch.setattr(main, 'active', set())
    monkeypatch.setattr(main, 'compile_locks', {})
    with TestClient(main.app) as client:
        yield client, pm


def _png():
    """Una figura PNG válida de 1×1 píxel, hecha aquí: no hay imágenes en fixtures."""
    def trozo(tipo, datos):
        return struct.pack('>I', len(datos)) + tipo + datos + struct.pack('>I', zlib.crc32(tipo + datos) & 0xffffffff)
    cabecera = struct.pack('>IIBBBBB', 1, 1, 8, 2, 0, 0, 0)
    return (b'\x89PNG\r\n\x1a\n' + trozo(b'IHDR', cabecera)
            + trozo(b'IDAT', zlib.compress(b'\x00\xff\x00\x00')) + trozo(b'IEND', b''))


def _subir(client, ruta, datos, tipo='text/plain'):
    respuesta = client.post(PROYECTO + '/assets', params={'path': ruta}, files={'file': (Path(ruta).name, datos, tipo)})
    assert respuesta.status_code == 200, (ruta, respuesta.text)


def _rutas(client):
    return {e['path'] for e in client.get(PROYECTO + '/files', params={'folders': True}).json()}


def _real(client, figura='figures/figura.png', bibliografia='bibliografia/refs', estilo_junto_al_principal=False):
    """La estructura de un proyecto real: principal y capítulos en una subcarpeta; figuras,
    bibliografía y estilo en la raíz. `figura` y `bibliografia` son los nombres que usa el
    documento; los archivos de la prueba siempre se llaman igual."""
    _subir(client, 'en/main.tex', PRINCIPAL.replace('FIGURA', figura).encode())
    capitulo = '\\section{Introducción}\nSe cita \\cite{una}.\n'
    if bibliografia:
        capitulo += '\\bibliographystyle{plain}\n\\bibliography{' + bibliografia + '}\n'
    _subir(client, 'en/capitulos/intro.tex', capitulo.encode())
    _subir(client, 'figures/figura.png', _png(), 'image/png')
    raiz = '\\ProvidesPackage{estilopropio}\n\\newcommand{\\marcadelpaper}{MARCA-DE-LA-RAIZ}\n'
    _subir(client, 'estilopropio.sty', raiz.encode())
    if estilo_junto_al_principal:
        _subir(client, 'en/estilopropio.sty', raiz.replace('MARCA-DE-LA-RAIZ', 'MARCA-DEL-PRINCIPAL').encode())
    _subir(client, 'bibliografia/refs.bib', BIB)
    assert client.put(PROYECTO + '/config', json={'main_file': 'en/main.tex'}).status_code == 200


def test_cp_e1_32_principal_en_subcarpeta_encuentra_lo_compartido(api):
    client, pm = api
    _real(client)
    config = client.get(PROYECTO + '/config').json()
    assert config['search_paths'] == ['.'], 'sin rutas guardadas se usa la raíz del proyecto'
    antes = _rutas(client)
    compilado = client.post(PROYECTO + '/compile', json={})
    assert compilado.status_code == 200 and compilado.json()['success'], compilado.json()['log'][-1500:]
    assert compilado.json()['has_pdf'] and compilado.json()['main_file'] == 'en/main.tex'
    pdf = client.get(PROYECTO + '/pdf')
    assert pdf.status_code == 200 and pdf.content.startswith(b'%PDF')
    assert _rutas(client) - antes == {'en/main.pdf'}, 'la compilación no cambia ningún archivo del proyecto'
    # El entorno de TeX lleva la raíz después de la carpeta del principal, en los tres árboles.
    raiz = str(pm.store('prueba').root.resolve())
    env = _latexmk_plan(pm._effective_dir('prueba'), 'en/main.tex', 'pdflatex', 'final', config['search_paths'])[4]
    assert env['TEXINPUTS'] == env['BIBINPUTS'] == env['BSTINPUTS'] == '.:' + raiz + ':'
    # La compilación con salida en vivo usa las mismas rutas.
    eventos = [json.loads(l[6:]) for l in client.post(PROYECTO + '/compile/stream', json={}).text.splitlines()
               if l.startswith('data: ')]
    final = [e for e in eventos if e['type'] == 'result'][-1]
    assert final['success'] and final['has_pdf']


def test_cp_e1_33_con_el_principal_en_la_raiz_no_cambia_nada(api):
    client, pm = api
    assert pm.search_paths('prueba') == [] and client.get(PROYECTO + '/config').json()['search_paths'] == []
    env = _latexmk_plan(pm._effective_dir('prueba'), 'main.tex', 'pdflatex', 'final', pm.search_paths('prueba'))[4]
    assert not {'TEXINPUTS', 'BIBINPUTS', 'BSTINPUTS'} & set(env), 'sin rutas el entorno queda como siempre'
    compilado = client.post(PROYECTO + '/compile', json={})
    assert compilado.json()['success']


def test_cp_e1_34_un_mismo_nombre_gana_el_del_principal(api):
    client, pm = api
    _real(client, estilo_junto_al_principal=True)
    compilado = client.post(PROYECTO + '/compile', json={})
    assert compilado.json()['success'], compilado.json()['log'][-1500:]
    assert 'MARCAMIA=MARCA-DEL-PRINCIPAL' in compilado.json()['log']
    assert 'MARCAMIA=MARCA-DE-LA-RAIZ' not in compilado.json()['log']


def test_cp_e1_35_rutas_de_busqueda_invalidas_se_rechazan_sin_escribir(api):
    client, pm = api
    client.post(PROYECTO + '/folders', json={'path': 'imagenes/figuras'})
    for mala in [['../fuera'], ['/absoluta'], ['.oculta'], ['.latex-local'], ['.latex-local/x'], ['no-existe'],
                 ['main.tex'], ['capitulos/../imagenes'], ['capitulos/./imagenes'], [''], ['.', 'no-existe'],
                 'imagenes', [1], [None]]:
        respuesta = client.put(PROYECTO + '/config', json={'search_paths': mala})
        assert respuesta.status_code == 400, mala
    assert client.get(PROYECTO + '/config').json()['search_paths'] == [], 'ningún intento inválido se guardó'
    assert json.loads((pm.root / 'prueba' / 'config.json').read_text())['search_paths'] == []
    validas = client.put(PROYECTO + '/config', json={'search_paths': ['imagenes', '.', 'imagenes', 'capitulos', 'imagenes\\figuras']})
    assert validas.status_code == 200, validas.text
    assert client.get(PROYECTO + '/config').json()['search_paths'] == ['imagenes', '.', 'capitulos', 'imagenes/figuras'], \
        'sin repetir y con barras comunes'
    # Guardar otra opción no toca las rutas guardadas.
    assert client.put(PROYECTO + '/config', json={'mode': 'draft'}).status_code == 200
    assert json.loads((pm.root / 'prueba' / 'config.json').read_text())['search_paths'] == ['imagenes', '.', 'capitulos', 'imagenes/figuras']
    # Con el principal en una subcarpeta mandan las rutas guardadas; una carpeta que después
    # desaparece se deja fuera en vez de hacer fallar la compilación.
    _subir(client, 'en/main.tex', PRINCIPAL.encode())
    assert client.put(PROYECTO + '/config', json={'main_file': 'en/main.tex'}).status_code == 200
    borrada = client.request('DELETE', PROYECTO + '/folders', params={'path': 'imagenes', 'archivos': 0})
    assert borrada.status_code == 200, borrada.text
    assert client.get(PROYECTO + '/config').json()['search_paths'] == ['.', 'capitulos']
    assert client.put(PROYECTO + '/config', json={'search_paths': []}).status_code == 200
    assert client.get(PROYECTO + '/config').json()['search_paths'] == ['.'], 'sin rutas propias vuelve la raíz'


def test_cp_e1_36_referencias_encuentra_la_bibliografia_compartida(api):
    client, pm = api
    _real(client)
    referencias = client.get(PROYECTO + '/references').json()
    assert [b['path'] for b in referencias['bibs']] == ['bibliografia/refs.bib'], 'declarada en un capítulo, está en la raíz'
    assert referencias['bibs'][0]['revision'] != 'missing' and referencias['bibs'][0]['count'] == 1
    assert referencias['missing_citations'] == [] and referencias['keys'] == ['una']
    incorporada = client.post(PROYECTO + '/references', json={
        'bib_path': 'bibliografia/refs.bib', 'revision': referencias['bibs'][0]['revision'],
        'bibtex': '@book{dos,\n  author = {Autor, Begoña},\n  title = {Otro libro},\n  year = {2021}\n}\n'})
    assert incorporada.status_code == 200 and incorporada.json()['added'], incorporada.text
    assert incorporada.json()['path'] == 'bibliografia/refs.bib', 'escribe en la bibliografía que ya usa el documento'
    raiz = pm.store('prueba').root
    bibs = sorted(p.relative_to(raiz).as_posix() for p in raiz.rglob('*.bib') if not any(c.startswith('.') for c in p.parts))
    assert bibs == ['bibliografia/refs.bib'], 'no aparece un segundo .bib divergente'
    assert 'dos' in client.get(PROYECTO + '/files/bibliografia/refs.bib').json()['content']


def test_cp_e1_37_bibliografia_declarada_que_no_existe_se_informa_y_no_se_crea(api):
    client, pm = api
    _real(client, bibliografia='noexiste')
    referencias = client.get(PROYECTO + '/references').json()
    # No está junto al principal ni en la raíz: se informa el sitio donde TeX lo buscaría primero.
    assert referencias['bibs'] == [dict(path='en/noexiste.bib', revision='missing', count=0)]
    assert referencias['missing_citations'] == [dict(key='una', path='en/capitulos/intro.tex', line=2)]
    raiz = pm.store('prueba').root
    assert not (raiz / 'noexiste').exists() and not (raiz / 'noexiste.bib').exists() and not (raiz / 'en' / 'noexiste.bib').exists()


def test_cp_e1_39_error_con_ruta_larga_llega_completo_y_una_vez(api):
    client, pm = api
    # La misma figura, nombrada con una ruta tan larga que el terminal la corta a 79 columnas.
    larga = 'figures/' + 'f' * 72 + '.png'
    _real(client, figura=larga)
    compilado = client.post(PROYECTO + '/compile', json={})
    assert not compilado.json()['success']
    errores = [d for d in compilado.json()['diagnostics'] if d['severity'] == 'error']
    assert len(errores) == 1, errores
    # El archivo se nombra respecto del proyecto: «main.tex» a secas sería el de la raíz; y el
    # mensaje llega entero (TeX corta sus líneas a 79 columnas salvo que se le amplíe el ancho).
    assert errores[0] == dict(file='en/main.tex', line=7, severity='error',
                              message='Package pdftex.def Error: File `' + larga
                              + "' not found: using draft setting.")


def test_cp_e1_40_tras_compilar_bien_solo_quedan_los_avisos_de_la_ultima_pasada(api):
    client, pm = api
    _real(client)
    build = pm.store('prueba').home / 'build' / 'main'
    build.mkdir(parents=True, exist_ok=True)
    (build / 'main.log').write_text('! Error viejo que ya no aplica.\n./main.tex:3: Error viejo.\n')
    compilado = client.post(PROYECTO + '/compile', json={})
    assert compilado.json()['success'], compilado.json()['log'][-1500:]
    avisos = compilado.json()['diagnostics']
    assert not [d for d in avisos if d['severity'] == 'error'], 'el registro viejo se borra antes de compilar'
    assert not [d for d in avisos if 'viejo' in d['message']]
    assert not [d for d in avisos if 'Citation' in d['message'] and 'undefined' in d['message']], \
        'las citas que BibTeX resolvió en la última pasada no se avisan'
    assert all(d['severity'] == 'warning' for d in avisos)


def test_cp_e1_46_tras_un_fallo_la_siguiente_compilacion_corre(api):
    client, pm = api
    # Falta una figura: la corrida falla en ella, con el mensaje completo.
    _subir(client, 'en/main.tex', PRINCIPAL.replace('FIGURA', 'figures/figura.png').encode())
    _subir(client, 'en/capitulos/intro.tex', '\\section{Introducción}\n'.encode('utf-8'))
    _subir(client, 'estilopropio.sty', b'\\ProvidesPackage{estilopropio}\n\\newcommand{\\marcadelpaper}{MARCA}\n')
    assert client.put(PROYECTO + '/config', json={'main_file': 'en/main.tex'}).status_code == 200
    primera = client.post(PROYECTO + '/compile', json={}).json()
    errores = [d for d in primera['diagnostics'] if d['severity'] == 'error']
    assert not primera['success'] and len(errores) == 1, primera['log'][-1500:]
    assert 'figures/figura.png' in errores[0]['message'] and errores[0]['file'] == 'en/main.tex', errores
    # Se sube la figura que faltaba. Ningún archivo que TeX llegó a leer cambió: latexmk
    # considera que «repetiría el mismo error» y, sin obligarlo, no correría nada.
    _subir(client, 'figures/figura.png', _png(), 'image/png')
    segunda = client.post(PROYECTO + '/compile', json={}).json()
    assert segunda['success'], segunda['log'][-1500:]
    assert client.get(PROYECTO + '/pdf').content.startswith(b'%PDF')


def test_cp_e1_47_los_avisos_de_bibtex_llegan_una_vez_y_solo_si_se_uso_la_bibliografia(api):
    client, pm = api
    _real(client)  # un libro sin editorial: con el estilo plain, BibTeX avisa «empty publisher»
    compilado = client.post(PROYECTO + '/compile', json={}).json()
    assert compilado['success'], compilado['log'][-1500:]
    de_bibtex = [d for d in compilado['diagnostics'] if d['message'].startswith(('BibTeX: ', 'Biber: '))]
    assert de_bibtex == [dict(message='BibTeX: empty publisher in una', severity='warning')], compilado['diagnostics']
    # Si el documento deja de usar bibliografía, no hereda el aviso de la compilación anterior.
    capitulo = client.get(PROYECTO + '/files/en/capitulos/intro.tex').json()
    sin_bibliografia = '\\section{Introducción}\nYa no se cita nada.\n'
    guardado = client.put(PROYECTO + '/files/en/capitulos/intro.tex',
                          json={'content': sin_bibliografia, 'revision': capitulo['revision']})
    assert guardado.status_code == 200, guardado.text
    compilado = client.post(PROYECTO + '/compile', json={}).json()
    assert compilado['success'], compilado['log'][-1500:]
    assert not [d for d in compilado['diagnostics'] if d['message'].startswith(('BibTeX: ', 'Biber: '))], \
        compilado['diagnostics']
