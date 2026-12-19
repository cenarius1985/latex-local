import { describe, expect, it } from 'vitest';
import { hints, shouldOpen } from '../src/latex-completion';
import type { EditorPos } from '../src/editor';
import type { CompletionEditor } from '../src/latex-completion';

function editor(text: string, cursor: number = text.length, type: string | null = null): CompletionEditor & { text: string; cursor: number; focused: boolean } {
  const state = { text, cursor, focused: false };
  return {
    ...state,
    somethingSelected: () => false,
    getCursor() {
      return { line: 0, ch: this.cursor };
    },
    getLine() {
      return this.text;
    },
    getTokenAt: () => ({ type }),
    getOption: () => false,
    operation(fn: () => void) {
      fn();
    },
    replaceRange(value: string, from: EditorPos, to: EditorPos) {
      this.text = this.text.slice(0, from.ch) + value + this.text.slice(to.ch);
    },
    setCursor(p: EditorPos) {
      this.cursor = p.ch;
    },
    focus() {
      this.focused = true;
    },
  } as CompletionEditor & { text: string; cursor: number; focused: boolean };
}

function pick(cm: ReturnType<typeof editor>, text: string): void {
  const data = hints(cm);
  const item = data.list.find((x) => x.text === text);
  expect(item, text).toBeTruthy();
  item!.hint(cm, data, item!);
}

describe('latex-completion', () => {
  it('completa textit y deja el cursor dentro de la llave', () => {
    const cm = editor('Un texto \\texti');
    pick(cm, '\\textit{}');
    expect(cm.text).toBe('Un texto \\textit{}');
    expect(cm.text[cm.cursor]).toBe('}');
  });

  it('completa frac con dos argumentos', () => {
    const cm = editor('\\fra');
    pick(cm, '\\frac{}{}');
    expect(cm.text).toBe('\\frac{}{}');
    expect(cm.cursor).toBe(6);
    expect(cm.focused).toBe(true);
  });

  it('reutiliza el argumento existente', () => {
    const cm = editor('\\textit{contenido}', 6);
    pick(cm, '\\textit{}');
    expect(cm.text).toBe('\\textit{contenido}');
    expect(cm.cursor).toBe(8);
  });

  it('completa comandos sin argumento', () => {
    const cm = editor('\\alpha');
    pick(cm, '\\alpha');
    expect(cm.cursor).toBe(6);
  });

  it('no sugiere tras una barra escapada', () => {
    expect(hints(editor('\\\\texti')).list.length).toBe(0);
  });

  it('no sugiere en comentarios', () => {
    expect(hints(editor('% \\texti', 9, 'comment')).list.length).toBe(0);
  });

  it('no sugiere sin comando', () => {
    expect(hints(editor('texto normal')).list.length).toBe(0);
  });

  it('shouldOpen con tres letras o más', () => {
    expect(shouldOpen(editor('\\te'), { origin: '+input' })).toBe(true);
    expect(shouldOpen(editor('\\t'), { origin: '+input' })).toBe(false);
    expect(shouldOpen(editor('\\texti'), { origin: 'paste' })).toBe(false);
  });

  it('no sugiere comandos desconocidos', () => {
    expect(hints(editor('\\desconocido')).list.length).toBe(0);
  });
});
