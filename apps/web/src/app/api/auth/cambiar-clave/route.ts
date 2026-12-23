import { conIdioma } from '@/i18n/respuestas';
import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { COOKIE_SESION, csrfValido, sesionActual } from '@/lib/auth/session';
import { hashClave, verificarClave } from '@/lib/auth/passwords';
import { estaBloqueado, limpiarFallos, minutosRestantes, registrarFallo } from '@/lib/auth/lockout';
import { validarCambioDeClave } from '@/lib/auth/cambiar-clave';

/* Cambio de clave con la sesión abierta. Es la única operación que admite una
   cuenta con la clave inicial sin cambiar (RF-E1-47), por eso mira la sesión
   sin exigir que esté al día. Pide la clave actual con el mismo bloqueo por
   intentos del login, cierra las demás sesiones de la cuenta y retira la marca
   de clave inicial. */
async function postRoute(request: Request) {
  if (!(await csrfValido(request))) {
    return NextResponse.json({ detail: 'Solicitud no autorizada' }, { status: 403 });
  }
  const cuerpo = await request.json().catch(() => ({}));
  const actual = String(cuerpo.actual ?? '');
  const nueva = String(cuerpo.nueva ?? '');
  const problema = validarCambioDeClave(actual, nueva, String(cuerpo.confirmacion ?? ''));
  if (problema) return NextResponse.json({ detail: problema }, { status: 400 });

  const sesion = await sesionActual();
  if (!sesion) return NextResponse.json({ detail: 'Sin sesión activa' }, { status: 401 });
  const cuenta = 'clave:' + sesion.usuario_id;
  if (await estaBloqueado(cuenta)) {
    const minutos = await minutosRestantes(cuenta);
    return NextResponse.json(
      { detail: `Demasiados intentos fallidos. Espera ${minutos} minuto${minutos === 1 ? '' : 's'} y vuelve a intentar.` },
      { status: 429 }
    );
  }
  const usuarios = await db`SELECT clave_hash FROM usuarios WHERE id = ${sesion.usuario_id} LIMIT 1`;
  const usuario = usuarios[0];
  if (!usuario || !(await verificarClave(String(usuario.clave_hash), actual))) {
    await registrarFallo(cuenta);
    return NextResponse.json({ detail: 'La clave actual no es correcta.' }, { status: 401 });
  }
  await limpiarFallos(cuenta);
  const claveHash = await hashClave(nueva);
  const salir = sesion.invitado && sesion.debe_cambiar_clave;
  const cambio = await db.begin(async (tx) => {
    const filas = await tx`
      UPDATE usuarios SET clave_hash = ${claveHash}, debe_cambiar_clave = false,
        provisional_hasta = NULL, actualizado_en = now()
      WHERE id = ${sesion.usuario_id} AND clave_hash = ${usuario.clave_hash}
        AND (provisional_hasta IS NULL OR provisional_hasta > now())
        AND EXISTS (SELECT 1 FROM sesiones WHERE id = ${sesion.sesion_id})
      RETURNING id
    `;
    if (!filas.length) return false;
    await tx`DELETE FROM sesiones WHERE usuario_id = ${sesion.usuario_id} AND (${salir} OR id <> ${sesion.sesion_id})`;
    return true;
  });
  if (!cambio) return NextResponse.json({ detail: 'La sesión o la clave provisional ya no es válida.' }, { status: 409 });
  const respuesta = NextResponse.json({ ok: true, salir });
  if (salir) respuesta.cookies.delete(COOKIE_SESION);
  return respuesta;
}

export const POST = conIdioma(postRoute);
