import { conIdioma } from '@/i18n/respuestas';
import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { asegurarCsrf, crearSesion, csrfValido, cerrarTodasLasSesiones } from '@/lib/auth/session';
import { hashClave, normalizarCorreo, validarClave } from '@/lib/auth/passwords';
import { sha256hex } from '@/lib/crypto';

/* Recuperación con la clave de un solo uso mostrada al registrarse: fija una
   clave nueva y cierra todas las sesiones anteriores de esa cuenta. La clave
   nueva la elige el usuario, así que retira la marca de clave inicial. */
async function postRoute(request: Request) {
  if (!(await csrfValido(request))) {
    return NextResponse.json({ detail: 'Solicitud no autorizada' }, { status: 403 });
  }
  const cuerpo = await request.json().catch(() => ({}));
  const correo = normalizarCorreo(String(cuerpo.correo ?? ''));
  const recuperacion = String(cuerpo.recuperacion ?? '').trim();
  const nueva = String(cuerpo.clave ?? '');
  const errorClave = validarClave(nueva);
  if (errorClave) return NextResponse.json({ detail: errorClave }, { status: 400 });
  const filas = await db`
    SELECT u.id FROM usuarios u
    JOIN claves_recuperacion c ON c.usuario_id = u.id
    WHERE u.correo = ${correo} AND u.desactivado_en IS NULL
      AND c.hash = ${sha256hex(recuperacion)} AND c.usada_en IS NULL
    LIMIT 1
  `;
  if (filas.length === 0) {
    return NextResponse.json({ detail: 'La clave de recuperación no coincide con ese correo o ya se usó.' }, { status: 403 });
  }
  const usuarioId = String(filas[0].id);
  await db.begin(async (tx) => {
    await tx`UPDATE claves_recuperacion SET usada_en = now() WHERE usuario_id = ${usuarioId} AND hash = ${sha256hex(recuperacion)}`;
    await tx`
      UPDATE usuarios
      SET clave_hash = ${await hashClave(nueva)}, debe_cambiar_clave = false, provisional_hasta = NULL, actualizado_en = now()
      WHERE id = ${usuarioId}
    `;
  });
  await cerrarTodasLasSesiones(usuarioId);
  await crearSesion(usuarioId, request.headers.get('user-agent') ?? '');
  await asegurarCsrf();
  return NextResponse.json({ ok: true });
}

export const POST = conIdioma(postRoute);
