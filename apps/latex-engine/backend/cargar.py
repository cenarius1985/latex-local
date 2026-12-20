"""Carga de un proyecto existente (PRD 24, etapa 1).

Un proyecto que ya existe entra por una **zona de espera**: una carpeta oculta
fuera del registro de proyectos donde llegan los archivos tal cual son; el
proyecto solo se crea, y sus escrituras pasan por SafeStore, cuando la persona
confirma. La fuente solo se lee: nunca se escribe en el ZIP, en la carpeta
subida ni en la carpeta vinculada.

Aquí viven las piezas que no dependen de HTTP para poder probarlas en
milisegundos: el orden de preferencia de los candidatos a archivo principal,
las pistas del proyecto (`.latexmkrc`, `% !TeX root`, `% !TeX program`) y lo
que se deja fuera (generados, respaldos y ocultos).
"""
import os
import re
import shutil
import time
import uuid
import zipfile
import io
from pathlib import Path

from safety import SafeStore, GENERATED

# Carpetas y archivos que nunca forman parte de un proyecto: control de versiones,
# sombras de compresores y del sistema, y la propia casa de LaTeX Local.
CARPETAS_IGNORADAS = {'.git', '.svn', '.hg', '.idea', '.vscode', '__MACOSX', '.latex-local', 'node_modules'}
ARCHIVOS_IGNORADOS = {'.DS_Store', 'Thumbs.db', 'RESPALDO_MANIFIESTO.json', 'config.json'}
SUFIXOS_RESPALDO = {'.bak'}
# Generados que safety no lista (los deja visibles por si son deliberados),
# pero en una carga siempre son producto de una compilación anterior.
SUFIXOS_GENERADOS_CARGA = GENERATED | {'.bbl'}
LIMITE_ZIP = 500_000_000
HORAS_DE_VIDA = 24

# latexmk: $pdf_mode 1=pdflatex, 5=xelatex, 4=lualatex.
MODO_PDF_A_MOTOR = {1: 'pdflatex', 5: 'xelatex', 4: 'lualatex'}
PREFIJOS_PRINCIPAL = {'main.tex', 'principal.tex', 'documento.tex'}


def zona(raiz_proyectos: Path) -> Path:
    """La zona de espera: carpeta oculta dentro del registro, invisible para la
    lista de proyectos. Pasa cada vez limpiando las entradas viejas."""
    carpeta = raiz_proyectos / '.zona'
    carpeta.mkdir(exist_ok=True)
    limite = time.time() - HORAS_DE_VIDA * 3600
    for entrada in carpeta.iterdir():
        try:
            if entrada.stat().st_mtime < limite:
                shutil.rmtree(entrada, ignore_errors=True)
        except OSError:
            continue
    return carpeta


def iniciar(raiz_proyectos: Path) -> dict:
    """Abre una zona de espera vacía: una carpeta del navegador va a subir sus
    archivos ahí, uno por petición, antes de que se confirme la carga."""
    carpeta = zona(raiz_proyectos) / uuid.uuid4().hex
    carpeta.mkdir(parents=True)
    return dict(token=carpeta.name)


def motivo_exclusion(ruta: str) -> str | None:
    """Por qué un archivo del origen no se importa; None si entra."""
    partes = ruta.split('/')
    nombre = partes[-1]
    if nombre == '.latexmkrc':
        return None  # es una pista del proyecto, no un archivo oculto cualquiera
    if any(p in CARPETAS_IGNORADAS for p in partes):
        return 'carpeta de control o de compresor'
    if nombre in ARCHIVOS_IGNORADOS:
        return 'archivo interno de la aplicación o del sistema'
    if nombre.startswith('.'):
        return 'oculto'
    if nombre.endswith('.synctex.gz'):
        return 'generado por la compilación'
    if nombre.endswith('~') or Path(nombre).suffix.lower() in SUFIXOS_RESPALDO:
        return 'copia de respaldo'
    if Path(nombre).suffix.lower() in SUFIXOS_GENERADOS_CARGA:
        return 'generado por la compilación'
    return None


def examinar_carpeta(raiz: Path) -> dict:
    """Recorre un árbol (la zona de espera o una carpeta del servidor, en ambos
    casos solo lectura) y separa lo que entra de lo que se deja fuera."""
    archivos, excluidos = [], []
    for ruta in sorted(raiz.rglob('*')):
        if ruta.is_dir():
            continue
        rel = ruta.relative_to(raiz).as_posix()
        motivo = motivo_exclusion(rel)
        if motivo:
            excluidos.append(dict(ruta=rel, motivo=motivo))
        else:
            archivos.append(rel)
    return dict(archivos=archivos, excluidos=excluidos)


def _texto(raiz: Path, rel: str) -> str:
    try:
        return (raiz / rel).read_text(encoding='utf-8', errors='replace')
    except OSError:
        return ''


def _profundidad(ruta: str) -> int:
    return ruta.count('/')


