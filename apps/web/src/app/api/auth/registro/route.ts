import { conIdioma } from '@/i18n/respuestas';
import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { crearSesion, csrfValido, asegurarCsrf } from '@/lib/auth/session';
import { esCorreoValido, generarRecuperacion, hashClave, normalizarCorreo, validarClave } from '@/lib/auth/passwords';
import { sha256hex } from '@/lib/crypto';

/* Registro. El primer usuario se convierte en dueño de la instalación; los
   siguientes exigen un código de invitación vigente. La clave de recuperación
   se muestra una sola vez: la base guarda solo su resumen. */
async function postRoute(request: Request) {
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

  if ((await db`SELECT 1 FROM usuarios LIMIT 1`).length &&
    !(await db`SELECT 1 FROM invitaciones WHERE codigo_hash=${sha256hex(invitacion)}
      AND usado_en IS NULL AND expira_en>now() AND (correo IS NULL OR correo=${correo})`).length) {
    return NextResponse.json({detail:'Revisa el código de invitación, su vigencia y el correo invitado.'},{status:403});
  }
  const codigo = sha256hex(invitacion);
  const recuperacion = generarRecuperacion();
  const claveHash = await hashClave(clave);
  const resultado = await db.begin(async tx => {
    // Serializar el primer registro y consumir el código solo al crear la cuenta.
    await tx`LOCK TABLE usuarios IN SHARE ROW EXCLUSIVE MODE`;
    const primero = !(await tx`SELECT 1 FROM usuarios LIMIT 1`).length;
    let proyecto: string | null = null;
    if (!primero) {
      const [fila] = await tx`SELECT proyecto_id FROM invitaciones i
        WHERE codigo_hash=${codigo} AND usado_en IS NULL AND expira_en>now()
          AND (correo IS NULL OR correo=${correo})
          AND (proyecto_id IS NULL OR EXISTS (SELECT 1 FROM proyectos WHERE id=i.proyecto_id AND archivado_en IS NULL))
        FOR UPDATE`;
      if (!fila) return {status:403,detail:'Revisa el código de invitación, su vigencia y el correo invitado.'};
      proyecto = fila.proyecto_id;
    }
    const [u] = await tx`INSERT INTO usuarios(correo,nombre,clave_hash,rol_instalacion,invitado)
      VALUES(${correo},${nombre},${claveHash},${primero ? 'dueno' : 'miembro'},${!!proyecto})
      ON CONFLICT DO NOTHING RETURNING id`;
    if (!u) return {status:409,detail:'Ya existe una cuenta con ese correo.'};
    if (proyecto) await tx`INSERT INTO proyecto_miembros(proyecto_id,usuario_id) VALUES(${proyecto},${u.id})`;
    if (!primero) await tx`UPDATE invitaciones SET usado_en=now(),usado_por=${u.id} WHERE codigo_hash=${codigo}`;
    await tx`INSERT INTO claves_recuperacion(usuario_id,hash) VALUES(${u.id},${sha256hex(recuperacion)})`;
    await tx`DELETE FROM invitaciones WHERE expira_en < now() - interval '7 days'`;
    return {id:String(u.id),primero};
  });
  if (!resultado.id) return NextResponse.json({detail:resultado.detail},{status:resultado.status});
  const primero = resultado.primero;
  await crearSesion(resultado.id, request.headers.get('user-agent') ?? '');
  await asegurarCsrf();
  return NextResponse.json({
    ok: true,
    dueno: primero,
    recuperacion,
    aviso: 'Guarda esta clave de recuperación ahora: se muestra una sola vez y sirve para volver a entrar si olvidas tu clave.',
  });
}

export const POST = conIdioma(postRoute);
