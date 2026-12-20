import asyncio
import json
import os
import re
import sys
import tempfile
import zipfile
from contextlib import asynccontextmanager
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse, JSONResponse, Response, StreamingResponse
from fastapi.staticfiles import StaticFiles
from starlette.background import BackgroundTask
from starlette.middleware.trustedhost import TrustedHostMiddleware
from compiler import compile_latex, compile_latex_stream
from projects import ProjectManager
from safety import ConflictError, TEXT_EXTENSIONS
from references import inspect as inspect_references, add as add_reference, ensure_bibliography
from doi_lookup import lookup as lookup_doi, LookupError as DoiLookupError
from bibliography_order import preview as preview_bibliography, organize as organize_bibliography
from pdf_sync import locate as locate_pdf_source, locate_forward as locate_pdf_forward, SyncError
import busqueda
import git_ops
import miniaturas
import plantillas
import doi_validate

APP_DIR = Path(__file__).resolve().parent.parent
PROJECTS_DIR = Path(os.environ.get('LATEX_PROJECTS_DIR', APP_DIR / 'projects')).expanduser()
project_manager = ProjectManager(PROJECTS_DIR)
connections = {}
active = set()
compile_locks = {}
settings_path = Path(os.environ.get('LATEX_CONFIG_FILE', APP_DIR / 'workspace.json')).expanduser()


def settings():
    return json.loads(settings_path.read_text()) if settings_path.exists() else {}


async def periodic_backups():
    while True:
        await asyncio.sleep(600)
        for name in list(active):
            try:
                await asyncio.to_thread(project_manager.store(name).snapshot, 'automático cada 10 minutos')
                await broadcast(name, dict(type='backup_ready'))
            except Exception as error:
                await broadcast(name, dict(type='backup_error', message=str(error)))


@asynccontextmanager
async def lifespan(app):
    task = asyncio.create_task(periodic_backups())
    yield
    task.cancel()
    try:
        await task
    except asyncio.CancelledError:
        pass


app = FastAPI(title='LaTeX Local', lifespan=lifespan)
app.mount('/vendor', StaticFiles(directory=APP_DIR / 'frontend/vendor'), name='vendor')
# Modo servicio (Etapa 1+): el motor vive en la red interna y solo acepta
# peticiones con el token LATEX_ENGINE_TOKEN. Sin token, sigue el modo
# directo de la 0.1.0: el navegador local y la comprobación de origen.
ENGINE_TOKEN = os.environ.get('LATEX_ENGINE_TOKEN')
if ENGINE_TOKEN:
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=['*'])
else:
    _allowed = ['localhost', '127.0.0.1', '[::1]', 'testserver']
    _allowed += [h.strip() for h in os.environ.get('LATEX_ALLOWED_HOSTS', '').split(',') if h.strip()]
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=_allowed)


@app.middleware('http')
async def local_requests(request: Request, call_next):
    if ENGINE_TOKEN and request.url.path != '/api/health':
        # /api/health queda libre: es el healthcheck del contenedor, local.
        if request.headers.get('authorization', '') != 'Bearer ' + ENGINE_TOKEN:
            return JSONResponse({'detail': 'Token de servicio del motor inválido'}, status_code=401)
    else:
        origin = request.headers.get('origin')
        if origin and origin != f'{request.url.scheme}://{request.headers.get("host")}':
            return JSONResponse({'detail': 'Solo se permiten solicitudes desde el editor local'}, status_code=403)
    response = await call_next(request)
    response.headers['X-Content-Type-Options'] = 'nosniff'
    if request.url.path.startswith('/api/'):
        response.headers['Cache-Control'] = 'no-store'
    return response


@app.exception_handler(ConflictError)
async def conflict(request, error):
    return JSONResponse({'detail': str(error)}, status_code=409)


@app.exception_handler(ValueError)
async def invalid(request, error):
    return JSONResponse({'detail': str(error)}, status_code=400)


@app.exception_handler(FileNotFoundError)
async def missing(request, error):
    return JSONResponse({'detail': str(error)}, status_code=404)


@app.exception_handler(OSError)
async def io_error(request, error):
    return JSONResponse({'detail': 'No se pudo completar la operación en disco: ' + str(error)}, status_code=507)


