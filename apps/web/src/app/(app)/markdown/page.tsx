import { redirect } from 'next/navigation';
import { db } from '@/lib/db';
import { sesionActual } from '@/lib/auth/session';
import EspacioMarkdown from '@/features/markdown/EspacioMarkdown';

export default async function Page({ searchParams }: { searchParams: Promise<{ proyecto?: string }> }) {
  const sesion = await sesionActual();
  if (!sesion) redirect('/login?siguiente=/markdown');
  if (sesion.debe_cambiar_clave) redirect('/cambiar-clave');
  const { proyecto } = await searchParams;
  const filas = await db`SELECT p.carpeta, m.permiso FROM proyectos p
    LEFT JOIN proyecto_miembros m ON m.proyecto_id=p.id AND m.usuario_id=${sesion.usuario_id}
    WHERE p.archivado_en IS NULL AND (NOT ${sesion.limitado} OR m.usuario_id IS NOT NULL)
    ORDER BY p.carpeta`;
  if (!filas.length) return <section className="p-6 text-navy-700 dark:text-white">
    <h1 className="text-2xl font-bold">Markdown</h1>
    <p>No tienes proyectos activos. <a className="underline" href="/proyectos">Ver proyectos</a></p>
  </section>;
  const actual = filas.find(f => f.carpeta === proyecto) ?? filas[0];
  return <EspacioMarkdown key={actual.carpeta} proyecto={actual.carpeta} proyectos={filas.map(f => f.carpeta)}
    revision lector={sesion.limitado && actual.permiso === 'lector'}/>;
}
