import asyncio
import json
import os
import re
import shutil
import sys
import tempfile
import zipfile
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile, WebSocket, WebSocketDisconnect
from idiomas import respuesta_error
from fastapi.responses import FileResponse, Response, StreamingResponse
from fastapi.staticfiles import StaticFiles
from starlette.background import BackgroundTask
from starlette.middleware.trustedhost import TrustedHostMiddleware
from compiler import compile_latex, compile_latex_stream
from projects import ProjectManager, draft_context
import reviews
from safety import atomic_write, ConflictError, TEXT_EXTENSIONS
from suggestions import suggestions
from references import inspect as inspect_references, add as add_reference, ensure_bibliography
from doi_lookup import lookup as lookup_doi, LookupError as DoiLookupError
from bibliography_order import preview as preview_bibliography, organize as organize_bibliography
from pdf_sync import locate as locate_pdf_source, locate_forward as locate_pdf_forward, SyncError
import busqueda
import cargar
import git_ops
import miniaturas
import ordenar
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
            return respuesta_error(request, 'Token de servicio del motor inválido', 401)
    else:
        origin = request.headers.get('origin')
        if origin and origin != f'{request.url.scheme}://{request.headers.get("host")}':
            return respuesta_error(request, 'Solo se permiten solicitudes desde el editor local', 403)
    draft_user = request.headers.get('x-draft-user')
    if draft_user and not ENGINE_TOKEN:
        return respuesta_error(request, 'Se requiere el motor autenticado.', 403)
    if draft_user:
        try:
            project = reviews.checked_id(request.headers['x-draft-project'])
            name = request.url.path.split('/')[3]
            async with reviews.locks[project]:
                space = reviews.Reviews(project_manager, name, project)
                store = await asyncio.to_thread(space.draft, draft_user)
                # Las consultas de DOI y la compilación pueden durar minutos. Solo
                # escriben en el borrador ya seleccionado, nunca en la versión oficial.
                context = draft_context.set((name, store.root))
                if request.method != 'GET' and not request.url.path.endswith(('/validar/doi', '/compile', '/compile/stream')):
                    try:
                        response = await call_next(request)
                        response.headers['X-Content-Type-Options'] = 'nosniff'
                        response.headers['Cache-Control'] = 'no-store'
                        return response
                    finally:
                        draft_context.reset(context)
            try:
                response = await call_next(request)
            finally:
                draft_context.reset(context)
        except (KeyError, ValueError, OSError, ConflictError):
            return respuesta_error(request, 'No se pudo abrir el borrador privado.', 409)
    else:
        response = await call_next(request)
    response.headers['X-Content-Type-Options'] = 'nosniff'
    if request.url.path.startswith('/api/'):
        response.headers['Cache-Control'] = 'no-store'
    return response


@app.exception_handler(HTTPException)
async def http_error(request, error):
    return respuesta_error(request, error.detail, error.status_code, error.headers)


@app.exception_handler(ConflictError)
async def conflict(request, error):
    return respuesta_error(request, str(error), 409)


@app.exception_handler(ValueError)
async def invalid(request, error):
    return respuesta_error(request, str(error), 400)


@app.exception_handler(FileNotFoundError)
async def missing(request, error):
    return respuesta_error(request, str(error), 404)


@app.exception_handler(OSError)
async def io_error(request, error):
    return respuesta_error(request, 'No se pudo completar la operación en disco: ' + str(error), 507)


@app.get('/')
async def root():
    return FileResponse(APP_DIR / 'frontend/index.html', headers={'Cache-Control': 'no-store'})


@app.get('/app.js')
async def javascript():
    return FileResponse(APP_DIR / 'frontend/app.js', media_type='application/javascript', headers={'Cache-Control': 'no-store'})


@app.get('/style.css')
async def stylesheet():
    return FileResponse(APP_DIR / 'frontend/style.css', media_type='text/css', headers={'Cache-Control': 'no-store'})


@app.post('/internal/pending-reviews')
async def pending_reviews(data: dict):
    if not ENGINE_TOKEN:
        raise HTTPException(403, 'Requiere el servicio autenticado')
    return await asyncio.to_thread(reviews.pending_reviews, project_manager.root,
                                   data['projects'], reviews.checked_id(data['user']))


