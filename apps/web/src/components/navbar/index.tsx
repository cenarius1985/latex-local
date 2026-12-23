'use client';
import { useIdioma } from '@/i18n/Idioma';
import { SelectorIdioma } from '@/i18n/Idioma';

import React from 'react';
import Campana from './Campana';
import { FiAlignJustify } from 'react-icons/fi';
import { RiMoonFill, RiSunFill } from 'react-icons/ri';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/client/api';

/* Barra superior de Horizon UI. Adaptada de components/navbar/index.tsx de
   Datacef/DATA-TRACK (9cfff89). */
const Navbar = (props: { onOpenSidenav: () => void; brandText: string; abierto?: boolean; compact?: boolean }) => {
  const { tr } = useIdioma();
  const { onOpenSidenav, brandText, abierto, compact = false } = props;
  const [darkmode, setDarkmode] = React.useState(false);
  const [nombre, setNombre] = React.useState('');
  const router = useRouter();

  React.useEffect(() => {
    setDarkmode(document.body.classList.contains('dark'));
    api<{ sesion: { nombre: string; correo: string } | null }>('/api/sesion')
      .then((d) => setNombre(d.sesion?.nombre || d.sesion?.correo || ''))
      .catch(() => setNombre(''));
  }, []);

  async function salir() {
    await api('/api/auth/logout', { method: 'POST', body: '{}' }).catch(() => undefined);
    router.replace('/login');
    router.refresh();
  }

  return (
    <nav className={`sticky z-40 flex flex-row flex-wrap items-center justify-between rounded-xl bg-white/10 backdrop-blur-xl dark:bg-[#0b14374d] ${compact ? 'top-0 p-1' : 'top-4 p-2'}`}>
      <div className="ml-[6px]">
        <p className={`shrink font-bold capitalize text-navy-700 dark:text-white ${compact ? 'text-lg' : 'pt-6 text-[33px]'}`}>{brandText}</p>
      </div>
      <div className={`relative flex w-full flex-grow items-center justify-around gap-2 rounded-full bg-white px-2 shadow-xl shadow-shadow-500 dark:!bg-navy-800 dark:shadow-none md:w-auto md:flex-grow-0 md:gap-1 xl:gap-2 ${compact ? 'h-10 py-1' : 'mt-[3px] h-[61px] py-2'}`}>
        <SelectorIdioma compacto />
        <Campana />
        <span
          title={darkmode ? tr("Modo claro") : tr("Modo oscuro")}
          className="flex cursor-pointer rounded-full p-2 text-xl text-gray-600 transition hover:bg-gray-100 dark:text-white dark:hover:bg-white/10"
          onClick={() => {
            document.body.classList.toggle('dark');
            setDarkmode(document.body.classList.contains('dark'));
          }}
        >
          {darkmode ? <RiSunFill className="h-4 w-4 text-gray-600 dark:text-white" /> : <RiMoonFill className="h-4 w-4 text-gray-600 dark:text-white" />}
        </span>
        <span
          title={abierto ? tr("Cerrar menú lateral") : tr("Abrir menú lateral")}
          aria-expanded={abierto}
          className="flex cursor-pointer rounded-full p-2 text-xl text-gray-600 transition hover:bg-gray-100 dark:text-white dark:hover:bg-white/10"
          onClick={onOpenSidenav}
        >
          <FiAlignJustify className={`h-5 w-5 transition-transform duration-200 ${abierto ? 'rotate-90' : ''}`} />
        </span>
        <span className="hidden px-2 text-sm font-medium text-navy-700 dark:text-white sm:block">{nombre}</span>
        <button
          onClick={salir}
          className="rounded-full bg-brand-500 px-4 py-2 text-sm font-medium text-white transition hover:bg-brand-600"
        >
          {tr("Salir")}
        </button>
      </div>
    </nav>
  );
};

export default Navbar;
