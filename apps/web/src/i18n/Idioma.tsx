'use client';

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { esIdioma, preferencia, traducir, type Idioma } from './idiomas';

function mensajes(idioma: Idioma) {
  return {
    idioma,
    locale: idioma === 'en' ? 'en-US' : 'es-CL',
    tr: traducir.bind(null, idioma),
  };
}

const Contexto = createContext({ ...mensajes('es'), cambiar: (_valor: Idioma) => {} });
export const useIdioma = () => useContext(Contexto);

export function IdiomaProvider({ inicial, children }: { inicial: Idioma; children: ReactNode }) {
  const [idioma, actualizar] = useState(inicial);
  useEffect(() => {
    document.documentElement.lang = idioma;
  }, [idioma]);

  useEffect(() => {
    function sincronizar(evento: StorageEvent) {
      if (evento.key === preferencia && esIdioma(evento.newValue)) actualizar(evento.newValue);
    }
    window.addEventListener('storage', sincronizar);
    return () => window.removeEventListener('storage', sincronizar);
  }, []);

  const valor = useMemo(() => ({
    ...mensajes(idioma),
    cambiar(nuevo: Idioma) {
      if (!esIdioma(nuevo)) return;
      actualizar(nuevo);
      document.cookie = preferencia + '=' + nuevo + '; Path=/; Max-Age=31536000; SameSite=Lax';
      try { localStorage.setItem(preferencia, nuevo); } catch { /* almacenamiento restringido */ }
    },
  }), [idioma]);
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export function SelectorIdioma({ compacto = false }: { compacto?: boolean }) {
  const { idioma, tr, cambiar } = useIdioma();
  return (
    <label className="inline-flex items-center gap-2 text-sm font-medium text-navy-700 dark:text-white">
      {!compacto && tr('Idioma de la interfaz')}
      <select
        aria-label={tr('Idioma de la interfaz')}
        className="rounded-lg border border-gray-200 bg-white px-2 py-1 dark:border-navy-600 dark:bg-navy-800"
        value={idioma}
        onChange={e => { if (esIdioma(e.target.value)) cambiar(e.target.value); }}
      >
        <option value="es" lang="es">{compacto ? 'ES' : 'Español'}</option>
        <option value="en" lang="en">{compacto ? 'EN' : 'English'}</option>
      </select>
    </label>
  );
}
