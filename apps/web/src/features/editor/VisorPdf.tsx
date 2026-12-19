'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as pdfjs from 'pdfjs-dist';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import { coordinates } from '@latex-local/latex-logic';
import { MdZoomIn, MdZoomOut } from 'react-icons/md';

// El worker vive en node_modules: nada se pide a un CDN.
pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();

interface Zona {
  pagina: number;
  x: number;
  y: number;
}

/* Visor PDF con pdf.js: zoom, doble clic hacia la fuente (SyncTeX inverso) y
   salto de página cuando el editor lo pide (SyncTeX directo). */
export default function VisorPdf(props: {
  proyecto: string;
  clave: number;
  irA: Zona | null;
  onDobleClic: (pagina: number, x: number, y: number) => void;
}) {
  const { proyecto, clave, irA, onDobleClic } = props;
  const lienzoRef = useRef<HTMLCanvasElement>(null);
  const [documento, setDocumento] = useState<PDFDocumentProxy | null>(null);
  const [tareaCarga, setTareaCarga] = useState<{ destroy: () => void } | null>(null);
  const [paginas, setPaginas] = useState<PDFPageProxy[]>([]);
  const [pagina, setPagina] = useState(1);
  const [zoom, setZoom] = useState(1);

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
        setDocumento(doc);
        setTareaCarga(tarea);
        setPagina(1);
        const cargadas: PDFPageProxy[] = [];
        for (let i = 1; i <= Math.min(doc.numPages, 100); i++) cargadas.push(await doc.getPage(i));
        if (!cancelado) setPaginas(cargadas);
      } catch {
        if (!cancelado) {
          setDocumento(null);
          setPaginas([]);
        }
      }
    })();
    return () => {
      cancelado = true;
      tareaCarga?.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [proyecto, clave]);

  const dibujar = useCallback(async () => {
    const hoja = paginas[pagina - 1];
    const lienzo = lienzoRef.current;
    if (!hoja || !lienzo) return;
    const escalaCss = zoom * 1.5;
    const viewport = hoja.getViewport({ scale: escalaCss });
    lienzo.width = viewport.width;
    lienzo.height = viewport.height;
    await hoja.render({ canvas: lienzo, canvasContext: lienzo.getContext('2d')!, viewport }).promise;
  }, [paginas, pagina, zoom]);

  useEffect(() => {
    dibujar();
  }, [dibujar]);

  useEffect(() => {
    if (irA && irA.pagina >= 1) {
      setPagina(Math.min(irA.pagina, paginas.length || irA.pagina));
    }
  }, [irA, paginas.length]);

  function dobleClic(evento: React.MouseEvent<HTMLCanvasElement>) {
    const hoja = paginas[pagina - 1];
    const lienzo = lienzoRef.current;
    if (!hoja || !lienzo) return;
    const rect = lienzo.getBoundingClientRect();
    const viewportBase = hoja.getViewport({ scale: 1 });
    const punto = coordinates(
      {
        width: lienzo.width,
        height: lienzo.height,
        convertToPdfPoint: (x: number, y: number): [number, number] =>
          viewportBase.convertToPdfPoint(x, y) as unknown as [number, number],
      },
      hoja.view as unknown as [number, number, number, number],
      { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
      evento.clientX,
      evento.clientY
    );
    onDobleClic(pagina, punto.x, punto.y);
  }

  return (
    <div className="flex h-full flex-col">
      <div className="mb-2 flex items-center gap-2">
        <button onClick={() => setZoom((z) => Math.max(0.4, z - 0.15))} className="rounded-lg p-1.5 hover:bg-gray-100 dark:hover:bg-white/10" title="Alejar">
          <MdZoomOut className="h-4 w-4 text-gray-600 dark:text-white" />
        </button>
        <button onClick={() => setZoom((z) => Math.min(3, z + 0.15))} className="rounded-lg p-1.5 hover:bg-gray-100 dark:hover:bg-white/10" title="Acercar">
          <MdZoomIn className="h-4 w-4 text-gray-600 dark:text-white" />
        </button>
        <span className="text-xs text-gray-500 dark:text-white/70">
          Página {pagina}{paginas.length ? ` de ${paginas.length}` : ''} · {Math.round(zoom * 100)}%
        </span>
        {paginas.length > 1 ? (
          <input
            type="range"
            min={1}
            max={paginas.length}
            value={pagina}
            onChange={(e) => setPagina(Number(e.target.value))}
            className="ml-2 w-32"
            title="Página"
          />
        ) : null}
      </div>
      <div className="flex-1 overflow-auto rounded-xl bg-gray-100 p-3 dark:bg-navy-800">
        {paginas.length === 0 ? (
          <div className="flex h-full items-center justify-center text-sm text-gray-500 dark:text-white/60">
            Aún no hay un PDF compilado. Compila el proyecto para verlo aquí.
          </div>
        ) : (
          <canvas
            ref={lienzoRef}
            className="mx-auto max-w-full bg-white shadow-lg"
            onDoubleClick={dobleClic}
            title="Doble clic: ir a la fuente (SyncTeX)"
          />
        )}
      </div>
    </div>
  );
}
