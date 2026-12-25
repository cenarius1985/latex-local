import { asignar, ConflictoPaper, catalogo } from '@/lib/papers-proyectos';
import { conIdioma } from '@/i18n/respuestas';
import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { csrfValido, exigirSesion } from '@/lib/auth/session';

/* Catálogo de papers (migrado de MRI-US). La tabla vive en la base de la
   aplicación (postgres llano, válido en Supabase o Neon según DATABASE_URL);
   el PDF nunca: va solo a la carpeta local data/papers del host. */

function limpiar(valor: unknown, maximo = 500): string | null {
  const texto = String(valor ?? '').trim();
  return texto ? texto.slice(0, maximo) : null;
}

async function getRoute(request: Request) {
  try {
    await exigirSesion();
    const filtro = new URL(request.url).searchParams.get('proyecto') ?? 'activos';
    return NextResponse.json(await catalogo(filtro));
  } catch (error) {
    return NextResponse.json({ detail: error instanceof Error ? error.message : 'Error inesperado' }, { status: 500 });
  }
}

async function postRoute(request: Request) {
  if (!(await csrfValido(request))) {
    return NextResponse.json({ detail: 'Solicitud no autorizada' }, { status: 403 });
  }
  try {
    await exigirSesion();
    const d = (await request.json()) as Record<string, unknown>;
    const numero = Number(d.numero);
    const anio = Number(d.anio);
    const autores = Array.isArray(d.autores) ? (d.autores as string[]).map((a) => String(a).trim()).filter(Boolean) : [];
    const palabras = Array.isArray(d.palabras_clave)
      ? (d.palabras_clave as string[]).map((p) => String(p).trim()).filter(Boolean)
      : [];
    if (!Number.isInteger(numero) || numero < 1) {
      return NextResponse.json({ detail: 'El número debe ser un entero positivo' }, { status: 400 });
    }
    if (!Number.isInteger(anio)) {
      return NextResponse.json({ detail: 'El año debe ser un número' }, { status: 400 });
    }
    if (!limpiar(d.nombre) || !limpiar(d.titulo) || !autores.length || !limpiar(d.categoria) || !limpiar(d.estado)) {
      return NextResponse.json({ detail: 'Faltan campos requeridos (nombre, título, autores, categoría, estado)' }, { status: 400 });
    }
    const fila = await db.begin(async tx => {
      const [registro] = await tx`
        INSERT INTO papers (numero, nombre, anio, titulo, autores, resumen, palabras_clave,
          url_articulo, revista, volumen, paginas, doi, fecha_publicacion, categoria, estado)
        VALUES (${numero}, ${limpiar(d.nombre)}, ${anio}, ${limpiar(d.titulo, 2000)}, ${autores},
          ${limpiar(d.resumen, 20000)}, ${palabras}, ${limpiar(d.url_articulo)}, ${limpiar(d.revista)},
          ${limpiar(d.volumen)}, ${limpiar(d.paginas)}, ${limpiar(d.doi)}, ${limpiar(d.fecha_publicacion)},
          ${limpiar(d.categoria)}, ${limpiar(d.estado)})
        RETURNING *`;
      if (registro) await asignar(tx, registro.id, d.proyectos, []);
      return registro;
    });
    return NextResponse.json(fila);
  } catch (error) {
    if (error instanceof ConflictoPaper) return NextResponse.json({ detail: error.message }, { status: 409 });
    const mensaje = error instanceof Error ? error.message : '';
    if (mensaje.includes('papers_numero_key') || mensaje.includes('duplicate key')) {
      return NextResponse.json({ detail: 'Ese número ya existe en el catálogo' }, { status: 409 });
    }
    return NextResponse.json({ detail: mensaje || 'Error inesperado' }, { status: 500 });
  }
}

export const GET = conIdioma(getRoute);
export const POST = conIdioma(postRoute);
