import asyncio
import sys
import os
import shutil
import time
from dataclasses import dataclass, field
from pathlib import Path
from safety import SafeStore, atomic_write
from pdf_sync import source_revisions, cache_success


def _latex_env():
    env = os.environ.copy()
    # macOS necesita /Library/TeX/texbin al inicio del PATH; en el contenedor
    # latexmk ya está en el PATH y LATEX_TEXBIN permite cambiar esa carpeta.
    texbin = os.environ.get('LATEX_TEXBIN', '/Library/TeX/texbin')
    if texbin and Path(texbin).is_dir():
        env['PATH'] = texbin + os.pathsep + env.get('PATH', '')
    # TeX corta sus líneas a 79 columnas, en el terminal y también en el registro: un error con
    # una ruta larga llegaba partido y el diagnóstico, incompleto. Este es el ancho máximo.
    env['max_print_line'] = '2000'
    return env


@dataclass
class CompileResult:
    success: bool
    log: str
    pdf_path: str | None
    duration: float
    diagnostics: list = field(default_factory=list)


def diagnostics(log):
    import re
    result = []
    for line in log.splitlines():
        match = re.match(r'(?:\./)?([^:\n]+\.(?:tex|sty|cls|bib)):(\d+):\s*(.+)', line)
        if match:
            result.append(dict(file=match[1], line=int(match[2]), message=match[3], severity='error'))
        elif line.startswith('!'):
            result.append(dict(message=line[1:].strip(), severity='error'))
        elif 'Warning:' in line:
            result.append(dict(message=line.strip(), severity='warning'))
    return result[:100]


def _registro_final(log_path):
    """El registro de la última pasada de TeX (main.log del directorio de compilación), o None.
    Ahí solo queda lo del final: los avisos de las pasadas intermedias, como las citas que
    BibTeX todavía no había resuelto, ya no están. Los mensajes van completos porque el
    terminal corta y reordena lo que imprime, y el registro no. Vale porque el registro
    viejo se borra antes de cada compilación (_latexmk_plan)."""
    if log_path is None or not Path(log_path).is_file():
        return None
    try:
        return Path(log_path).read_text(encoding='utf-8', errors='replace')
    except OSError:
        return None


def _sin_repetir(diag):
    """El mismo mensaje queda una sola vez, en su primera aparición."""
    vistos = set()
    resultado = []
    for d in diag:
        clave = (d.get('file'), d.get('line'), d['message'], d['severity'])
        if clave not in vistos:
            vistos.add(clave)
            resultado.append(d)
    return resultado


def _relativos(diag, root, carpeta):
    """Los archivos del diagnóstico se nombran respecto del proyecto. TeX escribe una ruta
    absoluta para lo que encuentra por las rutas de búsqueda, y para lo demás el nombre como
    lo abrió, relativo a la carpeta donde compiló (la del archivo principal)."""
    for d in diag:
        if 'file' in d:
            ruta = Path(d['file'])
            try:
                completa = ruta if ruta.is_absolute() else carpeta / ruta
                if completa.is_relative_to(root):
                    d['file'] = completa.relative_to(root).as_posix()
            except (ValueError, OSError):
                pass
    return diag


def _avisos_bibliografia(registro, blg_path):
    """BibTeX (y Biber) escriben sus avisos en su propio registro, con otro formato:
    «Warning--empty journal in Clave», o «WARN - …». Solo cuentan si la última pasada de TeX
    cargó la bibliografía (abre el .bbl): si no, el registro que quede es de otra compilación."""
    if registro is None:
        return []
    raiz = Path(blg_path).stem
    if raiz + '.bbl' not in registro or not Path(blg_path).is_file():
        return []
    try:
        texto = Path(blg_path).read_text(encoding='utf-8', errors='replace')
    except OSError:
        return []
    avisos = []
    for line in texto.splitlines():
        if line.startswith('Warning--'):
            avisos.append(dict(message='BibTeX: ' + line[len('Warning--'):].strip(), severity='warning'))
        elif line.startswith('WARN'):
            avisos.append(dict(message='Biber: ' + line[line.index('-') + 1:].strip() if '-' in line else line, severity='warning'))
    return avisos


def _avisos_sin_eps_innecesario(avisos, store):
    """No presentar la falta de shell escape como problema si no hay archivos EPS.

    TeX Live carga epstopdf-base incluso con figuras PNG/PDF. El motor mantiene
    -no-shell-escape; si el proyecto contiene EPS, el aviso sí es pertinente.
    """
    if any(path.suffix.lower() == '.eps' for path in store.files()):
        return avisos
    return [d for d in avisos if d['message'] != 'Package epstopdf Warning: Shell escape feature is not enabled.']


