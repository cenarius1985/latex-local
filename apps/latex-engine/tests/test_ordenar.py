"""Planificador de la migración a la convención (PRD 00-24, etapa 2;
CP-E8-12 a CP-E8-20 y CP-E8-28). Función pura: nada escribe nada."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'backend'))
from ordenar import planificar, ruta_nueva

TEX = '\\documentclass{clase}\n\\begin{document}\n\\end{document}\n'


def _estructura_real():
    """Un proyecto con la estructura genérica del CP-E8-12: principal y capítulos
    en una subcarpeta, figuras, tablas, bibliografía y estilos en carpetas
    propias, clase en la raíz y una carpeta de otro idioma sin uso."""
    archivos = [
        'en/main.tex', 'en/intro.tex', 'en/metodo.tex',
        'Figuras/esquema.png', 'Figuras/sub/x.jpg',
        'Tablas/resultados.tex',
        'Estilos/revista.bst', 'clase.cls',
        'Bibliografia/refs.bib',
        'es/main.tex', 'es/intro.tex',
    ]
    contenidos = {
        'en/main.tex': (
            '\\documentclass{clase}\n'
            '\\bibliographystyle{revista}\n'
            '\\graphicspath{{../Figuras/}}\n'
            '\\begin{document}\n'
            '\\input{intro}\n'
            '\\include{metodo}\n'
            '\\input{../Tablas/resultados}\n'
            '\\includegraphics{esquema}\n'
            '\\includegraphics{sub/x}\n'
            '\\bibliography{../Bibliografia/refs}\n'
            '\\end{document}\n'
        ),
        'en/intro.tex': '\\section{Intro}\n\\import{.}{metodo}\n',
        'en/metodo.tex': '\\section{Método}\n',
        'es/main.tex': TEX,
        'es/intro.tex': TEX,
        'Tablas/resultados.tex': '\\begin{tabular}{ll}a & b\\end{tabular}\n',
        'Bibliografia/refs.bib': '@article{a, title={A}}\n',
        'clase.cls': '\\NeedsTeXFormat{LaTeX2e}\n\\ProvidesClass{clase}\n',
        'Estilos/revista.bst': 'ENTRY { title } {} {} {}\n',
    }
    return archivos, contenidos


def _plan(incluir=None):
    archivos, contenidos = _estructura_real()
    return planificar(archivos, 'en/main.tex', contenidos, incluir_sin_uso=incluir or [])


def _mapa(plan):
    return {m['de']: m['a'] for m in plan['movimientos']}


def test_cp_e8_12_estructura_real_al_plan_sin_colisiones():
    plan = _plan()
    mapa = _mapa(plan)
    assert mapa['en/main.tex'] == 'main.tex'
    assert mapa['en/intro.tex'] == 'capitulos/intro.tex'
    assert mapa['en/metodo.tex'] == 'capitulos/metodo.tex'
    assert mapa['Figuras/esquema.png'] == 'imagenes/esquema.png'
    assert mapa['Figuras/sub/x.jpg'] == 'imagenes/sub/x.jpg', 'la estructura interna se conserva'
    assert mapa['Tablas/resultados.tex'] == 'tablas/resultados.tex'
    assert mapa['Estilos/revista.bst'] == 'estilos/revista.bst'
    assert mapa['clase.cls'] == 'estilos/clase.cls'
    assert mapa['Bibliografia/refs.bib'] == 'referencias.bib'
    assert plan['colisiones'] == []
    assert plan['no_resueltas'] == []
    # La carpeta del otro idioma no se copia y queda listada (D5).
    carpetas_sin_uso = {s['carpeta'] for s in plan['sin_uso']}
    assert carpetas_sin_uso == {'es'}
    # La clase es de terceros: no se reescribe y su carpeta entra en las rutas.
    assert plan['rutas_busqueda'] == ['estilos']
    assert not any(r['archivo'].endswith('.cls') for r in plan['reescrituras'])


def test_cp_e8_14_toda_referencia_se_reescribe_a_su_ruta_nueva():
    plan = _plan()
    reescrituras = {(r['archivo'], r['linea']): r for r in plan['reescrituras']}
    principal = 'main.tex'
    assert reescrituras[(principal, 5)]['despues'] == '\\input{capitulos/intro}'
    assert reescrituras[(principal, 6)]['despues'] == '\\include{capitulos/metodo}'
    assert reescrituras[(principal, 7)]['despues'] == '\\input{tablas/resultados}'
    assert reescrituras[(principal, 8)]['despues'] == '\\includegraphics{imagenes/esquema}'
    assert reescrituras[(principal, 9)]['despues'] == '\\includegraphics{imagenes/sub/x}'
    assert reescrituras[(principal, 10)]['despues'] == '\\bibliography{referencias}'
    assert reescrituras[(principal, 2)]['despues'] == '\\bibliographystyle{estilos/revista}'
    # \import en un capítulo: los dos grupos se vuelven uno con la ruta desde la raíz.
    assert reescrituras[('capitulos/intro.tex', 2)]['despues'] == '\\import{capitulos/metodo.tex}'
    # Cada una trae antes y después con archivo y línea.
    for r in plan['reescrituras']:
        assert r['antes'] and r['despues'] and r['archivo'] and r['linea'] >= 1


def test_cp_e8_15_comentarios_y_verbatim_quedan_intactos():
    archivos = ['main.tex', 'fig.png']
    contenidos = {
        'main.tex': (
            '\\documentclass{article}\n'
            '% \\includegraphics{vieja}\n'
            '\\begin{verbatim}\n\\includegraphics{en_verbatim}\n\\end{verbatim}\n'
            '\\begin{lstlisting}\n\\input{en_listing}\n\\end{lstlisting}\n'
            '\\begin{document}\n'
            '\\includegraphics{fig}\n'
            '\\end{document}\n'
        ),
    }
    plan = planificar(archivos, 'main.tex', contenidos)
    assert len(plan['reescrituras']) == 1, plan['reescrituras']
    assert plan['reescrituras'][0]['despues'] == '\\includegraphics{imagenes/fig}'
    assert not plan['no_resueltas'], plan['no_resueltas']


def test_cp_e8_16_paquete_de_distribucion_queda_igual_y_estilo_propio_se_resuelve():
    archivos = ['main.tex', 'paquetes/propio.sty', 'propia.cls']
    contenidos = {
        'main.tex': '\\documentclass{propia}\n\\usepackage{graphicx}\n\\usepackage{paquetes/propio}\n\\begin{document}\\end{document}\n',
        'paquetes/propio.sty': '\\NeedsTeXFormat{LaTeX2e}\n\\ProvidesPackage{propio}\n',
        'propia.cls': '\\NeedsTeXFormat{LaTeX2e}\n\\LoadClass{article}\n',
    }
    plan = planificar(archivos, 'main.tex', contenidos)
    reescrituras = {(r['archivo'], r['antes']): r for r in plan['reescrituras']}
    assert ('main.tex', '\\usepackage{graphicx}') not in reescrituras, 'el paquete de la distribución no se toca'
    assert reescrituras[('main.tex', '\\usepackage{paquetes/propio}')]['despues'] == '\\usepackage{estilos/propio}'
    assert not any(r['archivo'].endswith(('.cls', '.sty')) for r in plan['reescrituras']), \
        'clases y estilos de terceros sin tocar'
    assert plan['rutas_busqueda'] == ['estilos']


def test_cp_e8_17_referencia_a_archivo_ausente_queda_y_se_informa():
    archivos = ['main.tex', 'intro.tex']
    contenidos = {'main.tex': '\\documentclass{article}\n\\begin{document}\n\\input{falta}\n\\input{intro}\n\\end{document}\n',
                  'intro.tex': TEX}
    plan = planificar(archivos, 'main.tex', contenidos)
    assert len(plan['no_resueltas']) == 1
    assert plan['no_resueltas'][0]['ruta'] == 'falta'
    assert plan['reescrituras'][0]['despues'] == '\\input{capitulos/intro}'


def test_cp_e8_18_colision_con_prefijo_de_carpeta_de_origen():
    archivos = ['uno/portada.png', 'dos/portada.png', 'main.tex']
    contenidos = {
        'main.tex': '\\documentclass{article}\n\\begin{document}\n\\includegraphics{uno/portada}\n\\includegraphics{dos/portada}\n\\end{document}\n',
    }
    plan = planificar(archivos, 'main.tex', contenidos)
    mapa = _mapa(plan)
    # «dos» se procesa antes que «uno» (orden alfabético) y conserva el destino limpio.
    assert mapa['dos/portada.png'] == 'imagenes/portada.png'
    assert mapa['uno/portada.png'] != mapa['dos/portada.png']
    assert plan['colisiones'] and plan['colisiones'][0]['origenes'] == ['dos/portada.png', 'uno/portada.png']
    # La reescritura del segundo apunta al destino resuelto (sin extensión, como llegaba).
    assert '\\includegraphics{imagenes/portada}' in [r['despues'] for r in plan['reescrituras']]
    assert '\\includegraphics{imagenes/uno-portada}' in [r['despues'] for r in plan['reescrituras']]


def test_cp_e8_19_nombres_no_direccionables_y_caso_del_disco():
    archivos = ['Contenido/Intro.tex', 'mis figuras/Esquema ñ.png', 'main.tex']
    contenidos = {
        'main.tex': '\\documentclass{article}\n\\begin{document}\n'
                    '\\input{contenido/intro}\n'
                    '\\includegraphics{mis figuras/esquema ñ}\n'
                    '\\end{document}\n',
        'Contenido/Intro.tex': TEX,
    }
    plan = planificar(archivos, 'main.tex', contenidos)
    mapa = _mapa(plan)
    assert mapa['Contenido/Intro.tex'] == 'capitulos/Intro.tex', 'el nombre direccionable se conserva con su caja'
    assert mapa['mis figuras/Esquema ñ.png'] == 'imagenes/Esquema-n.png'
    assert any(r['renombrado'] for r in plan['movimientos'])
    # La referencia toma las mayúsculas y minúsculas del disco.
    assert '\\input{capitulos/Intro}' in [r['despues'] for r in plan['reescrituras']]


def test_cp_e8_20_otro_idioma_sin_uso_y_su_inclusion_en_otros():
    archivos, contenidos = _estructura_real()
    sin_incluir = planificar(archivos, 'en/main.tex', contenidos)
    assert {s['carpeta'] for s in sin_incluir['sin_uso']} == {'es'}
    incluido = planificar(archivos, 'en/main.tex', contenidos, incluir_sin_uso=['es'])
    mapa = _mapa(incluido)
    assert mapa['es/main.tex'] == 'otros/es/main.tex'
    assert mapa['es/intro.tex'] == 'otros/es/intro.tex'
    assert incluido['sin_uso'] == []


def test_cp_e8_28_proyecto_ya_ordenado_no_tiene_nada_que_cambiar():
    archivos = ['main.tex', 'capitulos/intro.tex', 'imagenes/fig.png']
    contenidos = {
        'main.tex': '\\documentclass{article}\n\\begin{document}\n\\input{capitulos/intro}\n\\includegraphics{imagenes/fig}\n\\end{document}\n',
        'capitulos/intro.tex': TEX,
    }
    plan = planificar(archivos, 'main.tex', contenidos)
    assert plan['ya_ordenado'] is True
    assert all(m['de'] == m['a'] for m in plan['movimientos'])
    assert plan['reescrituras'] == [] and plan['no_resueltas'] == []


def test_ruta_nueva_con_y_sin_extension():
    assert ruta_nueva('capitulos/intro.tex', 'input', con_extension=False) == 'capitulos/intro'
    assert ruta_nueva('referencias.bib', 'bibliography') == 'referencias'
    assert ruta_nueva('referencias.bib', 'addbibresource') == 'referencias.bib'
    assert ruta_nueva('imagenes/sub/x.png', 'includegraphics') == 'imagenes/sub/x.png'
    assert ruta_nueva('estilos/propio.sty', 'usepackage', con_extension=False) == 'estilos/propio'
    assert ruta_nueva('imagenes/sub/x.png', 'includegraphics', base_compilacion='capitulos') == '../imagenes/sub/x.png'
