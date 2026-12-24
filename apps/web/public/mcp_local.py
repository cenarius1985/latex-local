#!/usr/bin/env python3
"""MCP por stdio para un proyecto en LaTeX Local.

Configuración: LATEX_LOCAL_URL y LATEX_LOCAL_API_KEY en el entorno.
La clave solo se envía por HTTPS o por la interfaz de bucle local; nunca se escribe en el proyecto.
"""

import json
import os
import re
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlparse
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener

from mcp.server.mcpserver import MCPServer

mcp = MCPServer('latex-local-proyecto', instructions=(
    'Trabaja solo en el proyecto asignado a la clave. Lee la revisión antes de editar. '
    'Envía esa revisión al guardar; si hay conflicto, vuelve a leer y fusiona los cambios.'
))


class SinRedireccion(HTTPRedirectHandler):
    def redirect_request(self, request, fp, code, msg, headers, newurl):
        return None


def obtener_clave() -> str:
    # Un perfil descargado solo acepta su propia variable o credencial.
    perfil = os.environ.get('LATEX_MCP_KEY_NAME')
    if perfil is not None and not re.fullmatch(r'LATEX_MCP_[A-F0-9]{32}', perfil):
        raise ValueError('Perfil MCP inválido')
    clave = os.environ.get(perfil or 'LATEX_LOCAL_API_KEY', '')
    if clave:
        return clave
    if os.name == 'nt':
        try:
            import win32cred
            credencial = win32cred.CredRead(perfil or 'latex-local-proyecto', win32cred.CRED_TYPE_GENERIC, 0)
            bloque = credencial['CredentialBlob']
            return bloque.decode('utf-16-le') if isinstance(bloque, bytes) else str(bloque)
        except Exception:
            pass
    return ''


def llamar(ruta: str, metodo: str = 'GET', datos: dict | None = None) -> dict:
    base = os.environ.get('LATEX_LOCAL_URL', 'http://127.0.0.1:8765').rstrip('/')
    clave = obtener_clave()
    parsed = urlparse(base)
    local = parsed.scheme == 'http' and parsed.hostname in ('localhost', '127.0.0.1', '::1')
    if (not (local or parsed.scheme == 'https') or not parsed.hostname or parsed.path not in ('', '/')
            or parsed.username is not None or parsed.password is not None or parsed.query or parsed.fragment
            or not clave.startswith('lx_')):
        raise ValueError('Configura LATEX_LOCAL_URL (HTTPS o localhost) y una clave API en el entorno o en Credenciales de Windows.')
    cuerpo = json.dumps(datos).encode('utf-8') if datos is not None else None
    solicitud = Request(base + '/api/terminal/' + ruta, data=cuerpo, method=metodo,
                        headers={'Authorization': 'Bearer ' + clave,
                                 'Content-Type': 'application/json',
                                 'Accept': 'application/json'})
    try:
        with build_opener(ProxyHandler({}), SinRedireccion).open(solicitud, timeout=180 if ruta == 'compile' or ruta.startswith('ops/') else 30) as respuesta:
            return json.load(respuesta)
    except HTTPError as error:
        detalle = error.read(2048).decode('utf-8', errors='replace')
        raise RuntimeError(f'HTTP {error.code}: {detalle}') from None
    except URLError as error:
        raise RuntimeError(f'No se pudo conectar: {error.reason}') from None


@mcp.tool()
def project_info() -> dict:
    """Devuelve el proyecto asignado y su archivo principal y motor configurados."""
    return llamar('project')


@mcp.tool()
def list_files() -> dict:
    """Lista los archivos del proyecto asignado."""
    return llamar('files')


@mcp.tool()
def read_file(path: str) -> dict:
    """Lee un archivo de texto y devuelve contenido y revisión para editarlo."""
    return llamar('files/' + quote(path, safe='/'))


@mcp.tool()
def write_file(path: str, content: str, revision: str) -> dict:
    """Guarda un archivo con control de conflictos; requiere la revisión leída antes."""
    return llamar('files/' + quote(path, safe='/'), 'PUT',
                  {'content': content, 'revision': revision})


@mcp.tool()
def flatten_import(revision: str) -> dict:
    """Quita la carpeta duplicada proyecto/proyecto con respaldo. Requiere revisión del principal."""
    return llamar('flatten', 'POST', {'revision': revision})


@mcp.tool()
def compile_project() -> dict:
    """Compila el archivo principal configurado del proyecto y devuelve diagnóstico."""
    return llamar('compile', 'POST', {})


def operar(action: str, **kwargs) -> dict:
    return llamar('ops/' + action, 'POST', kwargs)


@mcp.tool()
def file_state(path: str) -> dict:
    """Consulta la revisión antes de reemplazar o eliminar un archivo, incluidas imágenes."""
    return operar('state', path=path)


