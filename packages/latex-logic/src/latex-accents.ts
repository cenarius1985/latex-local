/* Convierte solamente el texto nuevo; conserva claves, rutas y código literal.
   Port a TypeScript de frontend/vendor/local/latex-accents.js (latex-local 0.1.0). */
import type { EditorPos } from './editor';

function escaped(text: string, i: number): boolean {
  let count = 0;
  let j = i;
  while (j > 0 && text[--j] === '\\') count++;
  return count % 2 === 1;
}

function endGroup(text: string, start: number, open = '{', close = '}'): number {
  let depth = 1;
  let i = start + 1;
  while (i < text.length) {
    if (text[i] === '\\') {
      i += 2;
      continue;
    }
    if (text[i] === open) depth++;
    if (text[i] === close && !--depth) return i + 1;
    i++;
  }
  return text.length;
}

export function protectedMask(text: string): Uint8Array {
  const mask = new Uint8Array(text.length);
  let i = 0;
  const protect = (end: number): void => {
    mask.fill(1, i, end);
    i = end;
  };
  while (i < text.length) {
    if (text[i] === '%' && !escaped(text, i)) {
      const end = text.indexOf('\n', i);
      protect(end < 0 ? text.length : end);
      continue;
    }
    if (text[i] === '$' && !escaped(text, i)) {
      const delimiter = text.startsWith('$$', i) ? '$$' : '$';
      let end = i + delimiter.length;
      while (end < text.length && (!text.startsWith(delimiter, end) || escaped(text, end))) end++;
      protect(Math.min(text.length, end + delimiter.length));
      continue;
    }
    if (text[i] === '\\' && !escaped(text, i)) {
      const env = /^\\begin\{(verbatim\*?|Verbatim|lstlisting|minted|comment|filecontents\*?|equation\*?|align\*?|alignat\*?|gather\*?|multline\*?|displaymath|math)\}/.exec(text.slice(i));
      if (env) {
        const close = '\\end{' + env[1] + '}';
        const end = text.indexOf(close, i + env[0].length);
        protect(end < 0 ? text.length : end + close.length);
        continue;
      }
      const literal = /^\\(?:verb\*?|path)([^A-Za-z\s{])/.exec(text.slice(i));
      if (literal) {
        const end = text.indexOf(literal[1], i + literal[0].length);
        protect(end < 0 ? text.length : end + 1);
        continue;
      }
      if (text.startsWith('\\(', i) || text.startsWith('\\[', i)) {
        const close = text[i + 1] === '(' ? '\\)' : '\\]';
        let end = text.indexOf(close, i + 2);
        while (end >= 0 && escaped(text, end)) end = text.indexOf(close, end + 2);
        protect(end < 0 ? text.length : end + 2);
        continue;
      }
      const command = /^\\([A-Za-z]+)\*?/.exec(text.slice(i));
      if (command) {
        const name = command[1];
        const keyCommand =
          /^(?:[Cc]ite\w*|[A-Za-z]*cite\w*|label|ref|eqref|autoref|Autoref|pageref|nameref|vref|Vref|vpageref|subref|[cC](?:page)?ref\w*|labelcref|labelcpageref|namecref|nameCref|lcnamecref|namecrefs|nameCrefs|[vV]refrange)$/.test(name);
        const pathCommand =
          /^(?:input|include|includeonly|includegraphics|bibliography|bibliographystyle|addbibresource|url|path|href|nolinkurl|documentclass|usepackage)$/.test(name);
        if (keyCommand || pathCommand || name === 'hyperref') {
          const start = i;
          let end = i + command[0].length;
          while (end < text.length && /\s/.test(text[end])) end++;
          while (text[end] === '[') {
            end = endGroup(text, end, '[', ']');
            while (end < text.length && /\s/.test(text[end])) end++;
          }
          const argumentStart = end;
          const groups = /range$/.test(name) ? 2 : name === 'hyperref' ? 0 : 1;
          for (let g = 0; g < groups && text[end] === '{'; g++) {
            end = endGroup(text, end);
            if (g + 1 < groups) while (end < text.length && /\s/.test(text[end])) end++;
          }
          if (name === 'input' && text[argumentStart] !== '{') {
            while (end < text.length && !/[\s{}]/.test(text[end])) end++;
          }
          void start;
          protect(end);
          continue;
        }
        i += command[0].length;
        continue;
      }
    }
    i++;
  }
  return mask;
}

const accents: Record<string, string> = {
  '\u0301': "\\'",
  '\u0300': '\\`',
  '\u0302': '\\^',
  '\u0303': '\\~',
  '\u0308': '\\"',
  '\u0327': '\\c',
};

export function encode(value: string): string {
  const chars = Array.from(value.normalize('NFD'));
  if (chars.length !== 2 || !/[A-Za-z]/.test(chars[0]) || !accents[chars[1]]) return value;
  const accent = accents[chars[1]];
  return accent === '\\c' ? accent + '{' + chars[0] + '}' : accent + chars[0];
}

export interface AccentResult {
  from: number;
  to: number;
  text: string;
  changed: boolean;
}

export function transform(source: string, from: number, to: number, insertedArg: string): AccentResult {
  let a = from;
  let inserted = insertedArg;
  // Algunos teclados entregan el acento combinado después de la letra base.
  if (/^[\u0300-\u036f]/.test(inserted) && a === to && a > 0 && /[A-Za-z]/.test(source[a - 1])) {
    a--;
    inserted = source[a] + inserted;
  }
  const proposed = source.slice(0, a) + inserted + source.slice(to);
  const mask = protectedMask(proposed);
  const text = inserted.replace(
    /[A-Za-z][\u0300-\u036f]+|[\u00c0-\u024f\u1e00-\u1eff]/g,
    (value, offset: number) => (mask[a + offset] ? value : encode(value))
  );
  return { from: a, to, text, changed: text !== inserted };
}

export interface AccentEdit {
  from: number;
  to: number;
  text: string;
}

export interface AccentPlan {
  before: string;
  after: string;
  edits: AccentEdit[];
}

export function plan(source: string, from = 0, to: number = source.length): AccentPlan {
  const mask = protectedMask(source);
  const edits: AccentEdit[] = [];
  for (const match of source.matchAll(/[A-Za-z][\u0300-\u036f]+|[\u00c0-\u024f\u1e00-\u1eff]/g)) {
    const start = match.index;
    const end = start + match[0].length;
    if (start < from || end > to || mask[start]) continue;
    const text = encode(match[0]);
    if (text !== match[0]) edits.push({ from: start, to: end, text });
  }
  let after = source;
  for (const edit of edits.slice().reverse()) {
    after = after.slice(0, edit.from) + edit.text + after.slice(edit.to);
  }
  return { before: source, after, edits };
}

export interface AccentChange {
  origin: string;
  from: EditorPos;
  to: EditorPos;
  text: string[];
  update?(from: EditorPos, to: EditorPos, text: string[]): void;
}

export interface AccentEditor {
  getValue(): string;
  indexFromPos(pos: EditorPos): number;
  posFromIndex(index: number): EditorPos;
}

export function beforeChange(cm: AccentEditor, change: AccentChange): void {
  if (['setValue', 'undo', 'redo', 'citation-merge'].includes(change.origin) || !change.update) return;
  const inserted = change.text.join('\n');
  if (!/[\u00c0-\u024f\u0300-\u036f\u1e00-\u1eff]/.test(inserted)) return;
  const result = transform(cm.getValue(), cm.indexFromPos(change.from), cm.indexFromPos(change.to), inserted);
  if (result.changed) change.update(cm.posFromIndex(result.from), cm.posFromIndex(result.to), result.text.split('\n'));
}
