import { NextResponse } from 'next/server';
import { cerrarSesion, csrfValido } from '@/lib/auth/session';

export async function POST(request: Request) {
  if (!(await csrfValido(request))) {
    return NextResponse.json({ detail: 'Solicitud no autorizada' }, { status: 403 });
  }
  await cerrarSesion();
  return NextResponse.json({ ok: true });
}
