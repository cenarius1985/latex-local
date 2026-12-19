import { describe, expect, it } from 'vitest';
import { analyze, mask, normalize } from '../src/unused-labels';

describe('unused-labels', () => {
  it('normaliza rutas relativas', () => {
    expect(normalize('a/./b.tex')).toBe('a/b.tex');
    expect(normalize('a/../b.tex')).toBe('b.tex');
    expect(normalize('../escapo.tex')).toBeNull();
  });

  it('enmascara comentarios y entornos literales', () => {
    expect(mask('% \\label{oculta}')).toBe(' '.repeat(16));
    expect(mask('texto \\label{visible}')).toBe('texto \\label{visible}');
    expect(mask('\\begin{verbatim}\\label{no}\\end{verbatim} \\label{sí}').includes('\\label{sí}')).toBe(true);
    expect(mask('\\begin{verbatim}\\label{no}\\end{verbatim} \\label{sí}').includes('\\label{no}')).toBe(false);
  });

  it('marca como sin uso la etiqueta que nadie referencia', () => {
    const result = analyze([{ path: 'main.tex', content: '\\label{sec:a} \\ref{sec:a} \\label{sec:b}' }], 'main.tex');
    expect(result.unused.map((l) => l.key)).toEqual(['sec:b']);
    expect(result.incomplete).toBe(false);
    expect(result.active).toEqual(['main.tex']);
  });

  it('sigue los \\input y marca etiquetas de archivos no incluidos', () => {
    const sources = [
      { path: 'main.tex', content: '\\input{cap1}\n\\label{sec:main} \\ref{sec:main}' },
      { path: 'cap1.tex', content: '\\label{cap1:intro} \\cref{cap1:intro}' },
      { path: 'cap2.tex', content: '\\label{cap2:solo}' },
    ];
    const result = analyze(sources, 'main.tex');
    expect(result.active).toEqual(['main.tex', 'cap1.tex']);
    // cap2 nunca se visita, así que sus etiquetas no se reportan.
    expect(result.unused).toEqual([]);
  });

  it('respeta \\includeonly', () => {
    const sources = [
      { path: 'main.tex', content: '\\includeonly{cap1}\n\\include{cap1}\n\\include{cap2}\n\\ref{cap1:a}' },
      { path: 'cap1.tex', content: '\\label{cap1:a}' },
      { path: 'cap2.tex', content: '\\label{cap2:b}' },
    ];
    const result = analyze(sources, 'main.tex');
    // cap1:a está referenciada y cap2 no se compila, así que nada queda sin usar.
    expect(result.unused).toEqual([]);
    expect(result.active).toEqual(['main.tex', 'cap1.tex']);
  });

  it('declara incompleto cuando falta un archivo incluido', () => {
    const result = analyze([{ path: 'main.tex', content: '\\input{fantasma}' }], 'main.tex');
    expect(result.incomplete).toBe(true);
    expect(result.unused).toEqual([]);
  });

  it('protege contra inclusiones circulares', () => {
    const sources = [
      { path: 'main.tex', content: '\\input{a}' },
      { path: 'a.tex', content: '\\input{b}' },
      { path: 'b.tex', content: '\\input{a}' },
    ];
    const result = analyze(sources, 'main.tex');
    expect(result.incomplete).toBe(true);
  });

  it('responde incompleto si el archivo principal no existe', () => {
    expect(analyze([{ path: 'otro.tex', content: '' }], 'main.tex')).toEqual({ unused: [], active: [], incomplete: true });
  });
});
