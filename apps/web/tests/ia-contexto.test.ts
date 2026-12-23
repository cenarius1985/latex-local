import { describe, expect, it } from 'vitest';
import { bloquesContexto, bloquesFuentes, componerContexto, destilarFuentes, fuentesContexto, LIMITE_CONTEXTO } from '../src/lib/ia-contexto';
import { cambioLimitesLatex, reemplazoRedaccion } from '../src/features/editor/redaccion';

describe('contexto del proyecto', () => {
  it('prioriza el principal configurado y excluye imágenes y PDF', () => {
    expect(fuentesContexto([
      { path: 'figuras/diagrama.pdf', size: 123 },
      { path: 'capitulos/metodos.tex', size: 123 },
      { path: 'documento.tex', size: 123 },
      { path: 'referencias.bib', size: 123 },
    ], 'documento.tex').map((archivo) => archivo.path)).toEqual(['documento.tex', 'capitulos/metodos.tex', 'referencias.bib']);
  });

  it('recorre todos los párrafos, también los largos y los finales CRLF', () => {
    const contenido = 'Párrafo 1.\r\n\r\n' + 'Párrafo 2. '.repeat(1700) + '\n\nPárrafo final.';
    const bloques = bloquesContexto(contenido, 1000);
    expect(bloques.join('')).toBe(contenido);
    expect(bloques.every((bloque) => bloque.length <= 1000)).toBe(true);
    expect(bloques[0]).toBe('Párrafo 1.\r\n\r\n');
  });

  it('mantiene la ruta del capítulo en cada bloque y no recorta el final', () => {
    const documento = { principal: 'principal.tex', archivos: [
      { path: 'principal.tex', content: 'Principal' },
      { path: 'capitulos/resultados.tex', content: 'Resultado. '.repeat(2000) + 'Resultado final.' },
    ] };
    const bloques = bloquesFuentes(documento);
    expect(bloques.length).toBeGreaterThan(2);
    expect(bloques.every((bloque) => bloque.length <= LIMITE_CONTEXTO)).toBe(true);
    expect(bloques.slice(1).every((bloque) => bloque.includes('Archivo: capitulos/resultados.tex'))).toBe(true);
    expect(bloques.at(-1)).toContain('Resultado final.');
    expect(componerContexto(documento.principal, documento.archivos)).toContain('Resultado final.');
  });

  it('destila todos los bloques y vuelve a sintetizar las notas extensas', async () => {
    const documento = { principal: 'principal.tex', archivos: [
      { path: 'principal.tex', content: 'Principio\n\n' + 'Párrafo extenso. '.repeat(6000) + '\n\nFinal del documento.' },
    ] };
    const llamadas: Array<{ bloque: string; sintesis: boolean }> = [];
    const contexto = await destilarFuentes(documento, async (bloque, sintesis) => {
      llamadas.push({ bloque, sintesis });
      return sintesis ? 'Síntesis consolidada.' : 'Nota académica. '.repeat(80);
    });
    expect(llamadas.filter((llamada) => !llamada.sintesis).map((llamada) => llamada.bloque)).toEqual(bloquesFuentes(documento));
    expect(llamadas.some((llamada) => llamada.sintesis)).toBe(true);
    expect(contexto).toContain('Síntesis consolidada.');
    expect(contexto.length).toBeLessThan(LIMITE_CONTEXTO);
  });
});

describe('aprobación de la redacción', () => {
  it('reemplaza solo el rango aprobado y evita aplicar propuestas obsoletas', () => {
    const original = 'Antes. Texto seleccionado. Después.';
    expect(reemplazoRedaccion(original, original, 7, 25, 'Nuevo texto')).toBe('Antes. Nuevo texto. Después.');
    expect(reemplazoRedaccion(original, 'Editado ' + original, 7, 25, 'Nuevo texto')).toBeNull();
  });

  it('advierte si el modelo cierra un entorno ajeno a la selección', () => {
    const incompleto = '\\begin{document}\n\\begin{frontmatter}\n\\title{Texto}\\author{Nombre';
    expect(cambioLimitesLatex(incompleto, incompleto + '}\\end{frontmatter}\\end{document}')).toBe(true);
    expect(cambioLimitesLatex(incompleto, incompleto.replace('Texto', 'Título revisado'))).toBe(false);
  });
});
