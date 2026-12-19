import PanelGit from '@/features/git/PanelGit';

export const dynamic = 'force-dynamic';

export default async function PaginaGit({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PanelGit nombre={decodeURIComponent(id)} />;
}
