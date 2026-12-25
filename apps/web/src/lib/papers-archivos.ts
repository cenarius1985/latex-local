import { mkdir, unlink, writeFile, rename } from 'node:fs/promises';
import { join } from 'node:path';

/* PDFs de los papers: SOLO en el disco local del host (data/papers), nunca en
   la nube — la capa gratuita de Supabase/Neon no tiene espacio para archivos de
   10–20 MB (decisión de Fernando, 2026-12-20). La base guarda solo el nombre
   original; el archivo vive como {id}.pdf junto al resto de datos del equipo. */

const CARPETA = () => join(process.env.LATEX_DATA_DIR ?? './data', 'papers');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function rutaDePaper(id: string): string {
  if (!UUID.test(id)) throw new Error('Identificador de paper inválido');
  return join(CARPETA(), `${id}.pdf`);
}

/** Guarda el PDF de un paper con reemplazo atómico (primero .parcial). */
export async function guardarPaperPdf(id: string, bytes: Buffer): Promise<void> {
  const ruta = rutaDePaper(id);
  await mkdir(CARPETA(), { recursive: true });
  const parcial = `${ruta}.parcial`;
  await writeFile(parcial, bytes);
  await rename(parcial, ruta);
}

export async function borrarPaperPdf(id: string): Promise<void> {
  try {
    await unlink(rutaDePaper(id));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
}
