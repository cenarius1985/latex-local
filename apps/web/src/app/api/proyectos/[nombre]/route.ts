import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { csrfValido, exigirSesion } from '@/lib/auth/session';
import { engine, errorEngine } from '@/lib/engine';

/* Archivar un proyecto: el motor conserva la carpeta en .archived/ y la
   aplicación la quita de la lista. Los documentos nunca se borran. */
export async function DELETE(request: Request, contexto: { params: Promise<{ nombre: string }> }) {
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
