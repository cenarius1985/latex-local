import { conIdioma } from '@/i18n/respuestas';
import { NextRequest, NextResponse } from 'next/server';
import { MENSAJE_DEBE_CAMBIAR_CLAVE } from '@/lib/auth/cambiar-clave';
import { sesionActual, csrfValido } from '@/lib/auth/session';
import { cabecerasBorrador } from '@/lib/auth/revision';
import { rutaPermitida } from '@/lib/auth/proyecto';
import { engineFetch } from '@/lib/engine';

/* Puente al motor: la sesión de la web autoriza, el token de servicio
   autentica la conexión interna. El navegador nunca habla con el motor
   directamente. Soporta multipart, binarios y SSE (streaming). */
type Contexto = { params: Promise<{ ruta: string[] }> };

const METODOS_MUTANTES = new Set(['POST', 'PUT', 'DELETE']);

async function puente(request: NextRequest, contexto: Contexto, metodo: string) {
  const sesion = await sesionActual();
  if (!sesion) return NextResponse.json({ detail: 'Sin sesión activa' }, { status: 401 });
  // Con la clave inicial sin cambiar, ninguna petición llega al motor (RF-E1-47).
  if (sesion.debe_cambiar_clave) {
    return NextResponse.json({ detail: MENSAJE_DEBE_CAMBIAR_CLAVE }, { status: 403 });
  }
  if (METODOS_MUTANTES.has(metodo) && !(await csrfValido(request))) {
    return NextResponse.json({ detail: 'Solicitud no autorizada' }, { status: 403 });
  }
  const { ruta } = await contexto.params;
  if (sesion.limitado && !rutaPermitida(ruta, metodo)) {
    return NextResponse.json({ detail: 'Recurso no disponible.' }, { status: 403 });
  }
  const destino = '/api/' + ruta.map(encodeURIComponent).join('/');
  const busqueda = request.nextUrl.search;
  const cuerpo = metodo === 'GET' || metodo === 'HEAD' ? undefined : await request.arrayBuffer();
  let cabeceras: Record<string, string>;
  try {
    cabeceras = await cabecerasBorrador(sesion, ruta[1], metodo);
  } catch {
    return NextResponse.json({ detail: 'Sin permiso para esta operación.' }, { status: 403 });
  }
  const tipo = request.headers.get('content-type');
  if (tipo) cabeceras['Content-Type'] = tipo;
  const respuesta = await engineFetch(destino + busqueda, {
    method: metodo,
    body: cuerpo,
    headers: cabeceras,
  });
  const salientes = new Headers();
  const tipoContenido = respuesta.headers.get('content-type');
  const disposicion = respuesta.headers.get('content-disposition');
  if (tipoContenido) salientes.set('Content-Type', tipoContenido);
  if (disposicion) salientes.set('Content-Disposition', disposicion);
  salientes.set('Cache-Control', 'no-store');
  return new NextResponse(respuesta.body, { status: respuesta.status, headers: salientes });
}

async function getRoute(request: NextRequest, contexto: Contexto) {
  return puente(request, contexto, 'GET');
}
async function postRoute(request: NextRequest, contexto: Contexto) {
  return puente(request, contexto, 'POST');
}
async function putRoute(request: NextRequest, contexto: Contexto) {
  return puente(request, contexto, 'PUT');
}
async function deleteRoute(request: NextRequest, contexto: Contexto) {
  return puente(request, contexto, 'DELETE');
}

export const GET = conIdioma(getRoute);
export const POST = conIdioma(postRoute);
export const PUT = conIdioma(putRoute);
export const DELETE = conIdioma(deleteRoute);
