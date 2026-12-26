import { mask } from './unused-labels';

export type RefRow = {
  key: string; path: string; kind: string; line: number;
  title?: string; author?: string; year?: string; doi?: string;
};
export type RefIndex = {
  main: string; revisions: Record<string,string>; rows: RefRow[]; issues: string[]; bibs: string[];
};
export const citations = ['cite','citep','citet','parencite','textcite','autocite','nocite','citeauthor','citeyear','footcite'];
const references = ['ref','eqref','autoref','cref','Cref','pageref','nameref','subref','vref','cpageref'];
const paths = ['input','include','includegraphics'];
const commands = new Set([...citations,...references,...paths,'label']);

export function refContext(doc: string, pos: number) {
  const opening = doc.lastIndexOf('{', pos - 1);
  if (opening < 0 || /[}\\%{]/.test(doc.slice(opening + 1, pos))) return null;
  const before = mask(doc.slice(0, opening + 1));
  if (!before.endsWith('{')) return null;
  const match = /(?:^|[^\\])(?:\\\\)*\\([a-zA-Z]+)\*?\s*(?:\[(?:[^\[\]]|\[[^\]]*\])*\]\s*)*\{$/.exec(before);
  if (!match || !commands.has(match[1])) return null;
  const command = match[1];
  const cite = citations.includes(command);
  const many = cite || ['cref','Cref','cpageref'].includes(command);
  const end = doc.slice(pos).search(/[{}\\%\n]/);
  const stop = end < 0 ? doc.length : pos + end;
  const left = doc.slice(opening + 1, pos);
  const right = doc.slice(pos, stop);
  const token = many ? left.split(',').pop()! : left;
  const suffix = many ? right.split(',')[0] : right;
  const from = pos - token.trimStart().length;
  // A missing brace mid-sentence must never eat the prose to the right.
  const to = pos + (doc[stop] === '}' ? suffix.trimEnd() : suffix.match(/^[^\s,]*/)?.[0] ?? '').length;
  const query = token.trim();
  if (command === 'nocite' && query === '*') return null;
  const used = new Set(many ? [...left.split(',').slice(0,-1), ...right.split(',').slice(1)].map(x => x.trim()) : []);
  const mode = cite ? 'cite' : paths.includes(command) ? 'path' : command === 'label' ? 'new' : 'ref';
  return { command, mode, query, from, to, used, close: stop === doc.length && to === stop };
}

export type RefContext = NonNullable<ReturnType<typeof refContext>>;
function fold(s: string) {
  return s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}
export function prepareRows(rows: RefRow[]) {
  const groups = new Map<string,RefRow[]>();
  for (const row of rows) {
    const id = (row.kind === 'cite' ? 'cite:' : 'ref:') + row.key;
    const group = groups.get(id);
    if (group) group.push(row);
    else groups.set(id, [row]);
  }
  return Array.from(groups.values(), group => {
    const row = group[0];
    const key = fold(row.key);
    const search = fold(group.map(r => [r.key,r.author,r.title,r.year,r.doi,r.path,r.kind,
      ({figure:'figura',table:'tabla',chapter:'capítulo',section:'sección',equation:'ecuación'} as Record<string,string>)[r.kind]
    ].join(' ')).join(' '));
    return {row, group, key, search};
  }).sort((a,b) => a.key.localeCompare(b.key) || a.row.path.localeCompare(b.row.path));
}

export function searchRows(index: ReturnType<typeof prepareRows>, ctx: RefContext) {
  const q = fold(ctx.query);
  const terms = q.split(/\s+/);
  const buckets = Array.from({length:8}, () => [] as typeof index);
  for (const item of index) {
    const {row,key,search} = item;
    if ((ctx.mode === 'cite') !== (row.kind === 'cite') || ctx.used.has(row.key)) continue;
    if (q && !terms.every(t => search.includes(t))) continue;
    const rank = !q || key === q ? 0 : key.startsWith(q) ? 1 : key.includes(q) ? 2 : 3;
    const bonus = ctx.command === 'eqref' && row.kind !== 'equation' ? 1 : 0;
    buckets[2 * rank + bonus].push(item);
  }
  return buckets.flat();
}

