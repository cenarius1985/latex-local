import { db } from '@/lib/db';
import { sesionActual } from '@/lib/auth/session';
import Editor from '@/features/editor/Editor';

export const dynamic = 'force-dynamic';

export default async function PaginaEditor({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sesion = await sesionActual();
  const registrado = sesion?.limitado || (await db`SELECT 1 FROM proyectos WHERE carpeta=${id} AND archivado_en IS NULL`).length > 0;
  return <Editor revision={registrado} nombre={id} limitado={sesion?.limitado} />;
}
