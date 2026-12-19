'use client';

import { HiX } from 'react-icons/hi';
import { PiMathOperationsFill } from 'react-icons/pi';
import Links from './components/Links';

/* Barra lateral de Horizon UI. Adaptada de components/sidebar/index.tsx de
   Datacef/DATA-TRACK (9cfff89): marca y enlaces propios de LaTeX Local. */
export interface Ruta {
  name: string;
  layout: string;
  path: string;
  icon?: React.ReactNode;
}

function SidebarHorizon(props: { routes: Ruta[]; open?: boolean; setOpen?: (v: boolean) => void }) {
  const { routes, open, setOpen } = props;
  return (
    <div
      className={`sm:none duration-175 linear fixed !z-50 flex min-h-full w-[300px] flex-col bg-white pb-10 shadow-2xl shadow-white/5 transition-all dark:!bg-navy-800 dark:text-white md:!z-50 lg:!z-50 xl:!z-0 ${
        open ? 'translate-x-0' : '-translate-x-96'
      }`}
    >
      <span
        className="absolute right-4 top-4 block cursor-pointer xl:hidden"
        onClick={() => setOpen?.(false)}
      >
        <HiX />
      </span>

      <div className={`mx-[56px] mt-[50px] flex items-center gap-2.5`}>
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-brand-400 to-brand-600 text-white shadow-lg shadow-brand-500/30">
          <PiMathOperationsFill className="h-5 w-5" />
        </span>
        <div className="mt-0.5 font-poppins text-[26px] font-bold uppercase leading-none text-navy-700 dark:text-white">
          LaTeX <span className="text-brand-500">Local</span>
        </div>
      </div>
      <div className="mb-7 mt-[58px] h-px bg-gray-300 dark:bg-white/30" />

      <ul className="mb-auto pt-1">
        <Links routes={routes} />
      </ul>
    </div>
  );
}

export default SidebarHorizon;