def _es_error(d):
    # El paradero («Emergency stop», «Fatal error occurred») acompaña al error de verdad,
    # que es el que explica; con dos pasadas el terminal lo repetía hasta cuatro veces.
    return d['severity'] == 'error' and d['message'] != 'Emergency stop.' and not d['message'].startswith('==> Fatal error')


def _diagnosticos_final(log, log_path=None):
    """Diagnósticos del fracaso, con resguardo para re-ejecuciones.

    Cuando latexmk detecta que el error ya ocurrió en la corrida anterior no
    vuelve a invocar pdflatex, así que su salida ya no trae líneas de error.
    Los errores se leen primero del registro de la última pasada (completos y
    una sola vez: el terminal repite el de cada pasada) y, si no lo hay, de la
    salida de latexmk."""
    registro = _registro_final(log_path)
    resultado = _sin_repetir(d for d in diagnostics(registro) if _es_error(d)) if registro else []
    if not resultado:
        resultado = _sin_repetir(d for d in diagnostics(log) if _es_error(d))
    if not resultado:
        resultado = [dict(message='La compilación falló: revisa el registro completo.', severity='error')]
    avisos = _sin_repetir(d for d in diagnostics(registro) if d['severity'] != 'error') if registro else []
    if not avisos:
        avisos = _sin_repetir(d for d in diagnostics(log) if d['severity'] != 'error')
    return (resultado + avisos)[:100]


def _latexmk_plan(project_dir: Path, main_file: str, engine, mode, search_paths=()):
    """Valida y arma el comando. Devuelve (store, main, build, command, env, output, built_pdf)."""
    if engine not in {'pdflatex', 'xelatex', 'lualatex', 'latex-dvips'} or mode not in {'final', 'draft'}:
        raise ValueError('Configuración de compilación inválida')
    store = SafeStore(project_dir)
    main = store.path(main_file)
    if main.suffix != '.tex' or not main.is_file():
        raise ValueError('Selecciona un archivo principal .tex existente')
    build = store.home / 'build' / main.stem
    build.mkdir(parents=True, exist_ok=True)
    env = _latex_env()
    # Un proyecto real guarda lo que el principal comparte fuera de su carpeta (figuras,
    # bibliografía, clase y estilos en la raíz o en carpetas propias). TeX busca primero
    # donde está el principal y después en esas carpetas; el separador final deja al final
    # los árboles propios de la distribución. Sin rutas el entorno queda como siempre.
    carpetas = [str((store.root / ruta).resolve()) for ruta in search_paths if ruta]
    if carpetas:
        for variable in ('TEXINPUTS', 'BIBINPUTS', 'BSTINPUTS'):
            env[variable] = os.pathsep.join(['.'] + carpetas + [''])
    latexmk = shutil.which('latexmk', path=env['PATH'])
    if not latexmk:
        raise RuntimeError('No se encontró latexmk. Instala MacTeX o TeX Live con latexmk y revisa PATH.')
    output = main.with_suffix('.pdf')
    # Do not reuse a failed or stale PDF from an earlier build.
    built_pdf = build / output.name
    built_pdf.unlink(missing_ok=True)
    # Tampoco su registro: el que quede al terminar es el de la última pasada de esta corrida.
    (build / (main.stem + '.log')).unlink(missing_ok=True)
    options = {'pdflatex': '-pdf', 'xelatex': '-xelatex', 'lualatex': '-lualatex', 'latex-dvips': '-pdfps'}
    # -g: correr al menos una pasada en cada solicitud. Sin él, latexmk se niega («errors on a
    # previous run») si la corrida anterior falló y no cambió ningún archivo que haya llegado a
    # leer: se corrige la configuración o se sube la figura que faltaba y sigue sin compilar.
    command = [latexmk, options[engine], '-g', '-norc', '-interaction=nonstopmode', '-halt-on-error',
               '-file-line-error', '-synctex=1', '-no-shell-escape', f'-outdir={build}', main.name]
    if os.getenv('LATEX_AISLAR_TEX') == '1':
        env = {k: v for k, v in env.items() if k in {
            'PATH', 'LANG', 'LC_ALL', 'TZ', 'TEXINPUTS', 'BIBINPUTS', 'BSTINPUTS', 'max_print_line'}}
        command = [sys.executable, str(Path(__file__).resolve().with_name('aislar_tex.py')),
                   str(store.root), str(build), *command]
    return store, main, build, command, env, output, built_pdf


