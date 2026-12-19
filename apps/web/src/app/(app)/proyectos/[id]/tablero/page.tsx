import Tablero from '@/features/board/Tablero';

export const dynamic = 'force-dynamic';

export default async function PaginaTablero({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <Tablero nombre={decodeURIComponent(id)} />;
}
