'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { MdAdd, MdOutlineDescription, MdOutlineDriveFolderUpload, MdOutlineFileUpload } from 'react-icons/md';
import { api, subirArchivo } from '@/lib/client/api';
import { avisoError, avisoExito, confirmarAccion } from '@/lib/client/avisos';
import { textoSinMiniatura, urlMiniatura } from '@/lib/client/proyectos';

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
          className="h-full w-full object-cover object-top"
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

/* Lista de proyectos: crear desde plantilla, importar ZIP o vincular una
   carpeta que ya exista dentro de la carpeta montada (projects/). Cada tarjeta
   muestra la primera página del PDF compilado. */
export default function PaginaProyectos() {
  const [proyectos, setProyectos] = useState<Proyecto[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [dialogo, setDialogo] = useState<'ninguno' | 'crear' | 'vincular'>('ninguno');
  const [ocupado, setOcupado] = useState(false);
  const entradaZip = useRef<HTMLInputElement>(null);
  const router = useRouter();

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

  async function accion(datos: Record<string, string>) {
    setOcupado(true);
    setError(null);
    try {
      const respuesta = await api<{ nombre: string }>('/api/proyectos', { method: 'POST', body: JSON.stringify(datos) });
      setDialogo('ninguno');
      router.push(`/proyectos/${respuesta.nombre}/editor`);
    } catch (error_) {
      setError(error_ instanceof Error ? error_.message : 'La operación falló');
    } finally {
      setOcupado(false);
    }
  }

  async function importarZip(archivo: File) {
    setOcupado(true);
    setError(null);
    try {
      const nombre = 'importado-' + new Date().toISOString().slice(0, 16).replace(/[:T]/g, '');
      await subirArchivo<{ files: number }>(`/api/motor/projects/${nombre}/import`, archivo);
      await db_registrar(nombre);
      avisoExito('ZIP importado', `Quedó como el proyecto «${nombre}».`);
      await cargar();
    } catch (error_) {
      avisoError('La importación falló', error_ instanceof Error ? error_.message : 'Error inesperado');
    } finally {
      setOcupado(false);
    }
  }

  async function db_registrar(nombre: string) {
    await api('/api/proyectos', { method: 'POST', body: JSON.stringify({ accion: 'registrar', nombre }) }).catch(() => undefined);
  }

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

  return (
    <div className="mt-3">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold text-navy-700 dark:text-white">Mis proyectos</h1>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setDialogo('crear')}
            className="flex items-center gap-2 rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-brand-600"
          >
            <MdAdd className="h-4 w-4" /> Nuevo proyecto
          </button>
          <button
            onClick={() => setDialogo('vincular')}
            className="flex items-center gap-2 rounded-xl border border-gray-300 px-4 py-2.5 text-sm font-medium text-navy-700 transition hover:bg-gray-100 dark:border-white/20 dark:text-white dark:hover:bg-white/10"
          >
            <MdOutlineDriveFolderUpload className="h-4 w-4" /> Vincular carpeta
          </button>
          <button
            onClick={() => entradaZip.current?.click()}
            className="flex items-center gap-2 rounded-xl border border-gray-300 px-4 py-2.5 text-sm font-medium text-navy-700 transition hover:bg-gray-100 dark:border-white/20 dark:text-white dark:hover:bg-white/10"
          >
            <MdOutlineFileUpload className="h-4 w-4" /> Importar ZIP
          </button>
          <input
            ref={entradaZip}
            type="file"
            accept=".zip"
            hidden
            onChange={(e) => {
              const archivo = e.target.files?.[0];
              if (archivo) importarZip(archivo);
              e.target.value = '';
            }}
          />
        </div>
      </div>

      {error ? <p className="mb-4 rounded-lg bg-error-100 px-4 py-3 text-sm text-error-600" role="alert">{error}</p> : null}

      {proyectos.length === 0 && !error ? (
        <div className="rounded-2xl border border-dashed border-gray-300 p-16 text-center dark:border-white/20">
          <p className="mb-2 text-lg font-medium text-navy-700 dark:text-white">Aún no hay proyectos</p>
          <p className="text-sm text-gray-600 dark:text-gray-400">
            Crea uno desde una plantilla, importa un ZIP o vincula una carpeta dentro de <code>projects/</code>.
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

      {dialogo !== 'ninguno' ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={(e) => e.target === e.currentTarget && setDialogo('ninguno')}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const datos = new FormData(e.currentTarget);
              accion(
                dialogo === 'crear'
                  ? { accion: 'crear', nombre: String(datos.get('nombre')), plantilla: String(datos.get('plantilla')) }
                  : { accion: 'vincular', carpeta: String(datos.get('carpeta')) }
              );
            }}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl dark:!bg-navy-700"
          >
            <h3 className="mb-4 text-xl font-bold text-navy-700 dark:text-white">
              {dialogo === 'crear' ? 'Nuevo proyecto' : 'Vincular carpeta'}
            </h3>
            {dialogo === 'crear' ? (
              <>
                <label className="mb-2 block text-sm font-medium text-navy-700 dark:text-white">Nombre</label>
                <input
                  name="nombre"
                  required
                  className="mb-3 h-11 w-full rounded-xl border bg-white/0 p-3 text-navy-700 outline-none dark:bg-white/5 dark:text-white"
                  placeholder="MiTesis"
                />
                <label className="mb-2 block text-sm font-medium text-navy-700 dark:text-white">Plantilla</label>
                <select
                  name="plantilla"
                  className="mb-3 h-11 w-full rounded-xl border bg-white p-3 text-navy-700 outline-none dark:bg-navy-800 dark:text-white"
                >
                  <option value="basic">Básico</option>
                  <option value="article">Artículo</option>
                  <option value="beamer">Presentación (beamer)</option>
                  <option value="blank">Vacío</option>
                </select>
              </>
            ) : (
              <>
                <label className="mb-2 block text-sm font-medium text-navy-700 dark:text-white">Carpeta dentro de projects/</label>
                <input
                  name="carpeta"
                  required
                  className="mb-3 h-11 w-full rounded-xl border bg-white/0 p-3 text-navy-700 outline-none dark:bg-white/5 dark:text-white"
                  placeholder="projects/MiTesis"
                />
                <p className="mb-3 text-xs text-gray-600 dark:text-gray-400">
                  La ruta es relativa a la carpeta montada del contenedor (/data/projects). Ejemplo: para
                  <code> projects/Tesis</code>, escribe <code>projects/Tesis</code>.
                </p>
              </>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDialogo('ninguno')}
                className="rounded-xl border border-gray-300 px-4 py-2.5 text-sm text-navy-700 dark:border-white/20 dark:text-white"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={ocupado}
                className="rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-medium text-white disabled:opacity-60"
              >
                {ocupado ? 'Trabajando…' : dialogo === 'crear' ? 'Crear' : 'Vincular'}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
