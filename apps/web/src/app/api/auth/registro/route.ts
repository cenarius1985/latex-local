import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { crearSesion, csrfValido, asegurarCsrf } from '@/lib/auth/session';
import { esCorreoValido, generarRecuperacion, hashClave, normalizarCorreo, validarClave } from '@/lib/auth/passwords';
import { sha256hex } from '@/lib/crypto';

/* Registro. El primer usuario se convierte en dueño de la instalación; los
   siguientes exigen un código de invitación vigente. La clave de recuperación
   se muestra una sola vez: la base guarda solo su resumen. */
export async function POST(request: Request) {
  if (!(await csrfValido(request))) {
    return NextResponse.json({ detail: 'Solicitud no autorizada' }, { status: 403 });
  }
  const cuerpo = await request.json().catch(() => ({}));
  const correo = normalizarCorreo(String(cuerpo.correo ?? ''));
  const clave = String(cuerpo.clave ?? '');
  const nombre = String(cuerpo.nombre ?? '').trim().slice(0, 80);
  const invitacion = String(cuerpo.invitacion ?? '').trim();
  if (!esCorreoValido(correo)) return NextResponse.json({ detail: 'Escribe un correo válido.' }, { status: 400 });
  const errorClave = validarClave(clave);
  if (errorClave) return NextResponse.json({ detail: errorClave }, { status: 400 });

  const existentes = await db`SELECT count(*)::int AS total FROM usuarios`;
  const primero = existentes[0].total === 0;
  if (!primero) {
    if (!invitacion) {
      return NextResponse.json({ detail: 'Esta instalación ya tiene un dueño. Necesitas un código de invitación para registrarte.' }, { status: 403 });
    }
    const codigo = await db`
      UPDATE invitaciones SET usado_en = now()
      WHERE codigo_hash = ${sha256hex(invitacion)} AND usado_en IS NULL AND expira_en > now()
      RETURNING codigo_hash
    `;
    if (codigo.length === 0) {
      return NextResponse.json({ detail: 'El código de invitación no existe, ya se usó o expiró.' }, { status: 403 });
    }
  }

  const repetido = await db`SELECT id FROM usuarios WHERE correo = ${correo} LIMIT 1`;
  if (repetido.length > 0) return NextResponse.json({ detail: 'Ya existe una cuenta con ese correo.' }, { status: 409 });

  const claveHash = await hashClave(clave);
  const [usuario] = await db`
    INSERT INTO usuarios (correo, nombre, clave_hash, rol_instalacion)
    VALUES (${correo}, ${nombre}, ${claveHash}, ${primero ? 'dueno' : 'miembro'})
    RETURNING id
  `;
  const recuperacion = generarRecuperacion();
  await db`
    INSERT INTO claves_recuperacion (usuario_id, hash) VALUES (${String(usuario.id)}, ${sha256hex(recuperacion)})
  `;
  await db`DELETE FROM invitaciones WHERE usado_en IS NOT NULL AND usado_en < now() - make_interval(days => 7)`;
  await crearSesion(String(usuario.id), request.headers.get('user-agent') ?? '');
  await asegurarCsrf();
  return NextResponse.json({
    ok: true,
    dueno: primero,
    recuperacion,
    aviso: 'Guarda esta clave de recuperación ahora: se muestra una sola vez y sirve para volver a entrar si olvidas tu clave.',
  });
}
