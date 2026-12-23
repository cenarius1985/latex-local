import { conIdioma } from '@/i18n/respuestas';
import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { csrfValido, exigirSesion } from '@/lib/auth/session';
import { errorDeSesion } from '@/lib/auth/cambiar-clave';
import { generarInvitacion } from '@/lib/auth/passwords';
import { sha256hex } from '@/lib/crypto';

/* Códigos de invitación: solo el dueño crea; un solo uso y 7 días de vigencia. */
async function getRoute(_request: Request) {
  try {
    const sesion = await exigirSesion();
    if (sesion.rol_instalacion !== 'dueno') {
      return NextResponse.json({ detail: 'Solo el dueño de la instalación administra invitaciones.' }, { status: 403 });
    }
    const filas = await db`
      SELECT expira_en, usado_en, usado_por FROM invitaciones
      WHERE creado_en > now() - make_interval(days => 30) ORDER BY creado_en DESC LIMIT 50
    `;
    // Nunca se devuelve el código: solo existe hasta mostrarse una vez.
    return NextResponse.json({ invitaciones: filas });
  } catch (error) {
    const sesion = errorDeSesion(error);
    if (sesion) return NextResponse.json({ detail: sesion.mensaje }, { status: sesion.estado });
    return NextResponse.json({ detail: 'Error inesperado' }, { status: 500 });
  }
}

async function postRoute(request: Request) {
  if (!(await csrfValido(request))) {
    return NextResponse.json({ detail: 'Solicitud no autorizada' }, { status: 403 });
  }
  const sesion = await exigirSesion();
  if (sesion.rol_instalacion !== 'dueno') {
    return NextResponse.json({ detail: 'Solo el dueño de la instalación administra invitaciones.' }, { status: 403 });
  }
  const codigo = generarInvitacion();
  await db`
    INSERT INTO invitaciones (codigo_hash, creado_por, expira_en)
    VALUES (${sha256hex(codigo)}, ${sesion.usuario_id}, now() + make_interval(days => 7))
  `;
  return NextResponse.json({ codigo, expira_en: '7 días', aviso: 'Cópialo ahora: se muestra una sola vez.' });
}

export const GET = conIdioma(getRoute);
export const POST = conIdioma(postRoute);
