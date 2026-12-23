'use client';
import { useIdioma } from '@/i18n/Idioma';

import { HiX } from 'react-icons/hi';
import Links from './components/Links';

/* Barra lateral de Horizon UI. Adaptada de components/sidebar/index.tsx de
   Datacef/DATA-TRACK (9cfff89): marca y enlaces propios de LaTeX Local. */
export interface Ruta {
  name: string;
  layout: string;
  path: string;
  icon?: React.ReactNode;
}

function SidebarHorizon(props: {
  routes: Ruta[];
  rutasProyecto?: Ruta[];
  nombreProyecto?: string;
  open?: boolean;
  setOpen?: (v: boolean) => void;
}) {
  const { tr } = useIdioma();
  const { routes, rutasProyecto, nombreProyecto, open, setOpen } = props;
  return (
    <div
      className={`sm:none duration-175 linear fixed !z-50 flex h-full w-[300px] flex-col overflow-y-auto bg-white pb-10 shadow-2xl shadow-white/5 transition-all dark:!bg-navy-800 dark:text-white md:!z-50 lg:!z-50 xl:!z-0 ${
        open ? 'translate-x-0' : '-translate-x-96'
      }`}
    >
      <span
        className="absolute right-4 top-4 block cursor-pointer"
        onClick={() => setOpen?.(false)}
      >
        <HiX />
      </span>

      <div className={`mx-[56px] mt-[50px] flex items-center gap-2.5`}>
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-brand-400 to-brand-600 text-white shadow-lg shadow-brand-500/30">
          <span className="font-serif text-2xl leading-none" aria-label="LaTeX">∫</span>
        </span>
        <div className="mt-0.5 font-poppins text-[26px] font-bold uppercase leading-none text-navy-700 dark:text-white">
          LaTeX <span className="text-brand-500">Local</span>
        </div>
      </div>
      <div className="mb-7 mt-[58px] h-px bg-gray-300 dark:bg-white/30" />

      <div className="mb-auto pt-1">
        <Links routes={routes} />
        {rutasProyecto?.length ? (
          <>
            <div className="mb-7 mt-[58px] h-px bg-gray-300 dark:bg-white/30" />
            <p className="mb-1 px-8 text-[11px] font-bold uppercase tracking-wider text-gray-400 dark:text-white/40">{tr("Este proyecto")}</p>
            <p className="mb-3 truncate px-8 text-sm font-semibold text-navy-700 dark:text-white" title={nombreProyecto}>
              {nombreProyecto}
            </p>
            <Links routes={rutasProyecto} />
          </>
        ) : null}
      </div>
    </div>
  );
}

export default SidebarHorizon;
