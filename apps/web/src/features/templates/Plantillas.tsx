'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { MdOutlineFileUpload, MdOutlineDownload } from 'react-icons/md';
import { api, csrfToken } from '@/lib/client/api';

interface Plantilla {
  id: string;
  nombre: string;
  descripcion: string;
  etiquetas: string[];
  licencia: string;
  origen: string;
  archivo_principal: string;
  motor: string;
  veces_usada: number;
  archivos: number;
  vista_previa: boolean;
}

interface ProyectoLista {
  nombre: string;
}

/* Biblioteca de plantillas: importar ZIP (Overleaf o propios), usar en
   proyecto nuevo, añadir a uno existente, descargar y guardar como plantilla. */
export default function Plantillas() {
  const [plantillas, setPlantillas] = useState<Plantilla[]>([]);
  const [proyectos, setProyectos] = useState<ProyectoLista[]>([]);
  const [busqueda, setBusqueda] = useState('');
  const [etiqueta, setEtiqueta] = useState('');
  const [aviso, setAviso] = useState<{ texto: string; tipo: 'error' | 'ok' } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const entradaZip = useRef<HTMLInputElement>(null);
  const [candidatos, setCandidatos] = useState<string[] | null>(null);
  const [plantillaElegida, setPlantillaElegida] = useState<string | null>(null);

  async function cargar() {
    try {
      const datos = await api<{ plantillas: Plantilla[] }>('/api/plantillas');
      setPlantillas(datos.plantillas);
      const listaProyectos = await api<{ proyectos: ProyectoLista[] }>('/api/proyectos');
      setProyectos(listaProyectos.proyectos);
    } catch (error) {
      setAviso({ texto: error instanceof Error ? error.message : 'No se pudo cargar la biblioteca', tipo: 'error' });
    }
  }

  useEffect(() => {
    cargar();
  }, []);

  async function accion(datos: Record<string, unknown>, okTexto?: string) {
    setOcupado(true);
    setAviso(null);
    try {
      return await api<Record<string, unknown>>('/api/plantillas', { method: 'POST', body: JSON.stringify(datos) });
    } catch (error) {
      setAviso({ texto: error instanceof Error ? error.message : 'La operación falló', tipo: 'error' });
      return null;
    } finally {
      setOcupado(false);
    }
  }

  async function importar(archivo: File) {
    setOcupado(true);
    setAviso(null);
    try {
      const formulario = new FormData();
      formulario.append('file', archivo);
      formulario.append('nombre', archivo.name.replace(/\.zip$/i, ''));
      const respuesta = await fetch('/api/plantillas', {
        method: 'POST',
        body: formulario,
        headers: { 'x-csrf': csrfToken() },
      });
      const meta = await respuesta.json();
      if (!respuesta.ok) throw new Error(String(meta.detail ?? respuesta.status));
      const candidatos = (meta.candidatos ?? []) as string[];
      if (candidatos.length > 1) {
        setCandidatos(candidatos);
        setPlantillaElegida(String(meta.id));
      } else {
        setAviso({ texto: `Plantilla importada: ${meta.nombre} (principal ${meta.archivo_principal}, motor ${meta.motor})`, tipo: 'ok' });
      }
      await cargar();
    } catch (error) {
      setAviso({ texto: error instanceof Error ? error.message : 'La importación falló', tipo: 'error' });
    } finally {
      setOcupado(false);
    }
  }

  async function elegirPrincipal() {
    // Mantenido para compatibilidad: la elección ahora ocurre en el selector.
    setCandidatos(null);
    setPlantillaElegida(null);
    await cargar();
  }

  const filtradas = plantillas.filter((p) => {
    const texto = (p.nombre + ' ' + p.descripcion).toLocaleLowerCase().includes(busqueda.toLocaleLowerCase());
    const conEtiqueta = !etiqueta || p.etiquetas.includes(etiqueta);
    return texto && conEtiqueta;
  });
  const todasEtiquetas = [...new Set(plantillas.flatMap((p) => p.etiquetas))];

  return (
    <div className="mt-3">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold text-navy-700 dark:text-white">Plantillas</h1>
          <p className="text-sm text-gray-600 dark:text-gray-400">
            Importa ZIP de Overleaf o propios, úsalas en proyectos nuevos y descárgalas cuando quieras.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => entradaZip.current?.click()}
            className="flex items-center gap-2 rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-medium text-white disabled:opacity-60"
            disabled={ocupado}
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
              if (archivo) importar(archivo);
              e.target.value = '';
            }}
          />
        </div>
      </div>

      {aviso ? (
        <p className={`mb-4 rounded-lg px-4 py-3 text-sm ${aviso.tipo === 'error' ? 'bg-red-100 text-red-700' : 'bg-brand-50 text-brand-600'}`}>{aviso.texto}</p>
      ) : null}

      {candidatos && plantillaElegida ? (
        <div className="mb-4 rounded-2xl bg-white p-4 shadow-xl shadow-shadow-500 dark:!bg-navy-700">
          <p className="mb-2 text-sm font-bold text-navy-700 dark:text-white">
            Varios .tex declaran {'\\documentclass'}: elige el archivo principal
          </p>
          <div className="flex gap-2">
            <select
              id="principal"
              className="h-10 rounded-xl border bg-white p-2 text-sm dark:bg-navy-800 dark:text-white"
              onChange={(e) => {
                accion(
                  { accion: 'actualizar', plantilla: plantillaElegida, archivo_principal: e.target.value },
                  'Archivo principal actualizado.'
                ).then(() => {
                  setCandidatos(null);
                  setPlantillaElegida(null);
                });
              }}
              defaultValue=""
            >
              <option value="" disabled>Elige…</option>
              {candidatos.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
        </div>
      ) : null}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <input
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          placeholder="Buscar plantilla…"
          className="h-10 w-64 rounded-xl border bg-white/0 p-3 text-sm text-navy-700 outline-none dark:bg-white/5 dark:text-white"
        />
        <select
          value={etiqueta}
          onChange={(e) => setEtiqueta(e.target.value)}
          className="h-10 rounded-xl border bg-white p-2 text-sm dark:bg-navy-800 dark:text-white"
        >
          <option value="">Todas las etiquetas</option>
          {todasEtiquetas.map((t) => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>
        <Link href="/proyectos" className="ml-auto rounded-xl border border-gray-300 px-4 py-2 text-sm text-navy-700 dark:border-white/20 dark:text-white">
          ← Proyectos
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
        {filtradas.map((p) => (
          <div key={p.id} className="overflow-hidden rounded-2xl bg-white shadow-xl shadow-shadow-500 dark:!bg-navy-700 dark:shadow-none">
            <div className="flex h-40 items-center justify-center bg-gray-100 dark:bg-navy-800">
              {p.vista_previa ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={`/api/motor/plantillas/${p.id}/miniatura`}
                  alt={`Vista previa de ${p.nombre}`}
                  className="h-full object-contain"
                />
              ) : (
                <button
                  onClick={async () => {
                    await fetch(`/api/motor/plantillas/${p.id}/preview`, { method: 'POST', headers: { 'x-csrf': csrfToken() } }).catch(() => undefined);
                    await cargar();
                  }}
                  className="rounded-lg bg-brand-500 px-3 py-1.5 text-xs font-medium text-white"
                >
                  Compilar vista previa
                </button>
              )}
            </div>
            <div className="p-4">
              <h3 className="text-lg font-bold text-navy-700 dark:text-white">{p.nombre}</h3>
              <p className="text-xs text-gray-500 dark:text-white/60">
                {p.origen} · {p.archivo_principal} · {p.motor} · {p.archivos} archivos · usada {p.veces_usada} vez{p.veces_usada === 1 ? '' : 'es'}
              </p>
              <p className="mb-2 text-sm text-gray-600 dark:text-white/70">{p.descripcion}</p>
              <div className="mb-3 flex flex-wrap gap-1">
                {p.etiquetas.map((t) => (
                  <span key={t} className="rounded-full bg-brand-50 px-2 py-0.5 text-xs text-brand-600">{t}</span>
                ))}
              </div>
              <div className="flex flex-wrap gap-2 text-xs">
                <button
                  onClick={async () => {
                    const nombre = prompt('Nombre del proyecto nuevo:', p.nombre.replace(/\s+/g, '') + '_' + new Date().getFullYear());
                    if (!nombre) return;
                    const respuesta = await accion({ accion: 'usar', plantilla: p.id, proyecto: nombre }, 'Proyecto creado desde la plantilla.');
                    if (respuesta) window.location.href = `/proyectos/${encodeURIComponent(nombre)}/editor`;
                  }}
                  disabled={ocupado}
                  className="rounded-lg bg-brand-500 px-3 py-1.5 font-medium text-white disabled:opacity-60"
                >
                  Usar en proyecto nuevo
                </button>
                <button
                  onClick={async () => {
                    const nombre = prompt('Proyecto existente al que añadir:', proyectos[0]?.nombre ?? '');
                    if (!nombre) return;
                    const subcarpeta = prompt('Subcarpeta destino:', 'plantilla') ?? 'plantilla';
                    await accion({ accion: 'anadir', plantilla: p.id, proyecto: nombre, subcarpeta }, 'Plantilla añadida sin sobrescribir.');
                  }}
                  disabled={ocupado || proyectos.length === 0}
                  className="rounded-lg border border-gray-300 px-3 py-1.5 text-navy-700 dark:border-white/20 dark:text-white"
                >
                  Añadir a proyecto
                </button>
                <a
                  href={`/api/motor/plantillas/${p.id}/exportar`}
                  className="flex items-center gap-1 rounded-lg border border-gray-300 px-3 py-1.5 text-navy-700 dark:border-white/20 dark:text-white"
                >
                  <MdOutlineDownload className="h-3.5 w-3.5" /> Descargar
                </a>
                <button
                  onClick={() => {
                    if (confirm(`¿Eliminar la plantilla "${p.nombre}" de la biblioteca? Los proyectos ya creados no se afectan.`))
                      accion({ accion: 'eliminar', plantilla: p.id }, 'Plantilla eliminada.');
                  }}
                  className="rounded-lg border border-gray-300 px-3 py-1.5 text-gray-500 dark:border-white/20 dark:text-white/60"
                >
                  Eliminar
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {plantillas.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-gray-300 p-16 text-center dark:border-white/20">
          <p className="mb-2 text-lg font-medium text-navy-700 dark:text-white">La biblioteca está vacía</p>
          <p className="text-sm text-gray-600 dark:text-gray-400">
            Importa el ZIP de una plantilla de Overleaf, o guarda uno de tus proyectos como plantilla desde su editor.
          </p>
        </div>
      ) : null}
    </div>
  );
}
