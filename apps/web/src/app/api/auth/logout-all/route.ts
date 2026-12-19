import { NextResponse } from 'next/server';
import { cerrarTodasLasSesiones, csrfValido, sesionActual } from '@/lib/auth/session';

/* Cierra la sesión en todos los equipos: las sesiones viven en el servidor. */
export async function POST(request: Request) {
  if (!(await csrfValido(request))) {
    return NextResponse.json({ detail: 'Solicitud no autorizada' }, { status: 403 });
  }
  const sesion = await sesionActual();
  if (!sesion) return NextResponse.json({ detail: 'Sin sesión activa' }, { status: 401 });
  await cerrarTodasLasSesiones(sesion.usuario_id);
  return NextResponse.json({ ok: true });
}
