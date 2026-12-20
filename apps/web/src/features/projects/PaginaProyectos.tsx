'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { MdAdd, MdOutlineDescription } from 'react-icons/md';
import { api } from '@/lib/client/api';
import { avisoError, avisoExito, confirmarAccion, pedirTexto } from '@/lib/client/avisos';
import { textoSinMiniatura, urlMiniatura } from '@/lib/client/proyectos';
import CargarProyecto from './CargarProyecto';
import MigrarProyecto from './MigrarProyecto';

interface Proyecto {
  nombre: string;
  enlazada: boolean;
  disponible: boolean;
  carpeta: string;
  archivo_principal: string;
  motor: string;
  pdf: number | null;
}

/* Primera página del PDF compilado, recortada arriba (donde va el título). La
   genera el motor a partir del PDF (RF-E1-45); la tarjeta solo la pide cuando
   el proyecto tiene PDF y su carpeta está disponible (RF-E1-46). */
function Miniatura({ proyecto }: { proyecto: Proyecto }) {
  const [fallo, setFallo] = useState(false);
  const direccion = urlMiniatura(proyecto);
  return (
    <div className="flex h-44 items-center justify-center overflow-hidden border-b border-gray-200 bg-gray-100 dark:border-white/10 dark:bg-white/5">
      {direccion && !fallo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={direccion}
          alt={`Primera página de ${proyecto.nombre}`}
          loading="lazy"
          onError={() => setFallo(true)}
          className="hoja-miniatura h-full w-full object-cover object-top"
        />
      ) : (
        <span className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
          <MdOutlineDescription className="h-6 w-6" aria-hidden="true" />
          {textoSinMiniatura(proyecto, fallo)}
        </span>
      )}
    </div>
  );
}

/* Lista de proyectos. «Nuevo proyecto» abre el diálogo con los tres caminos del
   PRD 24 (plantilla, cargar un proyecto existente, migrar y ordenar): la carga
   de un ZIP y la de una carpeta viven dentro de ese diálogo, no como botones
   sueltos. Cada tarjeta muestra la primera página del PDF compilado. */
