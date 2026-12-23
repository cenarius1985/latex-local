import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { sesionActual } from '@/lib/auth/session';
import AreaProtegida from './AreaProtegida';

/* Layout de todo el área con sesión: revalida en el servidor con la base.
   Si el middleware se saltara, aquí igual se redirige al login. Una cuenta con
   la clave inicial sin cambiar solo puede ir al cambio de clave (RF-E1-47). */
export default async function LayoutProtegido({ children }: { children: ReactNode }) {
  const sesion = await sesionActual();
  if (!sesion) redirect('/login');
  if (sesion.debe_cambiar_clave) redirect('/cambiar-clave');
  return <AreaProtegida limitado={sesion.limitado}>{children}</AreaProtegida>;
}
