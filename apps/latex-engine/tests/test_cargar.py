"""Cargar un proyecto existente: zona de espera, candidatos a principal en
cualquier carpeta, pistas del proyecto y carpetas del servidor
(PRD 00-24, etapa 1; CP-E8-02 a CP-E8-09). Todo en registros temporales."""
import io
import sys
import zipfile
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'backend'))
import cargar
import main
from projects import ProjectManager

TEX_MAIN = '\\documentclass{article}\n\\begin{document}\nHola\n\\end{document}\n'
TEX_CAPITULO = '\\section{Introducción}\nTexto del capítulo.\n'
LATEXMKRC = '$pdf_mode = 5;\nTEXINPUTS = ./compartido//\nBIBINPUTS = ./biblioteca//\n'


def _zip(entradas: dict) -> bytes:
    """Un ZIP en memoria: cada entrada es (ruta, bytes)."""
    con = io.BytesIO()
    with zipfile.ZipFile(con, 'w', zipfile.ZIP_DEFLATED) as z:
        for ruta, datos in entradas.items():
            z.writestr(ruta, datos)
    return con.getvalue()


@pytest.fixture
def api(tmp_path, monkeypatch):
    pm = ProjectManager(tmp_path / 'registro')
    monkeypatch.setattr(main, 'project_manager', pm)
    monkeypatch.setattr(main, 'PROJECTS_DIR', tmp_path / 'registro')
    monkeypatch.setattr(main, 'active', set())
    monkeypatch.setattr(main, 'compile_locks', {})
    with TestClient(main.app) as client:
        yield client, pm, tmp_path / 'registro'


# --- CP-E8-09: un ZIP con rutas absolutas, con «..» o con enlaces se rechaza sin escribir nada ---

def test_cp_e8_09_zip_con_rutas_peligrosas_no_escribe_nada(api):
    client, pm, registro = api
    contenido = _zip({'articulo/main.tex': TEX_MAIN, '../ataque.txt': 'no', '/etc/latext-local': 'no'})
    respuesta = client.post('/api/cargar/zip', files={'file': ('malo.zip', contenido, 'application/zip')})
    assert respuesta.status_code in (400, 422)
    zona = registro / '.zona'
    assert not zona.exists() or not any(zona.iterdir()), 'quedó algo escrito en la zona de espera'
    proyectos = [d for d in pm.root.iterdir() if d.name != '.zona']
    assert proyectos == [], 'se creó un proyecto que no debía existir'


# --- CP-E8-02: el principal en una subcarpeta; sin restos de plantilla ---

def test_cp_e8_02_zip_con_principal_en_subcarpeta(api):
    client, pm, registro = api
    contenido = _zip({'articulo/main.tex': TEX_MAIN, 'articulo/capitulos/intro.tex': TEX_CAPITULO,
                      'articulo/figuras/esquema.png': b'PNG'})
    llegada = client.post('/api/cargar/zip', files={'file': ('articulo.zip', contenido, 'application/zip')}).json()
    assert llegada['desdoblada'] is True, 'la carpeta contenedora debía desdoblarse'
    assert 'articulo/main.tex' not in llegada['archivos'] and 'main.tex' in llegada['archivos']
    visto = client.post(f"/api/cargar/{llegada['token']}/analizar").json()
    assert visto['candidatos'] == ['main.tex'] and visto['principal'] == 'main.tex'
    confirmada = client.post('/api/projects/mi-articulo/cargar', json=dict(
        token=llegada['token'], main_file='main.tex', engine=visto['motor'], search_paths=visto['rutas']))
    assert confirmada.status_code == 200, confirmada.text
    archivos = {a['path'] for a in client.get('/api/projects/mi-articulo/files').json()}
    assert 'main.tex' in archivos and 'capitulos/intro.tex' in archivos and 'figuras/esquema.png' in archivos
    assert 'main.tex' in archivos and not any(a.startswith('articulo/') for a in archivos)
    # Sin restos de plantilla y con el principal configurado.
    config = client.get('/api/projects/mi-articulo/config').json()
    assert config['main_file'] == 'main.tex'
    assert 'imagenes' not in archivos and 'capitulos' not in archivos


# --- CP-E8-03: tres candidatos, en orden de preferencia; la elección se respeta ---

