'use client';
import { useIdioma } from '@/i18n/Idioma';

import { useLayoutEffect, useRef, useState, type MutableRefObject } from 'react';
import ImagenMarkdown, { type SolicitudImagen } from '../markdown/ImagenMarkdown';
import { imagenEnCursor, textoImagen } from '../markdown/imagenes';
import { vistaPrevia } from '../markdown/vistaPrevia';
import type EasyMDE from 'easymde';
import 'font-awesome/css/font-awesome.min.css';
import 'easymde/dist/easymde.min.css';
import './markdown.css';

export type ControlMarkdown = {
  foco: () => void;
  linea: () => number;
  ir: (n: number) => void;
};

const titulos: Record<string,string> = {
  figura:'Insertar o editar imagen', bold:'Negrita', italic:'Cursiva', heading:'Título', quote:'Cita', code:'Código',
  'unordered-list':'Lista', 'ordered-list':'Lista numerada', 'check-list':'Tareas',
  link:'Enlace', table:'Tabla', preview:'Vista previa', 'side-by-side':'Vista dividida',
  undo:'Deshacer', redo:'Rehacer', strikethrough:'Tachado',
};

function actualizarTitulos(root: HTMLElement, traducir: (label: string) => string) {
  for (const [key, label] of Object.entries(titulos)) {
    const button = root.querySelector('button.' + key);
    button?.setAttribute('title', traducir(label));
    button?.setAttribute('aria-label', traducir(label));
  }
}

export default function Markdown({ valor, lector, cambiar, control, salto, ruta, proyecto, refrescar }: {
  proyecto: string; refrescar?: () => void;
  salto: MutableRefObject<{ruta: string; linea: number} | null>; ruta: string;
  valor: string; lector: boolean; cambiar: (v: string) => void;
  control: MutableRefObject<ControlMarkdown | null>;
}) {
  const { tr } = useIdioma();
  const host = useRef<HTMLDivElement>(null);
  const actual = useRef({ valor, cambiar, refrescar });
  const [solicitud, abrir] = useState<SolicitudImagen>();
  const editor = useRef<EasyMDE | null>(null);
  const idiomaActual = useRef(tr);
  useLayoutEffect(() => {
    idiomaActual.current = tr;
    if (host.current) actualizarTitulos(host.current, tr);
  }, [tr]);

  const [error, fallo] = useState(false);

  useLayoutEffect(() => {
    actual.current = { valor, cambiar, refrescar };
    const md = editor.current;
    if (md && md.value() !== valor) {
      md.value(valor);
      md.codemirror.clearHistory();
    }
  }, [valor, cambiar, refrescar]);

  useLayoutEffect(() => {
    const root = host.current!;
    let cerrado = false;
    const eventos = new AbortController();
    abrir(undefined);
    let observer: ResizeObserver | undefined;
    // EasyMDE usa el DOM. Solo se carga al abrir Markdown y nunca guarda fuera de SafeStore.
    Promise.all([import('easymde'), import('dompurify')]).then(([lib, purify]) => {
      if (cerrado) return;
      const area = document.createElement('textarea');
      root.replaceChildren(area);
      function mostrarImagen(fichero?: File, punto?: { line: number; ch: number }) {
        const md = editor.current;
        if (!md || cerrado || lector || md.isPreviewActive()) return;
        const cm = md.codemirror;
        const cursor = punto ?? cm.getCursor();
        const contenido = cm.getValue();
        const inicial = !fichero && !cm.somethingSelected()
          ? imagenEnCursor(ruta,cm.getLine(cursor.line),cursor.ch) : null;
        const desde = inicial ? { line:cursor.line, ch:inicial.desde } : punto ?? cm.getCursor('from');
        const hasta = inicial ? { line:cursor.line, ch:inicial.hasta } : punto ?? cm.getCursor('to');
        abrir({ inicial:inicial ?? undefined, fichero, insertar(figura,nueva) {
          if (nueva) actual.current.refrescar?.();
          if (cerrado || cm.getValue() !== contenido) throw Error(idiomaActual.current("El documento cambió. Vuelve a seleccionar la imagen desde el proyecto."));
          cm.replaceRange(textoImagen(ruta,figura), desde,hasta,'+input');
        } });
      }
      const md = new lib.default({
        element: area, initialValue: actual.current.valor, autoDownloadFontAwesome:false,
        spellChecker:false, previewImagesInEditor:false, sideBySideFullscreen:false,
        lineNumbers:true, lineWrapping:true, minHeight:'100px', tabSize:2, status:false,
        shortcuts:{toggleFullScreen:null, drawImage:null},
        toolbar: lector ? ['preview','side-by-side'] : [
          'bold','italic','strikethrough','heading','|','quote','code','unordered-list',
          'ordered-list','check-list','link',
          { name:'figura', className:'fa fa-picture-o', title:idiomaActual.current("Insertar o editar imagen"), action:() => mostrarImagen() },
          'table','|','undo','redo','|','preview','side-by-side',
        ],
        renderingConfig:{ sanitizerFunction: html => vistaPrevia(html,proyecto,ruta,purify.default) },
      });
      editor.current = md;
      const cm = md.codemirror;
      cm.setOption('readOnly', lector);
      if (!lector) {
        const captura = { capture:true, signal:eventos.signal };
        root.addEventListener('paste', e => {
          const f = e.clipboardData?.files[0];
          if (!f) return;
          e.preventDefault(); e.stopPropagation();
          mostrarImagen(f);
        }, captura);
        root.addEventListener('dragover', e => {
          if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); e.stopPropagation(); }
        }, captura);
        root.addEventListener('drop', e => {
          const f = e.dataTransfer?.files[0];
          if (!f) return;
          e.preventDefault(); e.stopPropagation();
          mostrarImagen(f,cm.coordsChar({ left:e.clientX, top:e.clientY },'window'));
        }, captura);
      }
      cm.on('change', () => {
        const texto = cm.getValue();
        if (!cerrado && !lector && texto !== actual.current.valor) actual.current.cambiar(texto);
      });
      actualizarTitulos(root, idiomaActual.current);
      control.current = {
        foco: () => cm.focus(), linea: () => cm.getCursor().line + 1,
        ir(n) {
          const line = Math.min(cm.lastLine(),Math.max(0,n-1));
          cm.setCursor(line,0); cm.scrollIntoView({line,ch:0},80); cm.focus();
        },
      };
      if (salto.current?.ruta === ruta) {
        control.current.ir(salto.current.linea);
        salto.current = null;
      }
      observer = new ResizeObserver(() => { if (!cerrado && root.clientWidth) cm.refresh(); });
      observer.observe(root);
      cm.refresh();
    }).catch(() => { if (!cerrado) fallo(true); });
    return () => {
      cerrado = true;
      eventos.abort();
      observer?.disconnect();
      control.current = null;
      editor.current?.cleanup();
      editor.current?.toTextArea();
      editor.current = null;
      root.replaceChildren();
    };
  }, [control, lector, salto, ruta, proyecto]);

  return error ? <textarea aria-label={tr("Markdown (texto sin formato)")} className="h-5/6 w-full text-navy-700"
    value={valor} readOnly={lector} onChange={e => cambiar(e.target.value)}/> :
    <>
      <div ref={host} className="latex-markdown" aria-label={tr("Editor Markdown")}/>
      {solicitud && !lector && <ImagenMarkdown proyecto={proyecto} solicitud={solicitud} cerrar={() => {
        abrir(undefined); requestAnimationFrame(() => control.current?.foco());
      }}/>}
    </>;
}
