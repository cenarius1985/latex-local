import { conIdioma } from '@/i18n/respuestas';
import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { csrfValido, exigirSesion } from '@/lib/auth/session';
import { engine, errorEngine } from '@/lib/engine';

/* Archivar un proyecto: el motor conserva la carpeta en .archived/ y la
   aplicación la quita de la lista. Los documentos nunca se borran. */
async function deleteRoute(request: Request, contexto: { params: Promise<{ nombre: string }> }) {
  if (!(await csrfValido(request))) {
    return NextResponse.json({ detail: 'Solicitud no autorizada' }, { status: 403 });
  }
  try {
    await exigirSesion();
    const { nombre } = await contexto.params;
    await engine.archivarProyecto(decodeURIComponent(nombre));
    await db`
      UPDATE proyectos SET archivado_en = now(), actualizado_en = now()
      WHERE carpeta = ${decodeURIComponent(nombre)} AND archivado_en IS NULL
    `;
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorEngine(error);
  }
}

/* Renombrar un proyecto: el motor mueve la carpeta dentro del registro (el
   historial viaja con ella; en una carpeta vinculada solo cambia la tarjeta)
   y aquí se actualiza el registro de la base. Las demás tablas (tablero, IA,
   git) apuntan al proyecto por id, así que su historia sigue intacta. */
async function patchRoute(request: Request, contexto: { params: Promise<{ nombre: string }> }) {
  if (!(await csrfValido(request))) {
    return NextResponse.json({ detail: 'Solicitud no autorizada' }, { status: 403 });
  }
  try {
    await exigirSesion();
    const { nombre } = await contexto.params;
    const cuerpo = await request.json();
    const nuevo = String(cuerpo.nuevo ?? '');
    const viejo = decodeURIComponent(nombre);
    // Un proyecto archivado conserva su fila (con su carpeta): si se pide su
    // nombre, la actualización chocaría con el UNIQUE de carpeta. Se avisa
    // antes de mover nada, con la salida clara para el usuario.
    if (nuevo && nuevo !== viejo) {
      const ocupado = await db`
        SELECT 1 FROM proyectos WHERE carpeta = ${nuevo} LIMIT 1
      `;
      if (ocupado.length) {
        return NextResponse.json(
          { detail: 'Ese nombre lo usa un proyecto archivado: restáuralo primero desde Archivados o elige otro.' },
          { status: 409 }
        );
      }
    }
    const renombrado = await engine.renombrarProyecto(viejo, nuevo);
    await db`
      UPDATE proyectos SET nombre = ${renombrado.name}, carpeta = ${renombrado.name}, actualizado_en = now()
      WHERE carpeta = ${viejo} AND archivado_en IS NULL
    `;
    return NextResponse.json({ ok: true, nombre: renombrado.name });
  } catch (error) {
    return errorEngine(error);
  }
}

export const DELETE = conIdioma(deleteRoute);
export const PATCH = conIdioma(patchRoute);
