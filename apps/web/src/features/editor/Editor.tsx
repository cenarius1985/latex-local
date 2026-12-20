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
import { aplicarGuardado, encolarGuardado, interpretarGuardado, type ColaDeGuardado, type DocAbierto, type ResultadoGuardado } from './guardado';
import ArbolArchivos, { type Entrada } from './ArbolArchivos';
import BuscadorProyecto from './BuscadorProyecto';
import VisorPdf from './VisorPdf';
import DialogoAcentos from './DialogoAcentos';
import PanelAsistente, { type Diagnostico as DiagPanel, type ProveedorLite } from './PanelAsistente';
import { api, csrfToken } from '@/lib/client/api';
import { avisoError, avisoErrorGuardado, avisoGuardado, avisoNadaQueGuardar } from '@/lib/client/avisos';
import { abiertosARecargar, archivoInicial, type Mencion } from '@/lib/client/archivos';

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

/* El modo nocturno del template vive en body.dark (icono luna/sol del navbar):
   el editor lo sigue con esta marca, reactiva al conmutador. */
function useModoNocturno(): boolean {
  const [nocturno, setNocturno] = useState(false);
  useEffect(() => {
    const actualizar = () => setNocturno(document.body.classList.contains('dark'));
    actualizar();
    const observador = new MutationObserver(actualizar);
    observador.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    return () => observador.disconnect();
  }, []);
  return nocturno;
}

const esTexto = (ruta: string) => /\.(tex|bib|sty|cls|txt|md|cfg|def|ins|dtx|tikz|csv|json|bst|bbl)$/i.test(ruta);

