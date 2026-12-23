'use client';
import { useIdioma } from '@/i18n/Idioma';

import { useEffect, useMemo, useRef, useState } from 'react';
import { MdClose, MdSearch } from 'react-icons/md';
import { api } from '@/lib/client/api';
import { aplanarResultados, consultaUtil, resaltar, type Acierto, type ResultadoBusqueda } from '@/lib/client/archivos';

/* Búsqueda en todo el proyecto (PRD 00-22): por nombre de archivo y por contenido.
   La hace el motor (busqueda.py); aquí solo se escribe, se elige y se salta al resultado. */

export default function BuscadorProyecto(props: {
  proyecto: string;
  abierto: boolean;
  onCerrar: () => void;
  onAbrir: (ruta: string) => void;
  onIr: (ruta: string, linea: number) => void;
  esTexto: (ruta: string) => boolean;
}) {
  const { tr } = useIdioma();
  const { proyecto, abierto, onCerrar, onAbrir, onIr, esTexto } = props;
  const [consulta, setConsulta] = useState('');
  const [resultado, setResultado] = useState<ResultadoBusqueda | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [error, setError] = useState('');
  const [activo, setActivo] = useState(0);
  // La consulta puede cambiar mientras el motor responde: solo vale la última.
  const peticion = useRef(0);

  useEffect(() => {
    if (!abierto) return;
    setConsulta('');
    setResultado(null);
    setError('');
    setActivo(0);
  }, [abierto]);

  // Esc cierra aunque el foco se haya quedado fuera del panel (abrirlo con la lupa y teclear Esc
  // en seguida, o un clic en el panel fuera del campo). Las flechas y Entrar siguen en el panel.
  useEffect(() => {
    if (!abierto) return;
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCerrar();
    };
    document.addEventListener('keydown', alTeclear);
    return () => document.removeEventListener('keydown', alTeclear);
  });

  useEffect(() => {
    if (!abierto) return;
    if (!consultaUtil(consulta)) {
      setResultado(null);
      setError('');
      setBuscando(false);
      return;
    }
    setBuscando(true);
    const esperar = setTimeout(async () => {
      const numero = ++peticion.current;
      try {
        const datos = await api<ResultadoBusqueda>(
          `/api/motor/projects/${encodeURIComponent(proyecto)}/search?q=${encodeURIComponent(consulta)}`
        );
        if (numero === peticion.current) {
          setResultado(datos);
          setError('');
        }
      } catch (fallo) {
        if (numero === peticion.current) setError(fallo instanceof Error ? fallo.message : tr("No se pudo buscar"));
      } finally {
        if (numero === peticion.current) setBuscando(false);
      }
    }, 250);
    return () => clearTimeout(esperar);
  }, [consulta, abierto, proyecto]);

  const aciertos = useMemo(() => (resultado ? aplanarResultados(resultado) : []), [resultado]);

  useEffect(() => setActivo(0), [aciertos]);

  useEffect(() => {
    if (abierto) document.getElementById(`busqueda-${activo}`)?.scrollIntoView({ block: 'nearest' });
  }, [activo, abierto]);

  function abrir(a: Acierto) {
    if (a.tipo === 'linea') onIr(a.ruta, a.linea ?? 1);
    else onAbrir(a.ruta);
    onCerrar();
  }

  function teclado(e: React.KeyboardEvent) {
    // Con el foco dentro, Esc se atiende aquí y no llega al documento (no se cierra dos veces).
    if (e.key === 'Escape') {
      e.stopPropagation();
      onCerrar();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (aciertos.length) setActivo((prev) => (prev + (e.key === 'ArrowDown' ? 1 : aciertos.length - 1)) % aciertos.length);
    } else if (e.key === 'Enter' && aciertos[activo]) {
      e.preventDefault();
      abrir(aciertos[activo]);
    }
  }

  if (!abierto) return null;

  const marca = (texto: string) =>
    resaltar(texto, consulta).map((t, i) =>
      t.marca ? (
        <mark key={i} className="rounded-sm bg-brand-200 text-inherit">
          {t.texto}
        </mark>
      ) : (
        <span key={i}>{t.texto}</span>
      )
    );
  const cuantosNombres = resultado?.names.length ?? 0;
  const fila = (a: Acierto, i: number) => (
    <button
      key={`${a.tipo}:${a.ruta}:${a.linea ?? ''}`}
      id={`busqueda-${i}`}
      onMouseEnter={() => setActivo(i)}
      onClick={() => abrir(a)}
      className={`flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left text-sm ${
        activo === i ? 'bg-brand-50 dark:bg-white/10' : 'hover:bg-gray-100 dark:hover:bg-white/5'
      }`}
    >
      <span className="shrink-0">{esTexto(a.ruta) ? '📄' : '🖼'}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium text-navy-700 dark:text-white">
          {marca(a.ruta)}
          {a.tipo === 'linea' ? <span className="font-normal text-gray-500 dark:text-white/60">:{a.linea}</span> : null}
        </span>
        {a.texto ? <span className="block truncate font-mono text-xs text-gray-600 dark:text-white/70">{marca(a.texto)}</span> : null}
      </span>
    </button>
  );
  const grupo = 'px-2 pb-1 pt-3 text-xs font-bold uppercase tracking-wide text-gray-500 dark:text-white/60';
  const aviso = 'px-2 py-6 text-center text-sm text-gray-500 dark:text-white/60';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={tr("Buscar en todo el proyecto")}
      className="fixed inset-0 z-[70] flex items-start justify-center bg-black/40 p-4 pt-[8vh]"
      onClick={(e) => e.target === e.currentTarget && onCerrar()}
      onKeyDown={teclado}
    >
      <div className="flex max-h-[80vh] w-full max-w-2xl flex-col rounded-2xl bg-white p-4 shadow-2xl dark:!bg-navy-700">
        <div className="mb-2 flex items-center gap-2">
          <MdSearch className="h-5 w-5 shrink-0 text-gray-400" />
          <input
            autoFocus
            type="search"
            value={consulta}
            onChange={(e) => setConsulta(e.target.value)}
            placeholder={tr("Buscar por nombre de archivo o por contenido en todo el proyecto")}
            aria-label={tr("Buscar en todo el proyecto")}
            className="flex-1 rounded-xl border border-gray-300 bg-white px-3 py-2 text-sm text-navy-700 placeholder:text-gray-400 dark:border-white/20 dark:bg-navy-800 dark:text-white"
          />
          <button onClick={onCerrar} title={tr("Cerrar (Esc)")} aria-label={tr("Cerrar la búsqueda")} className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100 dark:text-white/70 dark:hover:bg-white/10">
            <MdClose className="h-5 w-5" />
          </button>
        </div>
        <div className="min-h-[6rem] flex-1 overflow-y-auto">
          {!consultaUtil(consulta) ? (
            <p className={aviso}>{tr("Escribe al menos dos letras. No distingue mayúsculas ni acentos; varias palabras deben aparecer en la misma línea.")}</p>
          ) : error ? (
            <p role="alert" className="px-2 py-4 text-sm text-error-600">
              {error}
            </p>
          ) : buscando && !resultado ? (
            <p className={aviso}>{tr("Buscando…")}</p>
          ) : !aciertos.length ? (
            <p className={aviso}>{tr("Nada encontrado para «")}{consulta}».</p>
          ) : (
            <>
              {cuantosNombres ? <p className={grupo}>{tr("Nombres de archivo (")}{cuantosNombres})</p> : null}
              {aciertos.slice(0, cuantosNombres).map((a, i) => fila(a, i))}
              {aciertos.length > cuantosNombres ? <p className={grupo}>{tr("Contenido (")}{aciertos.length - cuantosNombres} {tr("líneas)")}</p> : null}
              {aciertos.slice(cuantosNombres).map((a, i) => fila(a, cuantosNombres + i))}
              {resultado?.truncated ? (
                <p role="status" className="px-2 pt-3 text-xs text-gray-500 dark:text-white/60">
                  {tr("Se muestran los primeros resultados. Afina la búsqueda para ver el resto.")}
                </p>
              ) : null}
            </>
          )}
        </div>
        <p className="mt-2 shrink-0 text-xs text-gray-500 dark:text-white/60">
          {tr("↑ ↓ para moverse · Entrar para abrir · Esc para cerrar")}
          {resultado && !error ? ` · ${resultado.files} archivos revisados` : ''}
        </p>
      </div>
    </div>
  );
}