export default function PaginaProyectos() {
  const [proyectos, setProyectos] = useState<Proyecto[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [dialogo, setDialogo] = useState(false);
  const [aOrdenar, setAOrdenar] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function cargar() {
    try {
      const respuesta = await api<{ proyectos: Proyecto[] }>('/api/proyectos');
      setProyectos(respuesta.proyectos);
    } catch (error_) {
      setError(error_ instanceof Error ? error_.message : 'No se pudieron cargar los proyectos');
    }
  }

  useEffect(() => {
    cargar();
  }, []);

  async function archivar(nombre: string) {
    // Archivar no borra documentos: la carpeta queda en .archived/, así que el botón no va en rojo.
    const seguir = await confirmarAccion(
      `¿Archivar «${nombre}»?`,
      'La carpeta se conserva en .archived/ dentro del registro; los documentos no se borran.',
      'Archivar',
      false
    );
    if (!seguir) return;
    setOcupado(true);
    try {
      await api('/api/proyectos/' + encodeURIComponent(nombre), { method: 'DELETE', body: '{}' });
      await cargar();
    } catch (error_) {
      avisoError('No se pudo archivar', error_ instanceof Error ? error_.message : 'Error inesperado');
    } finally {
      setOcupado(false);
    }
  }

  async function renombrar(nombre: string) {
    const nuevo = await pedirTexto(
      'Cambiar nombre del proyecto',
      `Nombre nuevo para «${nombre}». El historial y las conversaciones se conservan.`,
      nombre,
      'Renombrar',
      (valor) => {
        if (valor === nombre) return 'Ese es el nombre actual.';
        if (!/^[\p{L}\p{N}_ -]+$/u.test(valor)) return 'Usa letras, números, espacios, guiones o guiones bajos (sin puntos ni barras).';
        return '';
      }
    );
    if (!nuevo) return;
    setOcupado(true);
    try {
      await api('/api/proyectos/' + encodeURIComponent(nombre), { method: 'PATCH', body: JSON.stringify({ nuevo }) });
      avisoExito('Proyecto renombrado', `«${nombre}» ahora se llama «${nuevo}».`);
      await cargar();
    } catch (error_) {
      avisoError('No se pudo renombrar', error_ instanceof Error ? error_.message : 'Error inesperado');
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div className="mt-3">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold text-navy-700 dark:text-white">Mis proyectos</h1>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setDialogo(true)}
            className="flex items-center gap-2 rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-brand-600"
          >
            <MdAdd className="h-4 w-4" /> Nuevo proyecto
          </button>
        </div>
      </div>

      {error ? <p className="mb-4 rounded-lg bg-error-100 px-4 py-3 text-sm text-error-600" role="alert">{error}</p> : null}

      {proyectos.length === 0 && !error ? (
        <div className="rounded-2xl border border-dashed border-gray-300 p-16 text-center dark:border-white/20">
          <p className="mb-2 text-lg font-medium text-navy-700 dark:text-white">Aún no hay proyectos</p>
          <p className="text-sm text-gray-600 dark:text-gray-400">
            Crea uno desde una plantilla, carga un proyecto existente (ZIP o carpeta) o vincula una carpeta dentro de{' '}
            <code>projects/</code>, todo desde «Nuevo proyecto».
          </p>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
        {proyectos.map((p) => (
          <div
            key={p.nombre}
            className="flex flex-col overflow-hidden rounded-2xl bg-white shadow-xl shadow-shadow-500 dark:!bg-navy-700 dark:shadow-none"
          >
            <Miniatura key={`${p.nombre}|${p.pdf}`} proyecto={p} />
            <div className="flex flex-1 flex-col p-5">
              <div className="mb-3 flex items-start justify-between">
                <div>
                  <h3 className="text-lg font-bold text-navy-700 dark:text-white">{p.nombre}</h3>
                  <p className="text-xs text-gray-600 dark:text-gray-400">
                    {p.enlazada ? 'carpeta vinculada' : 'proyecto local'} · {p.archivo_principal} · {p.motor}
                  </p>
                </div>
                {!p.disponible ? (
                  <span className="rounded-full bg-error-100 px-2 py-1 text-xs text-error-600">carpeta no disponible</span>
                ) : null}
              </div>
              <div className="mt-auto flex gap-2">
                <Link
                  href={`/proyectos/${encodeURIComponent(p.nombre)}/editor`}
                  className="flex-1 rounded-xl bg-brand-500 px-4 py-2.5 text-center text-sm font-medium text-white transition hover:bg-brand-600"
                >
                  Abrir editor
                </Link>
                <Link
                  href={`/proyectos/${encodeURIComponent(p.nombre)}/historial`}
                  className="rounded-xl border border-gray-300 px-4 py-2.5 text-sm font-medium text-navy-700 transition hover:bg-gray-100 dark:border-white/20 dark:text-white dark:hover:bg-white/10"
                >
                  Historial
                </Link>
                <button
                  onClick={() => setAOrdenar(p.nombre)}
                  disabled={ocupado || !p.disponible}
                  title="Ordenar a la convención (migración verificada)"
                  className="rounded-xl border border-gray-300 px-3 py-2.5 text-sm text-gray-600 transition hover:bg-gray-100 dark:border-white/20 dark:text-white/70 dark:hover:bg-white/10"
                >
                  ⇄
                </button>
                <button
                  onClick={() => renombrar(p.nombre)}
                  disabled={ocupado}
                  title="Cambiar nombre del proyecto"
                  className="rounded-xl border border-gray-300 px-3 py-2.5 text-sm text-gray-600 transition hover:bg-gray-100 dark:border-white/20 dark:text-white/70 dark:hover:bg-white/10"
                >
                  ✏️
                </button>
                <button
                  onClick={() => archivar(p.nombre)}
                  disabled={ocupado}
                  title="Archivar proyecto"
                  className="rounded-xl border border-gray-300 px-3 py-2.5 text-sm text-gray-600 transition hover:bg-gray-100 dark:border-white/20 dark:text-white/70 dark:hover:bg-white/10"
                >
                  🗃
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      <CargarProyecto abierto={dialogo} cerrar={() => setDialogo(false)} alTerminar={cargar} />
      <MigrarProyecto nombre={aOrdenar ?? ''} abierto={Boolean(aOrdenar)} cerrar={() => { setAOrdenar(null); cargar(); }} />
    </div>
  );
}
