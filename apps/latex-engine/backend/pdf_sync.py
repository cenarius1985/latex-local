"""Navegación PDF → fuente mediante SyncTeX, vinculada al PDF compilado."""
import asyncio
import gzip
import json
import math
import re
import shutil
from pathlib import Path
from safety import atomic_write, digest


class SyncError(Exception):
    def __init__(self, message, status=409):
        super().__init__(message)
        self.status = status


def source_revisions(store):
    return {path.relative_to(store.root).as_posix(): digest(path.read_bytes()) for path in store.files()
            if path.suffix.lower() in {'.tex', '.sty', '.cls', '.bib'}}


def cache_success(store, main, built_pdf, revisions):
    sync = built_pdf.with_suffix('.synctex.gz')
    if not sync.exists():
        return
    # Read the source paths recorded by TeX, retaining only project-local files.
    inputs = {}
    with gzip.open(sync, 'rt', encoding='utf-8', errors='replace') as stream:
        for line in stream:
            # TeX may register a newly opened chapter after Content: (and
            # between shipped pages), so inspect the entire SyncTeX stream.
            if not line.startswith('Input:'):
                continue
            name = line.rstrip('\r\n').split(':', 2)[2]
            path = Path(name)
            path = (store.path(main).parent / path).resolve() if not path.is_absolute() else path.resolve()
            try:
                rel = path.relative_to(store.root).as_posix()
                store.path(rel)
            except ValueError:
                continue
            if rel in revisions:
                inputs[rel] = revisions[rel]
    pdf = built_pdf.read_bytes()
    revision = digest(pdf)
    folder = store.home / 'synctex' / revision
    folder.mkdir(parents=True, exist_ok=True)
    if folder.is_symlink():
        raise ValueError('Carpeta SyncTeX inválida.')
    atomic_write(folder / built_pdf.name, pdf)
    sync_data = sync.read_bytes()
    atomic_write(folder / sync.name, sync_data)
    # Commit metadata last; incomplete bundles are never used.
    meta = dict(main=main, pdf_revision=revision, sync_revision=digest(sync_data), inputs=inputs)
    atomic_write(folder / 'metadata.json', json.dumps(meta).encode())


def _candidata_rel(path, store, inputs):
    """La ruta que SyncTeX grabó puede ser absoluta de una compilación hecha
    antes de renombrar el proyecto (el paquete viaja con la carpeta): se
    resuelve contra el registro actual y, si no cae dentro, se empareja por el
    sufijo de ruta relativa con lo registrado («capitulos/metodo.tex»)."""
    try:
        rel = path.relative_to(store.root).as_posix()
        store.path(rel)
        return rel
    except ValueError:
        pass
    partes = [p for p in path.parts if p != '.']
    # El sufijo más largo (el más específico) gana: «main.tex» no debe
    # emparejar antes con «capitulos/main.tex».
    for rel in sorted(inputs, key=lambda r: len(r.split('/')), reverse=True):
        piezas = rel.split('/')
        if len(piezas) <= len(partes) and partes[-len(piezas):] == piezas:
            try:
                if store.path(rel).is_file():
                    return rel
            except (ValueError, OSError):
                continue
    return None


def parse_results(output, store, main, inputs):
    candidates = re.split(r'(?m)^Output:', output)
    for block in candidates[1:]:
        source = re.search(r'(?m)^Input:(.*)$', block)
        line = re.search(r'(?m)^Line:(\d+)\s*$', block)
        if not source or not line:
            continue
        path = Path(source[1].strip())
        path = (store.path(main).parent / path).resolve() if not path.is_absolute() else path.resolve()
        rel = _candidata_rel(path, store, inputs)
        if rel is None or rel not in inputs or path.suffix.lower() not in {'.tex', '.sty', '.cls'}:
            continue
        if not store.path(rel).is_file():
            continue
        current = store.read(rel)
        if current['revision'] != inputs[rel]:
            raise SyncError('El archivo fuente cambió desde la compilación. Guarda y compila para sincronizar el PDF con el texto actual.')
        count = max(1, len(current['content'].splitlines()))
        return dict(path=rel, line=min(max(1, int(line[1])), count), column=0, revision=current['revision'])
    raise SyncError('No se encontró una línea editable para ese punto. Prueba sobre el texto cercano.', 404)


async def locate(store, main, data):
    page, x, y, revision = data.get('page'), data.get('x'), data.get('y'), data.get('pdf_revision')
    if isinstance(page, bool) or not isinstance(page, int) or not 1 <= page <= 100000:
        raise ValueError('Página PDF inválida.')
    for value in (x, y):
        if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value) or not 0 <= value <= 100000:
            raise ValueError('Coordenadas PDF inválidas.')
    if revision in (None, '', 'missing'):
        # La web no siempre conoce la revisión del PDF: se usa el paquete más reciente.
        pdf, sync, meta = _synctex_bundle(store, main)
        return await _locate_en(store, main, page, x, y, pdf, meta)
    if not isinstance(revision, str) or not re.fullmatch(r'[0-9a-f]{64}', revision):
        raise ValueError('Revisión PDF inválida.')
    folder = store.home / 'synctex' / revision
    metadata = folder / 'metadata.json'
    if not metadata.is_file():
        raise SyncError('Compila una vez para activar la navegación entre este PDF y sus archivos LaTeX.')
    meta = json.loads(metadata.read_text())
    if meta.get('main') != main or meta.get('pdf_revision') != revision:
        raise SyncError('Cambió el documento principal. Compila y vuelve a abrir el PDF.')
    pdf = folder / Path(main).with_suffix('.pdf').name
    sync = pdf.with_suffix('.synctex.gz')
    if not pdf.is_file() or digest(pdf.read_bytes()) != revision or not sync.is_file() or digest(sync.read_bytes()) != meta['sync_revision']:
        raise SyncError('La información de sincronización está incompleta. Vuelve a compilar.')
    return await _locate_en(store, main, page, x, y, pdf, meta)


