import { db } from '@/lib/db';
import { sha256hex, tokenAleatorio } from '@/lib/crypto';

export function nuevaClaveApi(): string {
  return `lx_${tokenAleatorio(32)}`;
}

export interface AccesoApi {
  proyecto: string;
  usuarioId: string;
}

export async function accesoPorClave(request: Request): Promise<AccesoApi | null> {
  const cabecera = request.headers.get('authorization') ?? '';
  if (!/^Bearer lx_[A-Za-z0-9_-]{43}$/.test(cabecera)) return null;
  const hash = sha256hex(cabecera.slice(7));
  const [fila] = await db`
    UPDATE claves_api k SET ultimo_uso_en=now()
    FROM usuarios u, proyectos p
    WHERE k.hash=${hash} AND k.revocado_en IS NULL
      AND k.usuario_id=u.id AND k.proyecto_id=p.id
      AND u.rol_instalacion='dueno' AND NOT u.invitado AND NOT u.debe_cambiar_clave
      AND u.desactivado_en IS NULL AND p.archivado_en IS NULL
    RETURNING k.usuario_id,p.carpeta
  `;
  if (!fila) return null;
  return { proyecto: String(fila.carpeta), usuarioId: String(fila.usuario_id) };
}
