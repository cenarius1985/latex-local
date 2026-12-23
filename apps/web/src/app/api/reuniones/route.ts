import { conIdioma, idiomaPeticion } from '@/i18n/respuestas';
import { correoActivo } from '../../../../../../packages/correo/smtp';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { csrfValido, exigirSesion } from '@/lib/auth/session';
import { errorDeSesion } from '@/lib/auth/cambiar-clave';
import { engineFetch } from '@/lib/engine';
import { generateSlots, validateConfig } from '@/features/reuniones/slots';
import type { Aviso, Proyecto } from '@/features/reuniones/modelo';

const id = z.string().uuid();
const input = z.discriminatedUnion('accion', [
  z.object({ accion: z.literal('crear'), proyecto: id, titulo: z.string().trim().min(1).max(80),
    config: z.object({ dates: z.array(z.string().length(10)).max(60), timeStart: z.string().length(5),
      timeEnd: z.string().length(5), timezone: z.string().max(64), slotMinutes: z.number().int() }) }),
  z.object({ accion: z.literal('responder'), id, bloques: z.array(z.string().datetime()).max(5760) }),
  z.object({ accion: z.literal('confirmar'), id, horario: z.string().datetime() }),
  z.object({ accion: z.literal('cancelar'), id }),
  z.object({ accion: z.literal('visto'), id, estado: z.enum(['confirmada','cancelada']) }),
]);
const mal = (detail: string, status = 400) => NextResponse.json({ detail }, { status });
function fallo(e: unknown) {
  const err = errorDeSesion(e);
  return mal(err?.mensaje ?? 'No se pudo consultar la agenda.', err?.estado ?? 500);
}

async function pendientes(proyectos: Proyecto[], user: string) {
  const allowed = new Map(proyectos.filter(p => ['dueno','revisor'].includes(p.permiso)).map(p => [p.id,p.carpeta]));
  if (!allowed.size) return [];
  const res = await engineFetch('/internal/pending-reviews', { method: 'POST', signal: AbortSignal.timeout(5000),
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ projects: [...allowed.keys()].map(id => ({ id })), user }) });
  if (!res.ok) throw new Error('Motor no disponible');
  const items: { project: string; id: string; title: string; author: string }[] = await res.json();
  return items.filter(i => allowed.has(i.project)).map(i => ({
    id: i.id, carpeta: allowed.get(i.project)!, titulo: i.title, detalle: 'Por revisar · ' + i.author, revision: true,
  }));
}

async function getRoute(request: Request) {
  try {
    const { usuario_id: user, rol_instalacion } = await exigirSesion('lista');
    const limitado = rol_instalacion !== 'dueno';
    const proyectos = await db<Proyecto[]>`SELECT p.id,p.carpeta,
      CASE WHEN ${limitado} THEN m.permiso ELSE 'dueno' END permiso
      FROM proyectos p LEFT JOIN proyecto_miembros m ON m.proyecto_id=p.id AND m.usuario_id=${user}
      WHERE p.archivado_en IS NULL AND (NOT ${limitado} OR m.usuario_id IS NOT NULL) ORDER BY p.carpeta`;
    const ids = proyectos.map(p => p.id);
    const acceso = db`FROM reuniones r JOIN proyectos p ON p.id=r.proyecto_id JOIN usuarios u ON u.id=r.creador
      WHERE r.proyecto_id=ANY(${ids}::uuid[]) AND r.fin>now() AND p.archivado_en IS NULL
      AND (NOT ${limitado} OR EXISTS(SELECT 1 FROM proyecto_miembros WHERE proyecto_id=p.id AND usuario_id=${user}))`;
    const nombre = db`coalesce(nullif(u.nombre,''),split_part(u.correo,'@',1))`;
    if (new URL(request.url).searchParams.has('avisos')) {
      let incompleto = false;
      const [avisos, cambios] = await Promise.all([
        db<Aviso[]>`SELECT r.id,p.carpeta,r.titulo,
          (CASE r.estado WHEN 'abierta' THEN 'Indica tu disponibilidad' WHEN 'confirmada' THEN 'Reunión confirmada'
            ELSE 'Reunión cancelada' END || ' · ' || ${nombre}) detalle
          ${acceso} AND (r.estado<>'abierta' OR r.creador<>${user}) AND NOT EXISTS (
            SELECT 1 FROM reunion_respuestas a WHERE a.reunion_id=r.id AND a.usuario_id=${user}
            AND ((r.estado='abierta' AND a.bloques IS NOT NULL) OR a.visto=r.estado)) ORDER BY r.creado DESC`,
        pendientes(proyectos,user).catch(() => { incompleto = true; return []; }),
      ]);
      return NextResponse.json({ avisos: [...avisos, ...cambios], incompleto });
    }
    const reuniones = await db`SELECT r.id,r.titulo,r.config,r.estado,r.horario,p.carpeta,
      r.creador=${user} AS propia,${nombre} autor,
      coalesce((SELECT json_agg(json_build_object('mia',a.usuario_id=${user},'bloques',a.bloques,
        'nombre',coalesce(nullif(v.nombre,''),split_part(v.correo,'@',1))) ORDER BY v.nombre)
        FROM reunion_respuestas a JOIN usuarios v ON v.id=a.usuario_id WHERE a.reunion_id=r.id
        AND a.bloques IS NOT NULL AND v.desactivado_en IS NULL AND (v.rol_instalacion='dueno' OR
          EXISTS (SELECT 1 FROM proyecto_miembros m WHERE m.usuario_id=v.id AND m.proyecto_id=r.proyecto_id))), '[]') respuestas
      ${acceso} ORDER BY r.creado DESC`;
    return NextResponse.json({ proyectos, reuniones, url:process.env.LATEX_LAN_URL || '' });
  } catch (e) { return fallo(e); }
}

