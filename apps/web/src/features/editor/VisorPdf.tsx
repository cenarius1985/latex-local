'use client';
import { useIdioma } from '@/i18n/Idioma';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as pdfjs from 'pdfjs-dist';
import type { PDFDocumentProxy, PDFPageProxy, RenderTask } from 'pdfjs-dist';
import { coordinates } from '@latex-local/latex-logic';
import { MdChevronLeft, MdChevronRight, MdFirstPage, MdFitScreen, MdLastPage, MdZoomIn, MdZoomOut } from 'react-icons/md';

// El worker vive en node_modules: nada se pide a un CDN.
pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();

interface Zona {
  pagina: number;
  x: number;
  y: number;
}

const ZOOM_MIN = 0.5;
const ZOOM_MAX = 3;
const PASO = 1.15;

const acotar = (valor: number, min: number, max: number) => Math.min(max, Math.max(min, valor));

/* Visor PDF con pdf.js: zoom (botones y Ctrl + rueda), doble clic hacia la fuente
   (SyncTeX inverso) y salto de página cuando el editor lo pide (SyncTeX directo). */
export default function VisorPdf(props: {
  proyecto: string;
  clave: number;
  irA: Zona | null;
  onDobleClic: (pagina: number, x: number, y: number) => void;
}) {
  const { tr } = useIdioma();
  const { proyecto, clave, irA, onDobleClic } = props;
  const lienzoRef = useRef<HTMLCanvasElement>(null);
  const zonaRef = useRef<HTMLDivElement>(null);
  const tareaRender = useRef<RenderTask | null>(null);
  const tareaCarga = useRef<{ destroy: () => void } | null>(null);
  // Salto pendiente del editor (SyncTeX directo): se consume tras dibujar la
  // página de destino para desplazar la zona hasta el punto exacto.
  const destinoRef = useRef<Zona | null>(null);
  const [paginas, setPaginas] = useState<PDFPageProxy[]>([]);
  const [pagina, setPagina] = useState(1);
  // Texto del campo «ir a la página»: se edita libre y salta en cuanto es válido.
  const [paginaTexto, setPaginaTexto] = useState('1');
  // 100 % = la hoja ajustada al ancho del panel.
  const [zoom, setZoom] = useState(1);
  const [anchoZona, setAnchoZona] = useState(0);

  const total = paginas.length;

  useEffect(() => setPaginaTexto(String(pagina)), [pagina]);

  function irAPaginaEscrita(valor: string) {
    setPaginaTexto(valor);
    const numero = parseInt(valor, 10);
    if (Number.isFinite(numero) && total > 0) setPagina(acotar(numero, 1, total));
  }

  useEffect(() => {
    let cancelado = false;
    (async () => {
      try {
        const tarea = pdfjs.getDocument({
          url: `/api/motor/projects/${encodeURIComponent(proyecto)}/pdf?cb=${clave}`,
        });
        const doc = await tarea.promise;
        if (cancelado) {
          tarea.destroy();
          return;
        }
        tareaCarga.current = tarea;
        const cargadas: PDFPageProxy[] = [];
        for (let i = 1; i <= Math.min(doc.numPages, 100); i++) cargadas.push(await doc.getPage(i));
        if (!cancelado) {
          setPaginas(cargadas);
          // Vista previa en vivo: al refrescar el PDF se conserva la página
          // que estaba viendo el usuario (recortada si el documento encogió).
          setPagina((p) => Math.max(1, Math.min(p, cargadas.length)));
        }
      } catch {
        if (!cancelado) setPaginas([]);
      }
    })();
    return () => {
      cancelado = true;
      tareaCarga.current?.destroy();
      tareaCarga.current = null;
    };
  }, [proyecto, clave]);

  // Al cambiar el ancho del panel (ventana, divisores) la hoja vuelve a ajustarse.
  useEffect(() => {
    const zona = zonaRef.current;
    if (!zona) return;
    let temporizador: ReturnType<typeof setTimeout> | undefined;
    const medir = () => {
      const estilo = getComputedStyle(zona);
      const ancho = zona.clientWidth - parseFloat(estilo.paddingLeft) - parseFloat(estilo.paddingRight);
      // Sin espera, cada píxel de un arrastre redibuja la hoja y esta parpadea.
      temporizador = setTimeout(() => setAnchoZona(Math.floor(ancho)), 80);
    };
    const observador = new ResizeObserver(medir);
    observador.observe(zona);
    medir();
    return () => {
      observador.disconnect();
      if (temporizador) clearTimeout(temporizador);
    };
  }, []);

  const dibujar = useCallback(async () => {
    const hoja = paginas[pagina - 1];
    const lienzo = lienzoRef.current;
    if (!hoja || !lienzo || anchoZona <= 0) return;
    const base = hoja.getViewport({ scale: 1 });
    const viewport = hoja.getViewport({ scale: (anchoZona * zoom) / base.width });
    // El lienzo se muestra en píxeles CSS y se dibuja con la densidad de la pantalla:
    // el texto queda nítido y la hoja mide exactamente lo que dice el zoom.
    const densidad = Math.min(window.devicePixelRatio || 1, 2);
    tareaRender.current?.cancel();
    lienzo.width = Math.round(viewport.width * densidad);
    lienzo.height = Math.round(viewport.height * densidad);
    lienzo.style.width = `${Math.round(viewport.width)}px`;
    lienzo.style.height = `${Math.round(viewport.height)}px`;
    const contexto = lienzo.getContext('2d');
    if (!contexto) return;
    try {
      const tarea = hoja.render({ canvas: lienzo, canvasContext: contexto, viewport, transform: [densidad, 0, 0, densidad, 0, 0] });
      tareaRender.current = tarea;
      await tarea.promise;
      // El editor pidió ir a un punto (SyncTeX directo): centrado en la zona.
      const destino = destinoRef.current;
      const zona = zonaRef.current;
      if (destino && zona && destino.pagina === pagina) {
        destinoRef.current = null;
        const [vx, vy] = viewport.convertToViewportPoint(destino.x, destino.y);
        zona.scrollTo({
          left: Math.max(0, vx - zona.clientWidth / 2),
          top: Math.max(0, vy - zona.clientHeight / 2),
          behavior: 'smooth',
        });
      }
    } catch (error) {
      // Cancelar el dibujo anterior es lo esperado al cambiar rápido de página o zoom.
      if (!(error instanceof pdfjs.RenderingCancelledException)) console.error(error);
    }
  }, [paginas, pagina, zoom, anchoZona]);

  useEffect(() => {
    dibujar();
  }, [dibujar]);

  useEffect(() => () => tareaRender.current?.cancel(), []);

  useEffect(() => {
    if (irA && irA.pagina >= 1) {
      destinoRef.current = irA;
      setPagina(Math.min(irA.pagina, paginas.length || irA.pagina));
    }
  }, [irA, paginas.length]);

  // Ctrl + rueda acerca y aleja; se reserva al visor para que el navegador no
  // cambie el zoom de la página.
  useEffect(() => {
    const zona = zonaRef.current;
    if (!zona) return;
    function rueda(evento: WheelEvent) {
      if (!evento.ctrlKey && !evento.metaKey) return;
      evento.preventDefault();
      const factor = Math.exp(-evento.deltaY * 0.002);
      setZoom((z) => acotar(z * factor, ZOOM_MIN, ZOOM_MAX));
    }
    zona.addEventListener('wheel', rueda, { passive: false });
    return () => zona.removeEventListener('wheel', rueda);
  }, []);

  function dobleClic(evento: React.MouseEvent<HTMLCanvasElement>) {
    const hoja = paginas[pagina - 1];
    const lienzo = lienzoRef.current;
    if (!hoja || !lienzo || anchoZona <= 0) return;
    const rect = lienzo.getBoundingClientRect();
    // La hoja tal como se muestra: puntos del PDF independientes del zoom.
    const viewport = hoja.getViewport({ scale: (anchoZona * zoom) / hoja.getViewport({ scale: 1 }).width });
    const punto = coordinates(
      {
        width: viewport.width,
        height: viewport.height,
        convertToPdfPoint: (x: number, y: number): [number, number] =>
          viewport.convertToPdfPoint(x, y) as unknown as [number, number],
      },
      hoja.view as unknown as [number, number, number, number],
      { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
      evento.clientX,
      evento.clientY
    );
    onDobleClic(pagina, punto.x, punto.y);
  }

  const boton = 'rounded-lg p-1.5 hover:bg-gray-100 dark:hover:bg-white/10';
  const icono = 'h-4 w-4 text-gray-600 dark:text-white';

  return (
    <div className="flex h-full flex-col">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <button
          onClick={() => setZoom((z) => acotar(z / PASO, ZOOM_MIN, ZOOM_MAX))}
          className={boton}
          title={tr("Alejar")}
          aria-label={tr("Alejar")}
        >
          <MdZoomOut className={icono} />
        </button>
        <button
          onClick={() => setZoom((z) => acotar(z * PASO, ZOOM_MIN, ZOOM_MAX))}
          className={boton}
          title={tr("Acercar")}
          aria-label={tr("Acercar")}
        >
          <MdZoomIn className={icono} />
        </button>
        <button onClick={() => setZoom(1)} className={boton} title={tr("Ajustar al ancho")} aria-label={tr("Ajustar al ancho")}>
          <MdFitScreen className={icono} />
        </button>
        {total > 0 ? (
          <>
            <div className="flex items-center gap-1" role="group" aria-label={tr("Paginación del PDF")}>
              <button
                onClick={() => setPagina(1)}
                disabled={pagina <= 1}
                className={`${boton} disabled:opacity-40`}
                title={tr("Primera página")}
                aria-label={tr("Primera página")}
              >
                <MdFirstPage className={icono} />
              </button>
              <button
                onClick={() => setPagina((p) => Math.max(1, p - 1))}
                disabled={pagina <= 1}
                className={`${boton} disabled:opacity-40`}
                title={tr("Página anterior (hoja por hoja)")}
                aria-label={tr("Página anterior")}
              >
                <MdChevronLeft className={icono} />
              </button>
              <span className="flex items-center gap-1.5 text-xs text-gray-500 dark:text-white/70">
                {tr("Página")}
                <input
                  value={paginaTexto}
                  onChange={(e) => irAPaginaEscrita(e.target.value)}
                  onBlur={() => setPaginaTexto(String(pagina))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur();
                  }}
                  inputMode="numeric"
                  className="h-7 w-12 rounded-lg border bg-white p-1 text-center text-xs text-navy-700 outline-none focus:border-brand-500 dark:bg-navy-800 dark:text-white"
                  title={tr("Escribe el número y salta a esa página al instante")}
                  aria-label={tr("Número de página")}
                />
                {tr("de")} {total}
              </span>
              <button
                onClick={() => setPagina((p) => Math.min(total, p + 1))}
                disabled={pagina >= total}
                className={`${boton} disabled:opacity-40`}
                title={tr("Página siguiente (hoja por hoja)")}
                aria-label={tr("Página siguiente")}
              >
                <MdChevronRight className={icono} />
              </button>
              <button
                onClick={() => setPagina(total)}
                disabled={pagina >= total}
                className={`${boton} disabled:opacity-40`}
                title={tr("Última página")}
                aria-label={tr("Última página")}
              >
                <MdLastPage className={icono} />
              </button>
            </div>
            <span className="text-xs text-gray-500 dark:text-white/70" title={tr("100 %: hoja ajustada al ancho del panel")}>
              · {Math.round(zoom * 100)} %
            </span>
          </>
        ) : (
          <span className="text-xs text-gray-500 dark:text-white/70">{Math.round(zoom * 100)} %</span>
        )}
      </div>
      <div ref={zonaRef} className="flex-1 overflow-auto rounded-xl bg-gray-100 p-3 dark:bg-navy-800">
        {paginas.length === 0 ? (
          <div className="flex h-full items-center justify-center text-sm text-gray-500 dark:text-white/60">
            {tr("Aún no hay un PDF compilado. Compila el proyecto para verlo aquí.")}
          </div>
        ) : (
          <canvas
            ref={lienzoRef}
            /* La hoja sigue el modo nocturno del template: App.css invierte el
               lienzo cuando el body lleva .dark (el papel blanco quema de noche). */
            className="hoja-pdf mx-auto block bg-white shadow-lg"
            onDoubleClick={dobleClic}
            title={tr("Doble clic: ir a la fuente (SyncTeX)")}
          />
        )}
      </div>
    </div>
  );
}
