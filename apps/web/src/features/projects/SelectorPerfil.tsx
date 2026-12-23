'use client';
import { useIdioma } from '@/i18n/Idioma';

import { useEffect, useState } from 'react';
import { api } from '@/lib/client/api';
import { pedirTexto, avisoExito, avisoError } from '@/lib/client/avisos';
import { PERFIL_DEFECTO, PerfilConvencion } from '@/lib/perfiles';

/* La tabla de convención editable y sus perfiles guardados (PRD 00-24, D1 y
   RF-E8-09): se elige un perfil guardado, se edita la tabla y se guarda con
   nombre para reutilizarla en la siguiente migración (CP-E8-27). */

const ETIQUETAS: [keyof PerfilConvencion, string][] = [
  ['principal', 'Principal'],
  ['capitulos', 'Capítulos'],
  ['imagenes', 'Figuras'],
  ['tablas', 'Tablas'],
  ['estilos', 'Estilos y clases'],
  ['bibliografia', 'Bibliografía'],
  ['otros', 'Otros'],
];

export interface PerfilGuardado {
  id: string;
  nombre: string;
  perfil: PerfilConvencion;
}

export default function SelectorPerfil({ perfil, alCambiar }: { perfil: PerfilConvencion; alCambiar: (perfil: PerfilConvencion) => void }) {
  const { tr } = useIdioma();
  const [guardados, setGuardados] = useState<PerfilGuardado[]>([]);
  const [abierto, setAbierto] = useState(false);

  async function cargar() {
    try {
      const respuesta = await api<{ perfiles: PerfilGuardado[] }>('/api/ajustes/perfiles');
      setGuardados(respuesta.perfiles);
    } catch {
      /* sin perfiles guardados, se sigue con el de fábrica */
    }
  }

  useEffect(() => {
    if (abierto) void cargar();
  }, [abierto]);

  async function guardar() {
    const nombre = await pedirTexto(
      tr("Guardar como perfil"),
      tr("La tabla tal como está quedará disponible en tus próximas migraciones."),
      '',
      tr("Guardar")
    );
    if (!nombre) return;
    try {
      await api('/api/ajustes/perfiles', { method: 'POST', body: JSON.stringify({ nombre, perfil }) });
      avisoExito(tr("Perfil guardado"), tr("«{0}» estará en tus próximas migraciones.", nombre));
      setGuardados((previos) => {
        const otros = previos.filter((p) => p.nombre !== nombre);
        return [...otros, { id: nombre, nombre, perfil } as PerfilGuardado].sort((a, b) => a.nombre.localeCompare(b.nombre));
      });
    } catch (error_) {
      avisoError(tr("No se pudo guardar el perfil"), error_ instanceof Error ? error_.message : tr("Error inesperado"));
    }
  }

  return (
    <details className="mb-3 text-sm text-gray-600 dark:text-gray-400" open={false} onToggle={(e) => setAbierto((e.target as HTMLDetailsElement).open)}>
      <summary className="cursor-pointer">{tr("Convención destino (rol → carpeta)")}</summary>
      <div className="mt-2">
        {guardados.length > 0 ? (
          <label className="mb-2 block">
            {tr("Perfil guardado:")}
            <select
              className="ml-2 rounded-lg border bg-white p-1.5 text-sm text-navy-700 dark:bg-navy-800 dark:text-white"
              onChange={(e) => {
                const elegido = guardados.find((p) => p.nombre === e.target.value);
                if (elegido) alCambiar(validarPerfilDe(elegido.perfil));
                if (e.target.value === '__defecto') alCambiar({ ...PERFIL_DEFECTO });
              }}
              defaultValue=""
            >
              <option value="" disabled>
                {tr("Elegir…")}
              </option>
              <option value="__defecto">{tr("LaTeX Local (de fábrica)")}</option>
              {guardados.map((p) => (
                <option key={p.id} value={p.nombre}>
                  {p.nombre}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <div className="grid grid-cols-2 gap-x-4 gap-y-1 md:grid-cols-3">
          {ETIQUETAS.map(([clave, etiqueta]) => (
            <label key={clave} className="flex items-center gap-2">
              <span className="w-28 shrink-0 text-right">{etiqueta}</span>
              <input
                value={perfil[clave]}
                onChange={(e) => alCambiar({ ...perfil, [clave]: e.target.value })}
                className="w-full rounded-lg border bg-white px-2 py-1 text-xs text-navy-700 dark:bg-navy-800 dark:text-white"
              />
            </label>
          ))}
        </div>
        <button
          type="button"
          onClick={() => void guardar()}
          className="mt-2 rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-medium text-navy-700 hover:bg-gray-100 dark:border-white/20 dark:text-white dark:hover:bg-white/10"
        >
          {tr("Guardar como perfil…")}
        </button>
      </div>
    </details>
  );
}

/** La tabla guardada llega como JSON de la base: se revalida al usarla. */
function validarPerfilDe(perfil: unknown): PerfilConvencion {
  const valido = { ...PERFIL_DEFECTO };
  if (perfil && typeof perfil === 'object') {
    const fuente = perfil as Record<string, unknown>;
    for (const clave of Object.keys(PERFIL_DEFECTO) as (keyof PerfilConvencion)[]) {
      if (typeof fuente[clave] === 'string' && (fuente[clave] as string).length > 0) {
        valido[clave] = fuente[clave] as string;
      }
    }
  }
  return valido;
}
