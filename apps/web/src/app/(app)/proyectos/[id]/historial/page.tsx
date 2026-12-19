import Historial from '@/features/history/Historial';

export const dynamic = 'force-dynamic';

export default async function PaginaHistorial({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <Historial nombre={decodeURIComponent(id)} />;
}
