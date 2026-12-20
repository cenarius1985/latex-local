"""Biblioteca de plantillas con un ZIP real (PRD 25, etapa A; CP-E3-18 a CP-E3-22).
Todo ocurre en carpetas temporales: la biblioteca apunta a un directorio de prueba."""
import asyncio
import io
import json
import sys
import tempfile
import zipfile
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'backend'))
import main
import plantillas
from compiler import compile_latex

PLANTILLA = rb"""\documentclass[12pt]{article}
\usepackage[utf8]{inputenc}
\begin{document}
Plantilla de prueba: la primera p\'agina.
\end{document}
"""
ROTA = rb"""\documentclass{article}
\begin{document}
\comandoQueNoExiste
\end{document}
"""


@pytest.fixture
def biblioteca(tmp_path, monkeypatch):
    monkeypatch.setenv('LATEX_TEMPLATES_DIR', str(tmp_path / 'plantillas'))
    return tmp_path / 'plantillas'


@pytest.fixture
def api():
    with TestClient(main.app) as client:
        yield client


def _zip(archivos, carpeta=''):
    """ZIP en memoria; con `carpeta`, todo va dentro de ella (como exporta Overleaf)."""
    bufer = io.BytesIO()
    with zipfile.ZipFile(bufer, 'w', zipfile.ZIP_DEFLATED) as archivo:
        for nombre, datos in archivos.items():
            archivo.writestr(f'{carpeta}/{nombre}' if carpeta else nombre, datos)
    return bufer.getvalue()


def _raiz(biblioteca, identificador):
    return sorted(p.relative_to(biblioteca / identificador).as_posix()
                  for p in (biblioteca / identificador).rglob('*') if p.is_file())


def test_cp_e3_18_zip_con_carpeta_contenedora_como_la_de_overleaf(biblioteca):
    datos = _zip({'main.tex': PLANTILLA, 'figuras/figura.tex': b'% figura'}, carpeta='Mi Plantilla')
    meta = plantillas.importar_zip(datos, '  Artículo de prueba  ', 'Trae una subcarpeta', ['revista'])
    raiz = biblioteca / meta['id']
    assert meta['nombre'] == 'Artículo de prueba' and meta['etiquetas'] == ['revista']
    assert meta['archivo_principal'] == 'main.tex' and meta['motor'] == 'pdflatex', 'principal y motor detectados'
    assert meta['archivos'] == 2 and meta['origen'] == 'overleaf'
    # La carpeta contenedora se disuelve: las fuentes quedan en la raíz de la plantilla.
    assert _raiz(biblioteca, meta['id']) == ['figuras/figura.tex', 'main.tex', 'meta.json']
    assert json.loads((raiz / 'meta.json').read_text())['id'] == meta['id']
    assert plantillas.listar()[0]['vista_previa'] is False, 'sin compilar todavía no hay miniatura'


def test_cp_e3_18_detecta_el_motor_por_comentario_magico_y_por_pistas(tmp_path):
    def caso(nombre, archivos):
        carpeta = tmp_path / nombre
        carpeta.mkdir()
        for archivo, texto in archivos.items():
            (carpeta / archivo).write_text(texto, encoding='utf-8')
        return carpeta

    # El comentario mágico del archivo principal manda sobre cualquier otra pista.
    magico = caso('magico', {'a.tex': '% !TeX program = lualatex\n\\documentclass{article}\n\\setmainfont{Arial}'})
    assert plantillas.detectar_motor(magico, 'a.tex') == 'lualatex'
    fuentes = caso('fuentes', {'b.tex': '\\documentclass{article}\n\\setmainfont{Arial}'})
    assert plantillas.detectar_motor(fuentes, 'b.tex') == 'xelatex'
    lua = caso('lua', {'c.tex': '\\documentclass{article}', 'capitulo.tex': '\\directlua{tex.print("x")}'})
    assert plantillas.detectar_motor(lua, 'c.tex') == 'lualatex', 'un \\directlua en cualquier .tex cuenta'
    (lua / 'capitulo.tex').unlink()
    assert plantillas.detectar_motor(lua, 'c.tex') == 'pdflatex'


