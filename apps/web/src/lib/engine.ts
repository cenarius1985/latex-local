import { NextResponse } from 'next/server';
import { errorDeSesion } from '@/lib/auth/cambiar-clave';

/* Cliente del motor LaTeX. El motor vive en la red interna de Docker y solo
   acepta peticiones con el token de servicio (LATEX_ENGINE_TOKEN). Desde el
   navegador jamás se lo alcanza: todo pasa por rutas /api de esta aplicación. */
const BASE = (process.env.ENGINE_URL ?? 'http://127.0.0.1:8765').replace(/\/$/, '');

function cabeceras(extra: Record<string, string> = {}): Record<string, string> {
  const base: Record<string, string> = { ...extra };
  if (process.env.LATEX_ENGINE_TOKEN) base.Authorization = 'Bearer ' + process.env.LATEX_ENGINE_TOKEN;
  return base;
}

export class EngineError extends Error {
  constructor(public estado: number, mensaje: string) {
    super(mensaje);
  }
}

async function peticion<T>(ruta: string, init: RequestInit = {}): Promise<T> {
  const respuesta = await fetch(BASE + ruta, { ...init, headers: cabeceras((init.headers as Record<string, string>) ?? {}) });
  if (!respuesta.ok) {
    let detalle = `El motor respondió ${respuesta.status}`;
    try {
      const cuerpo = await respuesta.json();
      if (cuerpo?.detail) detalle = String(cuerpo.detail);
    } catch {
      /* respuesta sin JSON */
    }
    throw new EngineError(respuesta.status, detalle);
  }
  return (await respuesta.json()) as T;
}

export interface ProyectoMotor {
  name: string;
  linked: boolean;
  linked_path: string;
  available: boolean;
  config: { engine: string; mode: string; passes: number; main_file: string; linked_path: string };
  /** Fecha de modificación del PDF compilado (epoch); null si todavía no hay.
      Lo trae el listado, y sirve a la vista de proyectos para pedir la miniatura. */
  pdf?: number | null;
}

export interface EntradaArchivo {
  name: string;
  path: string;
  size: number;
}

