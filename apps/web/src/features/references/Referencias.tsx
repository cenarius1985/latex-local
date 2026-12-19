'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/client/api';

interface Referencia {
  id: string;
  key: string;
  title: string;
  description: string;
  dois: string[];
  aliases: string[];
  sources: string[];
  bibtex: string;
  format: string;
  present_key: string | null;
  conflict: string | null;
}

interface Modelo {
  catalog: Referencia[];
  bibs: Array<{ path: string; count: number }>;
  style: string;
}

interface ResultadoDoi {
  doi: string;
  title: string;
  author: string;
  year: string;
  source: string;
  source_url?: string;
  bibtex: string;
  key: string;
  cite: string;
  present_key: string | null;
  matches: Array<{ path: string; key: string; active: boolean }>;
  citations: Array<{ path: string; line: number }>;
  warnings: string[];
  cached?: boolean;
}

/* Módulo de referencias: catálogo local, búsqueda de DOI, incorporación al
   .bib con control de revisión y organización de la bibliografía. */
export default function Referencias(props: { nombre: string }) {
  const { nombre } = props;
  const proyectoCod = encodeURIComponent(nombre);
  const [modelo, setModelo] = useState<Modelo | null>(null);
  const [busqueda, setBusqueda] = useState('');
  const [destino, setDestino] = useState('');
  const [manual, setManual] = useState('');
  const [doi, setDoi] = useState('');
  const [externo, setExterno] = useState(true);
  const [resultadoDoi, setResultadoDoi] = useState<ResultadoDoi | null>(null);
  const [aviso, setAviso] = useState<{ texto: string; tipo: 'error' | 'ok' } | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function cargar() {
    try {
      const datos = await api<Modelo>(`/api/motor/projects/${proyectoCod}/references`);
      setModelo(datos);
      if (datos.bibs.length) setDestino((prev) => prev || datos.bibs[0].path);
    } catch (error) {
      setAviso({ texto: error instanceof Error ? error.message : 'No se pudieron cargar las referencias', tipo: 'error' });
    }
  }

  useEffect(() => {
    cargar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nombre]);

  async function incorporar(datos: Record<string, unknown>) {
    if (!destino) {
      setAviso({ texto: 'El documento principal no declara una bibliografía .bib (usa \\bibliography{nombre}).', tipo: 'error' });
      return;
    }
    setOcupado(true);
    try {
      const bib = modelo!.bibs.find((b) => b.path === destino)!;
      const respuesta = await api<{ added: boolean; key: string; path: string }>(`/api/motor/projects/${proyectoCod}/references`, {
        method: 'POST',
        body: JSON.stringify({ ...datos, bib_path: destino, revision: bib.count }),
      });
      setAviso({
        texto: respuesta.added
          ? `Referencia incorporada a ${respuesta.path} con respaldo. Ya puedes citarla: \\cite{${respuesta.key}}`
          : 'Ya existía en el proyecto: se usa su clave sin duplicar.',
        tipo: 'ok',
      });
      setManual('');
      setResultadoDoi(null);
      await cargar();
    } catch (error) {
      setAviso({ texto: error instanceof Error ? error.message : 'No se pudo incorporar', tipo: 'error' });
    } finally {
      setOcupado(false);
    }
  }

  async function buscarDoi(evento: React.FormEvent) {
    evento.preventDefault();
    setOcupado(true);
    setResultadoDoi(null);
    try {
      setResultadoDoi(
        await api<ResultadoDoi>(`/api/motor/projects/${proyectoCod}/references/doi`, {
          method: 'POST',
          body: JSON.stringify({ doi, allow_external: externo }),
        })
      );
    } catch (error) {
      setAviso({ texto: error instanceof Error ? error.message : 'La búsqueda falló', tipo: 'error' });
    } finally {
      setOcupado(false);
    }
  }

  function filtradas(): Referencia[] {
    if (!modelo) return [];
    const q = busqueda.trim().toLocaleLowerCase();
    if (!q) return modelo.catalog.filter((r) => !r.present_key);
    return modelo.catalog.filter((r) =>
      [r.key, ...r.aliases, r.title, r.description, ...r.dois].join(' ').toLocaleLowerCase().includes(q)
    );
  }

  const faltantes = modelo ? modelo.catalog.filter((r) => !r.present_key).length : 0;

  return (
    <div className="mt-3">
      <div className="mb-5 flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-navy-700 dark:text-white">Referencias de {nombre}</h1>
          <p className="text-sm text-gray-600 dark:text-gray-400">
            {modelo ? `${modelo.catalog.length} referencias en el catálogo local · ${faltantes} faltan en tu bibliografía.` : 'Cargando…'}
          </p>
        </div>
        <Link href={`/proyectos/${proyectoCod}/editor`} className="rounded-xl border border-gray-300 px-4 py-2 text-sm text-navy-700 dark:border-white/20 dark:text-white">
          ← Volver al editor
        </Link>
      </div>
      {aviso ? (
        <p className={`mb-4 rounded-lg px-4 py-3 text-sm ${aviso.tipo === 'error' ? 'bg-red-100 text-red-700' : 'bg-brand-50 text-brand-600'}`}>{aviso.texto}</p>
      ) : null}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl bg-white p-4 shadow-xl shadow-shadow-500 dark:!bg-navy-700 dark:shadow-none">
          <h4 className="mb-3 text-sm font-bold text-navy-700 dark:text-white">Buscar un DOI</h4>
          <form onSubmit={buscarDoi} className="flex gap-2">
            <input
              value={doi}
              onChange={(e) => setDoi(e.target.value)}
              placeholder="10.1234/ejemplo"
              className="h-11 flex-1 rounded-xl border bg-white/0 p-3 text-navy-700 outline-none dark:bg-white/5 dark:text-white"
            />
            <button disabled={ocupado} className="rounded-xl bg-brand-500 px-4 text-sm font-medium text-white disabled:opacity-60">
              Buscar
            </button>
          </form>
          <label className="mt-2 flex items-center gap-2 text-xs text-gray-600 dark:text-white/70">
            <input type="checkbox" checked={externo} onChange={(e) => setExterno(e.target.checked)} />
            Consultar Crossref/DataCite si no está en los .bib locales (se envía solo el DOI)
          </label>
          {resultadoDoi ? (
            <div className="mt-3 rounded-xl border border-gray-200 p-3 dark:border-white/10">
              <p className="text-sm font-bold text-navy-700 dark:text-white">{resultadoDoi.title}</p>
              <p className="text-xs text-gray-500 dark:text-white/60">
                {[resultadoDoi.author, resultadoDoi.year].filter(Boolean).join(' · ')} · {resultadoDoi.doi} · fuente {resultadoDoi.source}
              </p>
              {resultadoDoi.matches.length ? (
                <p className="mt-1 text-xs text-green-700">
                  ✓ {resultadoDoi.matches.map((m) => `${m.path} · clave ${m.key}${m.active ? ' · bibliografía activa' : ''}`).join('; ')}
                </p>
              ) : null}
              <pre className="mt-2 max-h-40 overflow-auto rounded-lg bg-gray-100 p-2 text-xs dark:bg-navy-800 dark:text-white/80">{resultadoDoi.bibtex}</pre>
              {!resultadoDoi.present_key ? (
                <button
                  onClick={() => incorporar({ bibtex: resultadoDoi.bibtex })}
                  disabled={ocupado}
                  className="mt-2 rounded-xl bg-brand-500 px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
                >
                  Añadir al .bib
                </button>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="rounded-2xl bg-white p-4 shadow-xl shadow-shadow-500 dark:!bg-navy-700 dark:shadow-none">
          <h4 className="mb-3 text-sm font-bold text-navy-700 dark:text-white">Incorporar BibTeX manual</h4>
          <textarea
            value={manual}
            onChange={(e) => setManual(e.target.value)}
            placeholder="@article{clave, title={…}, author={…}, year={2026}, …}"
            className="mb-2 h-32 w-full rounded-xl border bg-white/0 p-3 font-mono text-xs text-navy-700 outline-none dark:bg-white/5 dark:text-white"
          />
          <div className="mb-3 flex items-center gap-2">
            <select value={destino} onChange={(e) => setDestino(e.target.value)} className="h-10 flex-1 rounded-lg border bg-white p-2 text-sm dark:bg-navy-800 dark:text-white">
              {(modelo?.bibs ?? []).map((b) => (
                <option key={b.path} value={b.path}>{b.path} · {b.count} entradas</option>
              ))}
            </select>
            <button
              onClick={() => incorporar({ bibtex: manual })}
              disabled={ocupado || !manual.trim()}
              className="rounded-xl bg-brand-500 px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
            >
              Añadir
            </button>
          </div>
          <p className="text-xs text-gray-500 dark:text-white/60">
            La entrada se incorpora al final del .bib conservando el contenido. La numeración final la decide el estilo bibliográfico.
          </p>
        </div>
      </div>

      <div className="mt-4 rounded-2xl bg-white p-4 shadow-xl shadow-shadow-500 dark:!bg-navy-700 dark:shadow-none">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-bold text-navy-700 dark:text-white">Catálogo de los artículos locales</h4>
          <input
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar por título, clave, alias o DOI…"
            className="h-10 w-72 rounded-xl border bg-white/0 p-3 text-sm text-navy-700 outline-none dark:bg-white/5 dark:text-white"
          />
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filtradas().map((r) => (
            <article key={r.id} className="rounded-xl border border-gray-200 p-3 dark:border-white/10">
              <p className="text-xs text-gray-500 dark:text-white/60">{r.sources.join(' · ')}</p>
              <p className="font-bold text-navy-700 dark:text-white">{r.key}</p>
              <p className="text-xs text-gray-600 dark:text-white/70">{r.title}</p>
              {r.dois.length ? <p className="text-xs text-gray-400">DOI: {r.dois.join(' · ')}</p> : null}
              {r.present_key ? (
                <p className="mt-2 text-xs text-green-700">✓ ya está en el proyecto · clave {r.present_key}</p>
              ) : (
                <div className="mt-2">
                  <code className="text-xs text-brand-500">{'\\cite{' + r.key + '}'}</code>
                  <button
                    onClick={() => incorporar({ catalog_id: r.id })}
                    disabled={ocupado || Boolean(r.conflict) || !modelo?.bibs.length}
                    className="ml-2 rounded-lg bg-brand-500 px-3 py-1 text-xs font-medium text-white disabled:opacity-50"
                  >
                    + Añadir al .bib
                  </button>
                  {r.conflict ? <p className="mt-1 text-xs text-red-600">{r.conflict}</p> : null}
                </div>
              )}
              <details className="mt-2">
                <summary className="cursor-pointer text-xs text-gray-500 dark:text-white/60">Ver entrada BibTeX</summary>
                <pre className="mt-1 max-h-40 overflow-auto rounded-lg bg-gray-100 p-2 text-xs dark:bg-navy-800 dark:text-white/80">{r.bibtex}</pre>
              </details>
            </article>
          ))}
          {modelo && filtradas().length === 0 ? (
            <p className="text-xs text-gray-500 dark:text-white/60">
              {busqueda ? 'Sin coincidencias en el catálogo.' : 'Todo el catálogo ya está en tu bibliografía.'}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
