'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { MdOutlineFileUpload, MdOutlineDownload, MdOutlineRefresh } from 'react-icons/md';
import { api, asegurarCsrfCliente, csrfToken } from '@/lib/client/api';
import { avisoAtencion, avisoError, avisoExito, confirmarAccion, pedirTexto } from '@/lib/client/avisos';
import { nombreDeProyectoSugerido, resumenDelFallo, type ResultadoVistaPrevia } from '@/lib/client/plantillas';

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

const detalle = (error: unknown, porDefecto: string) => (error instanceof Error ? error.message : porDefecto);

/* Biblioteca de plantillas: importar ZIP (Overleaf o propios), usar en
   proyecto nuevo, añadir a uno existente, descargar y guardar como plantilla.
   Los nombres, las confirmaciones y los avisos van con SweetAlert2 (RF-E3-24). */
export default function Plantillas() {
  const [plantillas, setPlantillas] = useState<Plantilla[]>([]);
  const [proyectos, setProyectos] = useState<ProyectoLista[]>([]);
  const [busqueda, setBusqueda] = useState('');
  const [etiqueta, setEtiqueta] = useState('');
  const [ocupado, setOcupado] = useState(false);
  // Una importación con varios .tex que declaran \documentclass: falta elegir el principal.
  const [pendiente, setPendiente] = useState<{ plantilla: Plantilla; principales: string[] } | null>(null);
  const entradaZip = useRef<HTMLInputElement>(null);

  async function cargar() {
    try {
      const datos = await api<{ plantillas: Plantilla[] }>('/api/plantillas');
      setPlantillas(datos.plantillas);
      const listaProyectos = await api<{ proyectos: ProyectoLista[] }>('/api/proyectos');
      setProyectos(listaProyectos.proyectos);
    } catch (error) {
      avisoError('No se pudo cargar la biblioteca', detalle(error, 'Error inesperado'));
    }
  }

  useEffect(() => {
    cargar();
  }, []);

  async function accion(datos: Record<string, unknown>): Promise<Record<string, unknown> | null> {
    setOcupado(true);
    try {
      return await api<Record<string, unknown>>('/api/plantillas', { method: 'POST', body: JSON.stringify(datos) });
    } catch (error) {
      avisoError('La operación falló', detalle(error, 'Error inesperado'));
      return null;
    } finally {
      setOcupado(false);
    }
  }

  /* Compila la plantilla en el motor y deja su vista previa al día (RF-E3-21). */
  async function compilarVistaPrevia(plantilla: Plantilla) {
    setOcupado(true);
    try {
      const resultado = await api<ResultadoVistaPrevia>(`/api/motor/plantillas/${plantilla.id}/preview`, {
        method: 'POST',
        body: '{}',
      });
      if (resultado.vista_previa) {
        avisoExito('Vista previa lista', `«${plantilla.nombre}» compila: ya se ve su primera página.`);
      } else {
        avisoError(`«${plantilla.nombre}» no compila`, resumenDelFallo(resultado));
      }
    } catch (error) {
      avisoError(`«${plantilla.nombre}» no compila`, detalle(error, 'Error inesperado'));
    } finally {
      setOcupado(false);
      await cargar();
    }
  }

  async function importar(archivo: File) {
    setOcupado(true);
    try {
      await asegurarCsrfCliente();
      const formulario = new FormData();
      formulario.append('file', archivo);
      formulario.append('nombre', archivo.name.replace(/\.zip$/i, ''));
      const respuesta = await fetch('/api/plantillas', {
        method: 'POST',
        body: formulario,
        headers: { 'x-csrf': csrfToken() },
      });
      const meta = await respuesta.json();
      if (!respuesta.ok) throw new Error(String(meta.detail ?? `Error ${respuesta.status}`));
      const importada = meta as Plantilla;
      const principales = (meta.candidatos ?? []) as string[];
      await cargar();
      if (principales.length > 1) {
        // La vista previa se compila en cuanto se elija el archivo principal.
        setPendiente({ plantilla: importada, principales });
        return;
      }
      avisoExito('Plantilla importada', `«${importada.nombre}»: principal ${importada.archivo_principal}, motor ${importada.motor}.`);
      await compilarVistaPrevia(importada);
    } catch (error) {
      avisoError('La importación falló', detalle(error, 'Error inesperado'));
    } finally {
      setOcupado(false);
    }
  }

  async function elegirPrincipal(archivoPrincipal: string) {
    if (!pendiente) return;
    const respuesta = await accion({ accion: 'actualizar', plantilla: pendiente.plantilla.id, archivo_principal: archivoPrincipal });
    setPendiente(null);
    if (respuesta) await compilarVistaPrevia({ ...pendiente.plantilla, archivo_principal: archivoPrincipal });
  }

  async function usarEnProyectoNuevo(p: Plantilla) {
    const nombre = await pedirTexto(
      'Usar en proyecto nuevo',
      'Nombre del proyecto nuevo. Se crea con los archivos de la plantilla.',
      nombreDeProyectoSugerido(p.nombre),
      'Crear'
    );
    if (nombre === null) return;
    const respuesta = await accion({ accion: 'usar', plantilla: p.id, proyecto: nombre });
    if (!respuesta) return;
    avisoExito('Proyecto creado', `«${nombre}» nació de la plantilla «${p.nombre}».`);
    window.location.href = `/proyectos/${encodeURIComponent(nombre)}/editor`;
  }

  async function anadirAProyecto(p: Plantilla) {
    const existentes = proyectos.map((proyecto) => proyecto.nombre);
    const nombre = await pedirTexto(
      'Añadir a un proyecto',
      `Los archivos de la plantilla se copian a una subcarpeta, sin sobrescribir nada. Proyectos: ${existentes.join(', ')}.`,
      existentes[0] ?? '',
      'Siguiente',
      (valor) => (existentes.includes(valor) ? '' : 'Ese proyecto no existe: escribe uno de la lista.')
    );
    if (nombre === null) return;
    const subcarpeta = await pedirTexto('Subcarpeta destino', `Dentro de «${nombre}». Se crea si no existe.`, 'plantilla', 'Añadir');
    if (subcarpeta === null) return;
    const respuesta = await accion({ accion: 'anadir', plantilla: p.id, proyecto: nombre, subcarpeta });
    if (!respuesta) return;
    const copiados = (respuesta.copiados as string[] | undefined) ?? [];
    const omitidos = (respuesta.omitidos as string[] | undefined) ?? [];
    const resumen = `${copiados.length} archivo${copiados.length === 1 ? '' : 's'} en ${nombre}/${subcarpeta}.`;
    if (omitidos.length) {
      avisoAtencion('Plantilla añadida con omisiones', `${resumen} No se pudieron copiar: ${omitidos.join(', ')}.`);
    } else {
      avisoExito('Plantilla añadida', resumen);
    }
  }

  async function eliminar(p: Plantilla) {
    const seguir = await confirmarAccion(
      `¿Eliminar «${p.nombre}»?`,
      'Sale de la biblioteca. Los proyectos ya creados no se afectan.',
      'Eliminar'
    );
    if (!seguir) return;
    const respuesta = await accion({ accion: 'eliminar', plantilla: p.id });
    if (!respuesta) return;
    avisoExito('Plantilla eliminada', `«${p.nombre}» salió de la biblioteca.`);
    await cargar();
  }

  const filtradas = plantillas.filter((p) => {
    const texto = (p.nombre + ' ' + p.descripcion).toLocaleLowerCase().includes(busqueda.toLocaleLowerCase());
    const conEtiqueta = !etiqueta || p.etiquetas.includes(etiqueta);
    return texto && conEtiqueta;
  });
  const todasEtiquetas = [...new Set(plantillas.flatMap((p) => p.etiquetas))];
  const botonBorde =
    'rounded-lg border border-gray-300 px-3 py-1.5 font-medium text-navy-700 disabled:opacity-60 dark:border-white/20 dark:text-white';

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

      {pendiente ? (
        <div className="mb-4 rounded-2xl bg-white p-4 shadow-xl shadow-shadow-500 dark:!bg-navy-700">
          <p className="mb-2 text-sm font-bold text-navy-700 dark:text-white">
            Varios .tex de «{pendiente.plantilla.nombre}» declaran {'\\documentclass'}: elige el archivo principal
          </p>
          <div className="flex gap-2">
            <select
              id="principal"
              className="h-10 rounded-xl border bg-white p-2 text-sm dark:bg-navy-800 dark:text-white"
              onChange={(e) => elegirPrincipal(e.target.value)}
              defaultValue=""
            >
              <option value="" disabled>Elige…</option>
              {pendiente.principales.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <button type="button" onClick={() => setPendiente(null)} className={botonBorde}>
              Más tarde
            </button>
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
          <div key={p.id} className="flex flex-col overflow-hidden rounded-2xl bg-white shadow-xl shadow-shadow-500 dark:!bg-navy-700 dark:shadow-none">
            <div className="flex h-44 items-center justify-center bg-gray-100 dark:bg-navy-800">
              {p.vista_previa ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={`/api/motor/plantillas/${p.id}/miniatura`}
                  alt={`Vista previa de ${p.nombre}`}
                  className="hoja-miniatura h-full object-contain"
                />
              ) : (
                <button
                  onClick={() => compilarVistaPrevia(p)}
                  disabled={ocupado}
                  className="rounded-lg bg-brand-500 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-60"
                >
                  Compilar vista previa
                </button>
              )}
            </div>
            <div className="flex flex-1 flex-col p-4">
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
              <div className="mt-auto flex flex-wrap gap-2 text-xs">
                <button
                  onClick={() => usarEnProyectoNuevo(p)}
                  disabled={ocupado}
                  className="rounded-lg bg-brand-500 px-3 py-1.5 font-medium text-white disabled:opacity-60"
                >
                  Usar en proyecto nuevo
                </button>
                <button
                  onClick={() => anadirAProyecto(p)}
                  disabled={ocupado || proyectos.length === 0}
                  className={botonBorde}
                >
                  Añadir a proyecto
                </button>
                <a
                  href={`/api/motor/plantillas/${p.id}/exportar`}
                  className={`flex items-center gap-1 ${botonBorde}`}
                >
                  <MdOutlineDownload className="h-3.5 w-3.5" /> Descargar
                </a>
                {p.vista_previa ? (
                  <button
                    onClick={() => compilarVistaPrevia(p)}
                    disabled={ocupado}
                    title="Volver a compilar la plantilla y renovar su vista previa"
                    className={botonBorde}
                  >
                    <span className="flex items-center gap-1"><MdOutlineRefresh className="h-3.5 w-3.5" /> Renovar vista</span>
                  </button>
                ) : null}
                <button
                  onClick={() => eliminar(p)}
                  disabled={ocupado}
                  className="rounded-lg border border-gray-300 px-3 py-1.5 text-gray-500 disabled:opacity-60 dark:border-white/20 dark:text-white/60"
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