export const engine = {
  salud: () => peticion<{ ok: boolean }>('/api/health'),
  listarProyectos: () => peticion<ProyectoMotor[]>('/api/projects'),
  crearProyecto: (nombre: string, plantilla: string) =>
    peticion<ProyectoMotor>('/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: nombre, template: plantilla }) }),
  vincularCarpeta: (ruta: string) =>
    peticion<{ name: string; config: unknown }>('/api/projects/from-path', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: ruta }) }),
  archivarProyecto: (nombre: string) => peticion<{ ok: boolean }>(`/api/projects/${nombre}`, { method: 'DELETE' }),
  configuracion: (nombre: string) => peticion<Record<string, unknown>>(`/api/projects/${nombre}/config`),
  guardarConfiguracion: (nombre: string, datos: Record<string, unknown>) =>
    peticion<{ ok: boolean }>(`/api/projects/${nombre}/config`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(datos) }),
  abrirSesion: (nombre: string) => peticion<{ snapshot: unknown; root: string }>(`/api/projects/${nombre}/session`, { method: 'POST' }),
  arbol: (nombre: string, ruta = '') => peticion<Array<{ type: 'dir' | 'file'; name: string; path: string; size: number }>>(`/api/projects/${nombre}/tree?path=${encodeURIComponent(ruta)}`),
  archivos: (nombre: string) => peticion<EntradaArchivo[]>(`/api/projects/${nombre}/files`),
  leerArchivo: (nombre: string, ruta: string) => peticion<{ content: string; revision: string }>(`/api/projects/${nombre}/files/${ruta}`),
  guardarArchivo: (nombre: string, ruta: string, content: string, revision: string) =>
    peticion<{ ok: boolean; revision: string; changed: boolean }>(`/api/projects/${nombre}/files/${ruta}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content, revision }) }),
  crearArchivo: (nombre: string, ruta: string) => peticion<unknown>(`/api/projects/${nombre}/files/${ruta}`, { method: 'POST' }),
  eliminarArchivo: (nombre: string, ruta: string, revision: string) => peticion<unknown>(`/api/projects/${nombre}/files/${ruta}?revision=${encodeURIComponent(revision)}`, { method: 'DELETE' }),
  renombrarArchivo: (nombre: string, de: string, a: string, revision: string) =>
    peticion<{ ok: boolean; revision: string }>(`/api/projects/${nombre}/rename`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ from: de, to: a, revision }) }),
  estadoArchivo: (nombre: string, ruta: string) =>
    peticion<{ revision: string; content: string; exists: boolean }>(`/api/projects/${nombre}/file-state?file=${encodeURIComponent(ruta)}`),
  referencias: (nombre: string) => peticion<Record<string, unknown>>(`/api/projects/${nombre}/references`),
  agregarReferencia: (nombre: string, datos: Record<string, unknown>) =>
    peticion<Record<string, unknown>>(`/api/projects/${nombre}/references`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(datos) }),
  buscarDoi: (nombre: string, datos: Record<string, unknown>) =>
    peticion<Record<string, unknown>>(`/api/projects/${nombre}/references/doi`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(datos) }),
  previsualizarOrden: (nombre: string, bibPath: string) =>
    peticion<Record<string, unknown>>(`/api/projects/${nombre}/references/organize/preview`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bib_path: bibPath }) }),
  ordenarBibliografia: (nombre: string, datos: Record<string, unknown>) =>
    peticion<Record<string, unknown>>(`/api/projects/${nombre}/references/organize`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(datos) }),
  historialArchivos: (nombre: string) => peticion<string[]>(`/api/projects/${nombre}/history-files`),
  historial: (nombre: string, archivo: string) => peticion<Array<Record<string, unknown>>>(`/api/projects/${nombre}/history?file=${encodeURIComponent(archivo)}`),
  version: (nombre: string, archivo: string, version: string) =>
    peticion<{ meta: Record<string, unknown>; content: string; binary: boolean }>(`/api/projects/${nombre}/version?file=${encodeURIComponent(archivo)}&version=${encodeURIComponent(version)}`),
  restaurar: (nombre: string, archivo: string, version: string, revision: string) =>
    peticion<unknown>(`/api/projects/${nombre}/restore`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ file: archivo, version, revision }) }),
  snapshots: (nombre: string) => peticion<Array<{ id: string; size: number; modified: number }>>(`/api/projects/${nombre}/snapshots`),
  crearSnapshot: (nombre: string) => peticion<unknown>(`/api/projects/${nombre}/snapshots`, { method: 'POST' }),
  synctexInverso: (nombre: string, datos: Record<string, unknown>) =>
    peticion<{ path: string; line: number; column: number; revision: string }>(`/api/projects/${nombre}/synctex/inverse`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(datos) }),
  synctexDirecto: (nombre: string, datos: Record<string, unknown>) =>
    peticion<{ page: number; x: number; y: number; pdf_revision: string }>(`/api/projects/${nombre}/synctex/forward`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(datos) }),
};

/* Petición cruda para rutas que la web transmite tal cual (PDF, ZIP, SSE). */
export function engineFetch(ruta: string, init: RequestInit = {}): Promise<Response> {
  return fetch(BASE + ruta, { ...init, headers: cabeceras((init.headers as Record<string, string>) ?? {}) });
}

/* Respuestas del motor convertidas a respuestas de la web, con errores claros.
   Los errores de sesión (sin sesión, o con la clave inicial sin cambiar) se
   traducen aquí para todas las rutas. */
export function errorEngine(error: unknown): NextResponse {
  if (error instanceof EngineError) return NextResponse.json({ detail: error.message }, { status: error.estado });
  const sesion = errorDeSesion(error);
  if (sesion) return NextResponse.json({ detail: sesion.mensaje }, { status: sesion.estado });
  const mensaje = error instanceof Error ? error.message : 'Error inesperado';
  return NextResponse.json({ detail: mensaje }, { status: 500 });
}