def candidatos_archivo(raiz: Path, archivos: list[str]) -> list[str]:
    """Los .tex con `\\documentclass`, en orden de preferencia: los señalados con
    «% !TeX root», luego los nombres usuales cerca de la raíz, luego por
    profundidad y alfabéticamente. Determinista: la misma entrada da la misma
    lista. No ejecuta nada: solo lee."""
    con_clase = []
    magicos = []
    for rel in archivos:
        if not rel.endswith('.tex'):
            continue
        texto = _texto(raiz, rel)
        if not re.search(r'^\s*\\documentclass', texto, re.M) and '\\begin{document}' not in texto:
            continue
        if re.search(r'^\s*%\s*!TeX\s+root', texto, re.M):
            magicos.append(rel)
        else:
            con_clase.append(rel)
    ordenados = sorted(con_clase, key=lambda r: (
        r.lower() not in PREFIJOS_PRINCIPAL, _profundidad(r), r.lower()))
    return magicos + [r for r in ordenados if r not in magicos]


def pistas(raiz: Path, archivos: list[str]) -> dict:
    """Lo que el propio proyecto dice de sí, leído y nunca ejecutado:
    `.latexmkrc` (TEXINPUTS, BIBINPUTS, BSTINPUTS, $pdf_mode), «% !TeX root»
    y «% !TeX program»."""
    salida = dict(raiz=None, programa=None, modo_pdf=None, rutas=[], origen_rutas=None)
    for rel in archivos:
        if rel == '.latexmkrc':
            texto = _texto(raiz, rel)
            rutas = []
            for clave in ('TEXINPUTS', 'BIBINPUTS', 'BSTINPUTS'):
                for linea in texto.splitlines():
                    m = re.match(rf'\s*\${clave}\s*=\s*(.+)', linea) or re.match(rf'\s*{clave}\s*=\s*(.+)', linea)
                    if not m:
                        continue
                    for trozo in m.group(1).split(':'):
                        trozo = trozo.strip()
                        if not trozo or trozo.startswith('/') or trozo.startswith('$'):
                            continue
                        carpeta = trozo.rstrip('/').lstrip('./').strip('/')
                        if carpeta and carpeta not in rutas:
                            rutas.append(carpeta)
            if rutas:
                salida['rutas'] = rutas
                salida['origen_rutas'] = '.latexmkrc'
            m = re.search(r'\$pdf_mode\s*=\s*([1-5])', texto)
            if m:
                salida['modo_pdf'] = int(m.group(1))
        elif rel.endswith('.tex'):
            texto = _texto(raiz, rel)
            m = re.search(r'^\s*%\s*!TeX\s+root\s*=\s*(\S+)', texto, re.M)
            if m and not salida['raiz']:
                candidata = m.group(1).strip('"').replace('\\', '/')
                # El comentario se lee desde la carpeta del archivo que lo trae:
                # «../main.tex» en un capítulo apunta al principal en la raíz.
                resuelta = os.path.normpath(Path(rel).parent / candidata).replace('\\', '/')
                if not resuelta.startswith('..') and any(a == resuelta for a in archivos):
                    salida['raiz'] = resuelta
            m = re.search(r'^\s*%\s*!TeX\s+program\s*=\s*(\S+)', texto, re.M)
            if m and not salida['programa']:
                salida['programa'] = m.group(1)
    return salida


def motor_propuesto(pistas: dict) -> str:
    if pistas.get('programa') in {'pdflatex', 'xelatex', 'lualatex'}:
        return pistas['programa']
    if pistas.get('modo_pdf') in MODO_PDF_A_MOTOR:
        return MODO_PDF_A_MOTOR[pistas['modo_pdf']]
    return 'pdflatex'


def rutas_propuestas(pistas: dict, principal: str, archivos: list[str]) -> list[str]:
    """Rutas de búsqueda propuestas: las de .latexmkrc que existan y, si el
    principal vive en una subcarpeta, la raíz (donde un proyecto real guarda
    figuras, bibliografía y estilos compartidos)."""
    rutas = list(pistas.get('rutas') or [])
    presentes = set(archivos)
    rutas = [r for r in rutas if any(a == r or a.startswith(r + '/') for a in presentes)]
    if _profundidad(principal) > 0 and '.' not in rutas:
        rutas.append('.')
    return rutas


def _validar_rel(destino: Path, rel: str) -> Path:
    """Valida una ruta de ZIP sin la regla de partes ocultas de SafeStore.path
    (un `.gitignore` o el `.latexmkrc` del origen son legítimos): nada de rutas
    absolutas ni de «..», y el resultado no puede salir del destino."""
    p = Path(rel)
    if not rel or p.is_absolute() or '..' in p.parts:
        raise ValueError('Ruta no permitida: ' + rel)
    valido = (destino / p).resolve()
    if not valido.is_relative_to(destino.resolve()) or valido == destino.resolve():
        raise ValueError('Ruta fuera del destino: ' + rel)
    return valido


