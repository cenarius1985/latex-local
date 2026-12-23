import { conIdioma, idiomaPeticion } from '@/i18n/respuestas';
import { correoActivo } from '../../../../../../packages/correo/smtp';
import { invitar } from '@/lib/invitar';
import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { csrfValido, exigirSesion } from '@/lib/auth/session';
import { generarInvitacion, normalizarCorreo, esCorreoValido } from '@/lib/auth/passwords';
import { sha256hex } from '@/lib/crypto';

async function postRoute(request: Request) {
  if (!(await csrfValido(request))) {
    return NextResponse.json({ detail: 'Solicitud no autorizada' }, { status: 403 });
  }
  const sesion = await exigirSesion('lista').catch(() => null);
  if (!sesion) return NextResponse.json({ detail: 'Sesión requerida.' }, { status: 401 });
  if (sesion.rol_instalacion !== 'dueno') {
    return NextResponse.json(
      { detail: 'Solo el dueño de la instalación administra invitaciones.' },
      { status: 403 },
    );
  }
  const datos = await request.json().catch(() => null);
  const proyecto = String(datos?.proyecto ?? '');
  const correo = normalizarCorreo(String(datos?.correo ?? ''));
  if (!proyecto || !esCorreoValido(correo) || correo.length > 254) {
    return NextResponse.json({ detail: 'Se requiere un proyecto y un correo válido.' }, { status: 400 });
  }
  if (datos.modo !== undefined && !['codigo', 'provisional', 'correo'].includes(datos.modo)) {
    return NextResponse.json({ detail: 'Selecciona un tipo de invitación.' }, { status: 400 });
  }
  if (datos.modo === 'correo' || datos.modo === 'provisional') {
    const enviar = datos.modo === 'correo';
    if (enviar && !correoActivo())
      return NextResponse.json({ detail: 'Configura HTTPS y SMTP antes de enviar.' }, { status: 400 });
    try {
      const estado = await invitar(
        { idioma: idiomaPeticion(request), correo, proyecto, autor: sesion.nombre.trim() || sesion.correo },
        enviar,
      );
      if (estado === 'ausente' || estado === 'bloqueado')
        return NextResponse.json({ detail: 'Proyecto o cuenta no disponible.' }, { status: 409 });
      const clave = typeof estado === 'object' ? estado.clave : undefined;
      return NextResponse.json(
        { clave, enviado: enviar && estado !== 'asignado', url: process.env.LATEX_LAN_URL || '' },
        { headers: { 'Cache-Control': 'no-store' } },
      );
    } catch {
      return NextResponse.json(
        { detail: 'No se pudo completar la invitación. Verifica el servicio configurado.' },
        { status: 502 },
      );
    }
  }
  return db.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(hashtextextended(${correo}, 0))`;
    const [p] =
      await tx`SELECT id FROM proyectos WHERE carpeta=${proyecto} AND archivado_en IS NULL FOR UPDATE`;
    if (!p)
      return NextResponse.json({ detail: 'El proyecto no está registrado o se archivó.' }, { status: 404 });
    const [u] =
      await tx`SELECT id,desactivado_en,provisional_hasta<=now() AS vencida FROM usuarios WHERE correo=${correo}`;
    if (u?.vencida)
      return NextResponse.json(
        { detail: 'La clave venció. Elige clave provisional para renovarla.' },
        { status: 409 },
      );
    if (u?.desactivado_en)
      return NextResponse.json({ detail: 'La cuenta está desactivada.' }, { status: 409 });
    await tx`UPDATE invitaciones SET expira_en=now() WHERE correo=${correo} AND proyecto_id=${p.id} AND usado_en IS NULL`;
    if (u) {
      await tx`INSERT INTO proyecto_miembros(proyecto_id,usuario_id) VALUES(${p.id},${u.id}) ON CONFLICT DO NOTHING`;
      return NextResponse.json({ asignado: true });
    }
    const codigo = generarInvitacion();
    await tx`INSERT INTO invitaciones(codigo_hash,creado_por,expira_en,proyecto_id,correo)
      VALUES(${sha256hex(codigo)},${sesion.usuario_id},now()+interval '7 days',${p.id},${correo})`;
    return NextResponse.json(
      { codigo, url: process.env.LATEX_LAN_URL || '' },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  });
}

export const POST = conIdioma(postRoute);
