import { conIdioma } from '@/i18n/respuestas';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { csrfValido, exigirSesion } from '@/lib/auth/session';
import { errorDeSesion } from '@/lib/auth/cambiar-clave';

const nombre = z
  .string()
  .trim()
  .min(1)
  .max(60)
  .regex(/^[^\x00-\x1f]+$/);
const id = z.string().uuid();
const proyectos = z.array(z.string().min(1).max(512)).max(500);
const operacion = z.discriminatedUnion('accion', [
  z.object({ accion: z.literal('crear'), nombre, proyectos: proyectos.default([]) }),
  z.object({ accion: z.literal('renombrar'), id, nombre }),
  z.object({ accion: z.literal('eliminar'), id }),
  z.object({ accion: z.enum(['agregar', 'quitar']), id, proyectos: proyectos.min(1) }),
]);

const mal = (detail: string, status: number) => NextResponse.json({ detail }, { status });
function fallo(e: unknown) {
  const err = errorDeSesion(e);
  if (err) return mal(err.mensaje, err.estado);
  if ((e as { code?: string })?.code === '23505') return mal('Ya tienes una categoría con ese nombre.', 409);
  return mal('No se pudieron actualizar las categorías.', 500);
}

async function getRoute(_request: Request) {
  try {
    const s = await exigirSesion('lista');
    const categorias = await db`SELECT c.id, c.nombre,
      coalesce(array_agg(p.carpeta ORDER BY p.carpeta) FILTER (WHERE p.id IS NOT NULL),'{}') AS proyectos
      FROM categorias_proyectos c LEFT JOIN proyectos_en_categoria pc ON pc.categoria_id=c.id
      LEFT JOIN proyectos p ON p.id=pc.proyecto_id AND p.archivado_en IS NULL AND
        (NOT ${s.limitado} OR EXISTS (SELECT 1 FROM proyecto_miembros m WHERE m.proyecto_id=p.id AND m.usuario_id=${s.usuario_id}))
      WHERE c.usuario_id=${s.usuario_id} GROUP BY c.id ORDER BY lower(c.nombre)`;
    return NextResponse.json({ categorias }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (e) {
    return fallo(e);
  }
}

async function postRoute(request: Request) {
  try {
    if (!(await csrfValido(request))) return mal('Solicitud no autorizada.', 403);
    const s = await exigirSesion('lista');
    const entrada = operacion.safeParse(await request.json().catch(() => null));
    if (!entrada.success) return mal('Revisa el nombre y la selección de proyectos (máximo 500).', 400);
    const d = entrada.data;
    return await db.begin(async (tx) => {
      const carpetas = 'proyectos' in d ? [...new Set(d.proyectos)] : [];
      const filas = carpetas.length
        ? await tx`SELECT p.id FROM proyectos p
        WHERE p.archivado_en IS NULL AND p.carpeta = ANY(${carpetas}::text[])
        AND (NOT ${s.limitado} OR EXISTS (SELECT 1 FROM proyecto_miembros m
          WHERE m.proyecto_id=p.id AND m.usuario_id=${s.usuario_id})) FOR SHARE`
        : [];
      if (filas.length !== carpetas.length)
        return mal('Algún proyecto ya no está disponible. Actualiza la lista.', 403);
      const [cat] =
        d.accion === 'crear'
          ? await tx`INSERT INTO categorias_proyectos(usuario_id,nombre) VALUES(${s.usuario_id},${d.nombre}) RETURNING id`
          : await tx`SELECT id FROM categorias_proyectos WHERE id=${d.id} AND usuario_id=${s.usuario_id} FOR UPDATE`;
      if (!cat) return mal('Categoría no disponible.', 404);
      const ids = filas.map((p) => p.id);
      if (d.accion === 'eliminar') {
        await tx`DELETE FROM categorias_proyectos WHERE id=${cat.id}`;
      } else if (d.accion === 'renombrar') {
        await tx`UPDATE categorias_proyectos SET nombre=${d.nombre} WHERE id=${cat.id}`;
      } else if (d.accion === 'quitar') {
        await tx`DELETE FROM proyectos_en_categoria WHERE categoria_id=${cat.id} AND proyecto_id=ANY(${ids}::uuid[])`;
      } else if (ids.length) {
        await tx`INSERT INTO proyectos_en_categoria(categoria_id,proyecto_id)
          SELECT ${cat.id}, unnest(${ids}::uuid[]) ON CONFLICT DO NOTHING`;
      }
      return NextResponse.json({ id: cat.id });
    });
  } catch (e) {
    return fallo(e);
  }
}

export const GET = conIdioma(getRoute);
export const POST = conIdioma(postRoute);
