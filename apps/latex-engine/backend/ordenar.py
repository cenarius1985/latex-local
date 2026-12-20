"""Planificador de la migración a la convención (PRD 24, etapas 2 y 3).

`planificar` es una función pura: entran los archivos del proyecto, el principal
elegido, el texto de los archivos y el perfil de convención; sale el plan en
seco (movimientos, cambios de nombre, reescrituras de referencias, excluidos,
sin resolver y colisiones). Sin base de datos y sin TeX, para probarlo en
milisegundos. La aplicación sobre el plan vive en `aplicar` (etapa 3).

Punto de partida de la tabla de comandos: `MRI/estudio-doctorado`,
`backend/estudio/ingest/extractores.py` (`_DROP`, líneas 134–142; MIT), con el
escáner escrito nuevo: allí la lista sirve para quitar texto, aquí para
resolver rutas en el orden en que TeX las busca.
"""

import os
import re
import shutil
import tempfile
import unicodedata
import zipfile
import io
import asyncio
from pathlib import Path, PurePosixPath

from compiler import compile_latex
from cargar import examinar_carpeta
from safety import SafeStore

# Perfil de convención «LaTeX Local» (decisión D1): editable en el diálogo y
# guardable como perfil. La bibliografía es el NOMBRE del archivo destino.
PERFIL_LATEX_LOCAL = {
    'principal': 'main.tex',
    'capitulos': 'capitulos',
    'imagenes': 'imagenes',
    'tablas': 'tablas',
    'estilos': 'estilos',
    'bibliografia': 'referencias.bib',
    'otros': 'otros',
}

# Comandos con una ruta en su argumento y el rol al que corresponde (D6, RF-E8-10).
COMANDOS = {
    'input': 'capitulo',
    'include': 'capitulo',
    'subfile': 'capitulo',
    'import': 'capitulo',
    'subimport': 'capitulo',
    'includegraphics': 'imagen',
    'pgfimage': 'imagen',
    'includepdf': 'imagen',
    'lstinputlisting': 'otro',
    'bibliography': 'bibliografia',
    'addbibresource': 'bibliografia',
    'usepackage': 'estilo',
    'RequirePackage': 'estilo',
    'documentclass': 'clase',
    'bibliographystyle': 'estilo',
}
EXTENSION_DE = {
    'capitulo': ['.tex'],
    'imagen': ['.png', '.jpg', '.jpeg', '.pdf', '.eps', '.svg', '.webp', '.tif', '.tiff', '.gif'],
    'bibliografia': ['.bib'],
    'estilo': ['.sty', '.bst', '.bbx', '.cbx'],
    'clase': ['.cls', '.clo', '.def', '.fd'],
    'otro': [''],
}
SIN_EXTENSION_EN_ARG = {'input', 'include', 'subfile', 'bibliography'}
# Los paquetes, clases y estilos que no resuelven dentro del proyecto son casi
# siempre de la distribución TeX: se dejan igual y no ensucian «sin resolver»
# (CP-E8-16); una referencia perdida de capítulo o figura sí se informa (CP-E8-17).
SILENCIOSOS = {'usepackage', 'RequirePackage', 'documentclass', 'bibliographystyle'}
ENTORNOS_LITERALES = ('verbatim', 'lstlisting', 'Verbatim', 'minted')
DIRECTORIOS_IMAGEN_POR_NOMBRE = ('figuras', 'figura', 'figures', 'figure', 'imagenes', 'imagen',
                                 'images', 'image', 'figs', 'img', 'graphics', 'graficos')
DIRECTORIOS_TABLA_POR_NOMBRE = ('tablas', 'tabla', 'tables', 'table')
DIRECTORIOS_ESTILO_POR_NOMBRE = ('estilos', 'estilo', 'styles', 'style', 'formato', 'formatos',
                                 'setup', 'configuracion')

COMANDO_RE = re.compile(
    r'\\(' + '|'.join(sorted(COMANDOS, key=len, reverse=True)) + r')\s*\*?\s*(?:\[[^\]]*\])*\s*\{([^{}]*)\}'
)
GRAFICSPATH_RE = re.compile(r'\\graphicspath\s*\{((?:\s*\{[^{}]*\})+)\s*\}')
COMMENT_RE = re.compile(r'(?<!\\)%.*')


