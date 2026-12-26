import Ajustes from '@/features/settings/Ajustes';

import { exigirSesion } from '@/lib/auth/session';

export const dynamic = 'force-dynamic';

export default async function PaginaAjustes() {
  const windows = process.env.LATEX_WINDOWS_SETUP === '1' && (await exigirSesion()).rol_instalacion === 'dueno';
  return <Ajustes windows={windows} />;
}
