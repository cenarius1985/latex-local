'use client';
import { useIdioma } from '@/i18n/Idioma';

import { useEffect, useState } from 'react';
import { api } from '@/lib/client/api';
import { avisoError, confirmarAccion } from '@/lib/client/avisos';
import { PerfilConvencion } from '@/lib/perfiles';

/* Los perfiles de convención guardados (PRD 00-24, CP-E8-27): los que se
   guardan desde el diálogo de migración se administran aquí. */

export default function PerfilesMigracion() {
  const { tr } = useIdioma();
  const [perfiles, setPerfiles] = useState<{ id: string; nombre: string; perfil: PerfilConvencion }[]>([]);
  const [error, setError] = useState<string | null>(null);

  async function cargar() {
    try {
      const respuesta = await api<{ perfiles: { id: string; nombre: string; perfil: PerfilConvencion }[] }>('/api/ajustes/perfiles');
      setPerfiles(respuesta.perfiles);
    } catch (error_) {
      setError(error_ instanceof Error ? error_.message : tr("No se pudieron leer los perfiles"));
    }
  }

  useEffect(() => {
    cargar();
  }, []);

  async function eliminar(id: string, nombre: string) {
    const seguir = await confirmarAccion(tr("¿Eliminar el perfil «{0}»?", nombre), tr("Las migraciones ya hechas no cambian."), tr("Eliminar"), true);
    if (!seguir) return;
    try {
      await api('/api/ajustes/perfiles?id=' + encodeURIComponent(id), { method: 'DELETE', body: '{}' });
      await cargar();
    } catch (error_) {
      avisoError(tr("No se pudo eliminar"), error_ instanceof Error ? error_.message : tr("Error inesperado"));
    }
  }

  return (
    <div className="text-sm text-gray-600 dark:text-white/70">
      <p className="mb-2">
        {tr("La tabla rol → carpeta que la migración usa como destino. Se guarda con nombre desde el diálogo «Nuevo proyecto › Migrar y ordenar» y en cada migración se puede editar.")}
      </p>
      {error ? <p className="mb-2 rounded-lg bg-red-100 px-3 py-2 text-sm text-red-700" role="alert">{error}</p> : null}
      {perfiles.length === 0 && !error ? (
        <p className="text-xs">{tr("Todavía no hay perfiles guardados; la migración usa «LaTeX Local» de fábrica.")}</p>
      ) : null}
      <ul className="space-y-2">
        {perfiles.map((p) => (
          <li key={p.id} className="flex items-start justify-between gap-3 rounded-xl border border-gray-200 p-2 dark:border-white/10">
            <div>
              <p className="font-medium text-navy-700 dark:text-white">{p.nombre}</p>
              <p className="text-xs">
                {Object.entries(p.perfil)
                  .map(([rol, carpeta]) => `${rol} → ${carpeta}`)
                  .join(' · ')}
              </p>
            </div>
            <button
              onClick={() => eliminar(p.id, p.nombre)}
              className="rounded-lg border border-gray-300 px-2 py-1 text-xs text-gray-600 hover:bg-gray-100 dark:border-white/20 dark:text-white/70 dark:hover:bg-white/10"
            >
              {tr("Eliminar")}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