def _norm(ruta: str) -> str:
    return PurePosixPath(ruta.replace('\\', '/')).as_posix()


def _sin_extension(ruta: str) -> str:
    return str(PurePosixPath(_norm(ruta)).with_suffix(''))


def _ascii(nombre: str) -> str:
    """Un nombre que TeX puede direccionar: sin espacios ni acentos (D4)."""
    plano = unicodedata.normalize('NFKD', nombre)
    plano = ''.join(c for c in plano if not unicodedata.combining(c))
    plano = re.sub(r'\s+', '-', plano)
    plano = re.sub(r'[^A-Za-z0-9._-]', '', plano)
    return plano or 'archivo'


def _juntos(carpeta: str, nombre: str) -> str:
    return _norm(str(PurePosixPath(carpeta) / nombre)) if carpeta else _norm(nombre)


# ---------------------------------------------------------------- referencia ----

def _ref_de(texto: str, inicio: int) -> str:
    r"""El primer argumento no vacío de `\import{dir}{archivo}` o el único de los demás."""
    trozo = texto[inicio:inicio + 200]
    if trozo.startswith('{'):
        prof = 0
        for i, c in enumerate(trozo):
            if c == '{':
                prof += 1
            elif c == '}':
                prof -= 1
                if prof == 0:
                    return trozo[1:i]
        return trozo[1:]
    return trozo.split('\\')[0].split('{')[0].strip()


def _resolver(arg: str, archivo: str, rol: str, rutas_busqueda: list, indice: dict, dirs_imagen: list) -> str | None:
    """El archivo del proyecto al que apunta una referencia, probando en el orden
    en que TeX busca: la carpeta del archivo que referencia, las rutas de
    búsqueda, la raíz y (para figuras) los directorios de \\graphicspath. Sin
    distinguir mayúsculas: la reescritura toma las del disco (RF-E8-11)."""
    arg_limpio = arg.strip().strip('"{} ')
    if not arg_limpio or arg_limpio.startswith('\\') or ':' in arg_limpio:
        return None
    base = PurePosixPath(archivo).parent
    extensiones = EXTENSION_DE.get(rol) or ['']
    candidatas = []
    if rol == 'imagen':
        for d in dirs_imagen + rutas_busqueda + [''] :
            candidatas.append(_juntos(d, arg_limpio))
    else:
        lugares = [str(base)] if str(base) != '.' else ['']
        for d in rutas_busqueda + ['']:
            if d not in lugares:
                lugares.append(d)
        for d in lugares:
            candidatas.append(_juntos(d, arg_limpio))
    for candidata in candidatas:
        candidata = _norm(os.path.normpath(candidata))  # «en/../Tablas/x» -> «Tablas/x»
        if candidata in indice.values():
            return candidata
        con_ext = candidata + extensiones[0] if extensiones[0] else candidata
        if con_ext in indice.values():
            return con_ext
        for ext in extensiones:
            if ext and (candidata + ext) in indice.values():
                return candidata + ext
    # Sin distinguir mayúsculas ni acentos del camino (Windows y macOS no distinguen).
    plano = {k.lower(): v for k, v in indice.items()}
    for candidata in candidatas:
        candidata = _norm(os.path.normpath(candidata))
        if candidata.lower() in plano:
            return plano[candidata.lower()]
        for ext in extensiones:
            if ext and (candidata + ext).lower() in plano:
                return plano[candidata + ext]
    return None