def _finalize_compile(store, main_file, output, built_pdf, mode, revisions, success, log, duration):
    """Publica el PDF compilado y su SyncTeX. El PDF anterior válido se conserva si falla."""
    if success and mode == 'final':
        store.write_bytes(str(output.relative_to(store.root)), built_pdf.read_bytes(), reason='PDF compilado')
        try:
            cache_success(store, main_file, built_pdf, revisions)
        except (OSError, ValueError) as error:
            log += '\nAviso: no se pudo conservar SyncTeX para este PDF: ' + str(error) + '\n'
    elif success:
        log += '\nModo borrador: el PDF final anterior se conserva.\n'
    log_path = store.home / 'build' / Path(main_file).stem / (Path(main_file).stem + '.log')
    registro = _registro_final(log_path)
    if success:
        # Lo que quedó después de la última pasada: los avisos de las pasadas intermedias (citas
        # que BibTeX todavía no había resuelto, referencias por renumerar) ya no cuentan.
        avisos = _sin_repetir(diagnostics(registro if registro is not None else log))
        avisos += _avisos_bibliografia(registro, log_path.with_suffix('.blg'))
        avisos = _avisos_sin_eps_innecesario(avisos, store)
    else:
        avisos = _diagnosticos_final(log, log_path)
    return CompileResult(success, log, str(output) if output.exists() else None, duration,
                         _relativos(avisos, store.root, Path(output).parent))


async def compile_latex(project_dir: Path, main_file: str, engine='pdflatex', mode='final', passes=2, search_paths=()):
    start = time.monotonic()
    try:
        store, main, _build, command, env, output, built_pdf = _latexmk_plan(project_dir, main_file, engine, mode, search_paths)
    except RuntimeError as error:
        return CompileResult(False, str(error), None, 0)
    revisions = source_revisions(store)
    process = None
    try:
        process = await asyncio.create_subprocess_exec(*command, cwd=str(main.parent), env=env,
                            stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT,
                            start_new_session=True)
        stdout, _ = await asyncio.wait_for(process.communicate(), timeout=180)
        log = stdout.decode('utf-8', errors='replace')
        success = process.returncode == 0 and built_pdf.is_file()
        return _finalize_compile(store, main_file, output, built_pdf, mode, revisions, success, log,
                                 time.monotonic()-start)
    except (asyncio.TimeoutError, asyncio.CancelledError) as error:
        if process and process.returncode is None:
            import signal
            os.killpg(process.pid, signal.SIGKILL)
            await process.communicate()
        if isinstance(error, asyncio.CancelledError):
            raise
        log = 'La compilación superó 180 segundos y fue detenida. Se conserva el último PDF correcto.'
        return CompileResult(False, log, str(output) if output.exists() else None, time.monotonic()-start)


async def compile_latex_stream(project_dir: Path, main_file: str, engine='pdflatex', mode='final', passes=2, search_paths=()):
    """Compila y entrega cada línea en cuanto sale; produce líneas y un resultado final."""
    start = time.monotonic()
    try:
        store, main, _build, command, env, output, built_pdf = _latexmk_plan(project_dir, main_file, engine, mode, search_paths)
    except RuntimeError as error:
        yield dict(type='result', success=False, log=str(error), has_pdf=output.exists(),
                   duration=0, diagnostics=[], main_file=main_file)
        return
    yield dict(type='start', main_file=main_file, engine=engine, mode=mode)
    revisions = source_revisions(store)
    process = None
    log_lines: list[str] = []
    try:
        process = await asyncio.create_subprocess_exec(*command, cwd=str(main.parent), env=env,
                            stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT,
                            start_new_session=True)

        async def read_lines():
            while True:
                line = await process.stdout.readline()
                if not line:
                    return
                text = line.decode('utf-8', errors='replace').rstrip()
                log_lines.append(text)
                yield text

        loop = asyncio.get_event_loop()
        deadline = loop.time() + 180
        reader = read_lines()
        while True:
            remaining = deadline - loop.time()
            if remaining <= 0:
                raise asyncio.TimeoutError()
            try:
                text = await asyncio.wait_for(reader.__anext__(), timeout=remaining)
            except StopAsyncIteration:
                break
            yield dict(type='line', text=text)
        await process.wait()
        success = process.returncode == 0 and built_pdf.is_file()
        result = _finalize_compile(store, main_file, output, built_pdf, mode, revisions, success,
                                   '\n'.join(log_lines), time.monotonic()-start)
        yield dict(type='result', success=result.success, log=result.log, has_pdf=result.pdf_path is not None,
                   duration=result.duration, diagnostics=result.diagnostics, main_file=main_file)
    except (asyncio.TimeoutError, asyncio.CancelledError) as error:
        if process and process.returncode is None:
            import signal
            os.killpg(process.pid, signal.SIGKILL)
            try:
                await process.communicate()
            except ProcessLookupError:
                pass
        if isinstance(error, asyncio.CancelledError):
            raise
        yield dict(type='result', success=False,
                   log='\n'.join(log_lines) + '\nLa compilación superó 180 segundos y fue detenida. Se conserva el último PDF correcto.',
                   has_pdf=output.exists(), duration=time.monotonic()-start, diagnostics=[], main_file=main_file)
