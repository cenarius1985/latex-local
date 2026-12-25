import { PATCH } from '../src/app/api/papers/[id]/route';
import { expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { db } from '../src/lib/db';
import { asignar, catalogo, ConflictoPaper, retirar } from '../src/lib/papers-proyectos';

vi.mock('@/lib/db', () => import('../src/lib/db'));
vi.mock('@/lib/auth/session', () => ({ csrfValido: () => true, exigirSesion: async () => ({}) }));
vi.mock('@/lib/papers-proyectos', () => import('../src/lib/papers-proyectos'));
vi.mock('@/lib/papers-archivos', () => ({ borrarPaperPdf: vi.fn() }));
vi.mock('@/i18n/respuestas', () => ({ conIdioma: (fn: unknown) => fn }));
const url = process.env.MCP_TEST_DB;

it.skipIf(!url)('filtra, comparte, archiva, restaura y protege la limpieza del catálogo', async () => {
  if (!url || url !== process.env.DATABASE_URL || !/^postgres(?:ql)?:\/\/\w+@127\.0\.0\.1:\d+\/mcp_test_\w+$/.test(url)) throw Error('DB');
  const [u] = await db`INSERT INTO usuarios(correo,clave_hash,rol_instalacion,debe_cambiar_clave)
    VALUES (${randomUUID()+'@example.invalid'},'test','dueno',false) RETURNING id`;
  const [{id:a},{id:b}] = await db.begin(async tx => {
    await tx`SELECT set_config('app.usuario_id',${u.id},true)`;
    const nombre = randomUUID();
    return tx`INSERT INTO proyectos(nombre,carpeta) VALUES ('A',${nombre}), ('B',${nombre+'b'}) RETURNING id`;
  });
  const externo = randomUUID();
  const [paper] = await db`INSERT INTO papers(numero,nombre,anio,titulo,categoria,estado)
    VALUES (floor(random()*1000000000)::int,'test',2026,'test','test','test') RETURNING id`;
  const id = paper.id;
  const pdf = vi.fn(async (_id: string) => {});
  const en = async (f: string) => (await catalogo(f)).papers.some(p => p.id === id);
  const vincular = (ids: string[], antes: string[]) => db.begin(tx => asignar(tx,id,ids,antes));
  expect(await en('libres')).toBe(true);
  expect((await catalogo('activos')).proyectos.some(p => p.id === externo)).toBe(false);
  await expect(vincular([externo], [])).rejects.toThrow(ConflictoPaper);
  const patch = (body: object) => PATCH(new Request('http://localhost/api/papers/' + id,
    { method: 'PATCH', body: JSON.stringify(body) }), { params: Promise.resolve({ id }) });
  expect((await patch({ proyectos: [a,b], proyectosAnteriores: [] })).status).toBe(200);
  expect((await patch({ titulo: 'error', proyectos: [externo], proyectosAnteriores: [a,b] })).status).toBe(409);
  expect((await db`SELECT titulo FROM papers WHERE id=${id}`)[0].titulo).toBe('test');
  await expect(vincular([],[])).rejects.toThrow(ConflictoPaper);
  expect(await en(a)).toBe(true);
  expect(await en('libres')).toBe(false);
  await db`UPDATE proyectos SET archivado_en=now() WHERE id=${a}`;
  expect(await en('activos')).toBe(true);
  await db`UPDATE proyectos SET archivado_en=now() WHERE id=${b}`;
  expect(await en('activos')).toBe(false);
  expect(await en('archivados')).toBe(true);
  await expect(retirar(id,a,pdf)).rejects.toThrow(ConflictoPaper);
  await vincular([a],[a,b]);
  await db`UPDATE proyectos SET archivado_en=NULL WHERE id=${a}`;
  expect(await en('activos')).toBe(true);
  await expect(retirar(id,a,pdf)).rejects.toThrow(ConflictoPaper);
  await expect(retirar(id,null,pdf)).rejects.toThrow(ConflictoPaper);
  expect(pdf).not.toHaveBeenCalled();
  await db`UPDATE proyectos SET archivado_en=now() WHERE id=${a}`;
  await expect(retirar(id,a,async () => { throw Error('IO'); })).rejects.toThrow('IO');
  expect(await en(a)).toBe(true);
  expect(await retirar(id,a,pdf)).toBe(true);
  expect(pdf).toHaveBeenCalledWith(id);
  expect(await en('archivados')).toBe(false);
}, 15000);