def _scan_referencias(texto: str, archivo: str, rutas_busqueda: list, indice: dict, dirs_imagen: list) -> dict:
    """Las referencias de un archivo, fuera de comentarios y de entornos
    literales (CP-E8-15). Devuelve, por número de línea, la lista de
    (comando, argumento, inicio, fin, resuelta)."""
    halladas = []
    lineas = texto.split('\n')
    pos = 0
    literal = None
    for numero, linea in enumerate(lineas, 1):
        if literal:
            if re.search(r'\\end\{' + re.escape(literal) + r'\}', linea):
                literal = None
            pos += len(linea) + 1
            continue
        m_literal = re.search(r'\\begin\{(' + '|'.join(ENTORNOS_LITERALES) + r')\}', linea)
        if m_literal:
            literal = m_literal.group(1)
            pos += len(linea) + 1
            continue
        visible = COMMENT_RE.sub('', linea)
        for m in re.finditer(COMANDO_RE, visible):
            comando, arg = m.group(1), m.group(2)
            if comando in ('import', 'subimport'):
                # \import{dir}{archivo}: los DOS grupos van juntos; el tramo a
                # reemplazar cubre a los dos.
                par = re.match(r'\{([^{}]*)\}\s*\{([^{}]*)\}', visible[m.start(2) - 1:])
                if par:
                    arg = _juntos(par.group(1), par.group(2))
                    tramo, desde = par.group(0), pos + m.start(2) - 1
                else:
                    tramo, desde = arg, pos + m.start(2)
            else:
                tramo, desde = arg, pos + m.start(2)
            halladas.append(dict(comando=comando, arg=arg, original=tramo, linea=numero,
                                 inicio=desde, fin=desde + len(tramo),
                                 resuelta=_resolver(arg, archivo, COMANDOS[comando], rutas_busqueda,
                                                    indice, dirs_imagen)))
        pos += len(linea) + 1
    return dict(lineas=lineas, halladas=halladas)


# ------------------------------------------------------------------- planificar ----

