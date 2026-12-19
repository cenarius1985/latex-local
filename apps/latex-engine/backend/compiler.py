import asyncio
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


def _diagnosticos_final(log, log_path=None):
    """Diagnósticos del fracaso o del éxito, con resguardo para re-ejecuciones.

    Cuando latexmk detecta que el error ya ocurrió en la corrida anterior no
    vuelve a invocar pdflatex, así que su salida ya no trae líneas de error:
    el detalle completo sigue en el main.log del directorio de compilación."""
    resultado = [d for d in diagnostics(log) if d['severity'] == 'error']
    if not resultado and log_path is not None and Path(log_path).is_file():
        try:
            contenido = Path(log_path).read_text(encoding='utf-8', errors='replace')
            resultado = [d for d in diagnostics(contenido) if d['severity'] == 'error']
        except OSError:
            pass
    if not resultado:
        resultado = [dict(message='La compilación falló: revisa el registro completo.', severity='error')]
    avisos = [d for d in diagnostics(log) if d['severity'] != 'error']
    return (resultado + avisos)[:100]


def _latexmk_plan(project_dir: Path, main_file: str, engine, mode):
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
    latexmk = shutil.which('latexmk', path=env['PATH'])
    if not latexmk:
        raise RuntimeError('No se encontró latexmk. Instala MacTeX o TeX Live con latexmk y revisa PATH.')
    output = main.with_suffix('.pdf')
    # Do not reuse a failed or stale PDF from an earlier build.
    built_pdf = build / output.name
    built_pdf.unlink(missing_ok=True)
    options = {'pdflatex': '-pdf', 'xelatex': '-xelatex', 'lualatex': '-lualatex', 'latex-dvips': '-pdfps'}
    command = [latexmk, options[engine], '-norc', '-interaction=nonstopmode', '-halt-on-error',
               '-file-line-error', '-synctex=1', '-no-shell-escape', f'-outdir={build}', main.name]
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
    return CompileResult(success, log, str(output) if output.exists() else None, duration,
                         diagnostics(log) if success else _diagnosticos_final(log, log_path))


async def compile_latex(project_dir: Path, main_file: str, engine='pdflatex', mode='final', passes=2):
    start = time.monotonic()
    try:
        store, main, _build, command, env, output, built_pdf = _latexmk_plan(project_dir, main_file, engine, mode)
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


async def compile_latex_stream(project_dir: Path, main_file: str, engine='pdflatex', mode='final', passes=2):
    """Compila y entrega cada línea en cuanto sale; produce líneas y un resultado final."""
    start = time.monotonic()
    try:
        store, main, _build, command, env, output, built_pdf = _latexmk_plan(project_dir, main_file, engine, mode)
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
