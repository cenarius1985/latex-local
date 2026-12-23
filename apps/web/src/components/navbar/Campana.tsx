'use client';
import { useIdioma } from '@/i18n/Idioma';

import { useEffect, useRef, useState } from 'react';
import { FiBell, FiCalendar, FiGitPullRequest } from 'react-icons/fi';
import { api } from '@/lib/client/api';
import type { Avisos } from '@/features/reuniones/modelo';

export default function Campana() {
  const { tr } = useIdioma();
  const [data, setData] = useState<Avisos>();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    let seq = 0;
    async function refresh() {
      if (document.hidden) return;
      const n = ++seq;
      try {
        const result = await api<Avisos>('/api/reuniones?avisos=1', { cache: 'no-store' });
        if (n === seq) { setData(result); setError(false); }
      } catch { if (n === seq) setError(true); }
    }
    function outside(e: PointerEvent) { if (!root.current?.contains(e.target as Node)) setOpen(false); }
    void refresh();
    const timer = setInterval(refresh, 30000);
    window.addEventListener('actualizar-avisos', refresh);
    document.addEventListener('visibilitychange', refresh);
    document.addEventListener('pointerdown', outside);
    return () => {
      seq++; clearInterval(timer);
      window.removeEventListener('actualizar-avisos', refresh);
      document.removeEventListener('visibilitychange', refresh);
      document.removeEventListener('pointerdown', outside);
    };
  }, []);
  const total = data?.avisos.length ?? 0;
  return <div ref={root} onKeyDown={e => { if (e.key === 'Escape') { setOpen(false); button.current?.focus(); } }}>
    <button ref={button} aria-expanded={open} aria-label={tr('Notificaciones, {0} pendientes', total)} title={tr("Notificaciones")}
      className="relative flex rounded-full p-2 text-lg text-gray-600 hover:bg-gray-100 dark:text-white dark:hover:bg-white/10"
      onClick={() => { if (!open) window.dispatchEvent(new Event('actualizar-avisos')); setOpen(!open); }}>
      <FiBell/>
      <span aria-live="polite" className="absolute -right-1 -top-1 rounded-full bg-red-500 px-1 text-xs font-bold text-white">
        {total ? total : error || data?.incompleto ? '!' : ''}
      </span>
    </button>
    {open && <section aria-label={tr("Notificaciones")} className="absolute right-0 top-full mt-2 w-[min(360px,88vw)] rounded-2xl border border-gray-200 bg-white p-4 text-sm text-navy-700 shadow-xl dark:border-white/20 dark:bg-navy-800 dark:text-white">
      <h2 className="mb-2 flex items-center justify-between font-bold">{tr("Notificaciones")} <span>{total}</span></h2>
      {error ? <p role="alert">{tr("No se pudieron actualizar los avisos.")}</p> : !data ? <p>{tr("Consultando…")}</p> :
        data.incompleto ? <p>{tr("Las revisiones no están disponibles.")}</p> : !total && <p>{tr("Estás al día.")}</p>}
      <div className="max-h-[55vh] overflow-y-auto">
        {data?.avisos.map(a => <a key={a.id} target="_blank" rel="noopener" onClick={() => setOpen(false)}
          href={a.revision ? '/proyectos/' + encodeURIComponent(a.carpeta) + '/editor?revision=' + a.id : '/reuniones?id=' + a.id}
          className="flex items-start gap-3 rounded-xl p-2 hover:bg-gray-50 dark:hover:bg-white/10">
          <span className="mt-1 text-lg text-brand-400">{a.revision ? <FiGitPullRequest/> : <FiCalendar/>}</span>
          <span className="min-w-0 break-words"><b>{a.titulo}</b><br/>{a.detalle}<br/><small>{a.carpeta}</small></span>
        </a>)}
      </div>
      <a href="/reuniones" target="_blank" rel="noopener" className="mt-3 block font-bold text-brand-500 dark:text-brand-200">{tr("Ver reuniones →")}</a>
    </section>}
  </div>;
}
