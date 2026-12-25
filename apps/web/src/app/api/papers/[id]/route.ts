import { asignar, ConflictoPaper, retirar } from '@/lib/papers-proyectos';
import { conIdioma } from '@/i18n/respuestas';
import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { csrfValido, exigirSesion } from '@/lib/auth/session';
import { borrarPaperPdf } from '@/lib/papers-archivos';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const LIMITE: Record<string, number> = {
  nombre: 300,
  titulo: 2000,
  resumen: 20000,
  url_articulo: 500,
  revista: 300,
  volumen: 100,
  paginas: 100,
  doi: 200,
  fecha_publicacion: 40,
  categoria: 100,
  estado: 100,
};

/* Editar y eliminar un paper. Borrar quita también su PDF local. */
async function patchRoute(request: Request, contexto: { params: Promise<{ id: string }> }) {
  if (!(await csrfValido(request))) {
    return NextResponse.json({ detail: 'Solicitud no autorizada' }, { status: 403 });
  }
  try {
    await exigirSesion();
    const { id } = await contexto.params;
    if (!UUID.test(id)) return NextResponse.json({ detail: 'Identificador inválido' }, { status: 400 });
    const d = (await request.json()) as Record<string, unknown>;
    const cambios: Record<string, unknown> = {};
    for (const [clave, maximo] of Object.entries(LIMITE)) {
      if (clave in d) cambios[clave] = d[clave] == null ? null : String(d[clave]).trim().slice(0, maximo) || null;
    }
    if ('numero' in d) cambios.numero = Number(d.numero);
    if ('anio' in d) cambios.anio = Number(d.anio);
    if ('autores' in d) {
      cambios.autores = Array.isArray(d.autores)
        ? (d.autores as string[]).map((a) => String(a).trim()).filter(Boolean)
        : [];
    }
    if ('palabras_clave' in d) {
      cambios.palabras_clave = Array.isArray(d.palabras_clave)
        ? (d.palabras_clave as string[]).map((p) => String(p).trim()).filter(Boolean)
        : [];
    }
    const soloVinculos = !Object.keys(cambios).length;
    if (soloVinculos && !('proyectos' in d)) {
      return NextResponse.json({ detail: 'Nada que actualizar' }, { status: 400 });
    }
    if (cambios.numero !== undefined && (!Number.isInteger(cambios.numero) || (cambios.numero as number) < 1)) {
      return NextResponse.json({ detail: 'El número debe ser un entero positivo' }, { status: 400 });
    }
    // postgres.js: el helper de updates dinámicos arma el SET con sus parámetros.
    const fila = await db.begin(async tx => {
      const [registro] = soloVinculos
        ? await tx`SELECT * FROM papers WHERE id=${id} FOR UPDATE`
        : await tx`
        UPDATE papers SET ${db(cambios)}, actualizado_en = now()
        WHERE id = ${id}
        RETURNING *`;
      if (registro) await asignar(tx, registro.id, d.proyectos, d.proyectosAnteriores);
      return registro;
    });
    if (!fila) return NextResponse.json({ detail: 'Paper no encontrado' }, { status: 404 });
    return NextResponse.json(fila);
  } catch (error) {
    if (error instanceof ConflictoPaper) return NextResponse.json({ detail: error.message }, { status: 409 });
    const mensaje = error instanceof Error ? error.message : '';
    if (mensaje.includes('duplicate key')) {
      return NextResponse.json({ detail: 'Ese número ya existe en el catálogo' }, { status: 409 });
    }
    return NextResponse.json({ detail: mensaje || 'Error inesperado' }, { status: 500 });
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
    const borrado = await retirar(id, new URL(request.url).searchParams.get('limpiar'), borrarPaperPdf);
    if (!borrado) return NextResponse.json({ detail: 'Paper no encontrado' }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof ConflictoPaper) return NextResponse.json({ detail: error.message }, { status: 409 });
    return NextResponse.json({ detail: error instanceof Error ? error.message : 'Error inesperado' }, { status: 500 });
  }
}

export const PATCH = conIdioma(patchRoute);
export const DELETE = conIdioma(deleteRoute);
