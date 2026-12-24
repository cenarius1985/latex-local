import { permitidos } from '@/features/mcp/permisos';
import { conIdioma } from '@/i18n/respuestas';
import { db } from '@/lib/db';
import { csrfValido, exigirSesion } from '@/lib/auth/session';
import { accesoRevision } from '@/lib/auth/revision';
import { nuevaClaveApi, registrarMcp } from '@/lib/auth/api-key';
import { sha256hex } from '@/lib/crypto';
import { errorEngine } from '@/lib/engine';

type Contexto = { params: Promise<{ nombre: string }> };
const json = (data: object, status = 200) => Response.json(data, {status, headers: {'Cache-Control':'no-store'}});
const denegar = () => json({detail:'Acceso denegado'},403);

async function gestionar(request: Request, ctx: Contexto, metodo: string) {
  try {
    if (metodo !== 'GET' && !await csrfValido(request)) return denegar();
    const { nombre: carpeta } = await ctx.params;
    const s = await exigirSesion({ proyecto: carpeta });
    const { project, role, user } = await accesoRevision(s, carpeta);
    const admin = role === 'dueno' && s.rol_instalacion === 'dueno' && !s.limitado;
    if (!admin && !['miembro','revisor'].includes(role)) return denegar();
    if (metodo === 'GET') {
      const claves = await db`SELECT k.id, k.nombre, k.prefijo, k.usuario_id=${user} AS propia, k.lectura, k.escritura, k.compilar,
        k.permisos, k.vence_en, k.ultimo_uso_en, k.revocado_en, k.borrador, k.limite, u.correo,
        k.borrador AND k.aprobada_por IS NULL AS pendiente, k.vence_en<=now() AS vencida
        FROM claves_api k JOIN usuarios u ON u.id=k.usuario_id
        WHERE k.proyecto_id=${project} AND (k.usuario_id=${user} OR (${admin} AND k.borrador))
        ORDER BY k.creado_en DESC`;
      const eventos = await db`SELECT e.fecha,e.accion,e.archivo,e.estado,k.nombre,k.prefijo,u.correo
        FROM auditoria_mcp e JOIN claves_api k ON k.id=e.clave_id LEFT JOIN usuarios u ON u.id=e.actor_id
        WHERE k.proyecto_id=${project} AND (k.usuario_id=${user} OR (${admin} AND k.borrador))
        ORDER BY e.id DESC LIMIT 50`;
      return json({admin,claves,eventos});
    }
    const datos = await request.json().catch(() => null);
    if (!datos || typeof datos !== 'object' || 'proyecto' in datos || 'usuario_id' in datos) return denegar();
    if (metodo === 'POST') {
      const nombre = typeof datos.nombre === 'string' ? datos.nombre.trim() : '';
      const { lectura, escritura, compilar, dias, limite } = datos;
      const permisos = datos.permisos ?? [];
      if (!permitidos(permisos,admin,lectura,escritura)) return denegar();
      if (!nombre || nombre.length>80 || ![lectura, escritura, compilar].every(x=>typeof x==='boolean')
        || (!lectura && (escritura || !compilar)) || !Number.isInteger(dias) || dias<1 || dias>365
        || !Number.isInteger(limite) || limite<1 || limite>120) {
        return json({detail:'Revisa los permisos, la duración y el límite.'},400);
      }
      const clave = nuevaClaveApi();
      const [fila] = await db`INSERT INTO claves_api
        (usuario_id,proyecto_id,nombre,hash,prefijo,lectura,escritura,compilar,vence_en,limite,borrador,permisos)
        VALUES (${user},${project},${nombre},${sha256hex(clave)},${clave.slice(0,11)},${lectura},
        ${escritura},${compilar},now()+${dias}::int*interval '1 day',${limite},${!admin},${permisos}::text[]) RETURNING id`;
      await registrarMcp(fila.id,user,admin?'create':'request',null,201);
      return json({clave, id:fila.id, pendiente:!admin},201);
    }
    const id = datos.id;
    if (typeof id!=='string' || !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)) return denegar();
    const aprobar = metodo === 'PATCH';
    if (aprobar && !admin) return denegar();
    const [fila] = aprobar
      ? await db`UPDATE claves_api k SET aprobada_por=${user} FROM proyecto_miembros m
          WHERE k.id=${id} AND k.proyecto_id=${project} AND k.usuario_id<>${user}
            AND k.borrador AND k.aprobada_por IS NULL AND k.revocado_en IS NULL AND k.vence_en>now()
            AND m.proyecto_id=k.proyecto_id AND m.usuario_id=k.usuario_id AND m.permiso IN ('miembro','revisor')
          RETURNING k.id`
      : await db`UPDATE claves_api SET revocado_en=now() WHERE id=${id} AND proyecto_id=${project}
          AND revocado_en IS NULL AND (usuario_id=${user} OR (${admin} AND borrador)) RETURNING id`;
    if (!fila) return json({detail:'Clave no disponible'},404);
    await registrarMcp(id,user,aprobar?'approve':'revoke',null,200);
    return json({ok:true});
  } catch (e) { return errorEngine(e); }
}

export const GET = conIdioma((request: Request, ctx: Contexto) => gestionar(request, ctx, 'GET'));
export const POST = conIdioma((request: Request, ctx: Contexto) => gestionar(request, ctx, 'POST'));
export const PATCH = conIdioma((request: Request, ctx: Contexto) => gestionar(request, ctx, 'PATCH'));
export const DELETE = conIdioma((request: Request, ctx: Contexto) => gestionar(request, ctx, 'DELETE'));