@app.get('/')
async def root():
    return FileResponse(APP_DIR / 'frontend/index.html', headers={'Cache-Control': 'no-store'})


@app.get('/app.js')
async def javascript():
    return FileResponse(APP_DIR / 'frontend/app.js', media_type='application/javascript', headers={'Cache-Control': 'no-store'})


@app.get('/style.css')
async def stylesheet():
    return FileResponse(APP_DIR / 'frontend/style.css', media_type='text/css', headers={'Cache-Control': 'no-store'})


@app.get('/api/health')
async def health():
    return dict(ok=True)


@app.post('/api/projects/{name}/git/activar')
async def git_activar(name: str, data: dict):
    store = project_manager.store(name)
    return await asyncio.to_thread(git_ops.activar, store, data.get('nombre', ''), data.get('correo', ''))


@app.get('/api/projects/{name}/git/estado')
async def git_estado(name: str):
    store = project_manager.store(name)
    return await asyncio.to_thread(git_ops.estado, store)


@app.post('/api/projects/{name}/git/rama')
async def git_rama(name: str, data: dict):
    """Cambia de rama reescribiendo archivos: instantáneas antes y después."""
    if not isinstance(data.get('rama'), str) or not data['rama'].strip():
        raise ValueError('Nombre de rama requerido')
    rama = data['rama'].strip()
    if any(c in rama for c in ' ~^:?*[\\') or rama.startswith('-'):
        raise ValueError('Nombre de rama inválido')
    store = project_manager.store(name)
    return await asyncio.to_thread(git_ops.cambiar_rama, store, rama, bool(data.get('crear')), data.get('autor', ''))


@app.post('/api/projects/{name}/git/restaurar')
async def git_restaurar(name: str, data: dict):
    store = project_manager.store(name)
    if data.get('archivo'):
        return await asyncio.to_thread(git_ops.restaurar_archivo, store, data['archivo'], data['commit'])
    return await asyncio.to_thread(git_ops.restaurar_proyecto, store, data['commit'])


@app.post('/api/projects/{name}/git/pull')
async def git_pull(name: str):
    store = project_manager.store(name)
    return await asyncio.to_thread(git_ops.traer_cambios, store)


@app.post('/api/projects/{name}/git/fusionar')
async def git_fusionar(name: str, data: dict):
    """Fusión de equipo (Etapa 7): reescribe archivos, así que pasa por aquí
    con instantáneas. En conflicto se detiene sin cambios y se explica."""
    if not isinstance(data.get('rama'), str) or not data['rama'].strip():
        raise ValueError('Nombre de rama requerido')
    store = project_manager.store(name)
    return await asyncio.to_thread(git_ops.fusionar_rama, store, data['rama'].strip(), str(data.get('mensaje', '')))


@app.post('/api/projects/clonar')
async def git_clonar(data: dict):
    url, nombre = data.get('url', ''), data.get('nombre', '')
    if not isinstance(url, str) or not url.startswith(('https://', 'http://')):
        raise ValueError('La URL del repositorio debe ser HTTPS')
    if not isinstance(nombre, str) or not nombre.strip():
        raise ValueError('Nombre de proyecto requerido')
    return await asyncio.to_thread(git_ops.clonar, PROJECTS_DIR, url, nombre.strip(), PROJECTS_DIR)


# --- Plantillas (Etapa 3) ---

@app.get('/api/plantillas')
async def plantillas_lista():
    return await asyncio.to_thread(plantillas.listar)


@app.post('/api/plantillas/demostraciones')
async def plantillas_demostraciones():
    return await asyncio.to_thread(plantillas.crear_demostraciones)


@app.post('/api/plantillas/importar')
async def plantillas_importar(nombre: str = Form(...), descripcion: str = Form(''), etiquetas: str = Form(''), file: UploadFile = File(...)):
    datos = await file.read(120_000_001)
    if len(datos) > 120_000_000:
        raise ValueError('El ZIP excede 120 MB')
    lista_etiquetas = [e.strip() for e in etiquetas.split(',') if e.strip()]
    return await asyncio.to_thread(plantillas.importar_zip, datos, nombre, descripcion, lista_etiquetas)


