import { db } from '../db';

export async function asignado(usuario: string, carpeta: string) {
  const filas = await db`SELECT 1 FROM proyectos p JOIN proyecto_miembros m ON m.proyecto_id = p.id
    WHERE p.carpeta = ${carpeta} AND p.archivado_en IS NULL AND m.usuario_id = ${usuario} LIMIT 1`;
  return filas.length > 0;
}

const recursos = new Set([
  'tree', 'files', 'rename', 'search', 'folders', 'raw', 'file-state', 'references',
  'assets', 'history-files', 'history', 'version', 'restore', 'snapshots', 'snapshot-file',
  'compile', 'synctex', 'pdf', 'miniatura', 'session', 'export',
]);

export function rutaPermitida(ruta: string[], metodo: string) {
  if (ruta.length < 3 || ruta[0] !== 'projects') return false;
  if (ruta.some(s => !s || s === '.' || s === '..' || /[\\/\x00-\x1f]/.test(s))) return false;
  return recursos.has(ruta[2]) || (ruta[2] === 'config' && metodo === 'GET');
}