async function postRoute(request: Request) {
  try {
    if (!(await csrfValido(request))) return mal('Sesión inválida.',403);
    const { usuario_id: user, rol_instalacion } = await exigirSesion('lista');
    const limitado = rol_instalacion !== 'dueno';
    const parsed = input.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return mal('Revisa los datos de la reunión.');
    const d = parsed.data;
    return await db.begin(async tx => {
      const [p] = await tx`SELECT p.id,m.permiso FROM proyectos p
        LEFT JOIN proyecto_miembros m ON m.proyecto_id=p.id AND m.usuario_id=${user}
        WHERE p.id=${d.accion === 'crear' ? d.proyecto : tx`(SELECT proyecto_id FROM reuniones WHERE id=${d.id})`}
        AND p.archivado_en IS NULL AND (NOT ${limitado} OR m.usuario_id IS NOT NULL) FOR SHARE OF p`;
      if (!p) return mal('Acceso restringido.',403);
      if (d.accion === 'crear') {
        if (limitado && p.permiso === 'lector') return mal('Solo lectura.',403);
        const valid = validateConfig(d.config);
        if (!valid.ok) return mal(valid.error);
        const slots = generateSlots(d.config);
        const fin = new Date(Date.parse(slots[slots.length-1]) + d.config.slotMinutes*60000);
        if (fin.getTime() <= Date.now()) return mal('Selecciona fechas futuras.');
        const [row] = await tx`INSERT INTO reuniones(proyecto_id,creador,titulo,config,fin)
          VALUES(${p.id},${user},${d.titulo},${tx.json({ ...d.config, idioma: idiomaPeticion(request) })},${fin}) RETURNING id`;
        if (correoActivo()) {
          const cola = await tx`INSERT INTO reunion_correos(reunion_id, usuario_id)
            SELECT ${row.id},u.id FROM proyecto_miembros m JOIN usuarios u ON u.id=m.usuario_id
            WHERE m.proyecto_id=${p.id} AND u.id<>${user} AND u.desactivado_en IS NULL
            AND (u.provisional_hasta IS NULL OR u.provisional_hasta>now()) RETURNING usuario_id`;
          return NextResponse.json({ id: row.id, correos: cola.length });
        }
        return NextResponse.json(row);
      }
      const [r] = await tx`SELECT * FROM reuniones WHERE id=${d.id} AND proyecto_id=${p.id} AND fin>now() FOR UPDATE`;
      if (!r) return mal('La reunión ya terminó.',409);
      if (d.accion === 'visto') {
        if (r.estado !== d.estado) return mal('La reunión cambió.',409);
        await tx`INSERT INTO reunion_respuestas(reunion_id,usuario_id,visto) VALUES(${d.id},${user},${d.estado})
          ON CONFLICT(reunion_id,usuario_id) DO UPDATE SET visto=excluded.visto`;
      } else if (d.accion === 'cancelar') {
        if (limitado && r.creador !== user) return mal('Solo el organizador o dueño puede cancelar.',403);
        await tx`UPDATE reuniones SET estado='cancelada',horario=NULL,fin=now()+interval '7 days' WHERE id=${d.id}`;
      } else {
        if (r.estado !== 'abierta') return mal('La convocatoria está cerrada.',409);
        const valid = new Set(generateSlots(r.config));
        if (d.accion === 'confirmar') {
          if (limitado && r.creador !== user) return mal('Solo el organizador o dueño puede confirmar.',403);
          if (!valid.has(d.horario) || Date.parse(d.horario)<=Date.now()) return mal('Elige un horario futuro de la grilla.');
          const fin = new Date(Date.parse(d.horario)+r.config.slotMinutes*60000);
          await tx`UPDATE reuniones SET estado='confirmada',horario=${d.horario},fin=${fin} WHERE id=${d.id}`;
        } else {
          if (d.bloques.some(b => !valid.has(b))) return mal('Horario fuera de la grilla.');
          await tx`INSERT INTO reunion_respuestas(reunion_id,usuario_id,bloques)
            VALUES(${d.id},${user},${tx.json([...new Set(d.bloques)])})
            ON CONFLICT(reunion_id,usuario_id) DO UPDATE SET bloques=excluded.bloques`;
        }
      }
      if (d.accion === 'cancelar' || d.accion === 'confirmar') {
        const estado = d.accion === 'cancelar' ? 'cancelada' : 'confirmada';
        await tx`INSERT INTO reunion_respuestas(reunion_id,usuario_id,visto) VALUES(${d.id},${user},${estado})
          ON CONFLICT(reunion_id,usuario_id) DO UPDATE SET visto=excluded.visto`;
      }
      return NextResponse.json({ id: d.id });
    });
  } catch (e) { return fallo(e); }
}

export const GET = conIdioma(getRoute);
export const POST = conIdioma(postRoute);