@app.post('/internal/reviews/{name}')
async def review_action(name: str, data: dict):
    if not ENGINE_TOKEN:
        raise HTTPException(403, 'Requiere el servicio autenticado')
    project = reviews.checked_id(data['project'])
    async with reviews.locks[project]:
        space = reviews.Reviews(project_manager, name, project)
        if data['action'] == 'image':
            return Response(await space.action(data), media_type='application/octet-stream')
        if data['action'] == 'pdf':
            item = space.find(data['id'], data['user'], data['role'] in ('dueno', 'revisor'))
            preview = item.get('preview', {})
            if preview.get('reviewer') != data['user'] or not preview.get('token'):
                raise HTTPException(403, 'Vista previa no disponible')
            return FileResponse(space.root / 'pdfs' / (preview['token'] + '.pdf'), media_type='application/pdf')
        if data['action'] == 'approve':
            lock = compile_locks.setdefault((name, None), asyncio.Lock())
            if lock.locked():
                raise ConflictError('La versión oficial se está compilando. Vuelve a intentar al terminar.')
            async with lock:
                return await space.action(data)
        return await space.action(data)


@app.get('/api/health')
async def health():
    return dict(ok=True)


@app.post('/api/projects/{name}/git/mcp')
async def git_mcp(name: str, data: dict):
    import mcp_git
    if not ENGINE_TOKEN or draft_context.get():
        raise HTTPException(403, 'Se requiere el motor autenticado.')
    manager = project_manager
    if manager.get_config(name).get('linked_path'):
        raise HTTPException(403, 'Repositorio no disponible.')
    return await asyncio.to_thread(mcp_git.apply, manager.store(name), data)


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
async def git_pull(name: str, data: dict):
    store = project_manager.store(name)
    return await asyncio.to_thread(git_ops.traer_cambios, store, data.get("rama"), data.get("commit"))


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
    borde que el árbitro (el modelo que el usuario elija) ya resolvió.
    El informe se guarda en el proyecto y la corrida reanuda: las entradas ya
    OK no vuelven a gastar el límite (R-19/PRD 24)."""
    store = project_manager.store(name)
    limite = data.get('limite', 60)
    if not isinstance(limite, int) or not 1 <= limite <= 300:
        limite = 60
    previo_path = store.home / "validacion-doi.json"
    previo = None
    if previo_path.is_file():
        try:
            previo = json.loads(previo_path.read_text())
        except (json.JSONDecodeError, OSError):
            previo = None
    # validar_proyecto es async (usa httpx AsyncClient): se espera en el bucle,
    # no en un hilo (un to_thread devolvería la corrutina sin ejecutarla).
    return await doi_validate.validar_proyecto(store,
                                               project_manager.get_config(name)['main_file'],
                                               limite, data.get('decisiones'), previo)


@app.get('/api/projects/{name}/validar/doi')
async def validar_doi_guardado(name: str):
    """El último informe de validación guardado (sobrevive a cerrar el
    navegador o cambiar de proyecto)."""
    ruta = project_manager.store(name).home / "validacion-doi.json"
    if not ruta.is_file():
        raise FileNotFoundError('Este proyecto todavía no tiene una validación guardada')
    return json.loads(ruta.read_text())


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
    return await asyncio.to_thread(project_manager.create_project, data.get('name', ''),
                                   data.get('template', 'article'),
                                   bool(data.get('sin_plantilla')))


@app.get('/api/projects/{name}/candidatos')
async def project_candidates(name: str):
    """Candidatos a archivo principal (en cualquier carpeta) y pistas del proyecto
    reescaneadas: la vista de «Usar como archivo principal» y los informes lo usan."""
    efectiva = project_manager._effective_dir(name)
    resultado = cargar.examinar_carpeta(efectiva)
    p = cargar.pistas(efectiva, resultado['archivos'])
    return dict(candidatos=cargar.candidatos_archivo(efectiva, resultado['archivos']),
                pistas=p, motor=cargar.motor_propuesto(p))


@app.post('/api/projects/from-path')
async def from_path(data: dict):
    """Vincular una carpeta de projects/ o copiarla a un proyecto nuevo (PRD 24).
    En los dos casos la carpeta de origen solo se lee: el principal se busca en
    cualquier carpeta con el orden de preferencia de candidatos."""
    crudo = str(data.get('path', '')).strip()
    folder = Path(crudo).expanduser()
    if not folder.is_absolute():
        # En el contenedor solo se ven las carpetas montadas: una ruta relativa
        # del diálogo es relativa a la carpeta de proyectos, no al ejecutable.
        folder = PROJECTS_DIR / folder
    folder = folder.resolve()
    if not folder.is_dir():
        raise ValueError('La carpeta no existe')
    # En contenedor solo se ven las carpetas montadas: una ruta externa no se
    # puede guardar; se explica cómo montarla en lugar de fallar más adelante.
    if not folder.is_relative_to(PROJECTS_DIR.expanduser().resolve()):
        raise ValueError('La carpeta debe estar dentro de la carpeta de proyectos: '
                         + str(PROJECTS_DIR) + '. Cópiala o muévela allí y vuelve a vincularla.')
    examen = await asyncio.to_thread(cargar.examinar_carpeta, folder)
    candidatos = await asyncio.to_thread(cargar.candidatos_archivo, folder, examen['archivos'])
    elegido = data.get('main_file')
    if elegido and elegido not in candidatos:
        raise ValueError('El archivo elegido no declara \\documentclass: ' + elegido)
    if not elegido:
        if len(candidatos) == 1:
            elegido = candidatos[0]
        elif len(candidatos) > 1:
            raise HTTPException(409, detail=dict(mensaje='Hay varios candidatos a archivo principal',
                                                 candidatos=candidatos))
    pistas = await asyncio.to_thread(cargar.pistas, folder, examen['archivos'])
    motor = data.get('motor') or cargar.motor_propuesto(pistas)
    principal = elegido or 'main.tex'
    rutas = cargar.rutas_propuestas(pistas, principal, examen['archivos'])

    if data.get('copiar'):
        return await asyncio.to_thread(copiar_desde_carpeta, folder, data, principal, motor, rutas, examen, candidatos)

    name = ''.join(c for c in folder.name if c.isalnum() or c in '_ -').strip()
    stub = project_manager._project_dir(name)
    if stub.exists():
        # La carpeta ya existe dentro del registro (es el caso normal de vincular:
        # la carpeta ES el proyecto). Solo se rechaza si ya apunta a otra ubicación.
        actual = project_manager.get_config(name)
        if actual.get('linked_path') not in ('', str(folder)):
            raise ValueError('Ya existe un proyecto con ese nombre y otra ubicación')
    stub.mkdir(exist_ok=True)
    cfg = dict(linked_path=str(folder), main_file=principal, engine=motor, mode='final', passes=2)
    if rutas:
        cfg['search_paths'] = rutas
    project_manager.save_config(name, cfg)
    await asyncio.to_thread(project_manager.store(name).snapshot, 'al vincular carpeta')
    return dict(name=name, config=project_manager.get_config(name), candidatos=candidatos,
                excluidos=examen['excluidos'])


def copiar_desde_carpeta(folder, data, principal, motor, rutas, examen, candidatos):
    """Copiar una carpeta de projects/ a un proyecto nuevo: la carpeta de origen
    queda exactamente igual (RF-E8-08 y CP-E8-08). Todo síncrono: se ejecuta en
    un hilo de trabajo."""
    nombre = data.get('nombre') or folder.name
    project_manager.create_project(nombre, sin_plantilla=True)
    for rel in examen['archivos']:
        project_manager.store(nombre).write_bytes(rel, (folder / rel).read_bytes(), None, 'copia de carpeta')
    project_manager.store(nombre).snapshot('carga inicial del proyecto')
    cfg = dict(main_file=principal, engine=motor, mode='final', passes=2)
    if rutas:
        cfg['search_paths'] = rutas
    project_manager.save_config(nombre, cfg)
    resultado = compilar_una_vez(nombre)
    informe = dict(origen='carpeta del servidor', carpeta_origen=folder.name,
                   archivo_principal=principal, motor=motor, rutas_busqueda=rutas,
                   archivos=len(examen['archivos']), excluidos=examen['excluidos'],
                   candidatos=candidatos, desdoblada=False, compilacion=resultado)
    guardar_informe(nombre, informe)
    return dict(name=nombre, config=project_manager.get_config(nombre),
                candidatos=candidatos, informe=informe)


def compilar_una_vez(nombre: str) -> dict:
    """Una compilación con la configuración vigente y, si hay PDF, cuántas
    páginas tiene: lo que el informe muestra antes de entrar al editor."""
    cfg = project_manager.get_config(nombre)
    rutas = project_manager.search_paths(nombre)
    # Se corre en un hilo de trabajo (sin bucle de eventos propio), igual que la
    # vista previa de las plantillas: asyncio.run monta el suyo y lo cierra.
    resultado = asyncio.run(compile_latex(project_manager._effective_dir(nombre), cfg['main_file'],
                              cfg['engine'], cfg['mode'], cfg.get('passes', 2),
                              **({'search_paths': rutas} if rutas else {})))
    salida = dict(success=resultado.success, duracion=round(resultado.duration, 1),
                  diagnostics=resultado.diagnostics, log=(resultado.log or '')[-4000:])
    if resultado.pdf_path and Path(resultado.pdf_path).is_file():
        import pymupdf
        with pymupdf.open(resultado.pdf_path) as documento:
            salida['paginas'] = documento.page_count
    return salida


def guardar_informe(nombre: str, informe: dict) -> None:
    informe = {**informe, 'generado_en': datetime.now(timezone.utc).isoformat()}
    atomic_write(project_manager.store(nombre).home / 'informe-carga.json',
                 json.dumps(informe, ensure_ascii=False, indent=2).encode())


def cargar_y_compilar(nombre: str, token: str, principal: str, motor: str, rutas: list) -> dict:
    """El paso de confirmación de la carga (PRD 24): los archivos pasan de la zona
    de espera al proyecto por SafeStore, se guarda la configuración y el informe,
    y se compila una vez para que el usuario vea el resultado antes del editor."""
    movidos = cargar.mover_al_proyecto(nombre, token, project_manager)
    cfg = dict(main_file=principal, engine=motor, mode='final', passes=2)
    if rutas:
        cfg['search_paths'] = rutas
    project_manager.save_config(nombre, cfg)
    resultado = compilar_una_vez(nombre)
    informe = dict(origen='zona de espera', archivo_principal=principal, motor=motor,
                   rutas_busqueda=rutas, archivos=movidos, compilacion=resultado)
    guardar_informe(nombre, informe)
    return dict(name=nombre, config=project_manager.get_config(nombre), informe=informe)


@app.get('/api/projects/{name}/informe')
async def informe_de_carga(name: str):
    """El informe de la carga o de la migración, guardado junto al historial."""
    ruta = project_manager.store(name).home / 'informe-carga.json'
    if not ruta.is_file():
        raise FileNotFoundError('Este proyecto no tiene informe de carga')
    return json.loads(ruta.read_text())


@app.post('/api/cargar/zip')
async def cargar_zip(file: UploadFile = File(...)):
    """Un ZIP del navegador a la zona de espera (PRD 24). No se crea ningún
    proyecto: solo llega, se valida y se analiza."""
    datos = await file.read()
    return await asyncio.to_thread(cargar.descomprimir_zip, datos, PROJECTS_DIR)


@app.post('/api/cargar/{token}/archivo')
async def cargar_archivo(token: str, file: UploadFile = File(...), ruta: str = ''):
    """Un archivo de una carpeta del navegador, uno por petición como en el árbol."""
    return await asyncio.to_thread(cargar.agregar_archivo, token, PROJECTS_DIR, ruta, await file.read())


@app.post('/api/cargar/iniciar')
async def cargar_iniciar():
    """Zona de espera nueva para una carpeta del navegador (PRD 24)."""
    return await asyncio.to_thread(cargar.iniciar, PROJECTS_DIR)


@app.post('/api/cargar/{token}/analizar')
async def cargar_analizar(token: str, origen: str = 'carpeta del navegador', desdoblada: str = 'false'):
    return await asyncio.to_thread(cargar.analisis, PROJECTS_DIR, token, origen, desdoblada == 'true')


@app.delete('/api/cargar/{token}')
async def cargar_descartar(token: str):
    carpeta = cargar.zona(PROJECTS_DIR) / token
    if carpeta.is_dir():
        shutil.rmtree(carpeta, ignore_errors=True)
    return dict(ok=True)


@app.post('/api/projects/{name}/cargar')
async def confirmar_carga(name: str, data: dict):
    """Confirma la carga de la zona de espera: crea el proyecto, compila una vez
    y devuelve el informe. Los parámetros (principal, motor, rutas) vienen del
    diálogo, ya elegidos o propuestos."""
    token = str(data.get('token', ''))
    principal = str(data.get('main_file') or '')
    motor = str(data.get('engine') or 'pdflatex')
    rutas = data.get('search_paths') or []
    if not token or not principal:
        raise ValueError('Falta el origen de la zona de espera o el archivo principal')
    return await asyncio.to_thread(cargar_y_compilar, name, token, principal, motor, rutas)


def _datos_de_ordenar(data: dict) -> tuple:
    return (data.get('perfil') or None,
            [str(c) for c in (data.get('incluir_sin_uso') or [])],
            str(data.get('main_file') or ''))


@app.post('/api/projects/{name}/ordenar/vista')
async def ordenar_vista(name: str, data: dict):
    """El plan en seco sobre un proyecto ya cargado (RF-E8-08): nada se crea ni
    se modifica. La carpeta vinculada, si la hay, solo se lee."""
    perfil, incluir, principal = _datos_de_ordenar(data)
    efectiva = project_manager._effective_dir(name)
    if not principal:
        principal = project_manager.get_config(name)['main_file']
    engine = project_manager.get_config(name)['engine']
    return await asyncio.to_thread(ordenar.vista, efectiva, principal, perfil, incluir)


@app.post('/api/projects/{name}/ordenar')
async def ordenar_proyecto(name: str, data: dict):
    """Migra un proyecto ya cargado a la convención: nace «<nombre>-ordenado»
    (o el nombre pedido) y la fuente queda intacta (D2). La compuerta D3 decide
    si se entrega; sin coincidencia responde 409 con el informe."""
    perfil, incluir, principal = _datos_de_ordenar(data)
    efectiva = project_manager._effective_dir(name)
    config = project_manager.get_config(name)
    if not principal:
        principal = config['main_file']
    engine = str(data.get('engine') or config['engine'])
    nuevo = str(data.get('nombre') or (name + '-ordenado'))
    plan = await asyncio.to_thread(ordenar.vista, efectiva, principal, perfil, incluir)
    informe_extra = dict(tipo='migración', origen=name, perfil=plan['perfil'],
                         movimientos=len(plan['movimientos']), reescrituras=len(plan['reescrituras']),
                         no_resueltas=plan['no_resueltas'], colisiones=plan['colisiones'])
    try:
        rutas_origen = project_manager.search_paths(name)
        verificacion = await asyncio.to_thread(ordenar.aplicar_y_verificar, nuevo, plan,
                                               project_manager, efectiva, principal, engine, rutas_origen)
    except ordenar.VerificacionError as error:
        raise HTTPException(409, detail=dict(**informe_extra, **error.informe)) from error
    informe = dict(**informe_extra, archivo_principal=plan['principal_nuevo'],
                   motor=engine, rutas_busqueda=plan['rutas_busqueda'], **verificacion)
    await asyncio.to_thread(guardar_informe, nuevo, informe)
    return dict(name=nuevo, informe=informe)


@app.post('/api/cargar/{token}/ordenar/vista')
async def ordenar_vista_zona(token: str, data: dict):
    """El plan en seco sobre lo que espera en la zona (el tercer camino del
    diálogo): nada se crea hasta confirmar (RF-E8-08)."""
    perfil, incluir, principal = _datos_de_ordenar(data)
    carpeta = cargar.zona(PROJECTS_DIR) / token
    if not carpeta.is_dir():
        raise FileNotFoundError('La zona de espera ya no existe: vuelve a empezar')
    if not principal:
        raise ValueError('Falta el archivo principal')
    return await asyncio.to_thread(ordenar.vista, carpeta, principal, perfil, incluir)


@app.post('/api/cargar/{token}/ordenar')
async def ordenar_zona(token: str, data: dict):
    """Migra lo de la zona de espera a un proyecto nuevo. La compuerta D3
    compila el original en una copia temporal; sin coincidencia responde 409
    con el informe y la zona queda intacta para «Cargar sin ordenar»."""
    perfil, incluir, principal = _datos_de_ordenar(data)
    motor = str(data.get('engine') or 'pdflatex')
    nuevo = str(data.get('nombre') or '')
    carpeta = cargar.zona(PROJECTS_DIR) / token
    if not carpeta.is_dir():
        raise FileNotFoundError('La zona de espera ya no existe: vuelve a empezar')
    if not principal or not nuevo:
        raise ValueError('Faltan el archivo principal o el nombre del proyecto')
    plan = await asyncio.to_thread(ordenar.vista, carpeta, principal, perfil, incluir)
    informe_extra = dict(tipo='migración', origen='zona de espera', perfil=plan['perfil'],
                         movimientos=len(plan['movimientos']), reescrituras=len(plan['reescrituras']),
                         no_resueltas=plan['no_resueltas'], colisiones=plan['colisiones'])
    try:
        verificacion = await asyncio.to_thread(ordenar.aplicar_y_verificar, nuevo, plan,
                                               project_manager, carpeta, principal, motor)
    except ordenar.VerificacionError as error:
        raise HTTPException(409, detail=dict(**informe_extra, **error.informe)) from error
    informe = dict(**informe_extra, archivo_principal=plan['principal_nuevo'],
                   motor=motor, rutas_busqueda=plan['rutas_busqueda'], **verificacion)
    await asyncio.to_thread(guardar_informe, nuevo, informe)
    shutil.rmtree(carpeta, ignore_errors=True)
    return dict(name=nuevo, informe=informe)


@app.delete('/api/projects/{name}')
async def delete_project(name: str):
    await asyncio.to_thread(project_manager.delete_project, name)
    return {'ok': True}


@app.get('/api/projects/archivados')
async def list_archived():
    """Los proyectos archivados: la aplicación los lista para poder
    restaurarlos (archivar no borra nada)."""
    return await asyncio.to_thread(project_manager.listar_archivados)


@app.post('/api/projects/archivados/restaurar')
async def restore_archived(data: dict):
    nombre = await asyncio.to_thread(project_manager.desarchivar, str(data.get('carpeta') or ''))
    return {'name': nombre}


@app.post('/api/projects/{name}/renombrar')
async def rename_project(name: str, data: dict):
    nuevo = await asyncio.to_thread(project_manager.renombrar_proyecto, name, str(data.get('nuevo') or ''))
    return {'name': nuevo}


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
    if not draft_context.get():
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


@app.get('/api/projects/{name}/references/suggestions')
async def reference_suggestions(name: str):
    store = project_manager.store(name)
    main_file = project_manager.get_config(name)['main_file']
    result = await asyncio.to_thread(suggestions, store, main_file, project_manager.search_paths(name))
    return result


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
    result = await asyncio.to_thread(ensure_bibliography, store, project_manager.get_config(name)['main_file'],
                                     search_paths=project_manager.search_paths(name))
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


@app.post('/api/projects/{name}/flatten')
async def flatten(name: str, data: dict):
    lock = compile_locks.setdefault((name, draft_context.get()), asyncio.Lock())
    if lock.locked():
        raise HTTPException(409, 'Compilación en curso')
    async with lock:
        cfg = project_manager.get_config(name)
        if cfg.get('linked_path') or cfg['main_file'] != name + '/main.tex':
            raise ConflictError('Solo se admite una importación con carpeta duplicada')
        paths = [p.removeprefix(name + '/') if p != name else '.' for p in cfg.get('search_paths', [])]

        def configure():
            if project_manager.get_config(name) != cfg:
                raise ConflictError('Cambió la configuración')
            project_manager.save_config(name, dict(main_file='main.tex', search_paths=paths))

        return await asyncio.to_thread(project_manager.store(name).promote_wrapper,
                                       name, data.get('revision'), configure)


@app.post('/api/projects/{name}/compile')
async def compile_project(name: str, data: dict):
    cfg = project_manager.get_config(name)
    lock = compile_locks.setdefault((name, draft_context.get()), asyncio.Lock())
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
    lock = compile_locks.setdefault((name, draft_context.get()), asyncio.Lock())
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
