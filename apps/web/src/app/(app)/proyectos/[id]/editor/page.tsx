import Editor from '@/features/editor/Editor';

export const dynamic = 'force-dynamic';

export default async function PaginaEditor({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <Editor nombre={decodeURIComponent(id)} />;
}
