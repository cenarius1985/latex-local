import { conIdioma } from '@/i18n/respuestas';
import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { crearSesion, csrfValido, asegurarCsrf } from '@/lib/auth/session';
import { normalizarCorreo, verificarClave } from '@/lib/auth/passwords';
import { estaBloqueado, limpiarFallos, minutosRestantes, registrarFallo } from '@/lib/auth/lockout';

/* Login con bloqueo por intentos fallidos, por cuenta y por dirección. */
async function postRoute(request: Request) {
  if (!(await csrfValido(request))) {
    return NextResponse.json({ detail: 'Solicitud no autorizada' }, { status: 403 });
  }
  const cuerpo = await request.json().catch(() => ({}));
  const correo = normalizarCorreo(String(cuerpo.correo ?? ''));
  const clave = String(cuerpo.clave ?? '');
  const ip = (request.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'local';
  const cuenta = 'correo:' + correo;
  const origen = 'ip:' + ip;
  for (const claveBloqueo of [cuenta, origen]) {
    if (await estaBloqueado(claveBloqueo)) {
      const minutos = await minutosRestantes(claveBloqueo);
      return NextResponse.json(
        { detail: `Demasiados intentos fallidos. Espera ${minutos} minuto${minutos === 1 ? '' : 's'} y vuelve a intentar.` },
        { status: 429 }
      );
    }
  }
  const filas = await db`
    SELECT id, clave_hash, desactivado_en, debe_cambiar_clave FROM usuarios WHERE correo = ${correo} AND (provisional_hasta IS NULL OR provisional_hasta>now()) LIMIT 1
  `;
  const usuario = filas[0];
  const ok = usuario && !usuario.desactivado_en && (await verificarClave(String(usuario.clave_hash), clave));
  if (!ok) {
    await registrarFallo(cuenta);
    await registrarFallo(origen);
    return NextResponse.json({ detail: 'Correo o clave incorrectos.' }, { status: 401 });
  }
  await limpiarFallos(cuenta);
  await limpiarFallos(origen);
  if (!(await crearSesion(String(usuario.id), request.headers.get('user-agent') ?? '', String(usuario.clave_hash)))) {
    return NextResponse.json({detail:'La cuenta cambió. Vuelve a iniciar sesión.'},{status:401});
  }
  await asegurarCsrf();
  // Con la clave inicial sin cambiar, el cliente va directo al cambio de clave (RF-E1-47).
  return NextResponse.json({ ok: true, cambia_clave: Boolean(usuario.debe_cambiar_clave) });
}

export const POST = conIdioma(postRoute);