def planificar(archivos: list, principal: str, contenidos: dict, perfil: dict | None = None,
               incluir_sin_uso: list | None = None) -> dict:
    """El plan en seco (RF-E8-08). Nada escribe: cada movimiento es una pareja
    (de, a) y cada reescritura trae archivo, línea, antes y después."""
    perfil = {**PERFIL_LATEX_LOCAL, **(perfil or {})}
    incluir = set(incluir_sin_uso or [])
    archivos = [_norm(a) for a in archivos]
    indice = {a.lower(): a for a in archivos}  # minúsculas -> tal como está en el disco
    principal = _norm(principal)
    contenidos = { _norm(k): v for k, v in contenidos.items() }

    # Rutas de búsqueda del ORIGINAL que afectan la resolución (las propone cargar.py
    # a partir de .latexmkrc; aquí solo interesan las carpetas que existen).
    rutas_busqueda = []
    for a in archivos:
        primera = a.split('/')[0]
        if primera not in rutas_busqueda and primera != '.' and a.count('/') >= 1:
            rutas_busqueda.append(primera)
    rutas_busqueda.sort()
    dirs_imagen = sorted({a.split('/')[0] for a in archivos if a.count('/') >= 1
                          and a.split('/')[0].lower() in DIRECTORIOS_IMAGEN_POR_NOMBRE})

    # 1 · Alcance: lo que el principal usa (directa o indirectamente) y lo que no (D5).
    # Un archivo sin texto (una figura, un .bib) también cuenta como usado: solo
    # se escanean los de texto.
    alcance = {}
    por_ver = [principal]
    while por_ver:
        archivo = por_ver.pop()
        if archivo in alcance:
            continue
        if archivo not in contenidos:
            alcance[archivo] = dict(lineas=[], halladas=[])
            continue
        escaneo = _scan_referencias(contenidos[archivo], archivo, rutas_busqueda, indice, dirs_imagen)
        alcance[archivo] = escaneo
        for hallada in escaneo['halladas']:
            if hallada['resuelta'] and hallada['resuelta'] not in alcance:
                por_ver.append(hallada['resuelta'])
    sin_uso = sorted(a for a in archivos if a not in alcance)
    usados_extra = []
    for a in sin_uso:
        if a.split('/')[0] in incluir:
            usados_extra.append(a)

    # 2 · Mapa viejo -> nuevo (RF-E8-10 y D4).
    movimientos = []
    destino_por_archivo = {}
    ocupado_por_destino = {}
    colisiones = []
    bibliografia_asignada = None
    for archivo in sorted(alcance) + sorted(usados_extra):
        es_principal = archivo == principal
        carpeta_vieja = str(PurePosixPath(archivo).parent) if '/' in archivo else ''
        nombre = PurePosixPath(archivo).name
        rol, destino, motivo = None, None, ''
        if es_principal:
            destino, motivo = perfil['principal'], 'principal'
        elif archivo in usados_extra:
            # Lo que el principal no usa, incluido a pedido (D5): va a otros/
            # con su ruta completa para que nada se pierda.
            destino, motivo = _juntos(perfil['otros'], archivo), 'otros (incluido a pedido)'
        else:
            comandos = [h['comando'] for escaneo in alcance.values() for h in escaneo['halladas']
                        if h['resuelta'] == archivo]
            sufijo = PurePosixPath(nombre).suffix.lower()
            if sufijo in ('.sty', '.bst', '.bbx', '.cbx', '.cls', '.clo', '.def', '.fd') or \
               carpeta_vieja.lower() in DIRECTORIOS_ESTILO_POR_NOMBRE:
                rol, motivo = 'estilo', 'estilos'
            elif sufijo == '.bib' and ('bibliography' in comandos or 'addbibresource' in comandos):
                if bibliografia_asignada is None:
                    bibliografia_asignada = archivo
                    rol, destino, motivo = 'bibliografia', perfil['bibliografia'], 'bibliografía única activa'
                else:
                    rol, motivo = 'otro', 'otros (bibliografía adicional sin usar)'
            elif sufijo in ('.png', '.jpg', '.jpeg', '.pdf', '.eps', '.svg', '.webp', '.gif', '.tif', '.tiff'):
                rol, motivo = 'imagen', 'imagenes'
            elif carpeta_vieja.lower() in DIRECTORIOS_TABLA_POR_NOMBRE:
                rol, motivo = 'tabla', 'tablas'
            else:
                rol, motivo = 'capitulo', 'capitulos'
        if destino is None:
            carpeta_rol = {'estilo': 'estilos', 'imagen': 'imagenes', 'tabla': 'tablas',
                           'capitulo': 'capitulos', 'otro': 'otros'}.get(rol, '')
            if perfil.get(carpeta_rol):
                # La estructura interna se conserva (CP-E8-12): la subruta dentro
                # de su carpeta de origen sigue bajo la carpeta del rol, y los
                # tramos no direccionables se hacen ASCII igual que los archivos.
                interno = '/'.join(_ascii(p) for p in PurePosixPath(archivo).parts[1:])
                destino = _juntos(perfil[carpeta_rol], interno or nombre)
            else:
                destino = archivo
        # Renombrar solo lo necesario (D4): principal, bibliografía activa y lo que
        # TeX no puede direccionar. Todo lo demás conserva su nombre.
        nombre_nuevo = PurePosixPath(destino).name
        carpeta_nueva = str(PurePosixPath(destino).parent) if '/' in destino else ''
        renombrado = None
        if es_principal and nombre != nombre_nuevo:
            renombrado = 'archivo principal'
        elif archivo == bibliografia_asignada and nombre != PurePosixPath(perfil['bibliografia']).name:
            renombrado = 'bibliografía única activa'
        if not es_principal and destino != perfil['bibliografia'] and nombre != _ascii(nombre):
            nombre_nuevo = _ascii(nombre)
            destino = _juntos(carpeta_nueva, nombre_nuevo)
            renombrado = 'nombre no direccionable para TeX'
        # Colisión (CP-E8-18): dos orígenes al mismo destino; el segundo lleva el
        # prefijo de su carpeta de origen y queda anotado.
        if destino in ocupado_por_destino and ocupado_por_destino[destino] != archivo:
            prefijo = _ascii(carpeta_vieja.replace('/', '-')) if carpeta_vieja else 'raiz'
            deseado = destino
            destino = _juntos(carpeta_nueva, f'{prefijo}-{nombre_nuevo}')
            colisiones.append(dict(deseado=deseado, resuelto_con=destino,
                                   origenes=[ocupado_por_destino[deseado], archivo]))
        ocupado_por_destino[destino] = archivo
        destino_por_archivo[archivo] = destino
        movimientos.append(dict(de=archivo, a=destino, motivo=motivo, renombrado=renombrado))

    # 3 · Reescrituras (D6): ruta nueva explícita en los archivos propios; los
    # estilos y clases de terceros no se tocan.
    propios = {a for a, d in destino_por_archivo.items() if a in contenidos
               and PurePosixPath(a).suffix.lower() in ('.tex',) and a != principal}
    propios.add(principal)
    # Toda ruta nueva se calcula desde donde queda el principal: es la carpeta
    # donde corre la compilación y desde donde TeX resuelve las referencias.
    base_tex = str(PurePosixPath(destino_por_archivo[principal]).parent)
    reescrituras = []
    no_resueltas = []
    for archivo in sorted(propios):
        escaneo = alcance.get(archivo)
        if not escaneo:
            continue
        nuevo_archivo = destino_por_archivo[archivo]
        lineas = escaneo['lineas']
        # De atrás hacia adelante para no mover los índices al reemplazar.
        for hallada in sorted(escaneo['halladas'], key=lambda h: -h['inicio']):
            comando, arg, resuelta = hallada['comando'], hallada['arg'], hallada['resuelta']
            if not resuelta:
                if comando not in SILENCIOSOS and arg.strip():
                    no_resueltas.append(dict(archivo=nuevo_archivo, linea=hallada['linea'],
                                             comando=comando, ruta=arg.strip()))
                continue
            destino_ref = destino_por_archivo.get(resuelta)
            if destino_ref is None:
                continue
            con_ext = bool(Path(hallada['original'].strip()).suffix)
            nuevo_arg = ruta_nueva(destino_ref, comando, con_extension=con_ext, base_compilacion=base_tex)
            tramo = hallada['original']
            if comando in ('import', 'subimport'):
                # El tramo original eran los dos grupos con llaves; se vuelven a cerrar.
                nuevo_tramo = '{' + nuevo_arg + '}'
            else:
                nuevo_tramo = nuevo_arg
            if nuevo_tramo == tramo:
                continue
            linea = lineas[hallada['linea'] - 1]
            # La línea se reconstruye completa: antes y después íntegros para el informe.
            salto = sum(len(l) + 1 for l in lineas[:hallada['linea'] - 1])
            inicio_en_linea = hallada['inicio'] - salto
            nueva_linea = linea[:inicio_en_linea] + nuevo_tramo + linea[inicio_en_linea + len(tramo):]
            reescrituras.append(dict(archivo=nuevo_archivo, linea=hallada['linea'],
                                     antes=linea.strip(), despues=nueva_linea.strip(),
                                     motivo='mayúsculas' if resuelta.lower() == hallada['original'].strip().lower() and resuelta != hallada['original'].strip() else 'ruta nueva'))
            lineas[hallada['linea'] - 1] = nueva_linea
    contenidos_reescritos = {}
    for archivo in propios:
        escaneo = alcance.get(archivo)
        if escaneo and escaneo['lineas'] != contenidos[archivo].split('\n'):
            contenidos_reescritos[destino_por_archivo[archivo]] = '\n'.join(escaneo['lineas'])

    ya_ordenado = (not reescrituras and not no_resueltas and
                   all(m['de'] == m['a'] for m in movimientos) and not colisiones)
    carpetas = sorted({str(PurePosixPath(m['a']).parent) for m in movimientos if '/' in m['a']})
    return dict(
        movimientos=movimientos,
        renombres=[m for m in movimientos if m['renombrado']],
        reescrituras=reescrituras,
        no_resueltas=no_resueltas,
        colisiones=colisiones,
        sin_uso=_sin_uso_agrupado(sin_uso, incluir),
        contenidos_reescritos=contenidos_reescritos,
        carpetas_creadas=carpetas,
        # La carpeta de estilos y clases entra en las rutas de búsqueda del
        # proyecto nuevo: red de seguridad para las clases de terceros (D6).
        rutas_busqueda=[perfil['estilos']] if any(
            m['a'].split('/')[0] == perfil['estilos'] for m in movimientos) else [],
        principal_nuevo=destino_por_archivo.get(principal, principal),
        ya_ordenado=ya_ordenado,
        perfil=perfil,
    )


