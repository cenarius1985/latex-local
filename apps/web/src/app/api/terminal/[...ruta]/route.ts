import { conIdioma } from '@/i18n/respuestas';
import { NextResponse } from 'next/server';
import { accesoPorClave } from '@/lib/auth/api-key';
import { db } from '@/lib/db';
import { engine, engineFetch, errorEngine } from '@/lib/engine';

type Contexto = { params: Promise<{ ruta: string[] }> };
const json = (detail: string, status: number) => NextResponse.json({ detail }, { status });
export const dynamic = 'force-dynamic';

async function ejecutar(request: Request, contexto: Contexto, metodo: 'GET' | 'PUT' | 'POST') {
  try {
    const acceso = await accesoPorClave(request);
    if (!acceso) return json('Clave API inválida o revocada', 401);
    const { ruta } = await contexto.params;
    const proyecto = acceso.proyecto;
    const nombre = encodeURIComponent(proyecto);
    if (metodo === 'GET' && ruta.length === 1 && ruta[0] === 'project') {
      const config = await engine.configuracion(nombre);
      return NextResponse.json({ proyecto, config });
    }
    if (metodo === 'GET' && ruta.length === 1 && ruta[0] === 'files') {
      return NextResponse.json({ files: await engine.archivos(nombre) });
    }
    if (ruta[0] === 'files' && ruta.length > 1) {
      if (ruta.slice(1).some((x) => !x || x.startsWith('.') || /[\\/\x00-\x1f]/.test(x))) {
        return json('Ruta de archivo inválida', 400);
      }
      const codificado = ruta.slice(1).map(encodeURIComponent).join('/');
      if (metodo === 'GET') return NextResponse.json(await engine.leerArchivo(nombre, codificado));
      if (metodo === 'PUT') {
        const datos = await request.json();
        if (typeof datos.content !== 'string' || typeof datos.revision !== 'string' || !datos.revision) {
          return json('Se requieren content y revision', 400);
        }
        if (datos.content.length > 2_000_000) return json('Archivo demasiado grande para esta API', 413);
        return NextResponse.json(
          await engine.guardarArchivo(nombre, codificado, datos.content, datos.revision),
        );
      }
    }
    if (metodo === 'POST' && ruta.length === 1 && ruta[0] === 'flatten') {
      const { revision } = await request.json();
      if (typeof revision !== 'string' || !/^[a-f0-9]{64}$/.test(revision))
        return json('Revisión inválida', 400);
      const res = await engineFetch(`/api/projects/${encodeURIComponent(proyecto)}/flatten`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ revision }),
      });
      if (res.ok)
        await db`UPDATE proyectos SET archivo_principal = 'main.tex', actualizado_en = now()
        WHERE carpeta = ${proyecto} AND archivado_en IS NULL`;
      return NextResponse.json(await res.json(), { status: res.status });
    }
    if (metodo === 'POST' && ruta.length === 1 && ruta[0] === 'compile') {
      const config = await engine.configuracion(nombre);
      const respuesta = await engineFetch(`/api/projects/${encodeURIComponent(proyecto)}/compile`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(config),
      });
      return new NextResponse(respuesta.body, {
        status: respuesta.status,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      });
    }
    return json('Operación no disponible', 404);
  } catch (error) {
    return errorEngine(error);
  }
}

const getRoute = (request: Request, contexto: Contexto) => ejecutar(request, contexto, 'GET');
const putRoute = (request: Request, contexto: Contexto) => ejecutar(request, contexto, 'PUT');
const postRoute = (request: Request, contexto: Contexto) => ejecutar(request, contexto, 'POST');

export const GET = conIdioma(getRoute);
export const PUT = conIdioma(putRoute);
export const POST = conIdioma(postRoute);
