/* Autocompletado de comandos LaTeX. Port de frontend/vendor/local/latex-completion.js. */
import type { EditorPos } from './editor';

const commands = [
  'textit{}', 'textbf{}', 'texttt{}', 'textnormal{}', 'textrm{}', 'textsf{}', 'textsc{}', 'text{}', 'emph{}', 'underline{}',
  'frac{}{}', 'dfrac{}{}', 'tfrac{}{}', 'sqrt{}', 'overline{}', 'underbrace{}', 'overbrace{}',
  'mathrm{}', 'mathbf{}', 'mathit{}', 'mathbb{}', 'mathcal{}', 'mathsf{}', 'boldsymbol{}', 'operatorname{}',
  'sum', 'prod', 'int', 'iint', 'iiint', 'lim', 'infty', 'partial', 'nabla', 'cdot', 'times', 'pm', 'mp', 'leq', 'geq', 'neq', 'approx', 'equiv', 'in', 'notin', 'subset', 'subseteq', 'cup', 'cap', 'forall', 'exists',
  'sin', 'cos', 'tan', 'log', 'ln', 'exp', 'min', 'max', 'left', 'right',
  'alpha', 'beta', 'gamma', 'delta', 'epsilon', 'varepsilon', 'zeta', 'eta', 'theta', 'vartheta', 'iota', 'kappa', 'lambda', 'mu', 'nu', 'xi', 'pi', 'rho', 'sigma', 'tau', 'upsilon', 'phi', 'varphi', 'chi', 'psi', 'omega',
  'Gamma', 'Delta', 'Theta', 'Lambda', 'Xi', 'Pi', 'Sigma', 'Upsilon', 'Phi', 'Psi', 'Omega',
  'section{}', 'subsection{}', 'subsubsection{}', 'chapter{}', 'paragraph{}', 'caption{}', 'footnote{}',
  'cite{}', 'citep{}', 'citet{}', 'parencite{}', 'textcite{}', 'autocite{}', 'nocite{}', 'citeauthor{}', 'citeyear{}', 'footcite{}',
  'pageref{}', 'nameref{}', 'cref{}', 'Cref{}', 'subref{}', 'vref{}', 'cpageref{}', 'ref{}', 'eqref{}', 'autoref{}', 'label{}', 'begin{}', 'end{}',
  'includegraphics[width=\\linewidth]{}', 'input{}', 'include{}', 'item', 'centering', 'noindent', 'smallskip', 'medskip', 'bigskip',
].map((x) => '\\' + x);

export interface Token {
  type?: string | null;
}

export interface CompletionContext {
  prefix: string;
  from: EditorPos;
  to: EditorPos;
}

export interface CompletionEditor {
  somethingSelected(): boolean;
  getCursor(): { line: number; ch: number };
  getLine(line: number): string;
  getTokenAt?(pos: unknown): Token;
  getOption(option: string): unknown;
  operation(fn: () => void): void;
  replaceRange(text: string, from: EditorPos, to: EditorPos, origin?: string): void;
  setCursor(pos: EditorPos): void;
  focus(): void;
}

export function context(cm: CompletionEditor): CompletionContext | null {
  if (cm.somethingSelected()) return null;
  const cursor = cm.getCursor();
  const line = cm.getLine(cursor.line);
  const token = cm.getTokenAt ? cm.getTokenAt(cursor) : null;
  if (token && /comment|verbatim/.test(token.type || '')) return null;
  const before = line.slice(0, cursor.ch);
  const m = before.match(/\\([A-Za-z]*)$/);
  if (!m) return null;
  const start = cursor.ch - m[0].length;
  let slashes = 0;
  for (let i = start - 1; i >= 0 && line[i] === '\\'; i--) slashes++;
  if (slashes % 2) return null;
  // Consume el resto del nombre del comando al completar en su mitad.
  const tail = (line.slice(cursor.ch).match(/^[A-Za-z]*/) || [''])[0];
  return {
    prefix: m[0],
    from: { line: cursor.line, ch: start },
    to: { line: cursor.line, ch: cursor.ch + tail.length },
  };
}

export interface InsertData {
  from: EditorPos;
  to: EditorPos;
}

export interface CompletionItem {
  text: string;
  displayText: string;
  hint(cm: CompletionEditor, data: InsertData, item: CompletionItem): void;
}

export function insert(cm: CompletionEditor, data: InsertData, item: CompletionItem): void {
  const next = cm.getLine(data.to.line).slice(data.to.ch);
  let text = item.text;
  let offset = text.indexOf('{}');
  // Reutiliza un argumento existente en lugar de generar un segundo par de llaves.
  if (next.startsWith('{') && offset >= 0) {
    text = text.slice(0, text.indexOf('{'));
    offset = text.length;
  }
  cm.operation(() => {
    cm.replaceRange(text, data.from, data.to, 'complete');
    cm.setCursor({ line: data.from.line, ch: data.from.ch + (offset >= 0 ? offset + 1 : text.length) });
  });
  cm.focus();
}

export interface HintResult {
  from: EditorPos;
  to: EditorPos;
  list: CompletionItem[];
}

export function hints(cm: CompletionEditor, from?: EditorPos): HintResult {
  const c = context(cm);
  if (!c) return { from: from ?? cm.getCursor(), to: cm.getCursor(), list: [] };
  return {
    from: c.from,
    to: c.to,
    list: commands.filter((x) => x.startsWith(c.prefix)).map((text) => ({ text, displayText: text, hint: insert })),
  };
}

export function shouldOpen(cm: CompletionEditor, change: { origin?: string } | null): boolean {
  if (!change || change.origin !== '+input' || cm.getOption('readOnly')) return false;
  const c = context(cm);
  return Boolean(c) && c!.prefix.length >= 3 && commands.some((x) => x.startsWith(c!.prefix));
}