async def _locate_en(store, main, page, x, y, pdf, meta):
    executable = shutil.which('synctex', path='/Library/TeX/texbin:/usr/local/bin:/usr/bin:/bin')
    if not executable:
        raise SyncError('No se encontró SyncTeX en la instalación de LaTeX.', 503)
    process = await asyncio.create_subprocess_exec(executable, 'edit', '-o', f'{page}:{x:.5f}:{y:.5f}:{pdf}',
        cwd=str(store.path(main).parent), stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE)
    try:
        stdout, _ = await asyncio.wait_for(process.communicate(), timeout=8)
    except (asyncio.TimeoutError, asyncio.CancelledError) as error:
        if process.returncode is None:
            process.kill()
            await process.communicate()
        if isinstance(error, asyncio.CancelledError):
            raise
        raise SyncError('SyncTeX tardó demasiado. Vuelve a intentarlo.', 504) from error
    if process.returncode:
        raise SyncError('No se pudo localizar ese punto del PDF. Prueba sobre el texto cercano.', 404)
    return parse_results(stdout.decode('utf-8', errors='replace'), store, main, meta['inputs'])


def _synctex_bundle(store, main):
    """Devuelve (pdf, sync) del paquete SyncTeX del PDF vigente, o lanza SyncError."""
    import os
    state = store.home / 'synctex'
    bundles = sorted(state.glob('*/metadata.json'), key=os.path.getmtime, reverse=True)
    for metadata in bundles:
        meta = json.loads(metadata.read_text())
        if meta.get('main') != main:
            continue
        pdf = metadata.parent / Path(main).with_suffix('.pdf').name
        sync = pdf.with_suffix('.synctex.gz')
        if pdf.is_file() and sync.is_file() and digest(pdf.read_bytes()) == meta.get('pdf_revision') \
                and digest(sync.read_bytes()) == meta.get('sync_revision'):
            return pdf, sync, meta
    raise SyncError('Compila una vez para activar la navegación entre el texto y el PDF.')


async def locate_forward(store, main, data):
    """Del código al PDF: página y coordenadas de una línea de una fuente."""
    file_rel, line, column = data.get('file'), data.get('line'), data.get('column', 0)
    if not isinstance(file_rel, str):
        raise ValueError('Falta el archivo fuente.')
    if isinstance(line, bool) or not isinstance(line, int) or not 1 <= line <= 1000000:
        raise ValueError('Línea inválida.')
    if isinstance(column, bool) or not isinstance(column, int) or not 0 <= column <= 100000:
        raise ValueError('Columna inválida.')
    store.path(file_rel)
    pdf, sync, meta = _synctex_bundle(store, main)
    if file_rel not in meta.get('inputs', {}):
        raise SyncError('Ese archivo no participó de la última compilación. Compila de nuevo.')
    executable = shutil.which('synctex', path='/Library/TeX/texbin:/usr/local/bin:/usr/bin:/bin')
    if not executable:
        raise SyncError('No se encontró SyncTeX en la instalación de LaTeX.', 503)
    target = f'{line}:{column + 1}:{file_rel}'
    process = await asyncio.create_subprocess_exec(executable, 'view', '-i', target, '-o', str(pdf),
        cwd=str(store.path(main).parent), stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE)
    try:
        stdout, _ = await asyncio.wait_for(process.communicate(), timeout=8)
    except (asyncio.TimeoutError, asyncio.CancelledError) as error:
        if process.returncode is None:
            process.kill()
            await process.communicate()
        if isinstance(error, asyncio.CancelledError):
            raise
        raise SyncError('SyncTeX tardó demasiado. Vuelve a intentarlo.', 504) from error
    output = stdout.decode('utf-8', errors='replace')
    blocks = re.split(r'(?m)^Output:', output)
    for block in blocks[1:]:
        page = re.search(r'(?m)^Page:(\d+)\s*$', block)
        h = re.search(r'(?m)^h:([-\d.]+)', block)
        v = re.search(r'(?m)^v:([-\d.]+)', block)
        if page and h and v:
            return dict(page=int(page[1]), x=round(float(h[1]), 3), y=round(float(v[1]), 3),
                        pdf_revision=meta['pdf_revision'])
    raise SyncError('No se encontró ese punto en el PDF. Compila y vuelve a intentar.', 404)
