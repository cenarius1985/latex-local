import { conIdioma } from '@/i18n/respuestas';
import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { csrfValido, exigirSesion } from '@/lib/auth/session';
import { nuevaClaveApi } from '@/lib/auth/api-key';
import { sha256hex } from '@/lib/crypto';
import { errorEngine } from '@/lib/engine';

async function getRoute(_request: Request) {
  try {
    const sesion = await exigirSesion();
    if (sesion.rol_instalacion !== 'dueno')
      return NextResponse.json({ detail: 'Solo el dueño administra claves.' }, { status: 403 });
    const claves = await db`
      SELECT k.id, k.nombre, k.prefijo, k.creado_en, k.ultimo_uso_en,
             k.revocado_en, p.carpeta AS proyecto
      FROM claves_api k JOIN proyectos p ON p.id = k.proyecto_id
      WHERE k.usuario_id = ${sesion.usuario_id}::uuid
      ORDER BY k.creado_en DESC
    `;
    return NextResponse.json({ claves });
  } catch (error) {
    return errorEngine(error);
  }
}

async function postRoute(request: Request) {
  if (!(await csrfValido(request)))
    return NextResponse.json({ detail: 'Solicitud no autorizada' }, { status: 403 });
  try {
    const sesion = await exigirSesion();
    if (sesion.rol_instalacion !== 'dueno')
      return NextResponse.json({ detail: 'Solo el dueño administra claves.' }, { status: 403 });
    const datos = await request.json();
    const proyecto = String(datos.proyecto ?? '');
    const nombre = String(datos.nombre ?? '')
      .trim()
      .slice(0, 80);
    if (!nombre || !proyecto)
      return NextResponse.json({ detail: 'Nombre y proyecto requeridos' }, { status: 400 });
    const accesibles = await db`
      SELECT p.id FROM proyectos p
      WHERE p.carpeta = ${proyecto} AND p.archivado_en IS NULL
      LIMIT 1
    `;
    if (!accesibles.length) return NextResponse.json({ detail: 'Proyecto no disponible' }, { status: 404 });
    const clave = nuevaClaveApi();
    await db`
      INSERT INTO claves_api (usuario_id, proyecto_id, nombre, hash, prefijo)
      VALUES (${sesion.usuario_id}::uuid, ${String(accesibles[0].id)}::uuid,
              ${nombre}, ${sha256hex(clave)}, ${clave.slice(0, 11)})
    `;
    return NextResponse.json({ clave }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return errorEngine(error);
  }
}

async function deleteRoute(request: Request) {
  if (!(await csrfValido(request)))
    return NextResponse.json({ detail: 'Solicitud no autorizada' }, { status: 403 });
  try {
    const sesion = await exigirSesion();
    if (sesion.rol_instalacion !== 'dueno')
      return NextResponse.json({ detail: 'Solo el dueño administra claves.' }, { status: 403 });
    const datos = await request.json();
    const id = String(datos.id ?? '');
    if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ detail: 'Clave inválida' }, { status: 400 });
    const filas = await db`
      UPDATE claves_api SET revocado_en = now()
      WHERE id = ${id}::uuid AND usuario_id = ${sesion.usuario_id}::uuid AND revocado_en IS NULL
      RETURNING id
    `;
    return NextResponse.json({ ok: filas.length > 0 });
  } catch (error) {
    return errorEngine(error);
  }
}

export const GET = conIdioma(getRoute);
export const POST = conIdioma(postRoute);
export const DELETE = conIdioma(deleteRoute);
