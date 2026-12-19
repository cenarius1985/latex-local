'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import CodeMirror from '@uiw/react-codemirror';
import { EditorView, keymap } from '@codemirror/view';
import { EditorState, type Extension } from '@codemirror/state';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { searchKeymap, highlightSelectionMatches } from '@codemirror/search';
import { autocompletion, closeBrackets, closeBracketsKeymap, type CompletionContext } from '@codemirror/autocomplete';
import { lineNumbers, highlightActiveLine } from '@codemirror/view';
import { StreamLanguage } from '@codemirror/language';
import { stex } from '@codemirror/legacy-modes/mode/stex';
import { plan as planDeAcentos, hints as sugerenciasLatex } from '@latex-local/latex-logic';
import type { Completion } from '@codemirror/autocomplete';
import type { PlanAcentos } from './tipos';
import ArbolArchivos, { type Entrada } from './ArbolArchivos';
import VisorPdf from './VisorPdf';
import DialogoAcentos from './DialogoAcentos';
import { api, csrfToken } from '@/lib/client/api';

interface DocAbierto {
  contenido: string;
  revision: string;
  sucio: boolean;
}

interface Diagnostico {
  file?: string;
  line?: number;
  message: string;
  severity: 'error' | 'warning';
}

type Vista = 'editor' | 'ambos' | 'pdf';

/* Reparto de los tres paneles: ancho del árbol en píxeles y parte del ancho
   restante que ocupa el editor (el resto es el PDF). El navegador lo recuerda. */
interface Disposicion {
  arbol: number;
  proporcion: number;
  vista: Vista;
}

const CLAVE_DISPOSICION = 'latex-local.editor.disposicion';
const ANCHO_DIVISOR = 12;
const ANCHO_ARBOL_MIN = 160;
const ANCHO_ARBOL_MAX = 480;
const ANCHO_PANEL_MIN = 240;
const VISTAS: Array<[Vista, string]> = [
  ['editor', 'Editor'],
  ['ambos', 'Editor + PDF'],
  ['pdf', 'PDF'],
];

const acotar = (valor: number, min: number, max: number) => Math.min(max, Math.max(min, valor));

const numero = (valor: unknown) => (typeof valor === 'number' && Number.isFinite(valor) ? valor : null);

function leerDisposicion(): Disposicion {
  try {
    const guardado = JSON.parse(localStorage.getItem(CLAVE_DISPOSICION) ?? '{}') as Partial<Record<keyof Disposicion, unknown>>;
    return {
      arbol: acotar(numero(guardado.arbol) ?? 260, ANCHO_ARBOL_MIN, ANCHO_ARBOL_MAX),
      proporcion: acotar(numero(guardado.proporcion) ?? 0.5, 0.15, 0.85),
      vista: VISTAS.some(([v]) => v === guardado.vista) ? (guardado.vista as Vista) : 'ambos',
    };
  } catch {
    return { arbol: 260, proporcion: 0.5, vista: 'ambos' };
  }
}

const esTexto = (ruta: string) => /\.(tex|bib|sty|cls|txt|md|cfg|def|ins|dtx|tikz|csv|json|bst|bbl)$/i.test(ruta);

const extensiones: Extension[] = [
  lineNumbers(),
  highlightActiveLine(),
  highlightSelectionMatches(),
  history(),
  closeBrackets(),
  EditorView.lineWrapping,
  keymap.of([...closeBracketsKeymap, ...defaultKeymap, ...historyKeymap, ...searchKeymap]),
  StreamLanguage.define(stex),
  autocompletion({ override: [fuente] }),
];