@app.patch('/api/plantillas/{identificador}')
async def plantillas_actualizar(identificador: str, data: dict):
    return await asyncio.to_thread(plantillas.actualizar_meta, identificador, data)


@app.delete('/api/plantillas/{identificador}')
async def plantillas_eliminar(identificador: str):
    return await asyncio.to_thread(plantillas.eliminar, identificador)


@app.post('/api/plantillas/usar')
async def plantillas_usar(data: dict):
    nombre = str(data.get('proyecto', '')).strip()
    if not nombre:
        raise ValueError('Nombre de proyecto requerido')
    return await asyncio.to_thread(plantillas.usar, str(data.get('plantilla', '')), nombre, PROJECTS_DIR)


@app.post('/api/plantillas/anadir')
async def plantillas_anadir(name: str, data: dict):
    store = project_manager.store(name)
    subcarpeta = str(data.get('subcarpeta', 'plantilla')).strip().strip('/')
    if not subcarpeta or '..' in subcarpeta:
        raise ValueError('Subcarpeta inválida')
    return await asyncio.to_thread(plantillas.anadir_a_proyecto, str(data.get('plantilla', '')), store, subcarpeta)


@app.post('/api/plantillas/desde-proyecto')
async def plantillas_desde_proyecto(name: str, data: dict):
    store = project_manager.store(name)
    etiquetas = [e.strip() for e in str(data.get('etiquetas', '')).split(',') if e.strip()]
    return await asyncio.to_thread(plantillas.guardar_desde_proyecto, store, str(data.get('nombre', '')), str(data.get('descripcion', '')), etiquetas)


@app.get('/api/plantillas/{identificador}/exportar')
async def plantillas_exportar(identificador: str):
    datos = await asyncio.to_thread(plantillas.ver, identificador)
    contenido = await asyncio.to_thread(plantillas.exportar, identificador)
    return Response(
        content=contenido,
        media_type='application/zip',
        headers={'Content-Disposition': f'attachment; filename="{datos["nombre"]}.zip"'},
    )


@app.get('/api/plantillas/{identificador}/preview')
async def plantillas_preview(identificador: str):
    """Compila la plantilla en una carpeta temporal y devuelve el PDF (o el error)."""
    import tempfile
    resultado = await asyncio.to_thread(plantillas.vista_previa, identificador, Path(tempfile.gettempdir()) / 'latex-plantillas')
    if not resultado['success']:
        raise HTTPException(422, 'La plantilla no compila: revisa el registro. ' + resultado['log'][-400:])
    pdf = plantillas._carpeta(identificador) / 'preview.pdf'
    if not pdf.is_file():
        raise FileNotFoundError('Sin vista previa compilada')
    return FileResponse(pdf, media_type='application/pdf')


@app.post('/api/plantillas/{identificador}/preview')
async def plantillas_compilar_preview(identificador: str):
    """Compila la vista previa de la plantilla en una carpeta temporal (sin tocar
    proyectos) y responde con el resultado; el PDF y la miniatura se piden con GET.
    La interfaz llama con POST desde el momento en que se importa (RF-E3-21)."""
    import tempfile
    return await asyncio.to_thread(plantillas.vista_previa, identificador, Path(tempfile.gettempdir()) / 'latex-plantillas')


# --- Validación DOI→BibTeX (incorpora validacion-doi2bib, versión por API) ---

@app.post('/api/projects/{name}/validar/doi')
async def validar_doi(name: str, data: dict):
    """Valida las referencias .bib del proyecto contra Crossref/DataCite.
    `decisiones` opcional: {clave: 'aceptar'|'rechazar'} para los casos de
    borde que el árbitro (el modelo que el usuario elija) ya resolvió."""
    store = project_manager.store(name)
    limite = data.get('limite', 60)
    if not isinstance(limite, int) or not 1 <= limite <= 300:
        limite = 60
    return await asyncio.to_thread(doi_validate.validar_proyecto, store,
                                   project_manager.get_config(name)['main_file'],
                                   limite, data.get('decisiones'))


