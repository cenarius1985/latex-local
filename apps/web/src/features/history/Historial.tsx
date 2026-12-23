'use client';
import { useIdioma } from '@/i18n/Idioma';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { compare } from '@latex-local/latex-logic';
import { api } from '@/lib/client/api';
import { avisoError, avisoExito, confirmarAccion } from '@/lib/client/avisos';

interface Version {
  id: string;
  path: string;
  sha256: string;
  size: number;
  reason: string;
  created_at: string;
}

interface Snapshot {
  id: string;
  size: number;
  modified: number;
}

/* Historial fino por archivo (SafeStore): versiones, comparación y
   restauración, más los respaldos ZIP completos del proyecto. */
export default function Historial(props: { nombre: string }) {
  const { tr, locale } = useIdioma();
  const { nombre } = props;
  const proyectoCod = encodeURIComponent(nombre);
  const [archivos, setArchivos] = useState<string[]>([]);
  const [archivo, setArchivo] = useState('');
  const [versiones, setVersiones] = useState<Version[]>([]);
  const [seleccion, setSeleccion] = useState<{ a: string; b: string } | null>(null);
  const [diferencia, setDiferencia] = useState<Array<{ type: string; text: string }> | null>(null);
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [aviso, setAviso] = useState<string | null>(null);
  const [creando, setCreando] = useState(false);
  const [descargando, setDescargando] = useState(false);

  async function cargarSnapshots() {
    try {
      setSnapshots(await api<Snapshot[]>(`/api/motor/projects/${proyectoCod}/snapshots`));
    } catch {
      setSnapshots([]);
    }
  }

  useEffect(() => {
    (async () => {
      try {
        const lista = await api<string[]>(`/api/motor/projects/${proyectoCod}/history-files`);
        setArchivos(lista);
        if (lista.length) setArchivo(lista[0]);
        await cargarSnapshots();
      } catch (error) {
        setAviso(error instanceof Error ? error.message : tr("No se pudo cargar el historial"));
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nombre]);

  useEffect(() => {
    if (!archivo) return;
    (async () => {
      try {
        setVersiones(await api<Version[]>(`/api/motor/projects/${proyectoCod}/history?file=${encodeURIComponent(archivo)}`));
        setSeleccion(null);
        setDiferencia(null);
      } catch (error) {
        setAviso(error instanceof Error ? error.message : tr("No se pudo cargar el archivo"));
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [archivo]);

  async function comparar() {
    if (!seleccion) return;
    try {
      const a = await api<{ content: string }>(`/api/motor/projects/${proyectoCod}/version?file=${encodeURIComponent(archivo)}&version=${encodeURIComponent(seleccion.a)}`);
      const b = await api<{ content: string }>(`/api/motor/projects/${proyectoCod}/version?file=${encodeURIComponent(archivo)}&version=${encodeURIComponent(seleccion.b)}`);
      setDiferencia(compare(a.content, b.content).rows);
    } catch (error) {
      setAviso(error instanceof Error ? error.message : tr("No se pudo comparar"));
    }
  }

  /* Respaldo completo pedido a mano: el motor crea siempre un ZIP nuevo y lo verifica. */
  async function crearRespaldo() {
    setCreando(true);
    try {
      const respaldo = await api<{ files: number }>(`/api/motor/projects/${proyectoCod}/snapshots`, { method: 'POST' });
      await cargarSnapshots();
      avisoExito(tr("Respaldo creado"), tr("{0} {1} en un ZIP verificado.", respaldo.files, respaldo.files === 1 ? 'archivo' : 'archivos'));
    } catch (error) {
      avisoError(tr("No se pudo crear el respaldo"), error instanceof Error ? error.message : tr("Error inesperado"));
    } finally {
      setCreando(false);
    }
  }

  /* El proyecto entero en un ZIP: el motor arma un respaldo de exportación y lo devuelve. */
  async function descargarProyecto() {
    setDescargando(true);
    try {
      const respuesta = await fetch(`/api/motor/projects/${proyectoCod}/export`);
      if (!respuesta.ok) throw new Error(String((await respuesta.json()).detail ?? `Error ${respuesta.status}`));
      const url = URL.createObjectURL(await respuesta.blob());
      const enlace = document.createElement('a');
      enlace.href = url;
      enlace.download = `${nombre}.zip`;
      enlace.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      await cargarSnapshots();
    } catch (error) {
      avisoError(tr("No se pudo descargar el proyecto"), error instanceof Error ? error.message : tr("Error inesperado"));
    } finally {
      setDescargando(false);
    }
  }

  async function restaurar(version: string) {
    // La versión actual queda en el historial antes de sobrescribirla: nada se pierde.
    if (!(await confirmarAccion(tr("Restaurar esta versión"), tr("La actual queda guardada en el historial antes de sobrescribirla."), tr("Restaurar"), false))) return;
    try {
      const estado = await api<{ revision: string }>(`/api/motor/projects/${proyectoCod}/file-state?file=${encodeURIComponent(archivo)}`);
      const csrf = document.cookie.split('; ').find((c) => c.startsWith('latex_csrf='))?.split('=')[1].split('.')[0] ?? '';
      const respuesta = await fetch(`/api/motor/projects/${proyectoCod}/restore`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-csrf': csrf },
        body: JSON.stringify({ file: archivo, version, revision: estado.revision }),
      });
      if (!respuesta.ok) throw new Error((await respuesta.json()).detail);
      setAviso(tr("Versión restaurada. La anterior quedó en el historial."));
      setVersiones(await api<Version[]>(`/api/motor/projects/${proyectoCod}/history?file=${encodeURIComponent(archivo)}`));
    } catch (error) {
      setAviso(error instanceof Error ? error.message : tr("No se pudo restaurar"));
    }
  }

  return (
    <div className="mt-3">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold text-navy-700 dark:text-white">{tr("Historial de")} {nombre}</h1>
          <p className="text-sm text-gray-600 dark:text-gray-400">{tr("Cada guardado conserva antes y después, verificado por SafeStore.")}</p>
        </div>
        <Link href={`/proyectos/${proyectoCod}/editor`} className="rounded-xl border border-gray-300 px-4 py-2 text-sm text-navy-700 dark:border-white/20 dark:text-white">
          {tr("← Volver al editor")}
        </Link>
      </div>
      {aviso ? <p className="mb-4 rounded-lg bg-brand-50 px-4 py-3 text-sm text-brand-600">{aviso}</p> : null}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[300px_1fr]">
        <div className="rounded-2xl bg-white p-4 shadow-xl shadow-shadow-500 dark:!bg-navy-700 dark:shadow-none">
          <h4 className="mb-2 text-sm font-bold text-navy-700 dark:text-white">{tr("Archivos con historial")}</h4>
          <select
            value={archivo}
            onChange={(e) => setArchivo(e.target.value)}
            className="mb-4 h-10 w-full rounded-lg border bg-white p-2 text-sm dark:bg-navy-800 dark:text-white"
          >
            {archivos.map((a) => (
              <option key={a} value={a}>{a}</option>
            ))}
          </select>
          {versiones.length === 0 ? (
            <p className="text-xs text-gray-500">{tr("Este archivo no tiene versiones guardadas.")}</p>
          ) : (
            <ul className="max-h-80 space-y-1 overflow-y-auto">
              {versiones.map((v) => (
                <li key={v.id} className="rounded-lg border border-gray-200 p-2 text-xs dark:border-white/10">
                  <p className="font-medium text-navy-700 dark:text-white">{new Date(v.created_at).toLocaleString(locale)}</p>
                  <p className="text-gray-500 dark:text-white/60">{v.reason} · {(v.size / 1024).toFixed(1)} {tr("KB")}</p>
                  <div className="mt-1 flex gap-2">
                    <button
                      onClick={() => setSeleccion((prev) => ({ a: prev?.a ?? v.id, b: v.id }))}
                      className="text-brand-500 hover:underline"
                    >
                      {tr("Comparar")}
                    </button>
                    <button onClick={() => restaurar(v.id)} className="text-gray-500 hover:underline dark:text-white/70">
                      {tr("Restaurar")}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="space-y-4">
          <div className="rounded-2xl bg-white p-4 shadow-xl shadow-shadow-500 dark:!bg-navy-700 dark:shadow-none">
            <div className="mb-3 flex items-center justify-between">
              <h4 className="text-sm font-bold text-navy-700 dark:text-white">{tr("Comparación")}</h4>
              <button
                onClick={comparar}
                disabled={!seleccion}
                className="rounded-lg bg-brand-500 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
              >
                {tr("Comparar versiones")}
              </button>
            </div>
            {diferencia ? (
              <pre className="max-h-[50vh] overflow-auto text-xs leading-5">
                {diferencia.map((fila, i) => (
                  <div
                    key={i}
                    className={
                      fila.type === 'add'
                        ? 'bg-green-50 text-green-700 dark:bg-green-900/30'
                        : fila.type === 'remove'
                        ? 'bg-red-50 text-red-700 dark:bg-red-900/30'
                        : ''
                    }
                  >
                    {fila.type === 'add' ? '+ ' : fila.type === 'remove' ? '- ' : '  '}
                    {fila.text}
                  </div>
                ))}
              </pre>
            ) : (
              <p className="text-xs text-gray-500 dark:text-white/60">
                {tr("Puls «Comparar» en dos versiones de la lista para verlas lado a lado por líneas.")}
              </p>
            )}
          </div>

          <div className="rounded-2xl bg-white p-4 shadow-xl shadow-shadow-500 dark:!bg-navy-700 dark:shadow-none">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-sm font-bold text-navy-700 dark:text-white">{tr("Respaldos ZIP completos")}</h4>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={crearRespaldo}
                  disabled={creando}
                  className="rounded-lg bg-brand-500 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
                >
                  {creando ? tr("Creando…") : tr("＋ Crear respaldo completo")}
                </button>
                <button
                  onClick={descargarProyecto}
                  disabled={descargando}
                  className="rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-medium text-navy-700 disabled:opacity-50 dark:border-white/20 dark:text-white"
                >
                  {descargando ? tr("Preparando…") : tr("Descargar proyecto ZIP")}
                </button>
              </div>
            </div>
            {snapshots.length === 0 ? (
              <p className="text-xs text-gray-500">{tr("Aún no hay respaldos. Se crean al abrir el proyecto y en cada operación que reordena sus archivos; también puedes crear uno ahora.")}</p>
            ) : (
              <ul className="space-y-1">
                {snapshots.map((s) => (
                  <li key={s.id} className="flex items-center justify-between rounded-lg border border-gray-200 p-2 text-xs dark:border-white/10">
                    <span className="text-navy-700 dark:text-white">{new Date(s.modified * 1000).toLocaleString(locale)}</span>
                    <span className="text-gray-500 dark:text-white/60">{(s.size / 1024 / 1024).toFixed(2)} {tr("MB")}</span>
                    <a
                      href={`/api/motor/projects/${proyectoCod}/snapshot-file/${s.id}`}
                      className="text-brand-500 hover:underline"
                    >
                      {tr("Descargar")}
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
