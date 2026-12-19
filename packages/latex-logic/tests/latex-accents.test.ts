import { describe, expect, it } from 'vitest';
import { beforeChange, encode, plan, transform } from '../src/latex-accents';

const convert = (text: string): string => transform('', 0, 0, text).text;

describe('latex-accents', () => {
  it('convierte español con mayúsculas', () => {
    expect(convert('lápiz, árbol, pingüino, año, ÁÉÍÓÚ Ñ Ü')).toBe(
      String.raw`l\'apiz, \'arbol, ping\"uino, a\~no, \'A\'E\'I\'O\'U \~N \"U`
    );
  });

  it('convierte unicode combinado', () => {
    expect(convert('la\u0301piz')).toBe(String.raw`l\'apiz`);
  });

  it('deja intactos los comandos ya convertidos', () => {
    expect(convert(String.raw`l\'apiz y a\~no`)).toBe(String.raw`l\'apiz y a\~no`);
    expect(convert(String.raw`\section{Introducción}\textbf{lápiz}`)).toBe(
      String.raw`\section{Introducci\'on}\textbf{l\'apiz}`
    );
  });

  it.each([
    String.raw`\label{sec:á}`,
    String.raw`\ref{sec:á}`,
    String.raw`\eqref{á}`,
    String.raw`\cref{á,ñ}`,
    String.raw`\cite{García2026}`,
    String.raw`\input{capítulo}`,
    String.raw`\input   capítulo`,
    String.raw`\includegraphics[width=1cm]{imágenes/árbol.pdf}`,
    String.raw`\url{https://ejemplo.org/á}`,
    String.raw`\path|imágenes/á|`,
    String.raw`\verb|lápiz|`,
    String.raw`\begin{verbatim}lápiz\end{verbatim}`,
    String.raw`\begin{lstlisting}lápiz\end{lstlisting}`,
    String.raw`$á$`,
    String.raw`\(á\)`,
    String.raw`\[á\]`,
    String.raw`\begin{equation}á\end{equation}`,
    '% lápiz',
  ])('protege: %s', (literal) => {
    expect(convert(literal)).toBe(literal);
  });

  it('protege claves y rutas pero convierte el argumento de texto', () => {
    expect(convert(String.raw`\href{https://a.org/á}{lápiz}`)).toBe(String.raw`\href{https://a.org/á}{l\'apiz}`);
    expect(convert(String.raw`\hyperref[sec:á]{lápiz}`)).toBe(String.raw`\hyperref[sec:á]{l\'apiz}`);
  });

  it('no convierte lo escrito dentro de claves ni código', () => {
    for (const prefix of [String.raw`\label{sec:`, String.raw`\cite{`, String.raw`\includegraphics{`, String.raw`\verb|`, `$`])
      expect(transform(prefix, prefix.length, prefix.length, 'á').text).toBe('á');
  });

  it('no convierte el texto anterior al punto de inserción', () => {
    expect(transform('lápiz. ', 7, 7, 'árbol').text).toBe(String.raw`\'arbol`);
  });

  it('une la letra base con el acento combinado', () => {
    expect(transform('la', 2, 2, '\u0301')).toEqual({ from: 1, to: 2, text: String.raw`\'a`, changed: true });
    expect(transform(String.raw`\ref{a`, 6, 6, '\u0301').changed).toBe(false);
  });

  it('encode y idempotencia', () => {
    expect(encode('á')).toBe(String.raw`\'a`);
    for (const text of ['áéíóú', 'ñü', String.raw`\section{Introducción}`])
      expect(convert(convert(text))).toBe(convert(text));
  });

  it('beforeChange no convierte al cargar ni al deshacer', () => {
    let update: string[] | null = null;
    const cm = {
      getValue: () => '',
      indexFromPos: (p: { ch: number }) => p.ch,
      posFromIndex: (n: number) => ({ line: 0, ch: n }),
    };
    for (const origin of ['setValue', 'undo', 'redo'])
      beforeChange(cm, {
        origin,
        from: { line: 0, ch: 0 },
        to: { line: 0, ch: 0 },
        text: ['lápiz'],
        update: () => {
          throw Error('No debe convertir al cargar ni al deshacer');
        },
      });
    beforeChange(cm, {
      origin: 'paste',
      from: { line: 0, ch: 0 },
      to: { line: 0, ch: 0 },
      text: ['lápiz'],
      update: (_from, _to, text) => {
        update = text;
      },
    });
    expect(update).toEqual([String.raw`l\'apiz`]);
  });

  it('plan convierte en bloque y es idempotente', () => {
    const existing =
      'lápiz y año. ' + String.raw`\cite{García} \label{sec:á} \includegraphics{imágenes/árbol.pdf} \textbf{acción}`;
    const bulk = plan(existing);
    expect(bulk.edits.length).toBe(3);
    expect(bulk.after).toBe(
      String.raw`l\'apiz y a\~no. \cite{García} \label{sec:á} \includegraphics{imágenes/árbol.pdf} \textbf{acci\'on}`
    );
    expect(plan(bulk.after).edits.length).toBe(0);
    for (const e of bulk.edits) expect(e.from >= 0 && e.to <= existing.length).toBe(true);
  });

  it('plan respeta el rango pedido', () => {
    expect(plan('á é í', 2, 3).after).toBe(String.raw`á \'e í`);
  });
});