@app.post('/api/projects/{name}/validar/corregido')
async def guardar_corregido(name: str, data: dict):
    """Escribe referencias-corregidas.bib (el .bib original nunca se toca)."""
    store = project_manager.store(name)
    return await asyncio.to_thread(doi_validate.guardar_corregido, store,
                                   str(data.get('corregido_bib', '')))


@app.get('/api/plantillas/{identificador}/miniatura')
async def plantillas_miniatura(identificador: str):
    png = plantillas._carpeta(identificador) / 'miniatura.png'
    if not png.is_file():
        raise FileNotFoundError('Sin miniatura: compila la vista previa')
    return FileResponse(png, media_type='image/png')


@app.get('/api/workspace')
async def workspace():
    return settings()


@app.get('/api/projects')
async def list_projects():
    return await asyncio.to_thread(project_manager.list_projects)


@app.post('/api/projects')
async def create_project(data: dict):
    return await asyncio.to_thread(project_manager.create_project, data.get('name', ''), data.get('template', 'article'))


@app.post('/api/projects/from-path')
async def from_path(data: dict):
    folder = Path(data.get('path', '')).expanduser().resolve()
    if not folder.is_dir():
        raise ValueError('La carpeta no existe')
    # En contenedor solo se ven las carpetas montadas: una ruta externa no se
    # puede guardar; se explica cómo montarla en lugar de fallar más adelante.
    if not folder.is_relative_to(PROJECTS_DIR.expanduser().resolve()):
        raise ValueError('La carpeta debe estar dentro de la carpeta de proyectos: '
                         + str(PROJECTS_DIR) + '. Cópiala o muévela allí y vuelve a vincularla.')
    name = ''.join(c for c in folder.name if c.isalnum() or c in '_ -').strip()
    stub = project_manager._project_dir(name)
    if stub.exists():
        existing = project_manager.get_config(name)
        if existing.get('linked_path') != str(folder):
            raise ValueError('Ya existe un proyecto con ese nombre y otra ubicación')
    stub.mkdir(exist_ok=True)
    mains = [p for p in folder.glob('*.tex') if re.search(r'\\documentclass', p.read_text(errors='replace'))]
    main = data.get('main_file') or (mains[0].name if len(mains)==1 else 'main.tex')
    cfg = dict(linked_path=str(folder), main_file=main, engine='pdflatex', mode='final', passes=2)
    project_manager.save_config(name, cfg)
    await asyncio.to_thread(project_manager.store(name).snapshot, 'al vincular carpeta')
    return dict(name=name, config=project_manager.get_config(name))


@app.delete('/api/projects/{name}')
async def delete_project(name: str):
    await asyncio.to_thread(project_manager.delete_project, name)
    return {'ok': True}


@app.get('/api/projects/{name}/config')
async def config(name: str):
    root = project_manager._effective_dir(name)
    # Se devuelven las rutas de búsqueda vigentes: las guardadas o, con el principal en una
    # subcarpeta, la raíz del proyecto.
    return {**project_manager.get_config(name), 'search_paths': project_manager.search_paths(name),
            'resolved_path': str(root)}


@app.put('/api/projects/{name}/config')
async def put_config(name: str, data: dict):
    # Linking is a separate explicit operation; a settings update cannot move the thesis.
    if 'linked_path' in data:
        raise ValueError('La ubicación se cambia únicamente vinculando una carpeta')
    project_manager.save_config(name, data)
    return {'ok': True}


@app.post('/api/projects/{name}/session')
async def session(name: str):
    snapshot = await asyncio.to_thread(project_manager.store(name).snapshot, 'al abrir el proyecto')
    active.add(name)
    return dict(snapshot=snapshot, root=str(project_manager._effective_dir(name)),
                backup_path=str(project_manager.store(name).home), history_policy='Sin borrado automático de versiones')


@app.get('/api/projects/{name}/tree')
async def tree(name: str, path: str = ''):
    return project_manager.list_dir(name, path)


@app.get('/api/projects/{name}/files')
async def files(name: str, folders: bool = False):
    # Sin `folders` devuelve solo archivos, como siempre (CLI, MCP, interfaz heredada).
    # Con él incluye las carpetas, que es lo que pinta el árbol del editor.
    lister = project_manager.list_entries if folders else project_manager.list_files
    return await asyncio.to_thread(lister, name)