def test_cp_e8_03_tres_candidatos_en_orden_y_eleccion(api):
    client, pm, registro = api
    contenido = _zip({
        'articulo/main.tex': TEX_MAIN,
        'articulo/versiones/borrador.tex': TEX_MAIN,
        'articulo/anexo.tex': TEX_MAIN,
    })
    llegada = client.post('/api/cargar/zip', files={'file': ('articulo.zip', contenido, 'application/zip')}).json()
    visto = client.post(f"/api/cargar/{llegada['token']}/analizar").json()
    assert len(visto['candidatos']) == 3
    assert visto['candidatos'][0] == 'main.tex', 'el nombre usual en la raíz va primero'
    confirmada = client.post('/api/projects/con-eleccion/cargar', json=dict(
        token=llegada['token'], main_file='anexo.tex', engine='pdflatex', search_paths=[]))
    assert confirmada.status_code == 200
    assert client.get('/api/projects/con-eleccion/config').json()['main_file'] == 'anexo.tex'


# --- CP-E8-04: pistas de .latexmkrc y de los comentarios % !TeX ---

def test_cp_e8_04_pistas_latexmkrc_y_magicos(api, tmp_path):
    client, pm, registro = api
    contenido = _zip({
        'articulo/.latexmkrc': LATEXMKRC,
        'articulo/main.tex': '% !TeX program = lualatex\n' + TEX_MAIN,
        'articulo/capitulos/intro.tex': '% !TeX root = ../main.tex\n' + TEX_CAPITULO,
        'articulo/compartido/comun.tex': TEX_CAPITULO,
        'articulo/biblioteca/refs.bib': '@article{a, title={A}}\n',
    })
    llegada = client.post('/api/cargar/zip', files={'file': ('articulo.zip', contenido, 'application/zip')}).json()
    visto = client.post(f"/api/cargar/{llegada['token']}/analizar").json()
    p = visto['pistas']
    assert p['raiz'] == 'main.tex', 'el comentario % !TeX root del capítulo señala al principal'
    assert p['programa'] == 'lualatex'
    assert p['modo_pdf'] == 5
    assert visto['motor'] == 'lualatex', 'el programa del comentario manda sobre $pdf_mode'
    assert 'compartido' in visto['rutas'] and 'biblioteca' in visto['rutas'], 'las rutas de .latexmkrc se proponen'


# --- CP-E8-05: generados, respaldos, .git y ocultos no se importan y se listan ---

def test_cp_e8_05_generados_respaldos_y_ocultos_quedan_fuera(api):
    client, pm, registro = api
    contenido = _zip({
        'articulo/main.tex': TEX_MAIN,
        'articulo/main.aux': '', 'articulo/main.bbl': '', 'articulo/main.fdb_latexmk': '',
        'articulo/main.synctex.gz': '', 'articulo/main.log': '',
        'articulo/viejo.bak': TEX_MAIN, 'articulo/viejo.tex~': TEX_MAIN,
        'articulo/.git/HEAD': 'ref', 'articulo/.gitignore': '*', 'articulo/.DS_Store': '',
    })
    llegada = client.post('/api/cargar/zip', files={'file': ('articulo.zip', contenido, 'application/zip')}).json()
    excluidos = {e['ruta'] for e in llegada['excluidos']}
    assert {'articulo/main.aux', 'articulo/main.bbl', 'articulo/main.fdb_latexmk', 'articulo/main.synctex.gz',
            'articulo/main.log', 'articulo/viejo.bak', 'articulo/viejo.tex~', 'articulo/.git/HEAD',
            'articulo/.gitignore', 'articulo/.DS_Store'} <= excluidos
    assert llegada['archivos'] == ['main.tex']
    confirmada = client.post('/api/projects/solo-lo-que-cuenta/cargar', json=dict(
        token=llegada['token'], main_file='main.tex', engine='pdflatex', search_paths=[]))
    assert confirmada.status_code == 200
    archivos = {a['path'] for a in client.get('/api/projects/solo-lo-que-cuenta/files').json()}
    assert archivos == {'main.tex', 'main.pdf'}, 'solo el principal, más el PDF de la compilación única'


# --- CP-E8-10 (parcial motor): la zona de espera queda limpia tras la carga ---

def test_cp_e8_10_la_zona_de_espera_se_limpia_al_confirmar(api):
    client, pm, registro = api
    contenido = _zip({'main.tex': TEX_MAIN})
    llegada = client.post('/api/cargar/zip', files={'file': ('a.zip', contenido, 'application/zip')}).json()
    token = llegada['token']
    assert (registro / '.zona' / token).is_dir()
    client.post('/api/projects/limpio/cargar', json=dict(token=token, main_file='main.tex', engine='pdflatex', search_paths=[]))
    assert not (registro / '.zona' / token).exists(), 'la zona de espera debe limpiarse al confirmar'


# --- CP-E8-07: vincular con el principal en una subcarpeta se detecta ---