def test_cp_e3_18_zip_con_un_solo_archivo_en_la_raiz(biblioteca):
    # Sin carpeta contenedora y con un único archivo: main.tex no es una carpeta que disolver.
    meta = plantillas.importar_zip(_zip({'main.tex': PLANTILLA}), 'Suelto')
    assert meta['archivos'] == 1 and meta['archivo_principal'] == 'main.tex'
    assert _raiz(biblioteca, meta['id']) == ['main.tex', 'meta.json']


def test_cp_e3_19_zip_de_compresor_de_escritorio_se_importa_como_uno_limpio(biblioteca):
    mac = _zip({'Mi Plantilla/main.tex': PLANTILLA, 'Mi Plantilla/.DS_Store': b'\x00',
                '__MACOSX/._main.tex': b'\x00\x05\x16\x07', '__MACOSX/Mi Plantilla/._figuras': b'\x00',
                'Mi Plantilla/figuras/.DS_Store': b'\x00'})
    limpio = _zip({'main.tex': PLANTILLA}, carpeta='Mi Plantilla')
    con_mac = plantillas.importar_zip(mac, 'Hecho en macOS')
    sin_mac = plantillas.importar_zip(limpio, 'Limpio')
    assert con_mac['archivo_principal'] == sin_mac['archivo_principal'] == 'main.tex'
    assert _raiz(biblioteca, con_mac['id']) == ['main.tex', 'meta.json'], 'ni __MACOSX ni .DS_Store entran'
    assert con_mac['archivos'] == 1


def test_cp_e3_19_zip_solo_con_restos_de_escritorio_se_rechaza(biblioteca):
    with pytest.raises(plantillas.PlantillaError, match='vac'):
        plantillas.importar_zip(_zip({'__MACOSX/._main.tex': b'\x00', '.DS_Store': b'\x00'}), 'Vacío')
    assert not biblioteca.exists() or not any(biblioteca.iterdir()), 'no se escribió ninguna plantilla'


def test_cp_e3_20_preview_por_post_compila_y_deja_pdf_y_miniatura(biblioteca, api, tmp_path):
    meta = plantillas.importar_zip(_zip({'main.tex': PLANTILLA}, carpeta='Proyecto Overleaf'), 'Con vista previa')
    ruta = f"/api/plantillas/{meta['id']}"
    respuesta = api.post(ruta + '/preview')
    cuerpo = respuesta.json()
    assert respuesta.status_code == 200 and cuerpo['success'] and cuerpo['vista_previa'], cuerpo['log']
    assert 'preview.pdf' in _raiz(biblioteca, meta['id']) and 'miniatura.png' in _raiz(biblioteca, meta['id'])
    assert plantillas.listar()[0]['vista_previa'] is True
    # La compilación trabaja sobre una copia temporal y la retira al terminar.
    assert not (Path(tempfile.gettempdir()) / 'latex-plantillas' / meta['id']).exists(), 'la copia de trabajo se borra'
    pdf = api.get(ruta + '/preview')
    assert pdf.status_code == 200 and pdf.headers['content-type'] == 'application/pdf' and pdf.content.startswith(b'%PDF')
    miniatura = api.get(ruta + '/miniatura')
    assert miniatura.status_code == 200 and miniatura.headers['content-type'] == 'image/png'
    assert miniatura.content.startswith(b'\x89PNG\r\n\x1a\n')


def test_cp_e3_21_plantilla_que_no_compila_responde_el_registro_y_sin_miniatura(biblioteca, api):
    meta = plantillas.importar_zip(_zip({'main.tex': ROTA}), 'Rota')
    carpeta = biblioteca / meta['id']
    # Una vista previa vieja no puede seguir afirmando que la plantilla compila.
    (carpeta / 'preview.pdf').write_bytes(b'%PDF-viejo')
    (carpeta / 'miniatura.png').write_bytes(b'\x89PNG-viejo')
    respuesta = api.post(f"/api/plantillas/{meta['id']}/preview")
    cuerpo = respuesta.json()
    assert respuesta.status_code == 200 and cuerpo['success'] is False and cuerpo['vista_previa'] is False
    assert 'comandoQueNoExiste' in cuerpo['log'], 'el registro explica el fallo'
    assert 'preview.pdf' not in _raiz(biblioteca, meta['id']) and 'miniatura.png' not in _raiz(biblioteca, meta['id'])
    assert plantillas.listar()[0]['vista_previa'] is False
    assert api.get(f"/api/plantillas/{meta['id']}/preview").status_code == 422