@app.get('/api/projects/{name}/files/{file_path:path}')
async def read(name: str, file_path: str):
    return project_manager.store(name).read(file_path)


@app.put('/api/projects/{name}/files/{file_path:path}')
async def write(name: str, file_path: str, data: dict):
    if not isinstance(data.get('content'), str) or not isinstance(data.get('revision'), str):
        raise ValueError('Se requieren el contenido y la revisión leída. Recarga el archivo antes de guardar.')
    result = await asyncio.to_thread(project_manager.write_file, name, file_path, data['content'], data['revision'])
    await broadcast(name, dict(type='file_changed', path=file_path, revision=result['revision']))
    return result


@app.post('/api/projects/{name}/files/{file_path:path}')
async def new_file(name: str, file_path: str):
    return await asyncio.to_thread(project_manager.create_file, name, file_path)


@app.delete('/api/projects/{name}/files/{file_path:path}')
async def delete_file(name: str, file_path: str, revision: str):
    return await asyncio.to_thread(project_manager.delete_file, name, file_path, revision)


@app.post('/api/projects/{name}/rename')
async def rename_file(name: str, data: dict):
    src, dst, revision = data.get('from'), data.get('to'), data.get('revision')
    if not isinstance(src, str) or not isinstance(dst, str) or not isinstance(revision, str):
        raise ValueError('Se requieren el origen, el destino y la revisión.')

    def mover():
        resultado = project_manager.rename_file(name, src, dst, revision)
        # Lo que sigue nombrando el nombre anterior, para avisar; ningún .tex se reescribe.
        resultado['menciona'] = busqueda.donde_se_nombra(project_manager.store(name), Path(src).stem, dst)
        return resultado
    return await asyncio.to_thread(mover)


@app.get('/api/projects/{name}/search')
async def search(name: str, q: str, limit: int = busqueda.MAX_LINE_HITS):
    return await asyncio.to_thread(busqueda.search, project_manager.store(name), q, limit)


def _carpeta(valor):
    # El usuario escribe el nombre; las barras invertidas cuentan como separadores.
    # Una inicial no se quita: una ruta absoluta se rechaza, como en el resto del motor.
    return valor.strip().replace('\\', '/').rstrip('/')


@app.post('/api/projects/{name}/folders')
async def create_folder(name: str, data: dict):
    folder = data.get('path')
    if not isinstance(folder, str) or not _carpeta(folder):
        raise ValueError('Indica el nombre de la carpeta.')
    return await asyncio.to_thread(project_manager.create_folder, name, _carpeta(folder))


@app.delete('/api/projects/{name}/folders')
async def delete_folder(name: str, path: str, archivos: int):
    # `archivos` es el número que el usuario vio al confirmar; otro número es 409.
    return await asyncio.to_thread(project_manager.delete_folder, name, _carpeta(path), archivos)


@app.post('/api/projects/{name}/folders/move')
async def move_folder(name: str, data: dict):
    src, dst, expected = data.get('from'), data.get('to'), data.get('archivos')
    if not isinstance(src, str) or not isinstance(dst, str) or type(expected) is not int:
        raise ValueError('Se requieren el origen, el destino y el número de archivos.')
    origen, destino = _carpeta(src), _carpeta(dst)

    def mover():
        resultado = project_manager.move_folder(name, origen, destino, expected)
        resultado['menciona'] = busqueda.menciones_de_carpeta(project_manager.store(name), destino)
        return resultado
    return await asyncio.to_thread(mover)


@app.get('/api/projects/{name}/raw/{file_path:path}')
async def raw(name: str, file_path: str):
    path = project_manager._safe_path(name, file_path)
    if not path.is_file():
        raise FileNotFoundError('Archivo no encontrado')
    # HTML/SVG are downloads, not same-origin executable documents.
    return FileResponse(path, filename=path.name if path.suffix in {'.html', '.svg', '.js'} else None)


