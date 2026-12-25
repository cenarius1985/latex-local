import type { TransactionSql } from 'postgres';
import { db } from './db';

const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
export class ConflictoPaper extends Error {}

export async function catalogo(filtro: string) {
  const proyectos = await db`SELECT id, nombre, archivado_en IS NOT NULL AS archivado
    FROM proyectos ORDER BY archivado_en IS NOT NULL, nombre`;
  const condicion = filtro === 'archivados' ? db`v.archivado`
    : filtro === 'libres' ? db`v.ids IS NULL`
    : filtro === 'activos' ? db`NOT coalesce(v.archivado, false)`
    : UUID.test(filtro) ? db`${filtro}::uuid = ANY(v.ids)` : db`false`;
  const compartido = false;
  const papers = await db`
    WITH vinculos AS (
      SELECT pp.paper_id, array_agg(p.id ORDER BY p.id) AS ids,
        bool_and(p.archivado_en IS NOT NULL) AS archivado
      FROM paper_proyectos pp JOIN proyectos p ON p.id = pp.proyecto_id
      GROUP BY pp.paper_id
    )
    SELECT b.*, coalesce(v.ids, '{}') AS proyectos, coalesce(v.archivado, false) AS archivado
    FROM papers b LEFT JOIN vinculos v ON v.paper_id = b.id::text
    WHERE ${condicion} ORDER BY b.numero`;
  return { proyectos, papers, compartido };
}

// Serializar los cambios mediante el bloqueo de la ficha en INSERT, UPDATE o DELETE.
// Pasar siempre por la vista proyectos del equipo, incluso al quitar vínculos.
async function actuales(tx: TransactionSql, id: string) {
  return tx`SELECT p.id, p.archivado_en FROM proyectos p JOIN paper_proyectos pp
    ON pp.proyecto_id=p.id WHERE pp.paper_id=${id} ORDER BY p.id FOR SHARE OF p`;
}

export async function asignar(tx: TransactionSql, id: string, ids: unknown, anteriores: unknown) {
  if (ids === undefined) return;
  if (!Array.isArray(ids) || ids.some(x => typeof x !== 'string' || !UUID.test(x))) {
    throw new ConflictoPaper('Selección de proyectos inválida.');
  }
  const previos = (await actuales(tx, id)).map(p => p.id);
  if (!Array.isArray(anteriores) || JSON.stringify([...anteriores].sort()) !== JSON.stringify(previos)) {
    throw new ConflictoPaper('Las asignaciones cambiaron. Recarga la biblioteca.');
  }
  const nuevos = [...new Set(ids)].filter(x => !previos.includes(x));
  if (nuevos.length) {
    const visibles = await tx`SELECT id FROM proyectos WHERE id IN ${tx(nuevos)}
      AND archivado_en IS NULL ORDER BY id FOR SHARE`;
    if (visibles.length !== nuevos.length) throw new ConflictoPaper('Proyecto no disponible.');
    await tx`INSERT INTO paper_proyectos ${tx(nuevos.map(proyecto_id => ({ proyecto_id, paper_id: id })))}`;
  }
  const quitar = previos.filter(x => !ids.includes(x));
  if (quitar.length) await tx`DELETE FROM paper_proyectos WHERE paper_id=${id} AND proyecto_id IN ${tx(quitar)}`;
}

export async function retirar(id: string, proyecto: string | null, borrarPdf: (id: string) => Promise<void>) {
  return db.begin(async tx => {
    const [fila] = await tx`SELECT id FROM papers WHERE id=${id} FOR UPDATE`;
    if (!fila) return false;
    const enlaces = await actuales(tx, fila.id);
    if (proyecto !== null ? enlaces.length !== 1 || enlaces[0].id !== proyecto || !enlaces[0].archivado_en : enlaces.length) {
      throw new ConflictoPaper('Revisa los proyectos asociados antes de eliminar.');
    }
    if (proyecto) await tx`DELETE FROM paper_proyectos WHERE proyecto_id=${proyecto} AND paper_id=${id}`;
    await tx`DELETE FROM papers WHERE id=${id}`;
    await borrarPdf(id);
    return true;
  });
}
