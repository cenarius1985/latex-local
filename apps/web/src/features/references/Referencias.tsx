'use client';
import { useIdioma } from '@/i18n/Idioma';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api, csrfToken } from '@/lib/client/api';
import { avisoError, confirmarAccion } from '@/lib/client/avisos';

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
  bibs: Array<{ path: string; count: number; revision: string }>;
  style: string;
  /** Claves de todas las entradas del proyecto (las que existen aunque el
      catálogo esté vacío): la página las muestra al abrir. */
  keys: string[];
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

interface EntradaValidacion {
  clave: string;
  archivo?: string;
  tipo?: string;
  doi?: string | null;
  arxiv?: string | null;
  estado: string;
  motivo?: string;
  detalles?: string[];
  similitud?: number;
  borde?: boolean;
  candidatos?: Array<{ doi: string; titulo: string; fuente: string }>;
  arbitraje?: string;
}

interface InformeValidacion {
  resumen: Record<string, number>;
  total: number;
  validadas: number;
  entradas: EntradaValidacion[];
  borde: Array<{
    clave: string;
    titulo_local?: string;
    autores_local?: string;
    anio_local?: string;
    titulo_autoridad?: string;
    autores_autoridad?: string;
    anio_autoridad?: string;
    similitud?: number;
    detalles?: string[];
  }>;
  corregido_bib: string;
}

/* Módulo de referencias: catálogo local, búsqueda de DOI, incorporación al
   .bib con control de revisión y organización de la bibliografía. */
