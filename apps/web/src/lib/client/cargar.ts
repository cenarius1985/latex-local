/* Lo que el navegador deja fuera al subir una carpeta para cargar un proyecto
   (PRD 00-24, RF-E8-05): generados, respaldos y ocultos. El motor vuelve a
   revisarlo todo con la misma regla; este filtro solo evita subir en balde.
   Puro, sin React, para probarlo en milisegundos. */

const CARPETAS_IGNORADAS = ['.git', '.svn', '.hg', '.idea', '.vscode', '__MACOSX', '.latex-local', 'node_modules'];
const ARCHIVOS_IGNORADOS = ['.DS_Store', 'Thumbs.db', 'config.json', 'RESPALDO_MANIFIESTO.json'];
const GENERADOS = ['.aux', '.log', '.out', '.toc', '.fls', '.fdb_latexmk', '.blg', '.idx', '.ilg', '.ind', '.lof', '.lot', '.nav', '.snm', '.vrb', '.dvi', '.ps', '.spl', '.bbl'];

export function descartado(ruta: string): boolean {
  const partes = ruta.split('/');
  const nombre = partes[partes.length - 1];
  const sufijo = nombre.slice(nombre.lastIndexOf('.'));
  return (
    partes.some((p) => CARPETAS_IGNORADAS.includes(p)) ||
    ARCHIVOS_IGNORADOS.includes(nombre) ||
    (nombre.startsWith('.') && nombre !== '.latexmkrc') ||
    nombre.endsWith('.synctex.gz') ||
    nombre.endsWith('~') ||
    nombre.endsWith('.bak') ||
    GENERADOS.includes(sufijo)
  );
}

/** webkitRelativePath incluye la carpeta elegida; dentro del proyecto sus
    archivos deben comenzar en la raíz, igual que un ZIP con carpeta contenedora. */
export function rutaDentroDeCarpeta(ruta: string): string {
  const separador = ruta.indexOf('/');
  return separador < 0 ? '' : ruta.slice(separador + 1);
}