def _sin_uso_agrupado(sin_uso: list, incluir: list) -> list:
    """Lo que el principal no usa, agrupado por carpeta de primer nivel (una
    entrada por carpeta, no una por archivo). Los archivos sueltos de la raíz
    forman el grupo «(raíz)»."""
    grupos: dict[str, list] = {}
    for a in sin_uso:
        if a.split('/')[0] in incluir:
            continue
        carpeta = a.split('/')[0] if '/' in a else '(raíz)'
        grupos.setdefault(carpeta, []).append(a)
    return [dict(carpeta=c, archivos=sorted(x)) for c, x in sorted(grupos.items())]


def ruta_nueva(referencia_destino: str, comando: str, con_extension: bool = True, base_compilacion: str = '') -> str:
    """La ruta que el comando llevará tras la migración (D6). TeX resuelve las
    rutas desde la carpeta donde corre la compilación (la del archivo principal
    movido a la raíz), no desde la del archivo que referencia: la ruta se
    calcula contra esa base. Sin extensión donde TeX la omite
    (`\\input{capitulos/intro}`, `\\bibliography{referencias}`)."""
    referencia = PurePosixPath(referencia_destino)
    if COMANDOS.get(comando) == 'bibliografia' and comando == 'bibliography':
        return str(referencia.with_suffix(''))
    if not con_extension:
        referencia = referencia.with_suffix('')
    relativo = os.path.relpath(str(referencia), base_compilacion or '.').replace('\\', '/')
    return _norm(relativo)