def test_cp_e3_22_usar_plantilla_importada_crea_un_proyecto_que_compila(biblioteca, tmp_path):
    meta = plantillas.importar_zip(
        _zip({'main.tex': PLANTILLA, 'estilo.sty': b'% estilo propio', 'figuras/figura.tex': b'% figura'},
             carpeta='Proyecto Overleaf'), 'Para proyecto')
    api_previa = biblioteca / meta['id']
    (api_previa / 'preview.pdf').write_bytes(b'%PDF')
    (api_previa / 'miniatura.png').write_bytes(b'\x89PNG')
    registro = tmp_path / 'registry'
    creado = plantillas.usar(meta['id'], 'DesdePlantilla', registro)
    assert creado == {'ok': True, 'nombre': 'DesdePlantilla', 'main_file': 'main.tex', 'motor': 'pdflatex'}
    proyecto = registro / 'DesdePlantilla'
    assert sorted(p.relative_to(proyecto).as_posix() for p in proyecto.rglob('*') if p.is_file() and '.latex-local' not in p.parts) == [
        'config.json', 'estilo.sty', 'figuras/figura.tex', 'main.tex'], 'ni metadatos ni vista previa en el proyecto'
    assert json.loads((proyecto / 'config.json').read_text())['main_file'] == 'main.tex'
    assert json.loads((plantillas._carpeta(meta['id']) / 'meta.json').read_text())['veces_usada'] == 1
    resultado = asyncio.run(compile_latex(proyecto, 'main.tex', 'pdflatex', 'final', 1))
    assert resultado.success and (proyecto / 'main.pdf').is_file(), resultado.log
    with pytest.raises(plantillas.PlantillaError, match='Ya existe'):
        plantillas.usar(meta['id'], 'DesdePlantilla', registro)


def test_cp_e3_20_las_demostraciones_nacen_con_vista_previa(biblioteca):
    creadas = plantillas.crear_demostraciones()
    assert len(creadas) == 4 and {p['vista_previa'] for p in plantillas.listar()} == {True}, \
        'la biblioteca se ve con imágenes desde la primera visita'
    for carpeta in biblioteca.iterdir():
        assert (carpeta / 'preview.pdf').read_bytes().startswith(b'%PDF') and (carpeta / 'miniatura.png').is_file()
    assert plantillas.crear_demostraciones() == [], 'repetir la siembra no crea nada'
    # La carpeta de datos del host solo recibe la biblioteca: la copia de trabajo se retira.
    assert not (Path(tempfile.gettempdir()) / 'latex-plantillas').exists() or \
        not any((Path(tempfile.gettempdir()) / 'latex-plantillas').iterdir())


def test_cp_e3_23_las_demostraciones_se_titulan_con_tilde(biblioteca):
    plantillas.crear_demostraciones()
    assert sorted(p['nombre'] for p in plantillas.listar()) == [
        'Demostración · Artículo', 'Demostración · Informe', 'Demostración · Presentación', 'Demostración · Tesis']
    # Una biblioteca sembrada por una versión sin tildes se corrige al volver a sembrar;
    # un título cambiado a mano se respeta y nada se reescribe ni se vuelve a compilar.
    for carpeta in biblioteca.iterdir():
        meta = carpeta / 'meta.json'
        datos = json.loads(meta.read_text(encoding='utf-8'))
        if datos['nombre'].endswith('Artículo'):
            datos['nombre'] = 'Demostración · Articulo'
        elif datos['nombre'].endswith('Presentación'):
            datos['nombre'] = 'Presentación de la facultad'
        meta.write_text(json.dumps(datos, ensure_ascii=False), encoding='utf-8')
    assert plantillas.crear_demostraciones() == [], 'la corrección no crea nada'
    nombres = sorted(p['nombre'] for p in plantillas.listar())
    assert 'Demostración · Artículo' in nombres and 'Presentación de la facultad' in nombres, nombres
    assert 'Demostración · Articulo' not in nombres, nombres
