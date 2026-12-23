'use client';
import { useIdioma } from '@/i18n/Idioma';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { MdOutlineDescription } from 'react-icons/md';
import { api } from '@/lib/client/api';
import { avisoError, avisoExito, confirmarAccion } from '@/lib/client/avisos';

interface Archivado {
  carpeta: string;
  nombre: string;
  linked: boolean;
  archivo_principal: string;
  motor: string;
  pdf: number | null;
  archivado_en: string | null;
}

function fecha(iso: string | null, locale: string): string {
  if (!iso) return 'fecha desconocida';
  const fecha_ = new Date(iso);
  return Number.isNaN(fecha_.getTime())
    ? 'fecha desconocida'
    : fecha_.toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' });
}

/* Archivar conserva la carpeta del proyecto en .archived/ (los documentos
   nunca se borran) y esta página es la ruta para recuperarlos: cada tarjeta
   restaura el proyecto con su nombre original y su historial intacto. Si ya
   existe otro proyecto con ese nombre, el motor lo explica y no mueve nada. */
export default function Archivados() {
  const { tr, locale } = useIdioma();
  const [archivados, setArchivados] = useState<Archivado[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function cargar() {
    try {
      const respuesta = await api<{ archivados: Archivado[] }>('/api/proyectos/archivados');
      setArchivados(respuesta.archivados);
    } catch (error_) {
      setError(error_ instanceof Error ? error_.message : tr("No se pudieron cargar los archivados"));
    }
  }

  useEffect(() => {
    cargar();
  }, []);

  async function restaurar(a: Archivado) {
    const seguir = await confirmarAccion(
      tr("¿Restaurar «{0}»?", a.nombre),
      tr("La carpeta vuelve al registro de proyectos con su historial. Si ya existe otro proyecto con ese nombre, no se mueve nada y te aviso."),
      tr("Restaurar"),
      false
    );
    if (!seguir) return;
    setOcupado(true);
    try {
      await api('/api/proyectos/archivados', {
        method: 'POST',
        body: JSON.stringify({ carpeta: a.carpeta, enlazada: a.linked, archivo_principal: a.archivo_principal, motor: a.motor }),
      });
      avisoExito(tr("Proyecto restaurado"), tr("«{0}» volvió a Mis proyectos.", a.nombre));
      await cargar();
    } catch (error_) {
      avisoError(tr("No se pudo restaurar"), error_ instanceof Error ? error_.message : tr("Error inesperado"));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div className="mt-3">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold text-navy-700 dark:text-white">{tr("Proyectos archivados")}</h1>
        <Link
          href="/proyectos"
          className="rounded-xl border border-gray-300 px-4 py-2.5 text-sm font-medium text-navy-700 transition hover:bg-gray-100 dark:border-white/20 dark:text-white dark:hover:bg-white/10"
        >
          {tr("← Mis proyectos")}
        </Link>
      </div>

      <p className="mb-6 text-sm text-gray-600 dark:text-gray-400">
        {tr("Archivar no borra nada: la carpeta queda conservada en el registro (")}<code>.archived/</code>{tr(") con su historial. Desde aquí puedes devolver cualquier proyecto a «Mis proyectos».")}
      </p>

      {error ? <p className="mb-4 rounded-lg bg-error-100 px-4 py-3 text-sm text-error-600" role="alert">{error}</p> : null}

      {archivados.length === 0 && !error ? (
        <div className="rounded-2xl border border-dashed border-gray-300 p-16 text-center dark:border-white/20">
          <p className="mb-2 text-lg font-medium text-navy-700 dark:text-white">{tr("No hay proyectos archivados")}</p>
          <p className="text-sm text-gray-600 dark:text-gray-400">{tr("Cuando archives uno con 🗃 aparecerá aquí para poder recuperarlo.")}</p>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
        {archivados.map((a) => (
          <div
            key={a.carpeta}
            className="flex flex-col rounded-2xl bg-white p-5 shadow-xl shadow-shadow-500 dark:!bg-navy-700 dark:shadow-none"
          >
            <div className="mb-3 flex items-start gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gray-100 text-gray-500 dark:bg-white/10 dark:text-white/60">
                <MdOutlineDescription className="h-6 w-6" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h3 className="truncate text-lg font-bold text-navy-700 dark:text-white" title={a.nombre}>{a.nombre}</h3>
                <p className="text-xs text-gray-600 dark:text-gray-400">
                  {tr("archivado el")} {tr(fecha(a.archivado_en, locale))}
                </p>
                <p className="text-xs text-gray-600 dark:text-gray-400">
                  {a.linked ? tr("carpeta vinculada") : tr("proyecto local")} · {a.archivo_principal} · {a.motor}
                </p>
              </div>
            </div>
            <button
              onClick={() => restaurar(a)}
              disabled={ocupado}
              className="mt-auto rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-brand-600 disabled:opacity-60"
            >
              {tr("Restaurar")}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
