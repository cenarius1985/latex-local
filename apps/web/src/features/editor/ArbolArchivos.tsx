'use client';

import React, { useMemo, useRef, useState } from 'react';
import { MdDelete, MdDriveFileRenameOutline, MdImage } from 'react-icons/md';
import { subirArchivo } from '@/lib/client/api';

export interface Entrada {
  name: string;
  path: string;
  size: number;
}

interface Nodo extends Entrada {
  hijos: Nodo[];
}

function armarArbol(planos: Entrada[]): Nodo[] {
  const raiz: Nodo = { name: '', path: '', size: 0, hijos: [] };
  for (const entrada of planos) {
    const partes = entrada.path.split('/');
    let actual = raiz;
    for (let i = 0; i < partes.length - 1; i++) {
      const dir = partes.slice(0, i + 1).join('/');
      let hijo = actual.hijos.find((h) => h.path === dir && h.hijos);
      if (!hijo) {
        hijo = { name: partes[i], path: dir, size: 0, hijos: [] };
        actual.hijos.push(hijo);
      }
      actual = hijo;
    }
    actual.hijos.push({ ...entrada, hijos: [] });
  }
  const ordenar = (nodos: Nodo[]): Nodo[] =>
    nodos
      .sort((a, b) => (b.hijos.length - a.hijos.length) || a.name.localeCompare(b.name))
      .map((n) => ({ ...n, hijos: ordenar(n.hijos) }));
  return ordenar(raiz.hijos);
}

export default function ArbolArchivos(props: {
  proyecto: string;
  archivos: Entrada[];
  actual: string;
  onAbrir: (ruta: string) => void;
  onRecargar: () => void;
  onAviso: (mensaje: string, tipo: 'error' | 'ok') => void;
  renombrar: (de: string, a: string) => Promise<void>;
  eliminar: (ruta: string) => Promise<void>;
  esTexto: (ruta: string) => boolean;
}) {
  const { proyecto, archivos, actual, onAbrir, onRecargar, onAviso, renombrar, eliminar, esTexto } = props;
  const [expandidos, setExpandidos] = useState<Set<string>>(new Set());
  const entradaFigura = useRef<HTMLInputElement>(null);
  const arbol = useMemo(() => armarArbol(archivos), [archivos]);

  function alternar(ruta: string) {
    setExpandidos((prev) => {
      const siguiente = new Set(prev);
      if (siguiente.has(ruta)) siguiente.delete(ruta);
      else siguiente.add(ruta);
      return siguiente;
    });
  }

  async function subirFigura(archivo: File) {
    const nombre = archivo.name.replace(/[^\w.-]/g, '_');
    try {
      await subirArchivo(`/api/motor/projects/${encodeURIComponent(proyecto)}/assets?path=${encodeURIComponent('imagenes/' + nombre)}`, archivo);
      onAviso('Figura incorporada en imagenes/' + nombre, 'ok');
      onRecargar();
    } catch (error) {
      onAviso(error instanceof Error ? error.message : 'No se pudo subir', 'error');
    }
  }

  const fila = (nodo: Nodo, profundidad: number): React.ReactNode => {
    const carpeta = nodo.hijos.length > 0;
    return (
      <React.Fragment key={nodo.path}>
        <div
          className={`group flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1.5 hover:bg-gray-100 dark:hover:bg-white/10 ${
            actual === nodo.path ? 'bg-brand-50 dark:bg-white/10' : ''
          }`}
          style={{ paddingLeft: 8 + profundidad * 14 }}
          onClick={() => (carpeta ? alternar(nodo.path) : onAbrir(nodo.path))}
        >
          <span className="text-sm text-gray-600 dark:text-white/80">
            {carpeta ? (expandidos.has(nodo.path) ? '▾' : '▸') : esTexto(nodo.path) ? '📄' : '🖼'}
          </span>
          <span className={`truncate text-sm ${actual === nodo.path ? 'font-semibold text-brand-500' : 'text-navy-700 dark:text-white/90'}`}>
            {nodo.name}
          </span>
          {!carpeta ? (
            <span className="ml-auto hidden gap-1 group-hover:flex">
              <button
                title="Renombrar"
                onClick={(e) => {
                  e.stopPropagation();
                  const destino = prompt('Nuevo nombre o ruta:', nodo.path);
                  if (destino && destino !== nodo.path) renombrar(nodo.path, destino);
                }}
                className="text-gray-400 hover:text-brand-500"
              >
                <MdDriveFileRenameOutline className="h-4 w-4" />
              </button>
              <button
                title="Eliminar"
                onClick={(e) => {
                  e.stopPropagation();
                  if (confirm(`¿Eliminar ${nodo.path}? Queda en el historial y se puede restaurar.`)) eliminar(nodo.path);
                }}
                className="text-gray-400 hover:text-error-600"
              >
                <MdDelete className="h-4 w-4" />
              </button>
            </span>
          ) : null}
        </div>
        {carpeta && expandidos.has(nodo.path) ? nodo.hijos.map((h) => fila(h, profundidad + 1)) : null}
      </React.Fragment>
    );
  };

  return (
    <div className="flex h-full flex-col">
      <div className="mb-2 flex items-center justify-between">
        <h4 className="text-sm font-bold text-navy-700 dark:text-white">Archivos</h4>
        <button
          title="Subir figura o archivo"
          onClick={() => entradaFigura.current?.click()}
          className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100 dark:text-white/70 dark:hover:bg-white/10"
        >
          <MdImage className="h-4 w-4" />
        </button>
        <input
          ref={entradaFigura}
          type="file"
          accept=".png,.jpg,.jpeg,.pdf,.svg,.webp,.eps,.tex,.bib,.sty,.cls,.bst,.csv"
          hidden
          onChange={(e) => {
            const archivo = e.target.files?.[0];
            if (archivo) subirFigura(archivo);
            e.target.value = '';
          }}
        />
      </div>
      <div className="flex-1 overflow-y-auto">{arbol.map((n) => fila(n, 0))}</div>
      {archivos.length === 0 ? (
        <p className="px-2 text-xs text-gray-500">Sin archivos todavía.</p>
      ) : null}
    </div>
  );
}
