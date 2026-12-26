import { useEffect, useMemo, useState, type RefObject } from 'react';
import { EditorView, keymap } from '@codemirror/view';
import { Prec } from '@codemirror/state';
import { acceptCompletion, autocompletion, completionStatus, pickedCompletion, selectedCompletion,
  type Completion, type CompletionContext, type CompletionSource } from '@codemirror/autocomplete';
import { hints as sugerenciasLatex, mask, liveRows, newLabel, prepareRows, refContext, searchRows,
  type RefIndex, type RefRow } from '@latex-local/latex-logic';
import { api } from '../../lib/client/api';
import { useIdioma } from '../../i18n/Idioma';
import type { Entrada } from '@/lib/client/archivos';
import type { DocAbierto } from './guardado';

// Autocompletado con la lógica portada del proyecto original (latex-logic).
function fuente(contexto: CompletionContext) {
  const linea = contexto.state.doc.lineAt(contexto.pos);
  const antes = linea.text.slice(0, contexto.pos - linea.from);
  const m = antes.match(/\\([A-Za-z]*)$/);
  if (!m || !mask(contexto.state.sliceDoc(0, contexto.pos)).endsWith(m[0])) return null;
  const fino = contexto.matchBefore(/\\[A-Za-z]*/);
  if (!fino) return null;
  const cmFalso = {
    text: linea.text,
    cursor: contexto.pos - linea.from,
    somethingSelected: () => false,
    getCursor: () => ({ line: 0, ch: contexto.pos - linea.from }),
    getLine: () => linea.text,
    getTokenAt: () => ({ type: null }),
    getOption: () => false,
  };
  const resultado = sugerenciasLatex(cmFalso as never);
  if (!resultado.list.length) return null;
  const desde = linea.from + resultado.from.ch;
  const hasta = linea.from + resultado.to.ch;
  const opciones: Completion[] = resultado.list.map((item) => ({
    label: item.text,
    type: 'keyword',
    apply: (vista, _c, de, a) => {
      // Inserta el comando completo reutilizando la lógica del port.
      const fin = a + (vista.state.sliceDoc(a, linea.to).match(/^[a-zA-Z]*/)?.[0].length ?? 0);
      const texto = vista.state.sliceDoc(fin,fin+1) === '{' ? item.text.split(/[\[{]/)[0] : item.text;
      const offset = texto.indexOf('{}');
      vista.dispatch({
        changes: { from: de, to: fin, insert: texto },
        annotations: pickedCompletion.of(_c), userEvent: 'input.complete',
        selection: { anchor: de + (offset >= 0 ? offset + 1 : texto.length + (texto !== item.text ? 1 : 0)) },
      });
    },
  }));
  return {
    from: desde,
    to: Math.max(desde, Math.min(hasta, contexto.pos)),
    options: opciones,
    validFor: /^\\[A-Za-z]*$/,
  };
}

type Docs = Record<string, DocAbierto>;
const tipos: Record<string,string> = { figure:'Figura', table:'Tabla', equation:'Ecuación', section:'Sección',
  chapter:'Capítulo', label:'Etiqueta', cite:'Referencia', path:'Archivo', new:'Nueva etiqueta' };

function rutas(files: Entrada[], main: string, active: string, command: string, searchPaths?: string[]): RefRow[] {
  const base = main.slice(0, main.lastIndexOf('/') + 1);
  const roots = [base, ...(searchPaths?.length ? searchPaths : ['.']).map(p=>p === '.' ? '' : p.replace(/\/$/,'')+'/')];
  const image = command === 'includegraphics';
  return files.filter(f => f.type !== 'dir' && f.path !== active && f.path !== main && roots.some(root=>f.path.startsWith(root)) &&
    !/(^|\/)\.|[%#{}\\]/.test(f.path) &&
    (image ? /\.(pdf|png|jpe?g|eps|mps)$/i : /\.tex$/i).test(f.path))
    .map(f => ({kind:'path',path:f.path,line:0,key:f.path.slice(roots.find(root=>f.path.startsWith(root))!.length)}));
}

export function overlay(index: RefIndex, docs: Docs, active: string, text: string) {
  const changed = Object.keys(index.revisions).filter(path =>
    path === active ? docs[path]?.sucio || docs[path]?.contenido !== text : docs[path]?.sucio);
  if (!changed.length) return index.rows;
  const paths = new Set(changed);
  return index.rows.filter(r => !paths.has(r.path)).concat(changed.flatMap(path =>
    liveRows(path, path === active ? text : docs[path].contenido)));
}

const estilos = EditorView.baseTheme({
  '.cm-tooltip-autocomplete.latex-refs': { maxWidth:'min(36rem, 88vw)', borderRadius:'8px', overflow:'hidden' },
  '.cm-tooltip-autocomplete.latex-refs > ul': { maxHeight:'min(32rem, 40vh)', maxWidth:'100%' },
  '.cm-tooltip-autocomplete.latex-refs > ul > li': { padding:'5px 10px', overflow:'hidden', textOverflow:'ellipsis' },
  '.latex-refs .cm-completionLabel': { fontWeight:'600' },
  '.latex-refs .cm-completionDetail': { display:'block', marginLeft:'0', fontStyle:'normal', fontSize:'0.85em',
    overflow:'hidden', textOverflow:'ellipsis' },
  '&light .latex-refs li[aria-selected]': { backgroundColor:'#432bea', color:'white' },
  '&dark .latex-refs li[aria-selected]': { backgroundColor:'#5341bf', color:'white' },
});

export function useSugerencias(project: string, active: string, main: string, files: Entrada[],
  docs: RefObject<Docs>, locked: boolean, role?: string, user?: string, searchPaths?: string[]) {
  const {tr} = useIdioma();
  const [status, setStatus] = useState('');
  const scope = useMemo(() => {
    let pending: Promise<RefIndex> | undefined;
    let controller: AbortController | undefined;
    let stamp = 0, generation = 0;
    let last: RefIndex | undefined, prepared: ReturnType<typeof prepareRows> = [];
    let chosen = false;
    let previous: string[] = [], revisions = '';
    const same = (values: string[]) => values.length === previous.length && values.every((v,i)=>v === previous[i]);
    function clear() {
      generation++;
      controller?.abort();
      pending = undefined;
      last = undefined;
      previous = [];
      prepared = [];
      setStatus('');
    }
    const source: CompletionSource = async context => {
      if (locked || context.state.readOnly || !context.state.selection.main.empty) return null;
      chosen = false;
      const text = context.state.doc.toString();

      const ctx = refContext(text,context.pos);
      if (!ctx) {
        generation++;
        setStatus('');
        return fuente(context);
      }
      const run = ++generation;
      const current = () => generation === run && !context.aborted;
      context.addEventListener('abort', () => {
        if (generation === run) setStatus('');
      }, {onDocChange:true});
      let list: ReturnType<typeof prepareRows>, partial = false;
      if (ctx.mode === 'path') {
        list = prepareRows(rutas(files,main,active,ctx.command,searchPaths));
      } else {
        const version = JSON.stringify(Object.entries(docs.current).map(([path,doc]) => [path,doc.revision]));
        if (!pending || Date.now()-stamp > 30000 || revisions !== version || context.explicit) {
          controller?.abort();
          revisions = version;
          controller = new AbortController();
          stamp = Date.now();
          setStatus(tr('Buscando referencias…'));
          pending = api<RefIndex>('/api/motor/projects/' + project + '/references/suggestions',
            {cache:'no-store',signal:controller.signal});
        }
        let index: RefIndex;
        try { index = await pending; }
        catch {
          if (generation === run) pending = undefined;
          if (current()) setStatus(tr('No se pudo leer el índice. Reintenta con Ctrl+Espacio.'));
          return null;
        }
        if (!current()) return null;
        partial = index.issues.length > 0;
        // Ignore the query itself when deciding whether to rebuild the overlay.
        const buffer = text.slice(0,ctx.from) + text.slice(ctx.to);
        const state = [buffer, ...Object.entries(docs.current).flatMap(([path,doc]) =>
          path !== active && doc.sucio ? [path,doc.contenido] : [])];
        if (last !== index || !same(state)) {
          previous = state;
          last = index;
          prepared = prepareRows(overlay(index,docs.current,active,buffer));
        }
        list = ctx.mode === 'new' ? prepareRows([{
          key:newLabel(text,ctx,prepared.flatMap(x=>x.group)),path:active,kind:'new',line:0
        }]) : prepared;
      }
      const matches = ctx.mode === 'new' ? list : searchRows(list,ctx);
      const warning = !partial ? '' : list.some(item => (item.row.kind === 'cite') === (ctx.mode === 'cite'))
        ? tr('Índice parcial. Revisa las fuentes en Referencias.')
        : tr('No se pudieron leer las fuentes. Abre Referencias para revisarlas.');
      if (!matches.length) {
        setStatus(warning || (ctx.mode === 'cite' && !list.some(r=>r.row.kind==='cite')
          ? tr('Sin bibliografía. Abre Referencias para añadirla.') : tr('Sin coincidencias.')));
        return null;
      }
      setStatus(warning);
      const options: Completion[] = matches.slice(0,100).map(({row, group}) => {
        const duplicate = group.length > 1;
        const detail = duplicate ? tr('Clave duplicada') + ' · ' + group.map(r => r.path + ':' + r.line).join(' · ')
          : [tr(tipos[row.kind]), row.author?.split(/\s+and\s+/i)[0], row.year, row.title,
             row.line ? row.path + ':' + row.line : ''].filter(Boolean).join(' · ');
        return {
          label:row.key, detail, type:duplicate ? 'text' : row.kind === 'cite' ? 'class' : 'property',
          apply(view, completion) {
            if (duplicate) { setStatus(detail); return; }
            const pos = view.state.selection.main.head;
            const now = refContext(view.state.doc.toString(),pos);
            if (!now || now.command !== ctx.command || view.state.readOnly || run !== generation) return;
            const insert = row.key + (now.close ? '}' : '');
            view.dispatch({changes:{from:now.from,to:now.to,insert},selection:{anchor:now.from+insert.length},
              annotations:pickedCompletion.of(completion),userEvent:'input.complete'});
            setStatus('');
          }
        };
      });
      return {from:ctx.from,to:context.pos,filter:false,options};
    };
    return { clear, extensions: [
      estilos,
      autocompletion({override:[source], activateOnTypingDelay:60, maxRenderedOptions:12,
        activateOnCompletion: c => c.type === 'keyword' && c.label.includes('{}'),
        tooltipClass: () => 'latex-refs', interactionDelay: 40}),
      Prec.highest(keymap.of([
        ...['ArrowDown','ArrowUp'].map(key => ({key,run(view:EditorView) {
          chosen = completionStatus(view.state) === 'active'; return false;
        }})),
        {key:'Tab',run:view=>chosen && !!selectedCompletion(view.state) && acceptCompletion(view)},
        {key:'Escape',run:()=>{setStatus('');return false;}},
      ])),
      EditorView.updateListener.of(v => {
        if (v.selectionSet && !v.docChanged) { generation++; setStatus(''); }
      }),
      EditorView.domEventHandlers({blur:()=>{generation++;setStatus('');}}),
    ]};
  },[project,active,main,files,locked,docs,tr,role,user,searchPaths]);
  useEffect(() => {
    window.addEventListener('focus',scope.clear);
    return () => {window.removeEventListener('focus',scope.clear);scope.clear();};
  },[scope]);
  return { status, extensions:scope.extensions };
}
