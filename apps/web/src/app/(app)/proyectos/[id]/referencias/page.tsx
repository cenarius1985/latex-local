import { sesionActual } from '@/lib/auth/session';
import Referencias from '@/features/references/Referencias';

export const dynamic = 'force-dynamic';

export default async function PaginaReferencias({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <Referencias nombre={id} limitado={(await sesionActual())?.limitado} />;
}
