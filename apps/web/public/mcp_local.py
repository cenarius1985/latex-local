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
        with build_opener(ProxyHandler({}), SinRedireccion).open(solicitud, timeout=180 if ruta == 'compile' else 30) as respuesta:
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


if __name__ == '__main__':
    mcp.run()
