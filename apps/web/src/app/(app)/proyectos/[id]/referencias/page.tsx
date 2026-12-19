import Referencias from '@/features/references/Referencias';

export const dynamic = 'force-dynamic';

export default async function PaginaReferencias({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <Referencias nombre={decodeURIComponent(id)} />;
}
