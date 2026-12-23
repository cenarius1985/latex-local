import { NextResponse } from 'next/server';
import { errorDeSesion } from '@/lib/auth/cambiar-clave';
import type { PlanOrden, InformeMigracion } from '@/lib/tipos-orden';

export type { PlanOrden, InformeMigracion };

/* Cliente del motor LaTeX. El motor vive en la red interna de Docker y solo
   acepta peticiones con el token de servicio (LATEX_ENGINE_TOKEN). Desde el
   navegador jamás se lo alcanza: todo pasa por rutas /api de esta aplicación.
   Este módulo es de servidor: los componentes del navegador usan las rutas /api
   de la web y los tipos compartidos viven en lib/tipos-orden (puro). */
const BASE = (process.env.ENGINE_URL ?? 'http://127.0.0.1:8765').replace(/\/$/, '');

function cabeceras(extra: Record<string, string> = {}): Record<string, string> {
  const base: Record<string, string> = { ...extra };
  if (process.env.LATEX_ENGINE_TOKEN) base.Authorization = 'Bearer ' + process.env.LATEX_ENGINE_TOKEN;
  return base;
}

export class EngineError extends Error {
  /** El cuerpo completo de la respuesta, para los errores que traen más que un
      texto (por ejemplo, los candidatos a archivo principal de una vinculación). */
  constructor(public estado: number, mensaje: string, public cuerpo?: unknown) {
    super(mensaje);
  }
}

async function peticion<T>(ruta: string, init: RequestInit = {}): Promise<T> {
  const respuesta = await fetch(BASE + ruta, { ...init, headers: cabeceras((init.headers as Record<string, string>) ?? {}) });
  if (!respuesta.ok) {
    let detalle = `El motor respondió ${respuesta.status}`;
    let cuerpo: unknown;
    try {
      const datos = await respuesta.json();
      cuerpo = datos;
      if (datos?.detail) {
        const texto = typeof datos.detail === 'string' ? datos.detail : datos.detail.motivo ?? datos.detail.mensaje;
        detalle = typeof texto === 'string' ? texto : JSON.stringify(datos.detail);
      }
    } catch {
      /* respuesta sin JSON */
    }
    throw new EngineError(respuesta.status, detalle, cuerpo);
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
  vincularCarpeta: (ruta: string, mainFile = '', motor = '') =>
    peticion<{ name: string; config: unknown; candidatos?: string[]; informe?: unknown }>('/api/projects/from-path', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: ruta, main_file: mainFile || undefined, engine: motor || undefined }) }),
  copiarCarpeta: (ruta: string, nombre: string, mainFile = '', motor = '') =>
    peticion<{ name: string; config: unknown; informe?: unknown }>('/api/projects/from-path', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: ruta, copiar: true, nombre, main_file: mainFile || undefined, engine: motor || undefined }) }),
  confirmarCarga: (nombre: string, token: string, mainFile: string, motor: string, rutas: string[]) =>
    peticion<{ name: string; config: unknown; informe: Record<string, unknown> }>(`/api/projects/${encodeURIComponent(nombre)}/cargar`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, main_file: mainFile, engine: motor, search_paths: rutas }) }),
  vistaOrdenZona: (token: string, mainFile: string, incluir: string[], perfil?: object) =>
    peticion<PlanOrden>(`/api/cargar/${encodeURIComponent(token)}/ordenar/vista`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ main_file: mainFile, incluir_sin_uso: incluir, perfil: perfil ?? undefined }) }),
  ordenarZona: (token: string, mainFile: string, nombre: string, motor: string, incluir: string[], perfil?: object) =>
    peticion<{ name: string; informe: InformeMigracion }>(`/api/cargar/${encodeURIComponent(token)}/ordenar`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ main_file: mainFile, nombre, engine: motor, incluir_sin_uso: incluir, perfil: perfil ?? undefined }) }),
  vistaOrdenProyecto: (nombre: string, incluir: string[], perfil?: object) =>
    peticion<PlanOrden>(`/api/projects/${encodeURIComponent(nombre)}/ordenar/vista`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ incluir_sin_uso: incluir, perfil: perfil ?? undefined }) }),
  ordenarProyecto: (nombre: string, incluir: string[], nuevoNombre = '', perfil?: object) =>
    peticion<{ name: string; informe: InformeMigracion }>(`/api/projects/${encodeURIComponent(nombre)}/ordenar`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ incluir_sin_uso: incluir, nombre: nuevoNombre || undefined, perfil: perfil ?? undefined }) }),
  archivarProyecto: (nombre: string) => peticion<{ ok: boolean }>(`/api/projects/${nombre}`, { method: 'DELETE' }),
  /** Un proyecto archivado conserva su carpeta en .archived/ con el nombre
      original (el motor le quita el sufijo -XXXXXXXX del archivado). */
  listarArchivados: () =>
    peticion<Array<{ carpeta: string; nombre: string; linked: boolean; archivo_principal: string; motor: string; pdf: number | null }>>('/api/projects/archivados'),
  desarchivar: (carpeta: string) =>
    peticion<{ name: string }>('/api/projects/archivados/restaurar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ carpeta }) }),
  renombrarProyecto: (nombre: string, nuevo: string) =>
    peticion<{ name: string }>(`/api/projects/${encodeURIComponent(nombre)}/renombrar`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nuevo }) }),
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
  if (error instanceof EngineError) {
    const extra = error.cuerpo && typeof error.cuerpo === 'object' ? (error.cuerpo as Record<string, unknown>) : {};
    const relay: Record<string, unknown> = { detail: error.message };
    // El 409 de varios candidatos trae la lista para que el diálogo la muestre;
    // el 409 de la compuerta de migración trae el informe con el porqué.
    if (Array.isArray(extra.candidatos)) relay.candidatos = extra.candidatos;
    if (extra.detail && typeof extra.detail === 'object') relay.informe = extra.detail;
    return NextResponse.json(relay, { status: error.estado });
  }
  const sesion = errorDeSesion(error);
  if (sesion) return NextResponse.json({ detail: sesion.mensaje }, { status: sesion.estado });
  const mensaje = error instanceof Error ? error.message : 'Error inesperado';
  return NextResponse.json({ detail: mensaje }, { status: 500 });
}