// Autocompletado con la lógica portada del proyecto original (latex-logic).
function fuente(contexto: CompletionContext) {
  const linea = contexto.state.doc.lineAt(contexto.pos);
  const antes = linea.text.slice(0, contexto.pos - linea.from);
  const m = antes.match(/\\([A-Za-z]*)$/);
  if (!m) return null;
  const inicio = contexto.pos - m[0].length;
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
      const texto = item.text;
      const offset = texto.indexOf('{}');
      vista.dispatch({
        changes: { from: de, to: a, insert: texto },
        selection: { anchor: de + (offset >= 0 ? offset + 1 : texto.length) },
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

export default function Editor(props: { nombre: string }) {
  const { nombre } = props;
  const proyectoCod = encodeURIComponent(nombre);
  const [archivos, setArchivos] = useState<Entrada[]>([]);
  const [abiertas, setAbiertas] = useState<string[]>([]);
  const [docs, setDocs] = useState<Record<string, DocAbierto>>({});
  const [actual, setActual] = useState('');
  const [log, setLog] = useState('');
  const [diagnosticos, setDiagnosticos] = useState<Diagnostico[]>([]);
  const [compilando, setCompilando] = useState(false);
  const [pdfClave, setPdfClave] = useState(() => Date.now());
  const [hayPdf, setHayPdf] = useState(false);
  const [irAPdf, setIrAPdf] = useState<{ pagina: number; x: number; y: number } | null>(null);
  const [conflicto, setConflicto] = useState<{ ruta: string; borrador: string; servidor: string; revision: string } | null>(null);
  const [planAcentos, setPlanAcentos] = useState<PlanAcentos | null>(null);
  const [aviso, setAviso] = useState<{ mensaje: string; tipo: 'error' | 'ok' } | null>(null);
  const [config, setConfig] = useState<{ engine: string; mode: string; main_file: string } | null>(null);
  const [politica, setPolitica] = useState('apagado');
  // Vista previa en vivo: al guardar, el PDF se recompila solo en segundo
  // plano sin bloquear la edición (compilación con espera +cola).
  const [autoPdf, setAutoPdf] = useState(
    () => (typeof window === 'undefined' ? true : localStorage.getItem('latex-autopdf') !== '0')
  );
  const [autoActualizando, setAutoActualizando] = useState(false);
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);
  const vistas = useRef<Record<string, EditorView>>({});
  const commitAutoEnMarcha = useRef(false);
  const compilandoRef = useRef(false);
  const autoPendiente = useRef(false);
  const autoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rejillaRef = useRef<HTMLDivElement>(null);
  const arrastre = useRef<{ divisor: 'arbol' | 'pdf'; izquierda: number; ancho: number } | null>(null);
  const [disposicion, setDisposicion] = useState<Disposicion>({ arbol: 260, proporcion: 0.5, vista: 'ambos' });
  const [arrastrando, setArrastrando] = useState(false);

  // El reparto guardado se aplica tras el primer dibujo: así coincide con el HTML
  // del servidor y no hay desajuste de hidratación.
  useEffect(() => {
    setDisposicion(leerDisposicion());
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(CLAVE_DISPOSICION, JSON.stringify(disposicion));
    } catch {
      /* sin almacenamiento en el navegador: se usa el reparto por defecto */
    }
  }, [disposicion]);

  const notificar = useCallback((mensaje: string, tipo: 'error' | 'ok') => {
    setAviso({ mensaje, tipo });
    setTimeout(() => setAviso(null), 5000);
  }, []);

  async function cargarArchivos() {
    try {
      const lista = await api<Entrada[]>(`/api/motor/projects/${proyectoCod}/files`);
      setArchivos(lista);
      const cfg = await api<Record<string, string>>(`/api/motor/projects/${proyectoCod}/config`);
      setConfig({ engine: cfg.engine as string, mode: cfg.mode as string, main_file: cfg.main_file as string });
      const listaProyectos = await api<{ proyectos: Array<{ nombre: string; auto_commit: string }> }>('/api/proyectos');
      setPolitica(listaProyectos.proyectos.find((p) => p.nombre === nombre)?.auto_commit ?? 'apagado');
    } catch (error) {
      notificar(error instanceof Error ? error.message : 'No se pudieron cargar los archivos', 'error');
    }
  }

  useEffect(() => {
    cargarArchivos();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nombre]);

  const abrir = useCallback(
    async (ruta: string) => {
      if (!esTexto(ruta)) {
        window.open(`/api/motor/projects/${proyectoCod}/raw/${ruta.split('/').map(encodeURIComponent).join('/')}`, '_blank');
        return;
      }
      setActual(ruta);
      if (docs[ruta]) return;
      try {
        const contenido = await api<{ content: string; revision: string }>(
          `/api/motor/projects/${proyectoCod}/files/${ruta.split('/').map(encodeURIComponent).join('/')}`
        );
        setDocs((prev) => ({ ...prev, [ruta]: { contenido: contenido.content, revision: contenido.revision, sucio: false } }));
        setAbiertas((prev) => (prev.includes(ruta) ? prev : [...prev, ruta]));
      } catch (error) {
        notificar(error instanceof Error ? error.message : 'No se pudo abrir el archivo', 'error');
      }
    },
    [docs, proyectoCod, notificar]
  );

  useEffect(() => {
    if (!actual && archivos.length) {
      const principal = config?.main_file ?? 'main.tex';
      abrir(archivos.some((a) => a.path === principal) ? principal : archivos[0].path);
    }
  }, [archivos, actual, config, abrir]);

  async function guardar(ruta: string, contenido: string, revision: string) {
    try {
      const respuesta = await fetch(`/api/motor/projects/${proyectoCod}/files/${ruta.split('/').map(encodeURIComponent).join('/')}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'x-csrf': csrfToken() },
        body: JSON.stringify({ content: contenido, revision }),
      });
      if (respuesta.status === 409) {
        const estado = await api<{ content: string; revision: string }>(
          `/api/motor/projects/${proyectoCod}/file-state?file=${encodeURIComponent(ruta)}`
        );
        setConflicto({ ruta, borrador: contenido, servidor: estado.content, revision: estado.revision });
        return;
      }
      const cuerpo = await respuesta.json();
      if (!respuesta.ok) throw new Error(String(cuerpo.detail ?? respuesta.status));
      setDocs((prev) => ({ ...prev, [ruta]: { contenido, revision: cuerpo.revision, sucio: false } }));
      if (politica === 'por_cambios') commitAutomatico('guardado');
      // Vista previa en vivo: guardado correcto → PDF se actualiza solo.
      programarAutoPdf();
    } catch (error) {
      notificar(error instanceof Error ? error.message : 'No se pudo guardar', 'error');
    }
  }

  function alCambiar(ruta: string, valor: string) {
    setDocs((prev) => {
      const doc = prev[ruta];
      if (!doc) return prev;
      return { ...prev, [ruta]: { ...doc, contenido: valor, sucio: true } };
    });
    if (temporizador.current) clearTimeout(temporizador.current);
    temporizador.current = setTimeout(() => {
      setDocs((prev) => {
        const doc = prev[ruta];
        if (doc?.sucio) guardar(ruta, doc.contenido, doc.revision);
        return prev;
      });
    }, 1200);
  }

  async function guardarAhora() {
    const doc = docs[actual];
    if (doc?.sucio) await guardar(actual, doc.contenido, doc.revision);
  }

  /* Commit automático según la política del proyecto (RF-E2-03). */
  async function commitAutomatico(motivo: string) {
    if (politica === 'apagado' || commitAutoEnMarcha.current) return;
    commitAutoEnMarcha.current = true;
    try {
      await api(`/api/git/${proyectoCod}`, {
        method: 'POST',
        body: JSON.stringify({ accion: 'commit', mensaje: `cambios al ${motivo}`, automatico: true }),
      });
    } catch {
      /* sin Git activo o sin cambios: nada que hacer */
    } finally {
      commitAutoEnMarcha.current = false;
    }
  }

  // al_cerrar: al salir de la vista se pide el commit final.
  useEffect(() => {
    return () => {
      if (politica === 'al_cerrar') {
        navigator.sendBeacon?.(
          `/api/git/${proyectoCod}/auto`,
          new Blob([JSON.stringify({ motivo: 'cierre' })], { type: 'application/json' })
        );
      }
    };
  }, [politica, proyectoCod]);

  // Detecta ediciones externas al enfocar la ventana (RF-E1-16).
  useEffect(() => {
    async function verificar() {
      if (!actual || compilando) return;
      const doc = docsRef.current[actual];
      if (!doc) return;
      try {
        const estado = await api<{ revision: string }>(
          `/api/motor/projects/${proyectoCod}/file-state?file=${encodeURIComponent(actual)}`
        );
        if (estado.revision !== doc.revision && estado.revision !== 'missing') {
          const contenido = await api<{ content: string; revision: string }>(
            `/api/motor/projects/${proyectoCod}/files/${actual.split('/').map(encodeURIComponent).join('/')}`
          );
          setDocs((prev) => ({ ...prev, [actual]: { contenido: contenido.content, revision: contenido.revision, sucio: false } }));
          notificar('El archivo cambió en disco: se recargó desde la versión guardada.', 'ok');
        }
      } catch {
        /* sin conexión con el motor: nada que hacer */
      }
    }
    function enfocar() {
      verificar();
    }
    window.addEventListener('focus', enfocar);
    return () => window.removeEventListener('focus', enfocar);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actual]);

  const docsRef = useRef(docs);
  useEffect(() => {
    docsRef.current = docs;
  }, [docs]);

  // Atajos: Ctrl+S guardar; Ctrl+Alt+Clic en el texto → SyncTeX directo.
  useEffect(() => {
    function teclado(evento: KeyboardEvent) {
      if ((evento.ctrlKey || evento.metaKey) && evento.key.toLowerCase() === 's') {
        evento.preventDefault();
        guardarAhora();
      }
    }
    window.addEventListener('keydown', teclado);
    return () => window.removeEventListener('keydown', teclado);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  });

  async function sinctexDirecto(evento: React.MouseEvent) {
    const vista = vistas.current[actual];
    if (!vista || !evento.ctrlKey || !evento.altKey) return;
    const pos = vista.posAtCoords({ x: evento.clientX, y: evento.clientY });
    if (pos == null) return;
    const linea = vista.state.doc.lineAt(pos);
    const ruta = actual;
    try {
      const destino = await api<{ page: number; x: number; y: number }>(
        `/api/motor/projects/${proyectoCod}/synctex/forward`,
        { method: 'POST', body: JSON.stringify({ file: ruta, line: linea.number, column: pos - linea.from }) }
      );
      setIrAPdf({ pagina: destino.page, x: destino.x, y: destino.y });
    } catch (error) {
      notificar(error instanceof Error ? error.message : 'SyncTeX falló', 'error');
    }
  }

  async function sinctexInverso(pagina: number, x: number, y: number) {
    try {
      const destino = await api<{ path: string; line: number }>(
        `/api/motor/projects/${proyectoCod}/synctex/inverse`,
        { method: 'POST', body: JSON.stringify({ page: pagina, x, y }) }
      );
      await abrir(destino.path);
      setTimeout(() => {
        const vista = vistas.current[destino.path];
        if (!vista) return;
        const doc = vista.state.doc;
        const numero = Math.min(destino.line, doc.lines);
        const linea = doc.line(numero);
        vista.dispatch({ selection: { anchor: linea.from }, effects: EditorView.scrollIntoView(linea.from, { y: 'center' }) });
        vista.focus();
      }, 250);
    } catch (error) {
      notificar(error instanceof Error ? error.message : 'SyncTeX falló', 'error');
    }
  }

  async function compilar(silencioso = false) {
    if (compilandoRef.current) {
      // Ya hay una compilación: la última versión guardada se procesa después.
      if (silencioso) autoPendiente.current = true;
      return;
    }
    compilandoRef.current = true;
    if (silencioso) setAutoActualizando(true);
    else setCompilando(true);
    setLog('');
    setDiagnosticos([]);
    try {
      const respuesta = await fetch(`/api/motor/projects/${proyectoCod}/compile/stream`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-csrf': csrfToken() },
        body: JSON.stringify({}),
      });
      if (!respuesta.ok || !respuesta.body) {
        // Motor ocupado u otro fallo de arranque: en vivo queda pendiente y
        // se reintenta cuando la pasada actual termine.
        if (silencioso) autoPendiente.current = true;
        throw new Error('No se pudo iniciar la compilación');
      }
      const lector = respuesta.body.getReader();
      const decodificador = new TextDecoder();
      let buffer = '';
      while (true) {
        const { done, value } = await lector.read();
        if (done) break;
        buffer += decodificador.decode(value, { stream: true });
        const partes = buffer.split('\n\n');
        buffer = partes.pop() ?? '';
        for (const parte of partes) {
          const linea = parte.trim();
          if (!linea.startsWith('data: ')) continue;
          const evento = JSON.parse(linea.slice(6));
          if (evento.type === 'line') setLog((prev) => prev + evento.text + '\n');
          if (evento.type === 'result') {
            setLog(evento.log);
            setDiagnosticos(evento.diagnostics ?? []);
            if (evento.success) {
              setPdfClave(Date.now());
              setHayPdf(true);
              if (!silencioso) notificar(`Compilado en ${evento.duration.toFixed(1)} s`, 'ok');
            } else if (!silencioso) {
              notificar('La compilación falló: revisa los errores. El PDF anterior se conserva.', 'error');
            }
          }
        }
      }
    } catch (error) {
      if (!silencioso) notificar(error instanceof Error ? error.message : 'Compilación fallida', 'error');
    } finally {
      compilandoRef.current = false;
      if (silencioso) setAutoActualizando(false);
      else setCompilando(false);
      // Mientras compilaba hubo más guardados: una pasada más con lo último.
      if (silencioso && autoPendiente.current) {
        autoPendiente.current = false;
        setTimeout(() => compilar(true), 300);
      }
    }
  }

  /* Vista previa en vivo: después de cada guardado se recompila en segundo
     plano, con una espera corta para agrupar escrituras en ráfaga. Si el
     motor está ocupado (409), queda pendiente para la siguiente pasada. */
  function programarAutoPdf() {
    if (!autoPdf) return;
    if (autoTimer.current) clearTimeout(autoTimer.current);
    autoTimer.current = setTimeout(() => compilar(true), 1200);
  }

  async function renombrar(de: string, a: string) {
    const doc = docs[de];
    try {
      const revision = doc ? doc.revision : (await api<{ revision: string }>(`/api/motor/projects/${proyectoCod}/file-state?file=${encodeURIComponent(de)}`)).revision;
      await api(`/api/motor/projects/${proyectoCod}/rename`, {
        method: 'POST',
        body: JSON.stringify({ from: de, to: a, revision }),
      });
      notificar(`Renombrado a ${a}`, 'ok');
      await cargarArchivos();
    } catch (error) {
      notificar(error instanceof Error ? error.message : 'No se pudo renombrar', 'error');
    }
  }

  async function eliminar(ruta: string) {
    const doc = docs[ruta];
    try {
      const revision = doc
        ? doc.revision
        : (await api<{ revision: string }>(`/api/motor/projects/${proyectoCod}/file-state?file=${encodeURIComponent(ruta)}`)).revision;
      await fetch(
        `/api/motor/projects/${proyectoCod}/files/${ruta.split('/').map(encodeURIComponent).join('/')}?revision=${encodeURIComponent(revision)}`,
        { method: 'DELETE', headers: { 'x-csrf': csrfToken() } }
      );
      setAbiertas((prev) => prev.filter((r) => r !== ruta));
      setDocs((prev) => {
        const copia = { ...prev };
        delete copia[ruta];
        return copia;
      });
      if (actual === ruta) setActual('');
      notificar('Eliminado: la versión anterior queda en el historial.', 'ok');
      await cargarArchivos();
    } catch (error) {
      notificar(error instanceof Error ? error.message : 'No se pudo eliminar', 'error');
    }
  }

  async function crearArchivo() {
    const ruta = prompt('Ruta del archivo nuevo:', 'capitulo1.tex');
    if (!ruta) return;
    try {
      await fetch(`/api/motor/projects/${proyectoCod}/files/${ruta.split('/').map(encodeURIComponent).join('/')}`, {
        method: 'POST',
        headers: { 'x-csrf': csrfToken() },
      });
      await cargarArchivos();
      abrir(ruta);
    } catch (error) {
      notificar(error instanceof Error ? error.message : 'No se pudo crear', 'error');
    }
  }

  function convertirAcentos() {
    const doc = docs[actual];
    if (!doc || !esTexto(actual)) {
      notificar('Abre un archivo .tex para convertir sus acentos.', 'error');
      return;
    }
    const plan = planDeAcentos(doc.contenido);
    setPlanAcentos({ ruta: actual, plan });
  }

  async function aplicarAcentos() {
    const { ruta, plan } = planAcentos!;
    const doc = docs[ruta];
    if (!doc || doc.contenido !== plan.before) {
      notificar('El archivo cambió desde la vista previa. Vuelve a convertir.', 'error');
      return;
    }
    let contenido = doc.contenido;
    for (const edit of plan.edits.slice().reverse()) {
      contenido = contenido.slice(0, edit.from) + edit.text + contenido.slice(edit.to);
    }
    await guardar(ruta, contenido, doc.revision);
    setPlanAcentos(null);
    notificar(`${plan.edits.length} acentos convertidos y guardados.`, 'ok');
  }

  /* Arrastre de los divisores: el puntero queda capturado por el divisor, así el
     movimiento se sigue aunque pase por encima del editor o del PDF. */
  function alBajarDivisor(evento: React.PointerEvent<HTMLDivElement>, divisor: 'arbol' | 'pdf') {
    const caja = rejillaRef.current?.getBoundingClientRect();
    if (!caja) return;
    evento.preventDefault();
    evento.currentTarget.setPointerCapture(evento.pointerId);
    arrastre.current = { divisor, izquierda: caja.left, ancho: caja.width };
    setArrastrando(true);
  }

  function alMoverDivisor(evento: React.PointerEvent<HTMLDivElement>) {
    const estado = arrastre.current;
    if (!estado) return;
    const x = evento.clientX - estado.izquierda;
    setDisposicion((actual) => {
      if (estado.divisor === 'arbol') {
        const maximo = Math.min(ANCHO_ARBOL_MAX, estado.ancho - ANCHO_DIVISOR - ANCHO_PANEL_MIN);
        return { ...actual, arbol: acotar(x, ANCHO_ARBOL_MIN, maximo) };
      }
      // Lo que se reparte es lo que queda a la derecha del árbol; el puntero está
      // en el centro del divisor.
      const repartible = estado.ancho - actual.arbol - ANCHO_DIVISOR * 2;
      const parte = (x - actual.arbol - ANCHO_DIVISOR * 1.5) / repartible;
      return { ...actual, proporcion: acotar(parte, ANCHO_PANEL_MIN / repartible, 1 - ANCHO_PANEL_MIN / repartible) };
    });
  }

  function alSoltarDivisor(evento: React.PointerEvent<HTMLDivElement>) {
    if (!arrastre.current) return;
    arrastre.current = null;
    setArrastrando(false);
    if (evento.currentTarget.hasPointerCapture(evento.pointerId)) {
      evento.currentTarget.releasePointerCapture(evento.pointerId);
    }
  }

  function ajustarConTeclado(divisor: 'arbol' | 'pdf', direccion: -1 | 1) {
    setDisposicion((actual) =>
      divisor === 'arbol'
        ? { ...actual, arbol: acotar(actual.arbol + direccion * 20, ANCHO_ARBOL_MIN, ANCHO_ARBOL_MAX) }
        : { ...actual, proporcion: acotar(actual.proporcion + direccion * 0.05, 0.15, 0.85) }
    );
  }

  function divisor(tipo: 'arbol' | 'pdf', etiqueta: string) {
    return (
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={etiqueta}
        aria-valuenow={Math.round(tipo === 'arbol' ? arbol : proporcion * 100)}
        tabIndex={0}
        title="Arrastra para cambiar el ancho"
        onPointerDown={(e) => alBajarDivisor(e, tipo)}
        onPointerMove={alMoverDivisor}
        onPointerUp={alSoltarDivisor}
        onPointerCancel={alSoltarDivisor}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') ajustarConTeclado(tipo, -1);
          if (e.key === 'ArrowRight') ajustarConTeclado(tipo, 1);
        }}
        className="group hidden cursor-col-resize touch-none items-center justify-center xl:flex"
      >
        <div
          className={`h-16 w-1 rounded-full transition-colors ${
            arrastrando ? 'bg-brand-400' : 'bg-gray-200 group-hover:bg-brand-400 dark:bg-white/20'
          }`}
        />
      </div>
    );
  }

  const docActual = docs[actual];
  const { arbol, proporcion, vista } = disposicion;
  // Las columnas viajan en una variable: un estilo en línea directo pisaría la
  // pila de una sola columna de móvil y tablet.
  const columnas =
    vista === 'pdf'
      ? 'minmax(0, 1fr)'
      : vista === 'editor'
        ? `${arbol}px ${ANCHO_DIVISOR}px minmax(0, 1fr)`
        : `${arbol}px ${ANCHO_DIVISOR}px minmax(${ANCHO_PANEL_MIN}px, ${proporcion}fr) ${ANCHO_DIVISOR}px minmax(${ANCHO_PANEL_MIN}px, ${1 - proporcion}fr)`;

  return (
    <>
      <div className={`flex h-full flex-col pt-3 ${arrastrando ? 'select-none' : ''}`} onClick={sinctexDirecto}>
        <div className="mb-4 flex shrink-0 flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold text-navy-700 dark:text-white">{nombre}</h1>
            {config ? (
              <span className="rounded-full bg-brand-50 px-3 py-1 text-xs font-medium text-brand-600">
                {config.main_file} · {config.engine} · {config.mode === 'final' ? 'final' : 'borrador'}
              </span>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div role="group" aria-label="Vista" className="flex rounded-xl border border-gray-300 p-0.5 dark:border-white/20">
              {VISTAS.map(([id, texto]) => (
                <button
                  key={id}
                  onClick={() => setDisposicion((actual) => ({ ...actual, vista: id }))}
                  aria-pressed={vista === id}
                  className={`rounded-[10px] px-3 py-1.5 text-sm font-medium transition ${
                    vista === id ? 'bg-brand-500 text-white' : 'text-navy-700 hover:bg-gray-100 dark:text-white dark:hover:bg-white/10'
                  }`}
                >
                  {texto}
                </button>
              ))}
            </div>
            <button onClick={guardarAhora} className="rounded-xl border border-gray-300 px-4 py-2 text-sm font-medium text-navy-700 hover:bg-gray-100 dark:border-white/20 dark:text-white dark:hover:bg-white/10">
              Guardar (Ctrl+S)
            </button>
            <button onClick={convertirAcentos} className="rounded-xl border border-gray-300 px-4 py-2 text-sm font-medium text-navy-700 hover:bg-gray-100 dark:border-white/20 dark:text-white dark:hover:bg-white/10">
              Convertir acentos
            </button>
            <Link href={`/proyectos/${proyectoCod}/referencias`} className="rounded-xl border border-gray-300 px-4 py-2 text-sm font-medium text-navy-700 hover:bg-gray-100 dark:border-white/20 dark:text-white dark:hover:bg-white/10">
              Referencias
            </Link>
            <Link href={`/proyectos/${proyectoCod}/historial`} className="rounded-xl border border-gray-300 px-4 py-2 text-sm font-medium text-navy-700 hover:bg-gray-100 dark:border-white/20 dark:text-white dark:hover:bg-white/10">
              Historial
            </Link>
            <Link href={`/proyectos/${proyectoCod}/git`} className="rounded-xl border border-gray-300 px-4 py-2 text-sm font-medium text-navy-700 hover:bg-gray-100 dark:border-white/20 dark:text-white dark:hover:bg-white/10">
              Git
            </Link>
            <Link href={`/proyectos/${proyectoCod}/tablero`} className="rounded-xl border border-gray-300 px-4 py-2 text-sm font-medium text-navy-700 hover:bg-gray-100 dark:border-white/20 dark:text-white dark:hover:bg-white/10">
              Tablero
            </Link>
            <Link href={`/proyectos/${proyectoCod}/ia`} className="rounded-xl border border-gray-300 px-4 py-2 text-sm font-medium text-navy-700 hover:bg-gray-100 dark:border-white/20 dark:text-white dark:hover:bg-white/10">
              IA
            </Link>
            <button
              onClick={async () => {
                const nombrePlantilla = prompt('Nombre de la plantilla a crear desde este proyecto:', nombre + ' (plantilla)');
                if (!nombrePlantilla) return;
                try {
                  await api('/api/plantillas', {
                    method: 'POST',
                    body: JSON.stringify({ accion: 'desde-proyecto', proyecto: nombre, nombre: nombrePlantilla }),
                  });
                  notificar('Proyecto guardado como plantilla. Está en la página Plantillas.', 'ok');
                } catch (error) {
                  notificar(error instanceof Error ? error.message : 'No se pudo crear la plantilla', 'error');
                }
              }}
              className="rounded-xl border border-gray-300 px-4 py-2 text-sm font-medium text-navy-700 hover:bg-gray-100 dark:border-white/20 dark:text-white dark:hover:bg-white/10"
              title="Guardar este proyecto como plantilla reutilizable"
            >
              ★ Plantilla
            </button>
            <label
              title="Vista previa en vivo: al dejar de escribir, el PDF se recompila solo en segundo plano"
              className={`flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-2 text-sm font-medium transition ${
                autoPdf
                  ? 'border-brand-200 bg-brand-50 text-brand-600 dark:border-brand-500/30 dark:bg-navy-800'
                  : 'border-gray-300 text-gray-500 dark:border-white/20 dark:text-white/60'
              }`}
            >
              <input
                type="checkbox"
                checked={autoPdf}
                onChange={(e) => {
                  setAutoPdf(e.target.checked);
                  localStorage.setItem('latex-autopdf', e.target.checked ? '1' : '0');
                  if (e.target.checked) programarAutoPdf();
                }}
                className="accent-brand-500"
              />
              Auto
            </label>
            <button
              onClick={() => compilar()}
              disabled={compilando}
              className="rounded-xl bg-brand-500 px-5 py-2 text-sm font-medium text-white transition hover:bg-brand-600 disabled:opacity-60"
            >
              {compilando ? 'Compilando…' : 'Compilar'}
            </button>
          </div>
        </div>

        {/* Los tres paneles llenan el hueco entre la barra de acciones y el pie, con
            divisores arrastrables en escritorio; en móvil y tablet se apilan. */}
        <div
          ref={rejillaRef}
          className="grid min-h-0 flex-1 grid-cols-1 gap-4 xl:auto-rows-[minmax(360px,1fr)] xl:gap-0 xl:grid-cols-[var(--columnas)]"
          style={{ '--columnas': columnas } as React.CSSProperties}
        >
          <div
            className={`${vista === 'pdf' ? 'hidden' : ''} h-[68vh] min-w-0 rounded-2xl bg-white p-3 shadow-xl shadow-shadow-500 dark:!bg-navy-700 dark:shadow-none xl:h-auto`}
          >
            <div className="mb-2 flex gap-2">
              <button onClick={crearArchivo} className="w-full rounded-lg bg-gray-100 px-2 py-1.5 text-xs font-medium text-navy-700 hover:bg-gray-200 dark:bg-white/10 dark:text-white">
                + Archivo
              </button>
            </div>
            <ArbolArchivos
              proyecto={nombre}
              archivos={archivos}
              actual={actual}
              onAbrir={abrir}
              onRecargar={cargarArchivos}
              onAviso={notificar}
              renombrar={renombrar}
              eliminar={eliminar}
              esTexto={esTexto}
            />
          </div>

          {vista !== 'pdf' ? divisor('arbol', 'Ancho del árbol de archivos') : null}

          <div
            className={`${vista === 'pdf' ? 'hidden' : ''} h-[68vh] min-w-0 rounded-2xl bg-white p-3 shadow-xl shadow-shadow-500 dark:!bg-navy-700 dark:shadow-none xl:h-auto`}
          >
            <div className="mb-2 flex gap-1 overflow-x-auto">
              {abiertas.map((ruta) => (
                <button
                  key={ruta}
                  onClick={() => setActual(ruta)}
                  className={`whitespace-nowrap rounded-lg px-3 py-1 text-xs ${
                    actual === ruta
                      ? 'bg-brand-500 text-white'
                      : 'bg-gray-100 text-navy-700 hover:bg-gray-200 dark:bg-white/10 dark:text-white/80'
                  }`}
                >
                  {ruta.split('/').pop()}
                  {docs[ruta]?.sucio ? ' •' : ''}
                  <span
                    role="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setAbiertas((prev) => prev.filter((r) => r !== ruta));
                      if (actual === ruta) setActual('');
                    }}
                    className="ml-2 opacity-60 hover:opacity-100"
                  >
                    ×
                  </span>
                </button>
              ))}
            </div>
            {docActual ? (
              <CodeMirror
                value={docActual.contenido}
                height="calc(100% - 2.5rem)"
                extensions={extensiones}
                theme="light"
                basicSetup={false}
                onCreateEditor={(vista) => {
                  vistas.current[actual] = vista;
                }}
                onChange={(valor) => alCambiar(actual, valor)}
                style={{ height: 'calc(100% - 2.5rem)', fontSize: 14 }}
              />
            ) : (
              <div className="flex h-full items-center justify-center text-sm text-gray-500 dark:text-white/60">
                Abre un archivo del árbol para editarlo.
              </div>
            )}
          </div>

          {vista === 'ambos' ? divisor('pdf', 'Ancho del PDF') : null}

          <div
            className={`${vista === 'editor' ? 'hidden' : ''} h-[68vh] min-w-0 rounded-2xl bg-white p-3 shadow-xl shadow-shadow-500 dark:!bg-navy-700 dark:shadow-none xl:h-auto`}
          >
            <VisorPdf
              proyecto={nombre}
              clave={pdfClave}
              irA={irAPdf}
              onDobleClic={(pagina, x, y) => sinctexInverso(pagina, x, y)}
            />
          </div>
        </div>
      </div>

      {/* Debajo de los paneles y fuera de su alto fijo: no los encoge, la zona se
          desplaza para verlo. */}
      {log || diagnosticos.length ? (
        <div className="mt-4 rounded-2xl bg-white p-4 shadow-xl shadow-shadow-500 dark:!bg-navy-700 dark:shadow-none">
          {diagnosticos.length ? (
            <div className="mb-3">
              <h4 className="mb-2 text-sm font-bold text-navy-700 dark:text-white">Diagnósticos</h4>
              <ul className="max-h-40 overflow-y-auto text-xs">
                {diagnosticos.map((d, i) => (
                  <li key={i} className={d.severity === 'error' ? 'text-error-600' : 'text-amber-600'}>
                    {d.file ? `${d.file}:${d.line ?? '?'} · ` : ''}{d.message}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <details>
            <summary className="cursor-pointer text-sm font-bold text-navy-700 dark:text-white">Registro de latexmk</summary>
            <pre className="mt-2 max-h-64 overflow-auto text-xs text-gray-600 dark:text-white/70">{log}</pre>
          </details>
        </div>
      ) : null}

      {conflicto ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-3xl rounded-2xl bg-white p-6 shadow-2xl dark:!bg-navy-700">
            <h3 className="mb-1 text-xl font-bold text-navy-700 dark:text-white">El archivo cambió en disco</h3>
            <p className="mb-4 text-sm text-gray-600 dark:text-gray-400">
              <code>{conflicto.ruta}</code> se modificó mientras lo editabas. Nada se sobrescribió: compara ambas
              versiones y elige cuál conservar.
            </p>
            <div className="mb-4 grid grid-cols-2 gap-3">
              <div>
                <p className="mb-1 text-xs font-bold text-navy-700 dark:text-white">Tu borrador</p>
                <pre className="h-64 overflow-auto rounded-lg bg-gray-100 p-2 text-xs dark:bg-navy-800 dark:text-white/80">{conflicto.borrador}</pre>
              </div>
              <div>
                <p className="mb-1 text-xs font-bold text-navy-700 dark:text-white">Versión en disco</p>
                <pre className="h-64 overflow-auto rounded-lg bg-gray-100 p-2 text-xs dark:bg-navy-800 dark:text-white/80">{conflicto.servidor}</pre>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => {
                  setDocs((prev) => ({ ...prev, [conflicto.ruta]: { contenido: conflicto.servidor, revision: conflicto.revision, sucio: false } }));
                  setConflicto(null);
                }}
                className="rounded-xl border border-gray-300 px-4 py-2 text-sm text-navy-700 dark:border-white/20 dark:text-white"
              >
                Conservar la de disco
              </button>
              <button
                onClick={async () => {
                  const revision = conflicto.revision;
                  setConflicto(null);
                  await guardar(conflicto.ruta, conflicto.borrador, revision);
                }}
                className="rounded-xl bg-brand-500 px-4 py-2 text-sm font-medium text-white"
              >
                Guardar mi borrador
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <DialogoAcentos
        plan={planAcentos}
        onCerrar={() => setPlanAcentos(null)}
        onAplicar={aplicarAcentos}
      />

      {/* Aviso flotante: no desplaza ni encoge los paneles. */}
      {aviso ? (
        <div
          role="status"
          className={`fixed bottom-6 right-6 z-[60] max-w-md rounded-xl px-4 py-3 text-sm shadow-xl shadow-shadow-500 ${
            aviso.tipo === 'error' ? 'bg-error-100 text-error-600' : 'bg-white text-brand-600'
          }`}
        >
          {aviso.mensaje}
        </div>
      ) : null}
    </>
  );
}