@app.get('/api/projects/{name}/file-state')
async def file_state(name: str, file: str):
    from safety import digest
    path = project_manager.store(name).path(file)
    if not path.exists():
        return dict(revision='missing', content='', exists=False)
    data = path.read_bytes()
    return dict(revision=digest(data), content=data.decode('utf-8') if path.suffix.lower() in TEXT_EXTENSIONS else f'[Archivo binario: {len(data):,} bytes]', exists=True)


@app.get('/api/projects/{name}/references')
async def references(name: str):
    store = project_manager.store(name)
    main_file = project_manager.get_config(name)['main_file']
    # Con las mismas rutas de búsqueda que usa el compilador: un .bib compartido se encuentra.
    return await asyncio.to_thread(inspect_references, store, main_file, project_manager.search_paths(name))


@app.post('/api/projects/{name}/references/organize/preview')
async def bibliography_preview(name: str, data: dict):
    path = data.get('bib_path')
    if not isinstance(path, str):
        raise ValueError('Selecciona una bibliografía.')
    store = project_manager.store(name)
    main_file = project_manager.get_config(name)['main_file']
    return await asyncio.to_thread(preview_bibliography, store, main_file, path)


@app.post('/api/projects/{name}/references/organize')
async def bibliography_organize(name: str, data: dict):
    store = project_manager.store(name)
    main_file = project_manager.get_config(name)['main_file']
    result = await asyncio.to_thread(organize_bibliography, store, main_file, data)
    if result['changed']:
        await broadcast(name, dict(type='file_changed', path=result['path'], revision=result['revision']))
    return result


@app.post('/api/projects/{name}/references/doi')
async def reference_from_doi(name: str, data: dict):
    store = project_manager.store(name)
    main_file = project_manager.get_config(name)['main_file']
    if not isinstance(data.get('allow_external', True), bool):
        raise ValueError('La opción de consulta externa debe ser verdadera o falsa.')
    if data.get('requested_key') is not None and not isinstance(data['requested_key'], str):
        raise ValueError('Clave de cita inválida.')
    try:
        return await asyncio.to_thread(lookup_doi, store, main_file, data.get('doi'), data.get('allow_external', True),
                                       data.get('requested_key'), search_paths=project_manager.search_paths(name))
    except DoiLookupError as error:
        raise HTTPException(status_code=error.status, detail=str(error)) from error


@app.post('/api/projects/{name}/references')
async def incorporate_reference(name: str, data: dict):
    store = project_manager.store(name)
    main_file = project_manager.get_config(name)['main_file']
    result = await asyncio.to_thread(add_reference, store, main_file, data, project_manager.search_paths(name))
    if result['added']:
        await broadcast(name, dict(type='file_changed', path=result['path'], revision=result['revision']))
    return result


@app.post('/api/projects/{name}/references/iniciar')
async def start_bibliography(name: str):
    """Crea referencias.bib y la declara en el documento principal si no hay bibliografía."""
    store = project_manager.store(name)
    result = await asyncio.to_thread(ensure_bibliography, store, project_manager.get_config(name)['main_file'])
    for touched in result.get('archivos', []):
        await broadcast(name, dict(type='file_changed', path=touched['path'], revision=touched['revision']))
    return result


# Lo que un proyecto LaTeX consume. HTML y JS quedan fuera: el motor los serviría
# desde el mismo origen.
ASSET_EXTENSIONS = {'.png', '.jpg', '.jpeg', '.pdf', '.svg', '.webp', '.eps', '.tex', '.ltx', '.bib', '.bbl',
                    '.bst', '.cls', '.sty', '.clo', '.fd', '.def', '.dtx', '.ins', '.cfg', '.tikz', '.txt', '.md',
                    '.json', '.csv'}


@app.post('/api/projects/{name}/assets')
async def upload_asset(name: str, path: str, file: UploadFile = File(...), revision: str = ''):
    store = project_manager.store(name)
    target = store.path(path)
    if target.suffix.lower() not in ASSET_EXTENSIONS:
        raise ValueError('Formato no admitido para el proyecto LaTeX')
    data = await file.read(50_000_001)
    if len(data) > 50_000_000:
        raise ValueError('El archivo excede 50 MB')
    # Sin revisión solo se crea, como siempre. Con la revisión leída, reemplaza
    # esa versión (la anterior queda en el historial); si cambió, es 409.
    return await asyncio.to_thread(store.write_bytes, path, data, revision.strip() or 'missing', 'archivo incorporado')