def descomprimir_zip(datos: bytes, raiz_proyectos: Path) -> dict:
    """Un ZIP a la zona de espera: se valida **todo lo que entra** antes de
    escribir nada (rutas absolutas, `..` y enlaces se rechazan sin dejar
    rastro), se deja fuera lo generable y se desdobla la carpeta contenedora
    única de Overleaf."""
    destino = zona(raiz_proyectos) / uuid.uuid4().hex
    destino.mkdir(parents=True)
    try:
        with zipfile.ZipFile(io.BytesIO(datos)) as archivo:
            infos = [i for i in archivo.infolist() if not i.is_dir()]
            if sum(i.file_size for i in infos) > LIMITE_ZIP:
                raise ValueError('El ZIP excede 500 MB descomprimidos')
            examen = {i.filename: motivo_exclusion(i.filename) for i in infos}
            conservados = [i for i in infos if examen[i.filename] is None]
            rutas_validas = []
            for info in conservados:
                rutas_validas.append(_validar_rel(destino, info.filename))  # rechaza todo antes de la primera escritura
            for info, valido in zip(conservados, rutas_validas):
                valido.parent.mkdir(parents=True, exist_ok=True)
                valido.write_bytes(archivo.read(info))
    except ValueError:
        shutil.rmtree(destino, ignore_errors=True)  # la zona queda limpia si se rechaza
        raise
    examen_informe = [dict(ruta=i.filename, motivo=examen[i.filename])
                      for i in infos if examen[i.filename]]
    desdoblada = _desdoblar(destino)
    resultado = examinar_carpeta(destino)
    return dict(token=destino.name, archivos=resultado['archivos'], excluidos=examen_informe,
                desdoblada=desdoblada)


def _desdoblar(destino: Path) -> bool:
    """Un ZIP de Overleaf llega con todo dentro de una sola carpeta; el proyecto
    es esa carpeta, así que su contenido sube a la raíz de la zona de espera."""
    primeros = [e for e in destino.iterdir()]
    if len(primeros) != 1 or not primeros[0].is_dir():
        return False
    contenedora = primeros[0]
    for hijo in sorted(contenedores_y_archivos(contenedora)):
        shutil.move(str(hijo), str(destino / hijo.name))
    contenedora.rmdir()
    return True


def contenedores_y_archivos(ruta: Path) -> list[Path]:
    return sorted(ruta.iterdir())


def agregar_archivo(token: str, raiz_proyectos: Path, ruta: str, datos: bytes) -> dict:
    """Un archivo de una carpeta del navegador a la zona de espera."""
    carpeta = zona(raiz_proyectos) / token
    if not carpeta.is_dir():
        raise FileNotFoundError('La zona de espera ya no existe: vuelve a empezar')
    tienda = SafeStore(carpeta)
    valido = tienda.path(ruta)  # rechaza rutas absolutas, «..» y enlaces
    motivo = motivo_exclusion(ruta)
    if motivo:
        return dict(omitido=True, motivo=motivo)
    valido.parent.mkdir(parents=True, exist_ok=True)
    valido.write_bytes(datos)
    return dict(omitido=False)


def analisis(raiz_proyectos: Path, token: str, origen: str, desdoblada: bool = False) -> dict:
    """Candidatos, pistas y propuesta para lo que ya está en la zona de espera."""
    carpeta = zona(raiz_proyectos) / token
    if not carpeta.is_dir():
        raise FileNotFoundError('La zona de espera ya no existe: vuelve a empezar')
    resultado = examinar_carpeta(carpeta)
    candidatos = candidatos_archivo(carpeta, resultado['archivos'])
    p = pistas(carpeta, resultado['archivos'])
    principal = p['raiz'] or (candidatos[0] if candidatos else '')
    return dict(token=token, origen=origen, desdoblada=desdoblada,
                archivos=resultado['archivos'], excluidos=resultado['excluidos'],
                candidatos=candidatos, pistas=p,
                principal=principal,
                motor=motor_propuesto(p),
                rutas=rutas_propuestas(p, principal, resultado['archivos']))


def mover_al_proyecto(nombre: str, token: str, registro) -> int:
    """Confirma la carga: crea el proyecto sin plantilla y pasa los archivos de
    la zona de espera por SafeStore (con historial). La zona queda limpia."""
    origen = zona(registro.root) / token
    if not origen.is_dir():
        raise FileNotFoundError('La zona de espera ya no existe: vuelve a empezar')
    registro.create_project(nombre, sin_plantilla=True)
    n = 0
    for ruta in sorted(p.relative_to(origen) for p in origen.rglob('*') if p.is_file()):
        rel = ruta.as_posix()
        if motivo_exclusion(rel):
            continue
        registro.store(nombre).write_bytes(rel, (origen / ruta).read_bytes(), None, 'carga del proyecto')
        n += 1
    registro.store(nombre).snapshot('carga inicial del proyecto')
    shutil.rmtree(origen, ignore_errors=True)
    return n