export default function Referencias(props: { nombre: string; limitado?: boolean }) {
  const { tr } = useIdioma();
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
  const [validacion, setValidacion] = useState<InformeValidacion | null>(null);
  const [validando, setValidando] = useState(false);
  const [decisiones, setDecisiones] = useState<Record<string, string>>({});
  const [motivosArbitro, setMotivosArbitro] = useState<Record<string, string>>({});
  const [arbitrando, setArbitrando] = useState(false);
  const [proveedores, setProveedores] = useState<Array<{ id: string; nombre: string }>>([]);
  const [proveedorArbitro, setProveedorArbitro] = useState('');
  const [modeloArbitro, setModeloArbitro] = useState('');

  useEffect(() => {
    if (props.limitado) return;
    api<{ proveedores: Array<{ id: string; nombre: string; configurado: boolean }> }>('/api/ia/proveedores')
      .then((datos) => {
        // Vacío = automático: proveedor principal y, si falla, el de respaldo.
        setProveedores(datos.proveedores.filter((p) => p.configurado));
      })
      .catch(() => setProveedores([]));
  }, [props.limitado]);

  async function validarDoi(decisionesPrevias?: Record<string, string>) {
    setValidando(true);
    setAviso(null);
    try {
      const informe = await api<InformeValidacion>(`/api/validar/${proyectoCod}`, {
        method: 'POST',
        body: JSON.stringify({ accion: 'validar', limite: 80, decisiones: decisionesPrevias ?? {} }),
      });
      setValidacion(informe);
      setAviso({
        texto: `Validación completa: ${Object.entries(informe.resumen).map(([k, v]) => `${k} ${v}`).join(' · ')}`,
        tipo: 'ok',
      });
    } catch (error) {
      setAviso({ texto: error instanceof Error ? error.message : tr("La validación falló"), tipo: 'error' });
    } finally {
      setValidando(false);
    }
  }

  async function adjudicarConArbitro() {
    if (!validacion?.borde.length) return;
    setArbitrando(true);
    setAviso(null);
    try {
      const respuesta = await api<{ decisiones: Record<string, string>; motivos: Record<string, string>; modelo: string }>(
        `/api/validar/${proyectoCod}`,
        {
          method: 'POST',
          body: JSON.stringify({
            accion: 'arbitro',
            proveedor_id: proveedorArbitro,
            modelo: modeloArbitro || undefined,
            casos: validacion.borde.map((c) => ({ ...c, doi: entradasPorClave(c.clave)?.doi })),
          }),
        }
      );
      setDecisiones((prev) => ({ ...prev, ...respuesta.decisiones }));
      setMotivosArbitro(respuesta.motivos);
      setAviso({ texto: tr("Árbitro ({0}) resolvió {1} de {2} casos de borde. Aplica las decisiones para ver el informe final.", respuesta.modelo, Object.keys(respuesta.decisiones).length, validacion.borde.length), tipo: 'ok' });
    } catch (error) {
      setAviso({ texto: error instanceof Error ? error.message : tr("El árbitro falló"), tipo: 'error' });
    } finally {
      setArbitrando(false);
    }
  }

  async function guardarCorregido() {
    if (!validacion) return;
    try {
      await api(`/api/validar/${proyectoCod}`, {
        method: 'POST',
        body: JSON.stringify({ accion: 'corregido', corregido_bib: validacion.corregido_bib }),
      });
      setAviso({ texto: tr("referencias-corregidas.bib guardado con respaldo. El .bib original no se tocó."), tipo: 'ok' });
    } catch (error) {
      setAviso({ texto: error instanceof Error ? error.message : tr("No se pudo guardar el corregido"), tipo: 'error' });
    }
  }

  const entradasPorClave = (clave: string) => validacion?.entradas.find((e) => e.clave === clave);

  async function cargar() {
    try {
      const datos = await api<Modelo>(`/api/motor/projects/${proyectoCod}/references`);
      setModelo(datos);
      if (datos.bibs.length) setDestino((prev) => prev || datos.bibs[0].path);
      return datos;
    } catch (error) {
      setAviso({ texto: error instanceof Error ? error.message : tr("No se pudieron cargar las referencias"), tipo: 'error' });
      return null;
    }
  }

  useEffect(() => {
    let cancelado = false;
    // Las entradas existentes se toman al abrir (las del .bib del proyecto); el
    // último informe guardado aparece de inmediato y la validación
    // determinística corre sola, reanudando: sin modelo de IA (el árbitro solo
    // participa después, y solo en casos de borde).
    (async () => {
      const [datos, previo] = await Promise.all([
        cargar(),
        api<{ resumen: Record<string, number>; entradas: EntradaValidacion[]; borde: InformeValidacion["borde"]; total: number; validadas: number }>(
          `/api/validar/${proyectoCod}`, { method: 'GET' }
        ).catch(() => null),
      ]);
      if (cancelado) return;
      if (previo?.entradas?.length) setValidacion(previo as InformeValidacion);
      if (datos?.bibs.length) await validarDoi();
    })();
    return () => {
      cancelado = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nombre]);

  /** Cuando el documento principal no declara bibliografía: crea referencias.bib a su lado y lo
      declara en el documento (con respaldo), tras confirmarlo. Devuelve las bibliografías del
      proyecto, ya con la nueva; null si se canceló o el motor no pudo. */
  async function crearBibliografia(): Promise<Modelo['bibs'] | null> {
    const acepta = await confirmarAccion(
      tr("Crear referencias.bib"),
      tr("El documento principal no declara una bibliografía .bib. Se crea referencias.bib a su lado y se declara en el documento antes de \\end{document} (con respaldo). El estilo se cambia después editando esa línea."),
      tr("Crear"),
      false
    );
    if (!acepta) return null;
    setOcupado(true);
    try {
      await api(`/api/motor/projects/${proyectoCod}/references/iniciar`, { method: 'POST' });
      const datos = await api<Modelo>(`/api/motor/projects/${proyectoCod}/references`);
      setModelo(datos);
      setDestino(datos.bibs[0]?.path ?? '');
      setAviso({ texto: tr("Bibliografía creada: {0} ya está declarado en el documento principal.", datos.bibs[0]?.path ?? 'referencias.bib'), tipo: 'ok' });
      return datos.bibs;
    } catch (error) {
      avisoError(tr("No se pudo crear la bibliografía"), error instanceof Error ? error.message : tr("No se pudo completar."));
      return null;
    } finally {
      setOcupado(false);
    }
  }

  async function incorporar(datos: Record<string, unknown>) {
    if (!modelo) return;
    // Sin bibliografía declarada se crea la del nombre estándar y se incorpora en ella.
    let bibs = modelo.bibs;
    if (!bibs.length) {
      const creadas = await crearBibliografia();
      if (!creadas) return;
      bibs = creadas;
    }
    setOcupado(true);
    try {
      // Se envía la revisión leída (antes iba el número de entradas y el motor respondía 400).
      const bib = bibs.find((b) => b.path === destino) ?? bibs[0];
      const respuesta = await api<{ added: boolean; key: string; path: string }>(`/api/motor/projects/${proyectoCod}/references`, {
        method: 'POST',
        body: JSON.stringify({ ...datos, bib_path: bib.path, revision: bib.revision }),
      });
      setAviso({
        texto: respuesta.added
          ? tr("Referencia incorporada a {0} con respaldo. Ya puedes citarla: \\cite{{1}}", respuesta.path, respuesta.key)
          : tr("Ya existía en el proyecto: se usa su clave sin duplicar."),
        tipo: 'ok',
      });
      setManual('');
      setResultadoDoi(null);
      await cargar();
    } catch (error) {
      setAviso({ texto: error instanceof Error ? error.message : tr("No se pudo incorporar"), tipo: 'error' });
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
      setAviso({ texto: error instanceof Error ? error.message : tr("La búsqueda falló"), tipo: 'error' });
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
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold text-navy-700 dark:text-white">{tr("Referencias de")} {nombre}</h1>
          <p className="text-sm text-gray-600 dark:text-gray-400">
            {modelo
              ? `${modelo.catalog.length} referencias en el catálogo local · ${faltantes} faltan en tu bibliografía · ${modelo.bibs.reduce((n, b) => n + b.count, 0)} entradas en ${modelo.bibs.map((b) => b.path).join(', ') || '—'}.`
              : tr("Cargando…")}
          </p>
        </div>
        <Link href={`/proyectos/${proyectoCod}/editor`} className="rounded-xl border border-gray-300 px-4 py-2 text-sm text-navy-700 dark:border-white/20 dark:text-white">
          {tr("← Volver al editor")}
        </Link>
      </div>

      {/* Sin bibliografía declarada: se ofrece crear la del nombre estándar y usarla. */}
      {modelo && !modelo.bibs.length ? (
        <div role="status" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand-200 bg-brand-50 p-4 text-sm dark:border-brand-500/30 dark:bg-navy-800">
          <p className="text-brand-600 dark:text-white/80">
            {tr("El documento principal no declara una bibliografía .bib todavía. Al crearla se declara")} <code>{'referencias.bib'}</code> {tr("en el documento y las referencias que incorpores van ahí.")}
          </p>
          <button
            onClick={() => void crearBibliografia()}
            disabled={ocupado}
            className="rounded-xl bg-brand-500 px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
          >
            {tr("Crear referencias.bib")}
          </button>
        </div>
      ) : null}

      {/* Las entradas que el proyecto ya tiene: se ven al abrir, sin esperar el catálogo. */}
      {modelo && modelo.bibs.length > 0 ? (
        <details className="mb-4 rounded-2xl bg-white p-4 shadow-xl shadow-shadow-500 dark:!bg-navy-700 dark:shadow-none">
          <summary className="cursor-pointer text-sm font-bold text-navy-700 dark:text-white">
            {tr("Tu bibliografía:")} {modelo.bibs.reduce((n, b) => n + b.count, 0)} {tr("entradas en")} {modelo.bibs.map((b) => b.path).join(', ')}
          </summary>
          <ul className="mt-3 flex max-h-64 flex-wrap gap-1.5 overflow-y-auto text-xs">
            {modelo.keys.map((k) => {
              const estado = validacion?.entradas.find((e) => e.clave === k)?.estado;
              const color =
                estado === 'OK'
                  ? 'bg-brand-50 text-brand-600 dark:bg-navy-800 dark:text-brand-100'
                  : estado === 'MISMATCH' || estado === 'BROKEN'
                    ? 'bg-error-100 text-error-600 dark:bg-navy-800 dark:text-red-300'
                    : estado === 'WARN'
                      ? 'bg-orange-100 text-orange-600 dark:bg-navy-800 dark:text-orange-300'
                      : 'bg-gray-100 text-gray-600 dark:bg-navy-800 dark:text-white/60';
              return (
                <li key={k} className={`rounded-lg px-2 py-0.5 font-mono ${color}`} title={estado ? tr("Validación: {0}", estado) : tr("Sin validar todavía")}>
                  {k}
                </li>
              );
            })}
          </ul>
          <p className="mt-2 text-xs text-gray-500 dark:text-white/50">
            {tr("La validación determinística corre sola al abrir esta página (sin modelo de IA); los casos de borde dudosos quedan pendientes del árbitro solo si lo consultas.")}
          </p>
        </details>
      ) : null}

      {/* Validación DOI→BibTeX (incorpora validacion-doi2bib, por API) */}
      <div className="mb-4 rounded-2xl bg-white p-4 shadow-xl shadow-shadow-500 dark:!bg-navy-700 dark:shadow-none">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-bold text-navy-700 dark:text-white">{tr("Validar DOIs contra Crossref/DataCite")}</h4>
            <p className="text-xs text-gray-500 dark:text-white/60">
              {tr("Compara título, autores, año, journal, volumen y páginas de tus .bib con el registro oficial. Ideal tras importar un proyecto de otra procedencia. Nada se inventa: solo se aceptan DOIs que resolvieron en la autoridad, y el .bib original nunca se modifica.")}
            </p>
          </div>
          <button
            onClick={() => validarDoi()}
            disabled={validando}
            className="rounded-xl bg-brand-500 px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
          >
            {validando ? tr("Validando…") : tr("Validar DOIs")}
          </button>
        </div>

        {validacion ? (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              {Object.entries(validacion.resumen).map(([estado, n]) => (
                <span
                  key={estado}
                  className={`rounded-full px-3 py-1 text-xs font-medium ${
                    estado === 'OK' ? 'bg-green-100 text-green-700'
                    : estado === 'WARN' ? 'bg-amber-100 text-amber-700'
                    : estado === 'MISMATCH' || estado === 'BROKEN' ? 'bg-red-100 text-red-700'
                    : 'bg-gray-100 text-gray-600 dark:bg-white/10 dark:text-white/70'
                  }`}
                >
                  {estado}: {n}
                </span>
              ))}
              <span className="rounded-full bg-gray-100 px-3 py-1 text-xs text-gray-600 dark:bg-white/10 dark:text-white/70">
                {validacion.validadas} {tr("de")} {validacion.total} {tr("consultadas")}
              </span>
            </div>

            {validacion.borde.length > 0 ? (
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 dark:border-amber-500/30 dark:bg-amber-500/10">
                <p className="mb-2 text-sm font-bold text-navy-700 dark:text-white">
                  {validacion.borde.length} {tr("caso(s) de borde: el modelo decide si es el mismo trabajo")}
                </p>
                {!props.limitado && <div className="mb-2 flex flex-wrap items-center gap-2">
                  <select
                    value={proveedorArbitro}
                    onChange={(e) => setProveedorArbitro(e.target.value)}
                    className="h-9 rounded-lg border bg-white p-2 text-xs dark:bg-navy-800 dark:text-white"
                    title={tr("Automático usa el proveedor principal y, si falla, el de respaldo (se configuran en Ajustes › IA)")}
                  >
                    {proveedores.length === 0 ? <option value="">{tr("Sin proveedores configurados")}</option> : null}
                    {proveedores.length > 0 ? <option value="">{tr("Automático: principal → respaldo")}</option> : null}
                    {proveedores.map((p) => (
                      <option key={p.id} value={p.id}>{p.nombre}</option>
                    ))}
                  </select>
                  <input
                    value={modeloArbitro}
                    onChange={(e) => setModeloArbitro(e.target.value)}
                    placeholder={tr("modelo (vacío = el predeterminado)")}
                    className="h-9 w-56 rounded-lg border bg-white/0 p-2 text-xs dark:bg-white/5 dark:text-white"
                  />
                  <button
                    onClick={adjudicarConArbitro}
                    disabled={arbitrando || proveedores.length === 0}
                    className="rounded-lg bg-brand-500 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-60"
                  >
                    {arbitrando ? tr("Consultando…") : tr("Adjudicar con IA")}
                  </button>
                </div>}
                <ul className="space-y-1 text-xs">
                  {validacion.borde.map((c) => (
                    <li key={c.clave} className="text-navy-700 dark:text-white/80">
                      <b>{c.clave}</b> {tr("· sim")} {c.similitud} · {(c.detalles ?? []).join('; ') || tr("diferencias menores")}
                      {motivosArbitro[c.clave] ? <span className="text-brand-600"> {tr("— árbitro:")} {motivosArbitro[c.clave]}</span> : null}
                      {decisiones[c.clave] ? <span className="font-bold"> → {decisiones[c.clave]}</span> : null}
                    </li>
                  ))}
                </ul>
                {Object.keys(decisiones).length ? (
                  <button
                    onClick={() => validarDoi(decisiones)}
                    disabled={validando}
                    className="mt-2 rounded-lg bg-brand-500 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-60"
                  >
                    {tr("Aplicar decisiones y revalidar")}
                  </button>
                ) : null}
              </div>
            ) : null}

            <div className="max-h-80 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-gray-200 dark:border-white/10">
                    {[tr("Clave"), tr("Estado"), 'DOI', tr("Detalle")].map((t) => (
                      <th key={t} className="py-1 pr-2 font-bold text-navy-700 dark:text-white">{t}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {validacion.entradas.map((e) => (
                    <tr key={e.clave} className="border-b border-gray-100 dark:border-white/5">
                      <td className="py-1 pr-2 font-medium text-navy-700 dark:text-white">{e.clave}</td>
                      <td className="py-1 pr-2">
                        <span className={
                          e.estado === 'OK' ? 'text-green-700'
                          : e.estado === 'WARN' ? 'text-amber-600'
                          : e.estado === 'MISMATCH' || e.estado === 'BROKEN' ? 'text-red-600'
                          : 'text-gray-500'
                        }>
                          {e.estado}
                        </span>
                        {e.arbitraje ? <span className="ml-1 text-brand-600">{tr("(árbitro:")} {e.arbitraje})</span> : null}
                      </td>
                      <td className="py-1 pr-2 text-gray-500 dark:text-white/60">{e.doi ?? e.arxiv ?? '—'}</td>
                      <td className="py-1 pr-2 text-gray-600 dark:text-white/70">
                        {(e.detalles ?? []).join('; ') || e.motivo || '—'}
                        {e.candidatos?.length ? (
                          <details className="mt-1">
                            <summary className="cursor-pointer text-brand-500">{e.candidatos.length} {tr("candidatos de Crossref")}</summary>
                            <ul className="mt-1">
                              {e.candidatos.map((c) => (
                                <li key={c.doi}>
                                  <code className="text-brand-500">{c.doi}</code> · {c.titulo}
                                </li>
                              ))}
                            </ul>
                          </details>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={guardarCorregido}
                disabled={!validacion.corregido_bib}
                className="rounded-xl bg-brand-500 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
                title={tr("Escribe referencias-corregidas.bib con las entradas WARN reparadas desde la autoridad; claves conservadas para no romper \\cite")}
              >
                {tr("Guardar referencias-corregidas.bib")}
              </button>
              <span className="text-xs text-gray-500 dark:text-white/60">
                {tr("El .bib original no se modifica; el archivo corregido se guarda con respaldo en el historial.")}
              </span>
            </div>
          </div>
        ) : null}
      </div>

      {aviso ? (
        <p className={`mb-4 rounded-lg px-4 py-3 text-sm ${aviso.tipo === 'error' ? 'bg-red-100 text-red-700' : 'bg-brand-50 text-brand-600'}`}>{aviso.texto}</p>
      ) : null}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl bg-white p-4 shadow-xl shadow-shadow-500 dark:!bg-navy-700 dark:shadow-none">
          <h4 className="mb-3 text-sm font-bold text-navy-700 dark:text-white">{tr("Buscar un DOI")}</h4>
          <form onSubmit={buscarDoi} className="flex gap-2">
            <input
              value={doi}
              onChange={(e) => setDoi(e.target.value)}
              placeholder="10.1234/ejemplo"
              className="h-11 flex-1 rounded-xl border bg-white/0 p-3 text-navy-700 outline-none dark:bg-white/5 dark:text-white"
            />
            <button disabled={ocupado} className="rounded-xl bg-brand-500 px-4 text-sm font-medium text-white disabled:opacity-60">
              {tr("Buscar")}
            </button>
          </form>
          <label className="mt-2 flex items-center gap-2 text-xs text-gray-600 dark:text-white/70">
            <input type="checkbox" checked={externo} onChange={(e) => setExterno(e.target.checked)} />
            {tr("Consultar Crossref/DataCite si no está en los .bib locales (se envía solo el DOI)")}
          </label>
          {resultadoDoi ? (
            <div className="mt-3 rounded-xl border border-gray-200 p-3 dark:border-white/10">
              <p className="text-sm font-bold text-navy-700 dark:text-white">{resultadoDoi.title}</p>
              <p className="text-xs text-gray-500 dark:text-white/60">
                {[resultadoDoi.author, resultadoDoi.year].filter(Boolean).join(' · ')} · {resultadoDoi.doi} {tr("· fuente")} {resultadoDoi.source}
              </p>
              {resultadoDoi.matches.length ? (
                <p className="mt-1 text-xs text-green-700">
                  ✓ {resultadoDoi.matches.map((m) => tr("{0} · clave {1}{2}", m.path, m.key, m.active ? tr(" · bibliografía activa") : '')).join('; ')}
                </p>
              ) : null}
              <pre className="mt-2 max-h-40 overflow-auto rounded-lg bg-gray-100 p-2 text-xs dark:bg-navy-800 dark:text-white/80">{resultadoDoi.bibtex}</pre>
              {!resultadoDoi.present_key ? (
                <button
                  onClick={() => incorporar({ bibtex: resultadoDoi.bibtex })}
                  disabled={ocupado}
                  className="mt-2 rounded-xl bg-brand-500 px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
                >
                  {tr("Añadir al .bib")}
                </button>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="rounded-2xl bg-white p-4 shadow-xl shadow-shadow-500 dark:!bg-navy-700 dark:shadow-none">
          <h4 className="mb-3 text-sm font-bold text-navy-700 dark:text-white">{tr("Incorporar BibTeX manual")}</h4>
          <textarea
            value={manual}
            onChange={(e) => setManual(e.target.value)}
            placeholder="@article{clave, title={…}, author={…}, year={2026}, …}"
            className="mb-2 h-32 w-full rounded-xl border bg-white/0 p-3 font-mono text-xs text-navy-700 outline-none dark:bg-white/5 dark:text-white"
          />
          <div className="mb-3 flex items-center gap-2">
            <select value={destino} onChange={(e) => setDestino(e.target.value)} className="h-10 flex-1 rounded-lg border bg-white p-2 text-sm dark:bg-navy-800 dark:text-white">
              {(modelo?.bibs ?? []).map((b) => (
                <option key={b.path} value={b.path}>{b.path} · {b.count} {tr("entradas")}</option>
              ))}
            </select>
            <button
              onClick={() => incorporar({ bibtex: manual })}
              disabled={ocupado || !manual.trim()}
              className="rounded-xl bg-brand-500 px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
            >
              {tr("Añadir")}
            </button>
          </div>
          <p className="text-xs text-gray-500 dark:text-white/60">
            {tr("La entrada se incorpora al final del .bib conservando el contenido. La numeración final la decide el estilo bibliográfico.")}
          </p>
        </div>
      </div>

      <div className="mt-4 rounded-2xl bg-white p-4 shadow-xl shadow-shadow-500 dark:!bg-navy-700 dark:shadow-none">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-bold text-navy-700 dark:text-white">{tr("Catálogo de los artículos locales")}</h4>
          <input
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder={tr("Buscar por título, clave, alias o DOI…")}
            className="h-10 w-72 rounded-xl border bg-white/0 p-3 text-sm text-navy-700 outline-none dark:bg-white/5 dark:text-white"
          />
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filtradas().map((r) => (
            <article key={r.id} className="rounded-xl border border-gray-200 p-3 dark:border-white/10">
              <p className="text-xs text-gray-500 dark:text-white/60">{r.sources.join(' · ')}</p>
              <p className="font-bold text-navy-700 dark:text-white">{r.key}</p>
              <p className="text-xs text-gray-600 dark:text-white/70">{r.title}</p>
              {r.dois.length ? <p className="text-xs text-gray-400">{tr("DOI:")} {r.dois.join(' · ')}</p> : null}
              {r.present_key ? (
                <p className="mt-2 text-xs text-green-700">{tr("✓ ya está en el proyecto · clave")} {r.present_key}</p>
              ) : (
                <div className="mt-2">
                  <code className="text-xs text-brand-500">{'\\cite{' + r.key + '}'}</code>
                  <button
                    onClick={() => incorporar({ catalog_id: r.id })}
                    disabled={ocupado || Boolean(r.conflict)}
                    className="ml-2 rounded-lg bg-brand-500 px-3 py-1 text-xs font-medium text-white disabled:opacity-50"
                  >
                    {tr("+ Añadir al .bib")}
                  </button>
                  {r.conflict ? <p className="mt-1 text-xs text-red-600">{r.conflict}</p> : null}
                </div>
              )}
              <details className="mt-2">
                <summary className="cursor-pointer text-xs text-gray-500 dark:text-white/60">{tr("Ver entrada BibTeX")}</summary>
                <pre className="mt-1 max-h-40 overflow-auto rounded-lg bg-gray-100 p-2 text-xs dark:bg-navy-800 dark:text-white/80">{r.bibtex}</pre>
              </details>
            </article>
          ))}
          {modelo && filtradas().length === 0 ? (
            <p className="text-xs text-gray-500 dark:text-white/60">
              {busqueda ? tr("Sin coincidencias en el catálogo.") : tr("Todo el catálogo ya está en tu bibliografía.")}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
