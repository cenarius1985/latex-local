'use client';
import { useIdioma } from '@/i18n/Idioma';

import { useEffect, useState } from 'react';
import { api } from '@/lib/client/api';

interface Clave {
  id: string;
  nombre: string;
  prefijo: string;
  proyecto: string;
  creado_en: string;
  ultimo_uso_en: string | null;
  revocado_en: string | null;
}

export default function ClavesApi() {
  const { tr } = useIdioma();
  const [claves, setClaves] = useState<Clave[]>([]);
  const [proyectos, setProyectos] = useState<string[]>([]);
  const [claveNueva, setClaveNueva] = useState('');
  const [error, setError] = useState('');
  async function cargar() {
    const [c, p] = await Promise.all([
      api<{ claves: Clave[] }>('/api/claves-api'),
      api<{ proyectos: Array<{ nombre: string; registrado: boolean; disponible: boolean }> }>(
        '/api/proyectos',
      ),
    ]);
    setClaves(c.claves);
    setProyectos(p.proyectos.filter((x) => x.registrado && x.disponible).map((x) => x.nombre));
  }
  useEffect(() => {
    cargar().catch((e) => setError(String(e)));
  }, []);
  async function crear(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setError('');
    setClaveNueva('');
    const datos = new FormData(evento.currentTarget);
    try {
      const respuesta = await api<{ clave: string }>('/api/claves-api', {
        method: 'POST',
        body: JSON.stringify({ nombre: datos.get('nombre'), proyecto: datos.get('proyecto') }),
      });
      setClaveNueva(respuesta.clave);
      (evento.target as HTMLFormElement).reset();
      await cargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("No se pudo crear la clave"));
    }
  }
  async function revocar(id: string) {
    try {
      await api('/api/claves-api', { method: 'DELETE', body: JSON.stringify({ id }) });
      setClaveNueva('');
      await cargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("No se pudo revocar"));
    }
  }
  return (
    <div className="space-y-3 text-sm">
      <p className="text-gray-600 dark:text-white/70">
        {tr("Cada clave permite leer, editar y compilar un solo proyecto desde MCP. Se muestra una vez y puedes revocarla aquí.")}
      </p>
      {!proyectos.length && <p>{tr("Registra un proyecto disponible desde Mis proyectos para generar su clave.")}</p>}
      {error && <p className="text-red-600">{error}</p>}
      <form onSubmit={crear} className="flex flex-wrap gap-2">
        <input
          name="nombre"
          required
          maxLength={80}
          placeholder={tr("Nombre de la clave")}
          className="h-10 rounded-xl border bg-transparent px-3 dark:text-white"
        />
        <select
          name="proyecto"
          required
          className="h-10 rounded-xl border bg-white px-3 dark:bg-navy-800 dark:text-white"
        >
          {proyectos.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        <button
          disabled={!proyectos.length}
          className="rounded-xl bg-brand-500 px-4 py-2 text-white disabled:opacity-50"
        >
          {tr("Crear clave")}
        </button>
      </form>
      {claveNueva && (
        <div className="rounded-xl border border-brand-300 bg-brand-50 p-3 text-navy-700">
          <p className="font-semibold">{tr("Copia esta clave ahora; no volverá a mostrarse.")}</p>
          <code className="block break-all select-all font-mono">{claveNueva}</code>
          <button type="button" onClick={() => setClaveNueva('')} className="mt-2 underline">
            {tr("Ya la guardé")}
          </button>
        </div>
      )}
      <ul className="space-y-2">
        {claves
          .filter((c) => !c.revocado_en)
          .map((c) => (
            <li
              key={c.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2 dark:border-white/20"
            >
              <span>
                <b>{c.nombre}</b> · {c.proyecto} · <code>{c.prefijo}…</code>
              </span>
              <button type="button" onClick={() => revocar(c.id)} className="text-red-600 underline">
                {tr("Revocar")}
              </button>
            </li>
          ))}
      </ul>
    </div>
  );
}
