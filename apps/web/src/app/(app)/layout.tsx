import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { sesionActual } from '@/lib/auth/session';
import AreaProtegida from './AreaProtegida';

/* Layout de todo el área con sesión: revalida en el servidor con la base.
   Si el middleware se saltara, aquí igual se redirige al login. */
export default async function LayoutProtegido({ children }: { children: ReactNode }) {
  const sesion = await sesionActual();
  if (!sesion) redirect('/login');
  return <AreaProtegida>{children}</AreaProtegida>;
}
