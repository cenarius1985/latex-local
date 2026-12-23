/** Tamaño conservador para que un modelo local deje espacio para razonar. */
export const LIMITE_CONTEXTO = 8_000;

export interface FuenteContexto {
  path: string;
  size: number;
}

export interface DocumentoContexto {
  principal: string;
  archivos: Array<{ path: string; content: string }>;
}

/** Las fuentes de texto del proyecto, con el principal configurado primero. */
export function fuentesContexto(archivos: FuenteContexto[], principal: string): FuenteContexto[] {
  return archivos.filter((archivo) => /\.(tex|bib)$/i.test(archivo.path)).sort((a, b) => {
    if (a.path === principal) return -1;
    if (b.path === principal) return 1;
    return a.path.localeCompare(b.path);
  });
}

export function componerContexto(principal: string, archivos: Array<{ path: string; content: string }>): string {
  return [
    `Archivo principal configurado: ${principal}`,
    ...archivos.map((archivo) => `\n[Archivo: ${archivo.path}]\n${archivo.content}\n[Fin del archivo]`),
  ].join('\n');
}

/** Recorre todas las fuentes en orden, agrupando párrafos completos cuando
 * caben. Los párrafos largos se subdividen sin perder ningún carácter. */
export function bloquesContexto(contenido: string, limite = LIMITE_CONTEXTO): string[] {
  const bloques: string[] = [];
  let bloque = '';
  for (const parrafo of contenido.split(/(?<=\n[ \t]*\r?\n)/)) {
    if (bloque.length + parrafo.length > limite && bloque) {
      bloques.push(bloque);
      bloque = '';
    }
    for (let inicio = 0; inicio < parrafo.length; inicio += limite) {
      const parte = parrafo.slice(inicio, inicio + limite);
      if (bloque.length + parte.length > limite) {
        bloques.push(bloque);
        bloque = '';
      }
      bloque += parte;
    }
  }
  if (bloque) bloques.push(bloque);
  return bloques;
}

/** Cada bloque lleva la ruta de origen, incluso cuando un capítulo ocupa
 * varios bloques. Así las notas pueden identificar dónde proponer cambios. */
export function bloquesFuentes(documento: DocumentoContexto): string[] {
  return documento.archivos.flatMap((archivo) => {
    const encabezado = `Principal: ${documento.principal}\nArchivo: ${archivo.path}\n`;
    return bloquesContexto(archivo.content, Math.max(1, LIMITE_CONTEXTO - encabezado.length))
      .map((bloque) => encabezado + bloque);
  });
}

/** Mapear y reducir las notas, sin saltar párrafos ni repetir niveles que
 * dejan intacto el tamaño del contexto. */
export async function destilarFuentes(
  documento: DocumentoContexto,
  resumir: (bloque: string, esSintesis: boolean) => Promise<string>
): Promise<string> {
  const fuentes = componerContexto(documento.principal, documento.archivos);
  if (fuentes.length <= LIMITE_CONTEXTO) return fuentes;
  const bloques = bloquesFuentes(documento);
  let notas: string[] = [];
  for (const [indice, bloque] of bloques.entries()) {
    notas.push(`Bloque ${indice + 1}/${bloques.length}:\n${await resumir(bloque, false)}\n\n`);
  }
  let contexto = notas.join('');
  while (contexto.length > LIMITE_CONTEXTO) {
    notas = [];
    for (const bloque of bloquesContexto(contexto)) notas.push(`${await resumir(bloque, true)}\n\n`);
    const reducido = notas.join('');
    if (reducido.length >= contexto.length) throw new Error('El modelo no consiguió condensar el contexto. Intenta una consulta más acotada o selecciona un archivo.');
    contexto = reducido;
  }
  return `[Notas destiladas de ${bloques.length} bloques de las fuentes del proyecto]\n${contexto}`;
}
