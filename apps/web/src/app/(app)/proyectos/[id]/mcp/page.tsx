import PanelMcp from '@/features/mcp/PanelMcp';

export default async function PaginaMcp({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PanelMcp key={id} proyecto={id} />;
}
