import AsistenteIa from '@/features/ai/AsistenteIa';

export const dynamic = 'force-dynamic';

export default async function PaginaIa({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AsistenteIa nombre={decodeURIComponent(id)} />;
}
