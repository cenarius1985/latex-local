import { db } from '@/lib/db';
import { sha256hex, tokenAleatorio } from '@/lib/crypto';


export function nuevaClaveApi(): string {
  return `lx_${tokenAleatorio(32)}`;
}

export type AccesoApi = {
  permisos: string[]; nombre:string; correo:string; id: string; proyecto: string; proyectoId: string; usuarioId: string; cuenta?: string;
  lectura: boolean; escritura: boolean; compilar: boolean; borrador: boolean;
};

export async function accesoPorClave(request: Request): Promise<AccesoApi | null> {
  const bearer = request.headers.get('authorization') ?? '';
  if (!/^Bearer lx_[A-Za-z0-9_-]{43}$/.test(bearer)) return null;
  const hash = sha256hex(bearer.slice(7));
  const [k] = await db`
    SELECT k.permisos, u.nombre, k.id, k.usuario_id, k.proyecto_id, k.borrador, k.lectura, k.escritura, k.compilar,
      p.carpeta, u.correo, u.invitado, u.rol_instalacion, m.permiso
    FROM claves_api k JOIN proyectos p ON p.id=k.proyecto_id
    JOIN usuarios u ON u.id=k.usuario_id
    LEFT JOIN proyecto_miembros m ON m.proyecto_id=p.id AND m.usuario_id=u.id
    WHERE k.hash=${hash} AND k.revocado_en IS NULL AND (k.vence_en IS NULL OR k.vence_en>now())
      AND NOT u.debe_cambiar_clave AND u.desactivado_en IS NULL AND p.archivado_en IS NULL
      AND (NOT k.borrador OR (k.aprobada_por IS NOT NULL AND m.permiso IN ('miembro','revisor')))`;
  if (!k) return null;
  const acceso: AccesoApi = {
    permisos:k.permisos, nombre:k.nombre||'LaTeX', correo:k.correo, id:k.id, proyecto:k.carpeta, proyectoId:k.proyecto_id, usuarioId:k.usuario_id,
    lectura:k.lectura, escritura:k.escritura, compilar:k.compilar, borrador:k.borrador,
  };

  const dueno = !k.invitado && k.rol_instalacion === 'dueno';

  return k.borrador === !dueno ? acceso : null;
}

// Incremento atómico compartido por todas las réplicas del servidor.
export async function reservar(a: AccesoApi) {
  const [ok] = await db`UPDATE claves_api SET ultimo_uso_en=now(),
    solicitudes=CASE WHEN ventana IS NULL OR ventana<=now()-interval '1 minute' THEN 1 ELSE solicitudes+1 END,
    ventana=CASE WHEN ventana IS NULL OR ventana<=now()-interval '1 minute' THEN now() ELSE ventana END
    WHERE id=${a.id} AND usuario_id=${a.usuarioId} AND proyecto_id=${a.proyectoId}
      AND revocado_en IS NULL AND (vence_en IS NULL OR vence_en>now())
      AND (ventana IS NULL OR ventana<=now()-interval '1 minute' OR solicitudes<limite)
    RETURNING id`;
  return Boolean(ok);
}

export async function registrarMcp(id: string, actor: string, accion: string, archivo: string | null, estado: number) {
  await db`INSERT INTO auditoria_mcp(clave_id, actor_id, accion, archivo, estado)
    VALUES (${id}, ${actor}, ${accion}, ${archivo}, ${estado})`;
}
