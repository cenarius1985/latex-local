import { conIdioma } from '@/i18n/respuestas';
import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { csrfValido, exigirSesion } from '@/lib/auth/session';
import { validarPerfil, validarNombrePerfil } from '@/lib/perfiles';

/* Perfiles de convención guardados (PRD 00-24, RF-E8-09): la tabla
   rol -> carpeta con nombre, para reutilizarla en cualquier migración. */

async function getRoute(_request: Request) {
  try {
    await exigirSesion();
    const filas = await db<{ id: string; nombre: string; perfil: unknown }[]>`
      SELECT id, nombre, perfil FROM perfiles_convencion ORDER BY nombre
    `;
    return NextResponse.json({
      perfiles: filas.map((f) => ({
        id: String(f.id),
        nombre: f.nombre,
        // postgres.js puede entregar el jsonb como texto según la consulta:
        // se normaliza para que el navegador reciba siempre el objeto.
        perfil: typeof f.perfil === 'string' ? JSON.parse(f.perfil) : f.perfil,
      })),
    });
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
    const cuerpo = await request.json();
    const nombre = validarNombrePerfil(cuerpo.nombre);
    const perfil = validarPerfil(cuerpo.perfil);
    if (!nombre) return NextResponse.json({ detail: 'Escribe un nombre para el perfil.' }, { status: 400 });
    if (!perfil) return NextResponse.json({ detail: 'La tabla de convención tiene valores inválidos.' }, { status: 400 });
    const filas = await db<{ id: string }[]>`
      INSERT INTO perfiles_convencion (nombre, perfil)
      VALUES (${nombre}, ${JSON.stringify(perfil)}::jsonb)
      ON CONFLICT (nombre) DO UPDATE SET perfil = EXCLUDED.perfil
      RETURNING id
    `;
    return NextResponse.json({ ok: true, id: String(filas[0].id), nombre, perfil });
  } catch (error) {
    return NextResponse.json({ detail: error instanceof Error ? error.message : 'Error inesperado' }, { status: 500 });
  }
}

async function deleteRoute(request: Request) {
  if (!(await csrfValido(request))) {
    return NextResponse.json({ detail: 'Solicitud no autorizada' }, { status: 403 });
  }
  try {
    await exigirSesion();
    const id = new URL(request.url).searchParams.get('id') ?? '';
    if (!id) return NextResponse.json({ detail: 'Falta el perfil a eliminar.' }, { status: 400 });
    await db`DELETE FROM perfiles_convencion WHERE id = ${id}::uuid`;
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ detail: error instanceof Error ? error.message : 'Error inesperado' }, { status: 500 });
  }
}

export const GET = conIdioma(getRoute);
export const POST = conIdioma(postRoute);
export const DELETE = conIdioma(deleteRoute);