@mcp.tool()
def upload_image(path: str, revision: str, base64_data: str = '', source: str = '') -> dict:
    """Sube PNG, JPEG, WebP o PDF de hasta 20 MiB. Usa missing al crear. Proporciona base64_data o una ruta relativa a LATEX_MCP_UPLOAD_DIR."""
    if bool(source) == bool(base64_data):
        raise ValueError('Indica exactamente un origen.')
    if source:
        from pathlib import Path
        import base64
        folder = os.environ.get('LATEX_MCP_UPLOAD_DIR')
        if not folder or not Path(folder).is_absolute() or Path(source).is_absolute():
            raise ValueError('Configura una carpeta de imágenes y usa una ruta relativa.')
        root = Path(folder).resolve(strict=True)
        image = (root / source).resolve(strict=True)
        if (not image.is_relative_to(root) or not image.is_file()
                or image.suffix.lower() not in ('.png', '.jpg', '.jpeg', '.pdf', '.webp')
                or image.stat().st_size > 20 * 1024 * 1024):
            raise ValueError('Imagen no admitida.')
        base64_data = base64.b64encode(image.read_bytes()).decode('ascii')
    return operar('upload', path=path, revision=revision, base64=base64_data)


@mcp.tool()
def delete_file(path: str, revision: str) -> dict:
    """Elimina solo la revisión indicada y devuelve el identificador del respaldo."""
    return operar('delete', path=path, revision=revision)


@mcp.tool()
def create_folder(path: str) -> dict:
    """Crea una carpeta dentro del proyecto o borrador."""
    return operar('folder', path=path)


@mcp.tool()
def git_status() -> dict:
    """Estado del repositorio oficial y rama activa."""
    return operar('git_status')


@mcp.tool()
def git_diff(branch: str = '') -> dict:
    """Diferencias respecto a HEAD o entre HEAD y una rama local."""
    return operar('git_diff', branch=branch)


@mcp.tool()
def git_log() -> dict:
    """Últimos commits del proyecto."""
    return operar('git_log')


@mcp.tool()
def git_branches() -> dict:
    """Ramas locales y SHA completos para confirmar una fusión."""
    return operar('git_branches')


@mcp.tool()
def git_create_branch(branch: str) -> dict:
    """Crea una rama desde HEAD y la activa en el proyecto compartido."""
    return operar('git_branch', branch=branch)


@mcp.tool()
def git_switch_branch(branch: str) -> dict:
    """Activa una rama local existente con respaldo del proyecto."""
    return operar('git_switch', branch=branch)


@mcp.tool()
def git_commit(message: str) -> dict:
    """Registra todos los cambios del proyecto activo. Revisa git_status y git_diff antes."""
    return operar('git_commit', message=message)


@mcp.tool()
def git_push() -> dict:
    """Publica la rama activa en origin sin forzar."""
    return operar('git_push')


@mcp.tool()
def git_pull() -> dict:
    """Trae la rama activa de origin solo si admite avance rápido."""
    return operar('git_pull')


@mcp.tool()
def git_merge(branch: str, head: str, target: str, resolutions: dict | None = None) -> dict:
    """Fusiona branch en la activa con ambos SHA completos. Si hay conflictos, repite con resoluciones por ruta, choice official, proposed o manual con text."""
    return operar('git_merge', branch=branch, head=head, target=target, resolutions=resolutions)


@mcp.tool()
def list_pull_requests() -> dict:
    """Lista pull requests abiertos en GitHub."""
    return operar('pr_list')


@mcp.tool()
def get_pull_request(number: int) -> dict:
    """Consulta el estado y SHA del pull request de GitHub."""
    return operar('pr_get', number=number)


@mcp.tool()
def create_pull_request(title: str, head: str, base: str, body: str = '') -> dict:
    """Crea un pull request entre ramas publicadas del mismo repositorio GitHub."""
    return operar('pr_create', title=title, head=head, base=base, body=body)


@mcp.tool()
def approve_pull_request(number: int, sha: str) -> dict:
    """Aprueba en GitHub el commit revisado de otro autor."""
    return operar('pr_approve', number=number, sha=sha)


@mcp.tool()
def merge_pull_request(number: int, sha: str) -> dict:
    """Fusiona en GitHub el pull request si coincide su SHA. Luego sincroniza con git_pull."""
    return operar('pr_merge', number=number, sha=sha)


@mcp.tool()
def submit_proposal(title: str) -> dict:
    """Envía el borrador privado a revisión por el administrador."""
    return operar('review_submit', title=title)


@mcp.tool()
def list_proposals() -> dict:
    """Lista las propuestas internas visibles para esta clave."""
    return operar('review_list')


@mcp.tool()
def compare_proposal(id: str) -> dict:
    """Compara una propuesta con la versión oficial y detecta conflictos."""
    return operar('review_compare', id=id)


@mcp.tool()
def preview_proposal(id: str, version: str, resolutions: dict) -> dict:
    """Compila una propuesta con decisiones por ruta (choice official, proposed o manual y text). Confirma cifras con checked solo tras revisarlas."""
    return operar('review_preview', id=id, version=version, resolutions=resolutions)


@mcp.tool()
def approve_proposal(id: str, token: str) -> dict:
    """Integra la propuesta revisada y compilada con el token de preview_proposal."""
    return operar('review_approve', id=id, token=token)


if __name__ == '__main__':
    mcp.run()
