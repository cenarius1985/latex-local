import { conIdioma } from '@/i18n/respuestas';
import { NextResponse } from 'next/server';
import { cerrarSesion, csrfValido } from '@/lib/auth/session';

async function postRoute(request: Request) {
  if (!(await csrfValido(request))) {
    return NextResponse.json({ detail: 'Solicitud no autorizada' }, { status: 403 });
  }
  await cerrarSesion();
  return NextResponse.json({ ok: true });
}

export const POST = conIdioma(postRoute);