@app.get('/api/projects/{name}/history-files')
async def history_files(name: str):
    store = project_manager.store(name)
    paths = set()
    for folder in (store.home / 'history').glob('*'):
        entries = sorted(folder.glob('*.json'))
        if entries:
            paths.add(json.loads(entries[-1].read_text())['path'])
    return sorted(paths)


@app.get('/api/projects/{name}/history')
async def history(name: str, file: str):
    return project_manager.store(name).history(file)


@app.get('/api/projects/{name}/version')
async def version(name: str, file: str, version: str):
    meta, data = project_manager.store(name).version(file, version)
    return dict(meta=meta, content=data.decode('utf-8') if Path(file).suffix.lower() in TEXT_EXTENSIONS else f'[Archivo binario: {len(data):,} bytes]', binary=Path(file).suffix.lower() not in TEXT_EXTENSIONS)


@app.post('/api/projects/{name}/restore')
async def restore(name: str, data: dict):
    if not isinstance(data.get('revision'), str):
        raise ValueError('Revisión actual requerida')
    return await asyncio.to_thread(project_manager.store(name).restore, data['file'], data['version'], data['revision'])


@app.get('/api/projects/{name}/snapshots')
async def snapshots(name: str):
    return project_manager.store(name).snapshots()


@app.post('/api/projects/{name}/snapshots')
async def snapshot(name: str):
    return await asyncio.to_thread(project_manager.store(name).snapshot, 'respaldo manual', True)


@app.get('/api/projects/{name}/snapshot-file/{version}')
async def snapshot_file(name: str, version: str):
    if not re.fullmatch(r'[0-9TZ.a-f-]+\.zip', version):
        raise ValueError('Respaldo inválido')
    path = project_manager.store(name).home / 'snapshots' / version
    if not path.is_file():
        raise FileNotFoundError('Respaldo no encontrado')
    return FileResponse(path, filename=f'{name}-{version}')


@app.post('/api/projects/{name}/compile')
async def compile_project(name: str, data: dict):
    cfg = project_manager.get_config(name)
    lock = compile_locks.setdefault(name, asyncio.Lock())
    if lock.locked():
        raise HTTPException(409, 'Este proyecto ya se está compilando')
    async with lock:
        await asyncio.to_thread(project_manager.store(name).snapshot, 'antes de compilar')
        main = cfg['main_file']
        # Always compile the configured root, regardless of the chapter displayed.
        rutas = project_manager.search_paths(name)
        resultado = await compile_latex(project_manager._effective_dir(name), main,
                        data.get('engine', cfg['engine']), data.get('mode', cfg['mode']), cfg.get('passes', 2),
                        **({'search_paths': rutas} if rutas else {}))
        return dict(success=resultado.success, log=resultado.log, has_pdf=resultado.pdf_path is not None,
                    duration=resultado.duration, diagnostics=resultado.diagnostics, main_file=main)


@app.post('/api/projects/{name}/compile/stream')
async def compile_project_stream(name: str, data: dict):
    """Compilación con salida en vivo: eventos `start`, `line` y `result` por SSE."""
    cfg = project_manager.get_config(name)
    lock = compile_locks.setdefault(name, asyncio.Lock())
    if lock.locked():
        raise HTTPException(409, 'Este proyecto ya se está compilando')
    engine = data.get('engine', cfg['engine'])
    mode = data.get('mode', cfg['mode'])
    main = cfg['main_file']

    async def events():
        async with lock:
            await asyncio.to_thread(project_manager.store(name).snapshot, 'antes de compilar')
            try:
                rutas = project_manager.search_paths(name)
                async for event in compile_latex_stream(project_manager._effective_dir(name), main, engine, mode,
                                                        cfg.get('passes', 2),
                                                        **({'search_paths': rutas} if rutas else {})):
                    yield 'data: ' + json.dumps(event, ensure_ascii=False) + '\n\n'
            except (ValueError, FileNotFoundError) as error:
                yield 'data: ' + json.dumps(dict(type='result', success=False, log=str(error),
                                                 has_pdf=False, duration=0, diagnostics=[],
                                                 main_file=main), ensure_ascii=False) + '\n\n'

    return StreamingResponse(events(), media_type='text/event-stream',
                             headers={'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no'})


