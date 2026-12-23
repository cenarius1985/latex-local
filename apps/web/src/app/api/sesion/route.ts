import { conIdioma } from '@/i18n/respuestas';
import { NextResponse } from 'next/server';
import { asegurarCsrf, sesionActual } from '@/lib/auth/session';

/* La sesión vista desde el cliente: identificación y token CSRF vigente. */
async function getRoute(_request: Request) {
  const sesion = await sesionActual();
  const csrf = await asegurarCsrf();
  if (!sesion) return NextResponse.json({ sesion: null, csrf });
  return NextResponse.json({
    sesion: {
      correo: sesion.correo,
      nombre: sesion.nombre,
      rol: sesion.rol_instalacion,
      debe_cambiar_clave: sesion.debe_cambiar_clave,
    },
    csrf,
  });
}

export const GET = conIdioma(getRoute);