/** Título del diálogo de propuesta; avisa cuando contestó el respaldo de la cadena. */
const tituloPropuesta = (titulo: string, respuesta: { por_respaldo?: boolean; proveedor_usado?: string }) =>
  respuesta.por_respaldo
    ? `${titulo} · respondió el proveedor de respaldo (${respuesta.proveedor_usado ?? 'otro proveedor'})`
    : titulo;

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
  const nocturno = useModoNocturno();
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
  // Asistente editorial (PRD 00-20): panel de problemas + redacción asistida.
  const [panelAbierto, setPanelAbierto] = useState(false);
  const [enCurso, setEnCurso] = useState<string | null>(null);
  const [proveedoresIa, setProveedoresIa] = useState<ProveedorLite[]>([]);
  const [proveedorIa, setProveedorIa] = useState('');
  const [modeloIa, setModeloIa] = useState('');
  const [propuesta, setPropuesta] = useState<{ titulo: string; antes: string; despues: string; alAplicar: () => void } | null>(null);
  const [seleccion, setSeleccion] = useState<{ desde: number; hasta: number; texto: string; x: number; y: number } | null>(null);
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);
  const vistas = useRef<Record<string, EditorView>>({});
  const commitAutoEnMarcha = useRef(false);
  const compilandoRef = useRef(false);
  const autoPendiente = useRef(false);
  const autoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Un guardado en vuelo por archivo (ver encolarGuardado) y, como mucho, un
  // aviso de Ctrl+S abierto.
  const [guardadosEnCurso] = useState<ColaDeGuardado>(() => new Map());
  const avisoManualEnCurso = useRef(false);
  const rejillaRef = useRef<HTMLDivElement>(null);
  const arrastre = useRef<{ divisor: 'arbol' | 'pdf'; izquierda: number; ancho: number; arbol: number } | null>(null);
  const [disposicion, setDisposicion] = useState<Disposicion>({ arbol: 260, proporcion: 0.5, vista: 'ambos' });
  const [arrastrando, setArrastrando] = useState(false);
  // Búsqueda en todo el proyecto (por nombre y por contenido): panel propio.
  const [buscador, setBuscador] = useState(false);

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
      // Con carpetas: el listado trae también las carpetas (vacías incluidas) con type 'dir'.
      // Se pide con la configuración y se entregan juntos: con los archivos solos se abriría
      // el primer archivo por orden alfabético en vez del principal, que puede estar en una
      // subcarpeta (archivoInicial).
      const [lista, cfg] = await Promise.all([
        api<Entrada[]>(`/api/motor/projects/${proyectoCod}/files?folders=true`),
        api<Record<string, string>>(`/api/motor/projects/${proyectoCod}/config`),
      ]);
      setArchivos(lista);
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
      // Sin ningún archivo no se abre nada (abrir() manda a una pestaña nueva lo que no es de texto).
      const inicial = archivoInicial(archivos, config?.main_file);
      if (inicial) abrir(inicial);
    }
  }, [archivos, actual, config, abrir]);

  async function enviarGuardado(ruta: string, contenido: string, revision: string): Promise<ResultadoGuardado> {
    const resultado = await interpretarGuardado(
      fetch(`/api/motor/projects/${proyectoCod}/files/${ruta.split('/').map(encodeURIComponent).join('/')}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'x-csrf': csrfToken() },
        body: JSON.stringify({ content: contenido, revision }),
      }),
      () =>
        api<{ content: string; revision: string }>(
          `/api/motor/projects/${proyectoCod}/file-state?file=${encodeURIComponent(ruta)}`
        )
    );
    if (resultado.estado === 'conflicto') {
      setConflicto({ ruta, borrador: contenido, servidor: resultado.contenido, revision: resultado.revision });
    } else if (resultado.estado === 'guardado') {
      setDocs((prev) => aplicarGuardado(prev, ruta, contenido, resultado.revision));
      if (politica === 'por_cambios') commitAutomatico('guardado');
      // Vista previa en vivo: guardado correcto → PDF se actualiza solo.
      programarAutoPdf();
    }
    return resultado;
  }

  function guardar(ruta: string, contenido: string, revision: string) {
    return encolarGuardado(guardadosEnCurso, ruta, contenido, revision, enviarGuardado);
  }

  /* El guardado automático es silencioso cuando va bien (el punto de la
     pestaña desaparece); solo avisa si falla. */
  async function guardarAutomatico(ruta: string, contenido: string, revision: string) {
    const resultado = await guardar(ruta, contenido, revision);
    if (resultado.estado === 'error') notificar(resultado.mensaje, 'error');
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
        if (doc?.sucio) guardarAutomatico(ruta, doc.contenido, doc.revision);
        return prev;
      });
    }, 1200);
  }

  /* Guardar (botón o Ctrl+S): responde siempre con un aviso, tanto si acaba
     de escribir en disco como si el guardado automático ya lo había hecho. */
  async function guardarAhora() {
    const ruta = actual;
    const doc = docs[ruta];
    if (!doc) {
      avisoNadaQueGuardar();
      return;
    }
    // Un Ctrl+S repetido no apila avisos mientras termina el anterior.
    if (avisoManualEnCurso.current) return;
    avisoManualEnCurso.current = true;
    try {
      if (doc.sucio) {
        // Cada cambio reprograma el guardado automático: se cancela porque
        // este texto es justo el que se está enviando.
        if (temporizador.current) clearTimeout(temporizador.current);
        const resultado = await guardar(ruta, doc.contenido, doc.revision);
        if (resultado.estado === 'error') avisoErrorGuardado(resultado.mensaje);
        // En un conflicto no hay aviso: el diálogo de comparación ya lo explica.
        if (resultado.estado !== 'guardado') return;
      }
      avisoGuardado(ruta, doc.sucio, () => vistas.current[ruta]?.focus());
    } finally {
      avisoManualEnCurso.current = false;
    }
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

  // Atajos: Ctrl+S guardar; Ctrl+Mayús+F buscar en todo el proyecto (la búsqueda
  // del archivo abierto sigue siendo Ctrl+F); Ctrl+Alt+Clic en el texto → SyncTeX directo.
  useEffect(() => {
    function teclado(evento: KeyboardEvent) {
      if ((evento.ctrlKey || evento.metaKey) && evento.key.toLowerCase() === 's') {
        evento.preventDefault();
        guardarAhora();
      } else if ((evento.ctrlKey || evento.metaKey) && evento.shiftKey && evento.key.toLowerCase() === 'f') {
        evento.preventDefault();
        setBuscador(true);
      }
    }
    window.addEventListener('keydown', teclado);
    return () => window.removeEventListener('keydown', teclado);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  });

  /** Del código al PDF (SyncTeX directo): la posición exacta de una línea. */
  async function irAlPdf(ruta: string, linea: number, columna: number) {
    try {
      const destino = await api<{ page: number; x: number; y: number }>(
        `/api/motor/projects/${proyectoCod}/synctex/forward`,
        { method: 'POST', body: JSON.stringify({ file: ruta, line: linea, column: columna }) }
      );
      setIrAPdf({ pagina: destino.page, x: destino.x, y: destino.y });
    } catch (error) {
      notificar(error instanceof Error ? error.message : 'SyncTeX falló', 'error');
    }
  }

  async function sinctexDirecto(evento: React.MouseEvent) {
    const vista = vistas.current[actual];
    if (!vista || !evento.ctrlKey || !evento.altKey) return;
    const pos = vista.posAtCoords({ x: evento.clientX, y: evento.clientY });
    if (pos == null) return;
    const linea = vista.state.doc.lineAt(pos);
    await irAlPdf(actual, linea.number, pos - linea.from);
  }

  function irAlPdfDesdeCursor() {
    const vista = vistas.current[actual];
    if (!vista) return;
    const linea = vista.state.doc.lineAt(vista.state.selection.main.head);
    void irAlPdf(actual, linea.number, 0);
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

  /* ===== Asistente editorial (PRD 00-20) ===== */

  // Proveedores autorizados para documentos: sin ellos, los botones de IA
  // se deshabilitan con explicación (RF-AE-09).
  useEffect(() => {
    api<{ proveedores: Array<{ id: string; nombre: string; autorizado_para_documentos: boolean }> }>('/api/ia/proveedores')
      .then((datos) => {
        const autorizados = datos.proveedores
          .filter((p) => p.autorizado_para_documentos)
          .map((p) => ({ id: p.id, nombre: p.nombre }));
        setProveedoresIa(autorizados);
        if (autorizados.length) setProveedorIa(autorizados[0].id);
      })
      .catch(() => setProveedoresIa([]));
  }, [nombre]);

  async function onIr(file: string, line: number): Promise<void> {
    await abrir(file);
    setTimeout(() => {
      const vista = vistas.current[file];
      if (!vista) return;
      const doc = vista.state.doc;
      const numero = Math.min(Math.max(1, line), doc.lines);
      const linea = doc.line(numero);
      vista.dispatch({ selection: { anchor: linea.from }, effects: EditorView.scrollIntoView(linea.from, { y: 'center' }) });
      vista.focus();
    }, 300);
  }

  function fragmentoAlrededor(contenido: string, linea: number, radio = 12): { desde: number; hasta: number; texto: string } {
    const lineas = contenido.split('\n');
    const desde = Math.max(1, linea - radio);
    const hasta = Math.min(lineas.length, linea + radio);
    return { desde, hasta, texto: lineas.slice(desde - 1, hasta).join('\n') };
  }

  async function resolverError(d: Diagnostico): Promise<void> {
    // Errores tipo «File ended while scanning» no traen archivo ni línea en el
    // log de TeX: se resuelven sobre el archivo abierto (entero si es corto).
    const archivo = d.file || actual || archivos.find((a) => a.type !== 'dir')?.path;
    if (!archivo || enCurso) return;
    setPanelAbierto(true);
    setEnCurso(d.message);
    setAviso(null);
    try {
      await abrir(archivo);
      await new Promise((r) => setTimeout(r, 350));
      const contenido = docsRef.current[archivo]?.contenido;
      if (contenido === undefined) throw new Error('No se pudo leer el archivo del error');
      const total = contenido.split('\n').length;
      const { desde, hasta, texto } =
        d.line && d.line > 0
          ? fragmentoAlrededor(contenido, d.line)
          : total <= 150
            ? { desde: 1, hasta: total, texto: contenido }
            : fragmentoAlrededor(contenido, 1, Math.min(150, total) - 1);
      const respuesta = await api<{
        ok: boolean;
        propuesta: string;
        detail?: string;
        por_respaldo?: boolean;
        proveedor_usado?: string;
      }>(`/api/ia/${proyectoCod}/acciones`, {
        method: 'POST',
        body: JSON.stringify({
          accion: 'resolver_error',
          proveedor_id: proveedorIa || undefined,
          modelo: modeloIa || undefined,
          file: archivo,
          line: d.line,
          message: d.message,
          log_cercano: log.slice(-800),
          desde,
          hasta,
          fragmento: texto,
        }),
      });
      setPropuesta({
        titulo: tituloPropuesta(`Corrección propuesta para ${archivo}:${d.line ?? '?'}`, respuesta),
        antes: texto,
        despues: respuesta.propuesta,
        alAplicar: () => {
          const doc = docsRef.current[archivo];
          if (!doc) return;
          const lineas = doc.contenido.split('\n');
          const nuevas = respuesta.propuesta.split('\n');
          const corregido = [...lineas.slice(0, desde - 1), ...nuevas, ...lineas.slice(hasta)].join('\n');
          setDocs((prev) => ({ ...prev, [archivo]: { ...prev[archivo], contenido: corregido, sucio: true } }));
          guardarAutomatico(archivo, corregido, doc.revision);
        },
      });
    } catch (error) {
      notificar(error instanceof Error ? error.message : 'La resolución falló', 'error');
    } finally {
      setEnCurso(null);
    }
  }

  async function resolverTodos(): Promise<void> {
    // «Fatal error occurred» es la consecuencia, no la causa: se omite.
    for (const d of diagnosticos.filter(
      (x) => x.severity === 'error' && !/no output PDF file produced/.test(x.message)
    )) {
      await resolverError(d);
      // La propuesta espera confirmación: "resolver todos" deja de encadenar
      // en cuanto hay una propuesta abierta para revisar.
      setEnCurso(null);
      break;
    }
  }

  async function llamarRedaccion(
    accion: string,
    seleccionTexto: string,
    contexto: string,
    continua: boolean,
    titulo: string,
    rango?: { desde: number; hasta: number }
  ): Promise<void> {
    setAviso(null);
    try {
      const respuesta = await api<{ propuesta: string; por_respaldo?: boolean; proveedor_usado?: string }>(
        `/api/ia/${proyectoCod}/acciones`,
        {
          method: 'POST',
          body: JSON.stringify({
            accion: 'redactar',
          proveedor_id: proveedorIa || undefined,
          modelo: modeloIa || undefined,
          instruccion: accion,
          seleccion: seleccionTexto,
          contexto,
          continua,
        }),
      });
      setPropuesta({
        titulo: tituloPropuesta(titulo, respuesta),
        antes: seleccionTexto,
        despues: respuesta.propuesta,
        alAplicar: () => {
          const vista = vistas.current[actual];
          if (!vista) return;
          if (continua) {
            const pos = vista.state.selection.main.head;
            vista.dispatch({ changes: { from: pos, insert: '\n' + respuesta.propuesta } });
          } else {
            // Se reemplaza el rango CAPTURADO al lanzar la acción, no la
            // selección actual: mientras la IA piensa el usuario pudo mover el
            // cursor, y reemplazar la selección viva corrompe líneas vecinas.
            const desde = rango?.desde ?? vista.state.selection.main.from;
            const hasta = rango?.hasta ?? vista.state.selection.main.to;
            vista.dispatch({ changes: { from: Math.min(desde, hasta), to: Math.max(desde, hasta), insert: respuesta.propuesta } });
          }
          vista.focus();
        },
      });
    } catch (error) {
      notificar(error instanceof Error ? error.message : 'La redacción asistida falló', 'error');
    }
  }

  function redactarSobreSeleccion(accion: string): void {
    if (!seleccion || !seleccion.texto.trim()) return;
    const vista = vistas.current[actual];
    if (!vista) return;
    const total = vista.state.doc.length;
    const contexto = vista.state.sliceDoc(Math.max(0, seleccion.desde - 700), Math.min(total, seleccion.hasta + 700));
    llamarRedaccion(accion, seleccion.texto, contexto, false, `Propuesta de redacción (${accion})`, {
      desde: seleccion.desde,
      hasta: seleccion.hasta,
    });
  }

  function continuarParrafo(): void {
    const vista = vistas.current[actual];
    if (!vista) {
      notificar('Abre un archivo .tex y sitúa el cursor al final del párrafo.', 'error');
      return;
    }
    const pos = vista.state.selection.main.head;
    const texto = vista.state.sliceDoc(0, pos);
    const inicioParrafo = texto.lastIndexOf('\n\n');
    const desdeParrafo = inicioParrafo < 0 ? 0 : inicioParrafo + 2;
    const parrafo = texto.slice(desdeParrafo);
    const contexto = vista.state.sliceDoc(Math.max(0, desdeParrafo - 700), Math.min(vista.state.doc.length, pos + 300));
    llamarRedaccion('continuar', parrafo, contexto, true, 'Propuesta de continuación');
  }

  /** Tras mover o borrar algo desde el árbol, lo que estaba abierto con esa ruta se cierra
      (sin `a`) o pasa a la ruta nueva (con `a`), para no guardar sobre un sitio que ya no existe.
      `de` puede ser un archivo o una carpeta: alcanza también a lo que tenía dentro. */
  function olvidarRutas(de: string, a?: string) {
    // undefined: la ruta no está afectada; null: se cierra; texto: su ruta nueva.
    const destinoDe = (ruta: string): string | null | undefined =>
      ruta === de || ruta.startsWith(de + '/') ? (a === undefined ? null : a + ruta.slice(de.length)) : undefined;
    setDocs((prev) => {
      const siguiente: Record<string, DocAbierto> = {};
      for (const [ruta, doc] of Object.entries(prev)) {
        const destino = destinoDe(ruta);
        if (destino === null) continue;
        siguiente[destino ?? ruta] = doc;
      }
      return siguiente;
    });
    setAbiertas((prev) =>
      prev.flatMap((ruta) => {
        const destino = destinoDe(ruta);
        return destino === null ? [] : [destino ?? ruta];
      })
    );
    setActual((prev) => {
      const destino = destinoDe(prev);
      return destino === null ? '' : destino ?? prev;
    });
  }

  /** Una subida reemplazó archivos del proyecto: lo que esté abierto y sin cambios propios se
      vuelve a leer, para no trabajar (ni renombrar ni borrar) sobre una versión que ya no existe.
      Lo que tiene un borrador se conserva: al guardar aparecerá el conflicto. */
  async function recargarReemplazados(rutas: string[]) {
    for (const ruta of abiertosARecargar(docsRef.current, rutas)) {
      try {
        const leido = await api<{ content: string; revision: string }>(
          `/api/motor/projects/${proyectoCod}/files/${ruta.split('/').map(encodeURIComponent).join('/')}`
        );
        setDocs((prev) =>
          prev[ruta] && !prev[ruta].sucio ? { ...prev, [ruta]: { contenido: leido.content, revision: leido.revision, sucio: false } } : prev
        );
      } catch {
        /* no se pudo volver a leer: se conserva lo que había abierto */
      }
    }
  }

  /* Renombrar y eliminar los llama el árbol (ArbolArchivos), que muestra el aviso de lo que
     salió bien y de dónde se sigue nombrando un archivo movido. Aquí se hace la petición y,
     si el motor la rechaza, se explica el motivo (p. ej. el archivo principal no se renombra
     ni se borra). */
  async function renombrar(de: string, a: string): Promise<{ menciona?: Mencion[] } | null> {
    try {
      const doc = docs[de];
      const revision = doc ? doc.revision : (await api<{ revision: string }>(`/api/motor/projects/${proyectoCod}/file-state?file=${encodeURIComponent(de)}`)).revision;
      const respuesta = await api<{ menciona?: Mencion[] }>(`/api/motor/projects/${proyectoCod}/rename`, {
        method: 'POST',
        body: JSON.stringify({ from: de, to: a, revision }),
      });
      olvidarRutas(de, a);
      await cargarArchivos();
      return respuesta;
    } catch (error) {
      avisoError('No se pudo renombrar', error instanceof Error ? error.message : 'No se pudo completar.');
      return null;
    }
  }

  async function eliminar(ruta: string): Promise<boolean> {
    try {
      const doc = docs[ruta];
      const revision = doc
        ? doc.revision
        : (await api<{ revision: string }>(`/api/motor/projects/${proyectoCod}/file-state?file=${encodeURIComponent(ruta)}`)).revision;
      // api() comprueba la respuesta: antes un 400 del motor también decía «Eliminado».
      await api(
        `/api/motor/projects/${proyectoCod}/files/${ruta.split('/').map(encodeURIComponent).join('/')}?revision=${encodeURIComponent(revision)}`,
        { method: 'DELETE' }
      );
      olvidarRutas(ruta);
      await cargarArchivos();
      return true;
    } catch (error) {
      avisoError('No se pudo eliminar', error instanceof Error ? error.message : 'No se pudo completar.');
      return false;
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
    await guardarAutomatico(ruta, contenido, doc.revision);
    setPlanAcentos(null);
    notificar(`${plan.edits.length} acentos convertidos y guardados.`, 'ok');
  }

  /* Arrastre de los divisores: el puntero queda capturado por el divisor, así el
     movimiento se sigue aunque pase por encima del editor o del PDF. */
  function alBajarDivisor(evento: React.PointerEvent<HTMLDivElement>, divisor: 'arbol' | 'pdf') {
    const rejilla = rejillaRef.current;
    const caja = rejilla?.getBoundingClientRect();
    if (!rejilla || !caja) return;
    evento.preventDefault();
    evento.currentTarget.setPointerCapture(evento.pointerId);
    // El árbol puede ser más angosto que su valor guardado (ventana angosta con
    // el menú abierto): se mide para repartir desde su borde real.
    arrastre.current = {
      divisor,
      izquierda: caja.left,
      ancho: caja.width,
      arbol: rejilla.firstElementChild?.getBoundingClientRect().width ?? 0,
    };
    setArrastrando(true);
  }

  function alMoverDivisor(evento: React.PointerEvent<HTMLDivElement>) {
    const estado = arrastre.current;
    if (!estado) return;
    const x = evento.clientX - estado.izquierda;
    setDisposicion((actual) => {
      if (estado.divisor === 'arbol') {
        // El puntero empezó en el centro del divisor: el borde del árbol queda a
        // media anchura. Los otros paneles conservan su mínimo.
        const paneles = actual.vista === 'ambos' ? 2 : 1;
        const maximo = Math.min(ANCHO_ARBOL_MAX, estado.ancho - paneles * (ANCHO_PANEL_MIN + ANCHO_DIVISOR));
        return { ...actual, arbol: acotar(x - ANCHO_DIVISOR / 2, ANCHO_ARBOL_MIN, maximo) };
      }
      // Lo que se reparte es lo que queda a la derecha del árbol; el puntero está
      // en el centro del divisor.
      const repartible = estado.ancho - estado.arbol - ANCHO_DIVISOR * 2;
      const parte = (x - estado.arbol - ANCHO_DIVISOR * 1.5) / repartible;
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
  // pila de una sola columna de móvil y tablet. El árbol nunca les quita el
  // mínimo a los otros paneles, aunque se guarde un reparto y luego se angoste
  // la ventana o se abra el menú lateral.
  const columnaArbol = (paneles: number) =>
    `minmax(${ANCHO_ARBOL_MIN}px, min(${arbol}px, calc(100% - ${paneles * (ANCHO_PANEL_MIN + ANCHO_DIVISOR)}px)))`;
  const columnas =
    vista === 'pdf'
      ? 'minmax(0, 1fr)'
      : vista === 'editor'
        ? `${columnaArbol(1)} ${ANCHO_DIVISOR}px minmax(0, 1fr)`
        : `${columnaArbol(2)} ${ANCHO_DIVISOR}px minmax(${ANCHO_PANEL_MIN}px, ${proporcion}fr) ${ANCHO_DIVISOR}px minmax(${ANCHO_PANEL_MIN}px, ${1 - proporcion}fr)`;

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
              onClick={() => setBuscador(true)}
              className="rounded-xl border border-gray-300 px-3 py-2 text-sm font-medium text-gray-500 transition hover:bg-gray-100 dark:border-white/20 dark:text-white/60 dark:hover:bg-white/10"
              title="Buscar en todo el proyecto: nombres de archivo y contenido (Ctrl+Mayús+F)"
            >
              🔍 Buscar
            </button>
            <button
              onClick={() => setPanelAbierto(!panelAbierto)}
              className={`flex items-center gap-1 rounded-xl border px-3 py-2 text-sm font-medium transition ${
                diagnosticos.some((d) => d.severity === 'error')
                  ? 'border-red-300 bg-red-50 text-red-700 dark:border-red-500/30 dark:bg-red-500/10'
                  : 'border-gray-300 text-gray-500 hover:bg-gray-100 dark:border-white/20 dark:text-white/60 dark:hover:bg-white/10'
              }`}
              title="Problemas de compilación y asistencia de redacción"
            >
              ⚠ Problemas
              {diagnosticos.some((d) => d.severity === 'error') ? (
                <span className="rounded-full bg-red-600 px-1.5 text-xs text-white">
                  {diagnosticos.filter((d) => d.severity === 'error').length}
                </span>
              ) : null}
            </button>
            <button
              onClick={irAlPdfDesdeCursor}
              className="rounded-xl border border-gray-300 px-3 py-2 text-sm font-medium text-navy-700 transition hover:bg-gray-100 dark:border-white/20 dark:text-white dark:hover:bg-white/10"
              title="Ir al PDF en la línea del cursor (SyncTeX directo). También Ctrl+Alt+clic sobre el texto"
            >
              → PDF
            </button>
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
            <ArbolArchivos
              proyecto={nombre}
              archivos={archivos}
              actual={actual}
              mainFile={config?.main_file ?? 'main.tex'}
              onAbrir={abrir}
              onRecargar={cargarArchivos}
              renombrar={renombrar}
              eliminar={eliminar}
              olvidarRutas={olvidarRutas}
              esTexto={esTexto}
              onBuscar={() => setBuscador(true)}
              onReemplazados={recargarReemplazados}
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
                extensions={[...extensiones, EditorView.updateListener.of((v) => {
                  if (v.selectionSet || v.docChanged) {
                    const sel = v.state.selection.main;
                    if (!sel.empty) {
                      const coords = v.view.coordsAtPos(sel.head);
                      setSeleccion({
                        desde: sel.from,
                        hasta: sel.to,
                        texto: v.state.sliceDoc(sel.from, sel.to),
                        x: coords ? coords.left : 200,
                        y: coords ? coords.top : 200,
                      });
                    } else {
                      setSeleccion(null);
                    }
                  }
                })]}
                theme={nocturno ? "dark" : "light"}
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
                  await guardarAutomatico(conflicto.ruta, conflicto.borrador, revision);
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

      {/* Búsqueda en todo el proyecto: nombres de archivo y contenido. */}
      <BuscadorProyecto
        proyecto={nombre}
        abierto={buscador}
        onCerrar={() => setBuscador(false)}
        onAbrir={abrir}
        onIr={onIr}
        esTexto={esTexto}
      />

      {/* Barra lateral del asistente editorial (derecha). */}
      <PanelAsistente
        abierto={panelAbierto}
        onCerrar={() => setPanelAbierto(false)}
        problemas={diagnosticos}
        enCurso={enCurso}
        proveedores={proveedoresIa}
        proveedorId={proveedorIa}
        onProveedor={setProveedorIa}
        modelo={modeloIa}
        onModelo={setModeloIa}
        onIr={onIr}
        resolverError={resolverError}
        resolverTodos={resolverTodos}
        continuarParrafo={continuarParrafo}
        sinAutorizado={proveedoresIa.length === 0}
      />

      {/* Barra flotante sobre la selección: acciones de redacción. */}
      {seleccion && seleccion.texto.trim().length > 3 ? (
        <div
          className="fixed z-50 flex gap-1 rounded-xl border border-gray-200 bg-white p-1 shadow-xl shadow-shadow-500 dark:border-white/10 dark:!bg-navy-700"
          style={{ left: Math.min(seleccion.x, (typeof window !== 'undefined' ? window.innerWidth : 1200) - 480), top: Math.max(60, seleccion.y - 48) }}
        >
          {[
            ['mejorar', 'Mejorar'],
            ['gramatica', 'Gramática'],
            ['ampliar', 'Ampliar'],
            ['resumir', 'Resumir'],
            ['ingles', 'Inglés'],
          ].map(([accion, etiqueta]) => (
            <button
              key={accion}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => redactarSobreSeleccion(accion)}
              className="rounded-lg px-2 py-1 text-xs font-medium text-navy-700 hover:bg-brand-50 dark:text-white hover:dark:bg-white/10"
            >
              {etiqueta}
            </button>
          ))}
        </div>
      ) : null}

      {/* Propuesta de la IA: nunca se aplica sin confirmación. */}
      {propuesta ? (
        <div className="fixed inset-0 z-[55] flex items-center justify-center bg-black/40 p-4">
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl dark:!bg-navy-700">
            <h3 className="mb-1 text-xl font-bold text-navy-700 dark:text-white">{propuesta.titulo}</h3>
            <p className="mb-4 text-sm text-gray-600 dark:text-gray-400">
              Revisa la propuesta antes de aplicarla. Aplicar guarda con respaldo y recompila el PDF.
            </p>
            <div className="mb-4 grid grid-cols-2 gap-3">
              <div>
                <p className="mb-1 text-xs font-bold text-navy-700 dark:text-white">Antes</p>
                <pre className="h-64 overflow-auto rounded-lg bg-gray-100 p-2 text-xs dark:bg-navy-800 dark:text-white/80">{propuesta.antes}</pre>
              </div>
              <div>
                <p className="mb-1 text-xs font-bold text-navy-700 dark:text-white">Propuesta de la IA</p>
                <pre className="h-64 overflow-auto rounded-lg bg-green-50 p-2 text-xs dark:bg-green-900/20 dark:text-white/80">{propuesta.despues}</pre>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setPropuesta(null)}
                className="rounded-xl border border-gray-300 px-4 py-2 text-sm text-navy-700 dark:border-white/20 dark:text-white"
              >
                Descartar
              </button>
              <button
                onClick={() => {
                  const aplicar = propuesta.alAplicar;
                  setPropuesta(null);
                  aplicar();
                }}
                className="rounded-xl bg-brand-500 px-4 py-2 text-sm font-medium text-white"
              >
                Aplicar
              </button>
            </div>
          </div>
        </div>
      ) : null}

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
