'use client';
import { useIdioma } from '@/i18n/Idioma';

import { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/client/api';
import { avisoError, avisoExito, confirmarAccion } from '@/lib/client/avisos';
import {
  CATEGORIAS,
  ESTADOS,
  coincideBusqueda,
  paperDeFila,
  type FiltrosPaper,
  type OpcionesPaginacion,
  type Paper,
} from './tipos';

const TARJETA = 'rounded-2xl bg-white shadow-xl shadow-shadow-500 dark:!bg-navy-700 dark:shadow-none';
const ENTRADA = 'h-10 w-full min-w-0 rounded-xl border bg-white/0 p-2 text-sm dark:bg-white/5 dark:text-white';
const ETIQUETA = 'block text-xs text-gray-600 dark:text-white/70';
const SECUNDARIO =
  'rounded-xl border border-gray-300 px-4 py-2 text-sm font-medium text-navy-700 transition hover:bg-gray-100 dark:border-white/20 dark:text-white dark:hover:bg-white/10';

function claseEstado(estado: string): string {
  if (estado === 'Publicado') return 'bg-green-100 text-green-800 dark:!bg-green-500/20 dark:text-green-400';
  if (estado === 'En Revisión') return 'bg-amber-100 text-amber-800 dark:!bg-amber-500/20 dark:text-amber-400';
  if (estado === 'Rechazado') return 'bg-error-100 text-error-600 dark:!bg-red-500/20 dark:text-red-400';
  return 'bg-gray-100 text-gray-700 dark:!bg-white/10 dark:text-white/70';
}

/* Tabla del catálogo: búsqueda de texto, filtros, orden por columna y
   paginación en el navegador (la lista completa llega de una vez, como en
   MRI-US). Las acciones replican las de la página original: 👁️ ✏️ 🗑️ 🔗 📄. */
export default function PapersTabla({ onVer, onEditar, filtro, cambiarFiltro, proyectos, alCargar }: {
  filtro: string;
  cambiarFiltro: (id: string) => void;
  proyectos: import('./tipos').ProyectoPaper[];
  alCargar: (items: import('./tipos').ProyectoPaper[]) => void;
  onVer: (p: Paper) => void; onEditar: (p: Paper) => void }) {
  const { tr } = useIdioma();
  const [compartido, setCompartido] = useState(false);
  const [limpiando, setLimpiando] = useState(false);
  const [papers, setPapers] = useState<Paper[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busqueda, setBusqueda] = useState('');
  const [filtros, setFiltros] = useState<FiltrosPaper>({});
  const [mostrarFiltros, setMostrarFiltros] = useState(false);
  const [orden, setOrden] = useState<OpcionesPaginacion>({ pagina: 1, limite: 10, ordenarPor: 'anio', ordenAscendente: false });

  async function cargar() {
    try {
      setCargando(true);
      setError(null);
      const respuesta = await api<{ papers: unknown[]; proyectos: typeof proyectos; compartido: boolean }>(
        '/api/papers?proyecto=' + encodeURIComponent(filtro));
      alCargar(respuesta.proyectos);
      setCompartido(respuesta.compartido);
      setPapers(respuesta.papers.map(paperDeFila));
    } catch (error_) {
      setError(error_ instanceof Error ? error_.message : tr("No se pudieron cargar los papers"));
    } finally {
      setCargando(false);
    }
  }

  useEffect(() => {
    cargar();
  }, []);

  const visibles = useMemo(() => {
    let lista = papers.filter((p) => coincideBusqueda(p, busqueda));
    if (filtros.anioDesde) lista = lista.filter((p) => p.anio >= filtros.anioDesde!);
    if (filtros.anioHasta) lista = lista.filter((p) => p.anio <= filtros.anioHasta!);
    if (filtros.categoria) lista = lista.filter((p) => p.categoria === filtros.categoria);
    if (filtros.estado) lista = lista.filter((p) => p.estado === filtros.estado);
    if (filtros.autor) lista = lista.filter((p) => p.autores.some((a) => a.toLowerCase().includes(filtros.autor!.toLowerCase())));
    if (filtros.revista) lista = lista.filter((p) => (p.revista ?? '').toLowerCase().includes(filtros.revista!.toLowerCase()));
    const campo = orden.ordenarPor;
    return [...lista].sort((a, b) => {
      const cmp = campo === 'titulo' ? a.titulo.localeCompare(b.titulo) : campo === 'numero' ? a.numero - b.numero : a.anio - b.anio;
      return orden.ordenAscendente ? cmp : -cmp;
    });
  }, [papers, busqueda, filtros, orden]);

  const totalPaginas = Math.max(1, Math.ceil(visibles.length / orden.limite));
  const pagina = Math.min(orden.pagina, totalPaginas);
  const deLaPagina = visibles.slice((pagina - 1) * orden.limite, pagina * orden.limite);

  const limpiables = deLaPagina.filter(p => p.archivado && p.proyectos.length === 1 && (!compartido || p.archivoNombre));
  const accion = compartido ? tr("Liberar PDF local") : tr("Eliminar");
  async function eliminar(lista: Paper[]) {
    const aviso = compartido ? tr("Solo se eliminarán los PDF locales. Las fichas de MRI-US se conservan.")
      : tr("Se eliminarán las fichas y sus PDF. Esta acción es irreversible.");
    if (!await confirmarAccion(accion + ' (' + lista.length + ')', aviso + ' ' + lista.map(p => p.nombre).join(', '), accion, true)) return;
    setLimpiando(true);
    let total = 0;
    try {
      for (const p of lista) {
        const sufijo = p.archivado ? '?limpiar=' + p.proyectos[0] : '';
        await api('/api/papers/' + p.id + sufijo, { method: 'DELETE', body: '{}' });
        total++;
      }
      avisoExito(tr("Limpieza completada"), String(total));
    } catch (error_) {
      avisoError(tr("Limpieza interrumpida") + ' (' + total + '/' + lista.length + ')', error_ instanceof Error ? error_.message : tr("Error inesperado"));
    } finally {
      await cargar();
      setLimpiando(false);
    }
  }

  const icono = (campo: OpcionesPaginacion['ordenarPor']) => (orden.ordenarPor !== campo ? '↕' : orden.ordenAscendente ? '↑' : '↓');
  const cambiarOrden = (campo: OpcionesPaginacion['ordenarPor']) =>
    setOrden((prev) => ({ ...prev, ordenarPor: campo, ordenAscendente: prev.ordenarPor === campo ? !prev.ordenAscendente : false, pagina: 1 }));

  const autoresCortos = (p: Paper) => (p.autores.length <= 2 ? p.autores.join(', ') : `${p.autores[0]} et al.`);

  return (
    <div className="space-y-4">
      {/* Búsqueda y filtros */}
      <div className={`${TARJETA} p-4`}>
        <div className="mb-2 flex flex-wrap items-center gap-3">
          <select className={ENTRADA + ' max-w-full sm:max-w-xs'} aria-label={tr("Filtrar por proyecto")}
            value={filtro} disabled={limpiando} onChange={e => cambiarFiltro(e.target.value)}>
            <option value="activos">{tr("Artículos activos")}</option>
            <option value="libres">{tr("Sin asignar")}</option>
            <option value="archivados">{tr("Artículos archivados")}</option>
            {[false, true].map(archivado => (
              <optgroup key={String(archivado)} label={archivado ? tr("Proyectos archivados") : tr("Proyectos activos")}>
                {proyectos.filter(p => p.archivado === archivado).map(p => <option key={p.id} value={p.id}>{p.nombre}</option>)}
              </optgroup>
            ))}
          </select>
          <input
            type="text"
            placeholder={tr("Buscar por título, nombre, autores, revista o año…")}
            value={busqueda}
            onChange={(e) => {
              setBusqueda(e.target.value);
              setOrden((prev) => ({ ...prev, pagina: 1 }));
            }}
            className={`${ENTRADA} flex-1`}
          />
          <button onClick={() => setMostrarFiltros(!mostrarFiltros)} className={SECUNDARIO}>
            {tr("Filtros")} {mostrarFiltros ? '▲' : '▼'}
          </button>
        </div>
        {mostrarFiltros ? (
          <div className="grid grid-cols-1 gap-3 border-t border-gray-200 pt-4 dark:border-white/10 md:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className={ETIQUETA}>{tr("Año desde")}</label>
              <input type="number" value={filtros.anioDesde ?? ''} onChange={(e) => setFiltros((f) => ({ ...f, anioDesde: e.target.value ? parseInt(e.target.value) : undefined }))} placeholder="1990" className={ENTRADA} />
            </div>
            <div>
              <label className={ETIQUETA}>{tr("Año hasta")}</label>
              <input type="number" value={filtros.anioHasta ?? ''} onChange={(e) => setFiltros((f) => ({ ...f, anioHasta: e.target.value ? parseInt(e.target.value) : undefined }))} placeholder="2026" className={ENTRADA} />
            </div>
            <div>
              <label className={ETIQUETA}>{tr("Categoría")}</label>
              <select value={filtros.categoria ?? ''} onChange={(e) => setFiltros((f) => ({ ...f, categoria: e.target.value || undefined }))} className={ENTRADA}>
                <option value="">{tr("Todas las categorías")}</option>
                {CATEGORIAS.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={ETIQUETA}>{tr("Estado")}</label>
              <select value={filtros.estado ?? ''} onChange={(e) => setFiltros((f) => ({ ...f, estado: e.target.value || undefined }))} className={ENTRADA}>
                <option value="">{tr("Todos los estados")}</option>
                {ESTADOS.map((e) => (
                  <option key={e} value={e}>{tr(e)}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={ETIQUETA}>{tr("Autor")}</label>
              <input type="text" value={filtros.autor ?? ''} onChange={(e) => setFiltros((f) => ({ ...f, autor: e.target.value || undefined }))} placeholder={tr("Apellido")} className={ENTRADA} />
            </div>
            <div>
              <label className={ETIQUETA}>{tr("Revista")}</label>
              <input type="text" value={filtros.revista ?? ''} onChange={(e) => setFiltros((f) => ({ ...f, revista: e.target.value || undefined }))} placeholder={tr("Nombre de la revista")} className={ENTRADA} />
            </div>
            <div className="md:col-span-2 lg:col-span-3">
              <button onClick={() => setFiltros({})} className={SECUNDARIO}>{tr("Limpiar filtros")}</button>
            </div>
          </div>
        ) : null}
      </div>

      <p className="text-sm text-gray-600 dark:text-gray-400">
        {tr("Mostrando")} {deLaPagina.length} {tr("de")} {visibles.length} papers
        <select
          value={orden.limite}
          onChange={(e) => setOrden((prev) => ({ ...prev, limite: parseInt(e.target.value), pagina: 1 }))}
          className="ms-2 rounded-lg border bg-white/0 p-1 text-sm dark:bg-white/5 dark:text-white"
        >
          {[5, 10, 25, 50].map((n) => (
            <option key={n} value={n}>{n} {tr("por página")}</option>
          ))}
        </select>
        {limpiables.length > 0 && <button className={SECUNDARIO} disabled={limpiando} onClick={() => eliminar(limpiables)}>
          {compartido ? tr("Liberar PDF exclusivos de esta página") : tr("Limpiar archivados exclusivos de esta página")} ({limpiables.length})
        </button>}
      </p>

      <div className={`${TARJETA} overflow-hidden`}>
        {cargando ? (
          <p className="p-8 text-center text-gray-600 dark:text-gray-400">{tr("Cargando papers…")}</p>
        ) : error ? (
          <div className="p-8 text-center">
            <p className="text-error-600">{error}</p>
            <button onClick={cargar} className="mt-2 rounded-xl bg-brand-500 px-4 py-2 text-sm text-white hover:bg-brand-600">{tr("Reintentar")}</button>
          </div>
        ) : deLaPagina.length === 0 ? (
          <p className="p-8 text-center text-gray-500 dark:text-gray-400">{tr("No se encontraron papers con esa búsqueda.")}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200 dark:divide-white/10">
              <thead>
                <tr className="bg-gray-50 dark:!bg-white/5">
                  <th onClick={() => cambiarOrden('numero')} className="w-16 cursor-pointer px-3 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500 dark:text-white/60">
                    {tr("N°")} {icono('numero')}
                  </th>
                  <th className="w-32 px-3 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500 dark:text-white/60">{tr("Nombre")}</th>
                  <th onClick={() => cambiarOrden('anio')} className="hidden w-20 cursor-pointer px-3 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500 dark:text-white/60 lg:table-cell">
                    {tr("Año")} {icono('anio')}
                  </th>
                  <th onClick={() => cambiarOrden('titulo')} className="cursor-pointer px-3 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500 dark:text-white/60">
                    {tr("Título")} {icono('titulo')}
                  </th>
                  <th className="hidden w-44 px-3 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500 dark:text-white/60 xl:table-cell">{tr("Autores")}</th>
                  <th className="hidden w-36 px-3 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500 dark:text-white/60 lg:table-cell">{tr("Categoría")}</th>
                  <th className="w-28 px-3 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500 dark:text-white/60">{tr("Estado")}</th>
                  <th className="w-32 px-3 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500 dark:text-white/60">{tr("Acciones")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200 bg-white dark:divide-white/10 dark:!bg-navy-700">
                {deLaPagina.map((p) => (
                  <tr key={p.id} className="hover:bg-gray-50 dark:hover:!bg-white/5">
                    <td className="px-3 py-3 text-sm font-medium text-navy-700 dark:text-white">{p.numero}</td>
                    <td className="max-w-[120px] truncate px-3 py-3 text-sm text-navy-700 dark:text-white" title={p.nombre}>{p.nombre}</td>
                    <td className="hidden px-3 py-3 text-sm text-navy-700 dark:text-white lg:table-cell">{p.anio}</td>
                    <td className="break-words px-3 py-3 text-sm text-navy-700 dark:text-white" title={p.titulo}>{p.titulo}
                      <div className="mt-1 text-xs text-brand-600 dark:text-brand-300">
                        {p.archivado && tr("Archivado · ")}
                        {proyectos.filter(x => p.proyectos.includes(x.id)).map(x => x.nombre).join(' · ') || tr("Sin asignar")}
                      </div>
                    </td>
                    <td className="hidden max-w-[180px] truncate px-3 py-3 text-sm text-gray-600 dark:text-white/70 xl:table-cell" title={p.autores.join(', ')}>{autoresCortos(p)}</td>
                    <td className="hidden px-3 py-3 lg:table-cell">
                      <span className="inline-flex rounded-full bg-brand-100 px-2.5 py-0.5 text-xs font-medium text-brand-600 dark:!bg-brand-500/20 dark:text-brand-300">{p.categoria}</span>
                    </td>
                    <td className="px-3 py-3">
                      <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${claseEstado(p.estado)}`}>{tr(p.estado)}</span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3">
                      <div className="flex items-center gap-1">
                        <button onClick={() => onVer(p)} title={tr("Ver detalles")} className="p-1 text-brand-500 hover:text-brand-600">👁️</button>
                        <button onClick={() => onEditar(p)} title={tr("Editar")} className="p-1 hover:opacity-70">✏️</button>
                        {(!p.proyectos.length || limpiables.includes(p)) && (!compartido || p.archivoNombre) &&
                          <button disabled={limpiando} onClick={() => eliminar([p])} title={accion} className="p-1 hover:opacity-70">🗑️</button>}
                        {p.urlArticulo ? (
                          <a href={p.urlArticulo} target="_blank" rel="noopener noreferrer" title={tr("Ver artículo online")} className="hidden p-1 hover:opacity-70 md:inline-block">🔗</a>
                        ) : null}
                        {p.archivoNombre ? (
                          <a href={`/api/papers/${p.id}/archivo`} target="_blank" rel="noopener noreferrer" title={tr("PDF local: {0}", p.archivoNombre)} className="hidden p-1 hover:opacity-70 md:inline-block">📄</a>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {totalPaginas > 1 ? (
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <button onClick={() => setOrden((o) => ({ ...o, pagina: pagina - 1 }))} disabled={pagina === 1} className={`${SECUNDARIO} disabled:opacity-50`}>{tr("Anterior")}</button>
            <span className="text-sm text-gray-600 dark:text-gray-400">{tr("Página")} {pagina} {tr("de")} {totalPaginas}</span>
            <button onClick={() => setOrden((o) => ({ ...o, pagina: pagina + 1 }))} disabled={pagina === totalPaginas} className={`${SECUNDARIO} disabled:opacity-50`}>{tr("Siguiente")}</button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