def leer_contenidos(raiz: Path, archivos: list) -> dict:
    """El texto de los archivos de texto del árbol; los binarios no participan
    en el plan (solo se mueven)."""
    TEXTOS = {'.tex', '.bib', '.sty', '.cls', '.bst', '.clo', '.def', '.fd', '.latexmkrc', '.txt'}
    salida = {}
    for rel in archivos:
        if Path(rel).suffix.lower() in TEXTOS or Path(rel).name == '.latexmkrc':
            try:
                salida[rel] = (raiz / rel).read_text(encoding='utf-8', errors='replace')
            except OSError:
                pass
    return salida


# ------------------------------------------------------------- aplicar y verificar ----

class VerificacionError(Exception):
    """La compuerta (D3) no pasó: el plan se aplicó pero no se entrega el
    proyecto. Trae el informe con el porqué."""

    def __init__(self, informe):
        super().__init__(informe.get('motivo', 'La verificación no coincidió'))
        self.informe = informe


def vista(raiz: Path, principal: str, perfil: dict | None = None, incluir_sin_uso: list | None = None) -> dict:
    """El plan en seco sobre un árbol real (proyecto cargado o zona de espera):
    nada se crea ni se modifica."""
    examen = examinar_carpeta(raiz)
    return planificar(examen['archivos'], principal,
                      leer_contenidos(raiz, examen['archivos']), perfil, incluir_sin_uso)


def aplicar(nombre_nuevo: str, plan: dict, registro, origen_dir: Path, engine: str) -> None:
    """Escribe el proyecto ordenado por SafeStore: cada archivo del plan, con su
    texto reescrito cuando hay reescritura. La fuente solo se lee."""
    registro.create_project(nombre_nuevo, sin_plantilla=True)
    reescritos = plan['contenidos_reescritos']
    tienda = registro.store(nombre_nuevo)
    for m in plan['movimientos']:
        fuente = origen_dir / m['de']
        datos = reescritos[m['a']].encode('utf-8') if m['a'] in reescritos else fuente.read_bytes()
        tienda.write_bytes(m['a'], datos, None, 'migración a la convención')
    tienda.snapshot('migración completada')
    cfg = dict(main_file=plan['principal_nuevo'], engine=engine, mode='final', passes=2)
    if plan['rutas_busqueda']:
        cfg['search_paths'] = plan['rutas_busqueda']
    registro.save_config(nombre_nuevo, cfg)


def _paginas_y_texto(pdf_path) -> tuple:
    import pymupdf
    with pymupdf.open(pdf_path) as documento:
        return documento.page_count, [pagina.get_text() for pagina in documento]


def compilar_copia(raiz: Path, principal: str, engine: str, rutas_busqueda: list | None = None) -> dict:
    """Compila una COPIA temporal del original: compilarlo en su sitio dejaría
    dentro un PDF y una carpeta de trabajo, y eso ya sería tocarlo (PRD 24).
    Con las MISMAS rutas de búsqueda del proyecto: sin ellas, un principal en
    subcarpeta no ve las figuras de la raíz y la compuerta fallaría por un
     artefacto de la copia, no del documento."""
    temporal = Path(tempfile.mkdtemp(prefix='latex-migra-'))
    try:
        copia = temporal / 'proyecto'
        shutil.copytree(raiz, copia, ignore=shutil.ignore_patterns('.latex-local'))
        resultado = asyncio.run(compile_latex(copia, principal, engine, 'final', 2,
                                              **({'search_paths': rutas_busqueda} if rutas_busqueda else {})))
        salida = dict(success=resultado.success, log=(resultado.log or '')[-4000:])
        if resultado.pdf_path and Path(resultado.pdf_path).is_file():
            salida['paginas'], salida['texto'] = _paginas_y_texto(resultado.pdf_path)
        return salida
    finally:
        shutil.rmtree(temporal, ignore_errors=True)