// Overlay only unsaved buffers. Multiline arguments and comments keep their source lines.
export function liveRows(path: string, content: string): RefRow[] {
  const rows: RefRow[] = [];
  const text = mask(content).split('\\end{document}')[0];
  let line = 1, prev = 0;
  const position = (at: number) => {
    line += text.slice(prev, at).split('\n').length - 1;
    prev = at;
    return line;
  };
  if (/\.bib$/i.test(path)) {
    for (const m of text.matchAll(/@([a-z]+)\s*[{(]\s*([^,\s{}]+)\s*,([\s\S]*?)(?=\n\s*@[a-z]+\s*[{(]|$)/gi)) {
      if (/^(comment|string|preamble)$/i.test(m[1])) continue;
      const fields: Record<string,string> = {};
      for (const v of m[3].matchAll(/\b(author|year|title|doi)\s*=\s*(?:\{((?:[^{}]|\{[^{}]*\})*)\}|"([^"]*)"|(\d+))/gi))
        fields[v[1].toLowerCase()] = (v[2] ?? v[3] ?? v[4]).replace(/[{}]/g,'');
      rows.push({key:m[2],kind:'cite',line:position(m.index),path,...fields});
    }
    return rows;
  }
  const stack: {name:string;kind:string;title:string}[] = [];
  let section = {kind:'label', title:''};
  for (const m of text.matchAll(/\\(begin|end|chapter|(?:sub)*section|caption|label|bibitem)\*?\s*(?:\[[^\]]*\]\s*)?\{((?:[^{}]|\{[^{}]*\})*)\}/g)) {
    const value = m[2].trim(), command = m[1];
    const env = [...stack].reverse().find(x => x.kind);
    if (command === 'begin') {
      const name = value.replace(/\*$/,'');
      const kind = /^(equation|align|alignat|gather|multline)$/.test(name) ? 'equation'
        : /^(sub)?(figure|table)$/.test(name) ? name.replace(/^sub/,'') : '';
      stack.push({name,kind,title:''});
    } else if (command === 'end') stack.pop();
    else if (command === 'caption') { if (env) env.title = value; }
    else if (command === 'label' || command === 'bibitem') {
      if (!value || /[\\#{}\s,]/.test(value)) continue;
      const {kind,title} = command === 'bibitem' ? {kind:'cite',title:''} : env ?? section;
      rows.push({key:value,path,kind,title:title.slice(0,180),line:position(m.index)});
    } else section = {kind:command === 'chapter' ? 'chapter' : 'section',title:value};
  }
  return rows;
}

export function newLabel(text: string, ctx: RefContext, rows: RefRow[]) {
  const before = mask(text.slice(0, ctx.from));
  const last = [...before.matchAll(/\\(?:begin\{(figure|table|equation|align)\*?\}|(chapter|(?:sub)*section|caption)\*?\{([^{}]*)\})/g)];
  const type = last.filter(x => x[2] !== 'caption').pop();
  const prefix = ({figure:'fig',table:'tab',equation:'eq',align:'eq',chapter:'chap'} as Record<string,string>)[type?.[1] ?? type?.[2] ?? ''] ?? 'sec';
  const slug = fold(last.at(-1)?.[3] || type?.[1] || 'item').replace(/[^a-z0-9]+/g,'-').slice(0,48);
  const base = ctx.query ? ctx.query.replace(/\s+/g,'-') + (ctx.query.endsWith(':') ? slug : '') : prefix + ':' + slug;
  const taken = new Set(rows.filter(x => x.kind !== 'cite').map(x => x.key));
  let key = base;
  for (let i=2; taken.has(key); i++) key = base + '-' + i;
  return key;
}
