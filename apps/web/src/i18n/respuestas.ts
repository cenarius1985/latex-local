import api from './api.en.json';
import motor from '../../../latex-engine/backend/errores.en.json';
import { inicial, preferencia } from './idiomas';

const catalogo = new Map(Object.entries({ ...motor, ...api }));
const plantillas = Array.from(catalogo)
  .filter(([clave]) => clave.includes('{}'))
  .map(([clave, texto]) => ({ partes: clave.split('{}'), texto }));

export function idiomaPeticion(request: Request) {
  const cookie = request.headers.get('cookie')?.split(';').map(s => s.trim())
    .find(s => s.startsWith(preferencia + '='))?.slice(preferencia.length + 1);
  return inicial(cookie ?? request.headers.get('x-latex-language') ?? undefined, process.env.LATEX_LANGUAGE);
}

// Solo mensajes propios. Los parámetros se copian sin interpretar $, barras ni llaves.
export function mensajeIngles(mensaje: string): string {
  const exacto = catalogo.get(mensaje);
  if (exacto) return exacto;
  for (const { partes, texto } of plantillas) {
    const inicio = partes[0], fin = partes[partes.length - 1];
    if (!mensaje.startsWith(inicio) || !mensaje.endsWith(fin) || mensaje.length < inicio.length + fin.length) continue;
    const centro = mensaje.slice(inicio.length, mensaje.length - fin.length);
    const separador = partes[1];
    const posicion = centro.indexOf(separador);
    if (partes.length === 3 && posicion < 0) continue;
    const valores = partes.length === 2 ? [centro] :
      [centro.slice(0, posicion), centro.slice(posicion + separador.length)];
    let indice = 0;
    return texto.replace(/\{\}/g, () => valores[indice++]);
  }
  return mensaje;
}

function objeto(valor: unknown): valor is Record<string, unknown> {
  return valor !== null && typeof valor === 'object' && !Array.isArray(valor);
}

function traducirCampos(datos: Record<string, unknown>, campos: string[]) {
  for (const campo of campos) {
    const valor = datos[campo];
    if (typeof valor === 'string') datos[campo] = mensajeIngles(valor);
  }
}

export async function localizarRespuesta(request: Request, respuesta: Response): Promise<Response> {
  if (!respuesta.body || !respuesta.headers.get('content-type')?.includes('application/json')) return respuesta;
  const url = new URL(request.url);
  const avisos = url.pathname === '/api/reuniones' && url.searchParams.has('avisos');
  const configuracion = request.method === 'POST' &&
    ['/api/auth/registro', '/api/invitaciones', '/api/nube'].includes(url.pathname);
  // No leer respuestas de documentos, compilaciones, ZIP, PDF ni eventos en directo.
  if (respuesta.ok && !avisos && !configuracion) return respuesta;
  if (idiomaPeticion(request) !== 'en') return respuesta;
  const datos: unknown = await respuesta.clone().json().catch(() => null);
  if (!objeto(datos)) return respuesta;
  if (!respuesta.ok) {
    traducirCampos(datos, ['detail', 'error', 'mensaje', 'motivo']);
    for (const campo of [datos.detail, datos.informe]) {
      if (objeto(campo)) traducirCampos(campo, ['mensaje', 'motivo', 'detail']);
    }
  } else if (avisos && Array.isArray(datos.avisos)) {
    for (const aviso of datos.avisos) if (objeto(aviso)) traducirCampos(aviso, ['detalle']);
  } else if (configuracion) {
    traducirCampos(datos, ['aviso', 'expira_en']);
    if (Array.isArray(datos.pasos)) datos.pasos = datos.pasos.map(p => typeof p === 'string' ? mensajeIngles(p) : p);
  }
  const headers = new Headers(respuesta.headers);
  headers.delete('content-length');
  headers.delete('etag');
  headers.set('Content-Language', 'en');
  headers.set('Cache-Control', 'no-store');
  return Response.json(datos, { status: respuesta.status, headers });
}

export function conIdioma<R extends Request, A extends unknown[]>(ruta: (request: R, ...args: A) => Promise<Response>) {
  return async (request: R, ...args: A) => localizarRespuesta(request, await ruta(request, ...args));
}
