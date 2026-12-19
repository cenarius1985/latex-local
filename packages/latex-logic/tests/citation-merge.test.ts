import { describe, expect, it } from 'vitest';
import { apply, edits } from '../src/citation-merge';

function merge(text: string, from = 0, to: number = text.length): string {
  let result = text;
  for (const e of edits(result, from, to).reverse()) result = result.slice(0, e.from) + e.text + result.slice(e.to);
  return result;
}

const cases: Array<[string, string]> = [
  ['\\cite{a} \\cite{b}', '\\cite{a,b}'],
  ['\\cite{a,\\cite{b}}', '\\cite{a,b}'],
  ['\\cite{a,\\cite{b,\\cite{a,c}}} \\cite{d}', '\\cite{a,b,c,d}'],
  ['Texto \\cite{a}\\cite{b}\n  \\cite{c,a}. Fin.', 'Texto \\cite{a,b,c}. Fin.'],
  ['\\cite{a,b,a}', '\\cite{a,b}'],
  ['\\cite{a}\n\n\\cite{b}', '\\cite{a}\n\n\\cite{b}'],
  ['\\cite{a}, \\cite{b}', '\\cite{a}, \\cite{b}'],
  ['\\cite{a} y \\cite{b}', '\\cite{a} y \\cite{b}'],
  ['% \\cite{a}\\cite{b}\n\\cite{c}\\cite{d}', '% \\cite{a}\\cite{b}\n\\cite{c,d}'],
  ['\\cite{a}% comentario\n\\cite{b}', '\\cite{a}% comentario\n\\cite{b}'],
  ['\\verb|\\cite{a}\\cite{b}|', '\\verb|\\cite{a}\\cite{b}|'],
  ['\\begin{verbatim}\n\\cite{a}\\cite{b}\n\\end{verbatim}', '\\begin{verbatim}\n\\cite{a}\\cite{b}\n\\end{verbatim}'],
  ['\\cite[p.~2]{a} \\cite{b}', '\\cite[p.~2]{a} \\cite{b}'],
  ['\\cite{a} \\cite[nota]{b}', '\\cite{a} \\cite[nota]{b}'],
  ['\\cite[nota]{a,\\cite{b}}', '\\cite[nota]{a,\\cite{b}}'],
  ['\\citep{a}\\citep{b}', '\\citep{a}\\citep{b}'],
  ['\\cite{a,\\cite{b}', '\\cite{a,\\cite{b}'],
  ['\\\\cite{a}\\cite{b}', '\\\\cite{a}\\cite{b}'],
  ['\\cite{Autor:2026-ñ}\\cite{b_2}', '\\cite{Autor:2026-ñ,b_2}'],
  ['\\cite{*}\\cite{a}', '\\cite{*}\\cite{a}'],
];

describe('citation-merge', () => {
  it.each(cases)('une y protege: %s', (input, want) => {
    expect(merge(input)).toBe(want);
    expect(merge(want)).toBe(want); // idempotencia
  });

  it('une muchas citas', () => {
    const many = Array.from({ length: 1500 }, (_, i) => `\\cite{k${i}}`).join(' ');
    expect(merge(many)).toBe('\\cite{' + Array.from({ length: 1500 }, (_, i) => 'k' + i).join(',') + '}');
  });

  it('une anidamientos profundos', () => {
    const nested = '\\cite{a,'.repeat(1000) + '\\cite{b}' + '}'.repeat(1000);
    expect(merge(nested)).toBe('\\cite{a,b}');
  });

  it('edita solo el rango indicado', () => {
    const local = '\\cite{old}\\cite{old2}\nTexto \\cite{a}\\cite{b}';
    expect(merge(local, local.length - 8, local.length)).toBe('\\cite{old}\\cite{old2}\nTexto \\cite{a,b}');
  });

  it('no reescribe al cargar, deshacer ni por su propia edición', () => {
    let value = '\\cite{a}\\cite{b}';
    let replacements = 0;
    const cm = {
      getValue: () => value,
      indexFromPos: (p: { ch: number }) => p.ch,
      posFromIndex: (n: number) => ({ line: 0, ch: n }),
      operation: (fn: () => void) => fn(),
      replaceRange: (s: string, a: { ch: number }, b: { ch: number }, origin?: string) => {
        expect(origin).toBe('citation-merge');
        replacements++;
        value = value.slice(0, a.ch) + s + value.slice(b.ch);
      },
    };
    for (const origin of ['undo', 'redo', 'setValue', 'citation-merge', 'accent-conversion'])
      apply(cm as never, [{ origin, from: { line: 0, ch: 0 }, text: [value] }]);
    expect(replacements).toBe(0);
    apply(cm as never, [{ origin: 'paste', from: { line: 0, ch: 0 }, text: [value] }]);
    expect(value).toBe('\\cite{a,b}');
    expect(replacements).toBe(1);
  });
});
