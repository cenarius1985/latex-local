import { conIdioma } from '@/i18n/respuestas';
import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { csrfValido, exigirSesion } from '@/lib/auth/session';
import { engine, errorEngine } from '@/lib/engine';

interface ArchivadoMotor {
  carpeta: string;
  nombre: string;
  linked: boolean;
  archivo_principal: string;
  motor: string;
  pdf: number | null;
}

/* Listado de archivados con la fecha en que se archivó cada uno: la guarda la
   base al archivar (la carpeta conservada en .archived/ no la sabe). */
async function getRoute(_request: Request) {
  try {
    await exigirSesion();
    const archivados = await engine.listarArchivados();
    const registrados = await db`
      SELECT carpeta, archivado_en FROM proyectos WHERE archivado_en IS NOT NULL
    `;
    const tabla = new Map(registrados.map((r) => [r.carpeta, r.archivado_en]));
    return NextResponse.json({
      archivados: archivados.map((a: ArchivadoMotor) => ({
        ...a,
        archivado_en: (tabla.get(a.nombre) as string | null) ?? null,
      })),
    });
  } catch (error) {
    return errorEngine(error);
  }
}

/* Restaurar un proyecto archivado: el motor devuelve la carpeta al registro
   con su nombre original y aquí se reabre el registro de la base (o se crea
   si la fila no existía, por ejemplo en un proyecto creado solo en el motor).
   Sin fila, el Asistente IA, el Tablero y el Git dirían «Proyecto no
   encontrado» (regla dura aprendida el 2026-12-20). */
async function postRoute(request: Request) {
  if (!(await csrfValido(request))) {
    return NextResponse.json({ detail: 'Solicitud no autorizada' }, { status: 403 });
  }
  try {
    const sesion = await exigirSesion();
    const cuerpo = await request.json();
    const restaurado = await engine.desarchivar(String(cuerpo.carpeta ?? ''));
    const abiertos = await db`
      UPDATE proyectos SET archivado_en = NULL, actualizado_en = now()
      WHERE carpeta = ${restaurado.name} AND archivado_en IS NOT NULL
      RETURNING id
    `;
    if (!abiertos.length) {
      await db.begin(async (tx) => {
        await tx`select set_config('app.usuario_id', ${sesion.usuario_id}, true)`;
        await tx`
          INSERT INTO proyectos (nombre, carpeta, enlazada, archivo_principal, motor)
          VALUES (${restaurado.name}, ${restaurado.name}, ${Boolean(cuerpo.enlazada)}, ${String(cuerpo.archivo_principal ?? 'main.tex')}, ${String(cuerpo.motor ?? 'pdflatex')})
          ON CONFLICT (carpeta) DO UPDATE SET archivado_en = NULL, actualizado_en = now()
        `;
      });
    }
    return NextResponse.json({ ok: true, nombre: restaurado.name });
  } catch (error) {
    return errorEngine(error);
  }
}

export const GET = conIdioma(getRoute);
export const POST = conIdioma(postRoute);
