import { conIdioma } from '@/i18n/respuestas';
import { NextResponse } from 'next/server';
import { readFile, stat } from 'node:fs/promises';
import { db } from '@/lib/db';
import { csrfValido, exigirSesion } from '@/lib/auth/session';
import { guardarPaperPdf, borrarPaperPdf, rutaDePaper } from '@/lib/papers-archivos';
import { MAXIMO_PDF } from '@/features/papers/tipos';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/* El PDF de un paper: subir, servir y quitar. Siempre disco local
   (data/papers/{id}.pdf); jamás un bucket de la nube. */

async function postRoute(request: Request, contexto: { params: Promise<{ id: string }> }) {
  if (!(await csrfValido(request))) {
    return NextResponse.json({ detail: 'Solicitud no autorizada' }, { status: 403 });
  }
  try {
    await exigirSesion();
    const { id } = await contexto.params;
    if (!UUID.test(id)) return NextResponse.json({ detail: 'Identificador inválido' }, { status: 400 });
    const existe = await db`SELECT 1 FROM papers WHERE id = ${id}`;
    if (!existe.length) return NextResponse.json({ detail: 'Paper no encontrado' }, { status: 404 });
    const formulario = await request.formData();
    const archivo = formulario.get('file');
    if (!(archivo instanceof File)) {
      return NextResponse.json({ detail: 'Falta el archivo' }, { status: 400 });
    }
    if (archivo.type !== 'application/pdf') {
      return NextResponse.json({ detail: 'Solo se permiten archivos PDF' }, { status: 400 });
    }
    if (archivo.size > MAXIMO_PDF) {
      return NextResponse.json({ detail: 'El PDF supera el máximo de 20 MB' }, { status: 413 });
    }
    const bytes = Buffer.from(await archivo.arrayBuffer());
    await guardarPaperPdf(id, bytes);
    await db`UPDATE papers SET archivo_nombre = ${archivo.name.slice(0, 200)}, actualizado_en = now() WHERE id = ${id}`;
    return NextResponse.json({ ok: true, nombre: archivo.name, tamaño: bytes.length });
  } catch (error) {
    return NextResponse.json({ detail: error instanceof Error ? error.message : 'Error inesperado' }, { status: 500 });
  }
}

async function getRoute(_request: Request, contexto: { params: Promise<{ id: string }> }) {
  try {
    await exigirSesion();
    const { id } = await contexto.params;
    if (!UUID.test(id)) return NextResponse.json({ detail: 'Identificador inválido' }, { status: 400 });
    const [fila] = await db`SELECT archivo_nombre FROM papers WHERE id = ${id}`;
    if (!fila) return NextResponse.json({ detail: 'Paper no encontrado' }, { status: 404 });
    const ruta = rutaDePaper(id);
    try {
      await stat(ruta);
    } catch {
      return NextResponse.json({ detail: 'Este paper todavía no tiene PDF local' }, { status: 404 });
    }
    const bytes = await readFile(ruta);
    return new Response(new Uint8Array(bytes), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Length': String(bytes.length),
        'Content-Disposition': `inline; filename="paper-${id}.pdf"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    return NextResponse.json({ detail: error instanceof Error ? error.message : 'Error inesperado' }, { status: 500 });
  }
}

async function deleteRoute(request: Request, contexto: { params: Promise<{ id: string }> }) {
  if (!(await csrfValido(request))) {
    return NextResponse.json({ detail: 'Solicitud no autorizada' }, { status: 403 });
  }
  try {
    await exigirSesion();
    const { id } = await contexto.params;
    if (!UUID.test(id)) return NextResponse.json({ detail: 'Identificador inválido' }, { status: 400 });
    await borrarPaperPdf(id);
    await db`UPDATE papers SET archivo_nombre = NULL, actualizado_en = now() WHERE id = ${id}`;
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ detail: error instanceof Error ? error.message : 'Error inesperado' }, { status: 500 });
  }
}

export const POST = conIdioma(postRoute);
export const GET = conIdioma(getRoute);
export const DELETE = conIdioma(deleteRoute);