@app.post('/api/projects/{name}/synctex/inverse')
async def pdf_source(name: str, data: dict):
    store = project_manager.store(name)
    main_file = project_manager.get_config(name)['main_file']
    try:
        return await locate_pdf_source(store, main_file, data)
    except SyncError as error:
        raise HTTPException(error.status, str(error)) from error


@app.post('/api/projects/{name}/synctex/forward')
async def source_pdf(name: str, data: dict):
    """Del código al PDF: página y coordenadas de una línea del texto."""
    store = project_manager.store(name)
    main_file = project_manager.get_config(name)['main_file']
    try:
        return await locate_pdf_forward(store, main_file, data)
    except SyncError as error:
        raise HTTPException(error.status, str(error)) from error


@app.get('/api/projects/{name}/pdf')
async def pdf(name: str, main_file: str = ''):
    cfg = project_manager.get_config(name)
    main = project_manager._safe_path(name, main_file or cfg['main_file'])
    path = main.with_suffix('.pdf')
    if not path.is_file():
        raise FileNotFoundError('Aún no hay un PDF compilado')
    return FileResponse(path, media_type='application/pdf')


@app.get('/api/projects/{name}/miniatura')
async def project_thumbnail(name: str):
    """Primera página del PDF compilado, para la vista de proyectos (RF-E1-45).
    La imagen se guarda fuera del proyecto: nada se escribe en él."""
    def generar():
        pdf = project_manager.pdf_path(name)
        if pdf is None:
            raise FileNotFoundError('Aún no hay un PDF compilado')
        imagen = miniaturas.miniatura(pdf)
        if imagen is None:
            raise HTTPException(422, 'El PDF compilado no se puede leer: vuelve a compilar el proyecto.')
        return imagen
    imagen = await asyncio.to_thread(generar)
    return FileResponse(imagen, media_type='image/png')


@app.get('/api/projects/{name}/export')
async def export(name: str):
    # A full verified backup includes linked sources and PDF figures, not only the registry stub.
    meta = await asyncio.to_thread(project_manager.store(name).snapshot, 'exportación', True)
    return FileResponse(meta['path'], filename=f'{name}.zip')


@app.post('/api/projects/{name}/import')
async def import_zip(name: str, file: UploadFile = File(...)):
    store = project_manager.store(name)
    payload = await file.read()
    import io
    with zipfile.ZipFile(io.BytesIO(payload)) as archive:
        infos = [i for i in archive.infolist() if not i.is_dir()]
        if sum(i.file_size for i in infos) > 500_000_000:
            raise ValueError('El ZIP excede 500 MB descomprimidos')
        staged = []
        for info in infos:
            if info.filename == 'RESPALDO_MANIFIESTO.json':
                continue
            store.path(info.filename)  # Validate everything before any mutation.
            staged.append((info.filename, archive.read(info)))
        await asyncio.to_thread(store.snapshot, 'antes de importar ZIP', True)
        for rel, data in staged:
            await asyncio.to_thread(store.write_bytes, rel, data, None, 'importación ZIP')
    return dict(ok=True, files=len(staged))


async def broadcast(name, message):
    for ws in list(connections.get(name, set())):
        try:
            await ws.send_json(message)
        except Exception:
            connections.get(name, set()).discard(ws)


@app.websocket('/ws/{name}')
async def websocket(ws: WebSocket, name: str):
    origin = ws.headers.get('origin')
    if origin and origin not in {f'http://{ws.headers.get("host")}', f'https://{ws.headers.get("host")}'}:
        await ws.close(code=1008)
        return
    project_manager._effective_dir(name)
    await ws.accept()
    connections.setdefault(name, set()).add(ws)
    try:
        while True:
            try:
                await asyncio.wait_for(ws.receive_text(), 25)
            except asyncio.TimeoutError:
                await ws.send_json(dict(type='ping'))
    except (WebSocketDisconnect, RuntimeError):
        pass
    finally:
        connections.get(name, set()).discard(ws)
