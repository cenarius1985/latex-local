import { db } from '@/lib/db';
import type { SesionUsuario } from './session';

export type Rol = 'dueno' | 'revisor' | 'miembro' | 'lector';

export async function accesoRevision(s: SesionUsuario, carpeta: string) {
  const [row] = await db`SELECT p.id, m.permiso FROM proyectos p
    LEFT JOIN proyecto_miembros m ON m.proyecto_id=p.id AND m.usuario_id=${s.usuario_id}
    WHERE p.carpeta=${carpeta} AND p.archivado_en IS NULL`;
  if (!row || (s.limitado && !row.permiso)) throw new Error('SIN_PERMISO');
  const role: Rol = s.limitado ? row.permiso : 'dueno';
  return { role, project: String(row.id), user: s.usuario_id, author: s.nombre.trim() || s.correo.split('@')[0] };
}

export async function cabecerasBorrador(s: SesionUsuario, carpeta: string, metodo: string): Promise<Record<string, string>> {
  if (!s.limitado) return {};
  const access = await accesoRevision(s, carpeta);
  if (access.role === 'lector') {
    if (metodo !== 'GET') throw new Error('SIN_PERMISO');
    return {};
  }
  return { 'x-draft-user': access.user, 'x-draft-project': access.project };
}