def test_cp_e8_07_vincular_detecta_el_principal_en_subcarpeta(api):
    client, pm, registro = api
    carpeta = registro / 'Tesis'
    (carpeta / 'texto').mkdir(parents=True)
    (carpeta / 'texto' / 'tesis.tex').write_text(TEX_MAIN, encoding='utf-8')
    (carpeta / 'texto' / 'intro.tex').write_text(TEX_CAPITULO, encoding='utf-8')
    respuesta = client.post('/api/projects/from-path', json=dict(path=str(carpeta)))
    assert respuesta.status_code == 200, respuesta.text
    datos = respuesta.json()
    assert datos['config']['main_file'] == 'texto/tesis.tex'
    assert datos['candidatos'] == ['texto/tesis.tex']
    # Con varios candidatos, 409 con la lista para el diálogo; y la elección se respeta.
    (registro / 'Tesis2').mkdir(exist_ok=True)
    (registro / 'Tesis2' / 'a.tex').write_text(TEX_MAIN, encoding='utf-8')
    (registro / 'Tesis2' / 'b.tex').write_text(TEX_MAIN, encoding='utf-8')
    varios = client.post('/api/projects/from-path', json=dict(path=str(registro / 'Tesis2')))
    assert varios.status_code == 409
    cuerpo = varios.json()
    assert cuerpo['detail'].get('mensaje') and sorted(cuerpo['detail']['candidatos']) == ['a.tex', 'b.tex']
    con_eleccion = client.post('/api/projects/from-path', json=dict(path=str(registro / 'Tesis2'), main_file='b.tex'))
    assert con_eleccion.status_code == 200
    assert con_eleccion.json()['config']['main_file'] == 'b.tex'


# --- CP-E8-08: copiar una carpeta del servidor; el origen queda intacto ---

def test_cp_e8_08_copiar_carpeta_deja_el_origen_intacto(api):
    client, pm, registro = api
    carpeta = registro / 'articulo-viejo'
    carpeta.mkdir()
    (carpeta / 'main.tex').write_text(TEX_MAIN, encoding='utf-8')
    (carpeta / 'figuras').mkdir()
    (carpeta / 'figuras' / 'x.png').write_bytes(b'PNG')
    antes = {p.relative_to(carpeta).as_posix(): p.read_bytes() for p in carpeta.rglob('*') if p.is_file()}
    respuesta = client.post('/api/projects/from-path', json=dict(
        path=str(carpeta), copiar=True, nombre='articulo-nuevo', main_file='main.tex', engine='pdflatex'))
    assert respuesta.status_code == 200, respuesta.text
    despues = {p.relative_to(carpeta).as_posix(): p.read_bytes() for p in carpeta.rglob('*') if p.is_file()}
    assert antes == despues, 'la carpeta de origen cambió al copiar'
    archivos = {a['path'] for a in client.get('/api/projects/articulo-nuevo/files').json()}
    assert archivos == {'main.tex', 'figuras/x.png', 'main.pdf'}
    informe = client.get('/api/projects/articulo-nuevo/informe').json()
    assert informe['carpeta_origen'] == 'articulo-viejo' and informe['compilacion']['success'] is True


# --- candidatos y exclusiones, en funciones puras (rápidas, sin HTTP) ---

def test_orden_de_candidatos_por_profundidad_y_nombre(tmp_path):
    archivos = ['z/main.tex', 'a/b/cap1.tex', 'docs/otro.tex', 'anexo.tex', 'principal.tex', 'img/x.txt']
    (tmp_path / 'z').mkdir(parents=True)
    for rel in archivos:
        destino = tmp_path / rel
        destino.parent.mkdir(parents=True, exist_ok=True)
        destino.write_text(TEX_MAIN if rel.endswith('.tex') else 'x', encoding='utf-8')
    orden = cargar.candidatos_archivo(tmp_path, archivos)
    assert orden[0] == 'principal.tex', 'nombre usual de la raíz primero'
    assert orden[1] == 'anexo.tex', 'raíz antes que subcarpetas'
    assert 'img/x.txt' not in orden
    profundos = [r for r in orden if r.count('/') >= 2]
    assert profundos == sorted(profundos, key=lambda r: r.lower())


def test_motivos_de_exclusion_cubren_lo_generado_y_lo_oculto():
    assert cargar.motivo_exclusion('a/main.aux') is not None
    assert cargar.motivo_exclusion('a/main.synctex.gz') is not None
    assert cargar.motivo_exclusion('.git/config') is not None
    assert cargar.motivo_exclusion('.oculto.tex') is not None
    assert cargar.motivo_exclusion('respaldo.bak') is not None
    assert cargar.motivo_exclusion('capitulos/intro.tex') is None
    assert cargar.motivo_exclusion('figuras/esquema.pdf') is None, 'un PDF puede ser una figura'
