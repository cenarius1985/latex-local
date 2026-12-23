import { notFound, redirect } from 'next/navigation';
import { asignado } from '@/lib/auth/proyecto';
import { sesionActual } from '@/lib/auth/session';

export default async function Proyecto({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const s = await sesionActual();
  if (!s) redirect('/login');
  if (s.debe_cambiar_clave) redirect('/cambiar-clave');
  if (s.limitado && !(await asignado(s.usuario_id, (await params).id))) notFound();
  return children;
}