def aplicar_y_verificar(nombre_nuevo: str, plan: dict, registro, origen_dir: Path,
                        principal_origen: str, engine: str, rutas_origen: list | None = None) -> dict:
    """El paso que entrega (o no) la migración (D3, compuerta estricta):
    original y resultado con el mismo motor; deben coincidir en éxito y en
    número de páginas (bloqueante); el texto de cada página se compara y las
    páginas distintas se informan sin bloquear."""
    aplicar(nombre_nuevo, plan, registro, origen_dir, engine)
    proyecto_nuevo = registro._effective_dir(nombre_nuevo)
    try:
        origen = compilar_copia(origen_dir, principal_origen, engine, rutas_origen)
        if not origen.get('success'):
            raise VerificacionError(dict(
                motivo='El original no compila en LaTeX Local con este motor; no se crea el proyecto ordenado.',
                compilacion_origen=dict(success=False, log=origen.get('log', '')[-2000:])))
        nuevo_cfg = registro.get_config(nombre_nuevo)
        rutas = registro.search_paths(nombre_nuevo)
        resultado_nuevo = asyncio.run(compile_latex(proyecto_nuevo, nuevo_cfg['main_file'], engine, 'final', 2,
                                                    **({'search_paths': rutas} if rutas else {})))
        salida_nueva = dict(success=resultado_nuevo.success, log=(resultado_nuevo.log or '')[-4000:])
        if resultado_nuevo.pdf_path and Path(resultado_nuevo.pdf_path).is_file():
            salida_nueva['paginas'], salida_nueva['texto'] = _paginas_y_texto(resultado_nuevo.pdf_path)
        if not salida_nueva.get('success'):
            raise VerificacionError(dict(
                motivo='El proyecto ordenado no compila; no se entrega.',
                compilacion_origen=dict(success=True, paginas=origen.get('paginas')),
                compilacion=dict(success=False, log=salida_nueva['log'][-2000:])))
        paginas_origen = origen.get('paginas', 0)
        paginas_nuevo = salida_nueva.get('paginas', 0)
        if paginas_origen != paginas_nuevo:
            raise VerificacionError(dict(
                motivo=f'El original tiene {paginas_origen} página(s) y el ordenado {paginas_nuevo}: no se entrega.',
                compilacion_origen=dict(success=True, paginas=paginas_origen),
                compilacion=dict(success=True, paginas=paginas_nuevo)))
        distintas = [i + 1 for i, (a, b) in enumerate(zip(origen.get('texto', []), salida_nueva.get('texto', []))) if a != b]
        return dict(compilacion_origen=dict(success=True, paginas=paginas_origen),
                    compilacion=dict(success=True, paginas=paginas_nuevo),
                    paginas_distintas=distintas)
    except VerificacionError:
        _desechar(nombre_nuevo, registro)
        raise
    except Exception:
        _desechar(nombre_nuevo, registro)
        raise


def _desechar(nombre_nuevo: str, registro) -> None:
    """Un proyecto recién creado por este mismo paso que no pasó la compuerta:
    se retira para que nada quede a medias (CP-E8-29)."""
    import uuid as _uuid
    carpeta = registro._project_dir(nombre_nuevo)
    if carpeta.is_dir():
        destino = registro.root / '.archived'
        destino.mkdir(exist_ok=True)
        shutil.move(str(carpeta), str(destino / (nombre_nuevo + '-' + _uuid.uuid4().hex[:8])))


def archivar_elimina(nombre_nuevo: str, registro) -> None:
    """Archivar el proyecto ordenado (CP-E8-29): el original sigue igual y no
    queda nada a medias; el propio archivado del registro se encarga."""
    registro.delete_project(nombre_nuevo)
