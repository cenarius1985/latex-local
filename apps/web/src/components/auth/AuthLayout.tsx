'use client';
import { useIdioma } from '@/i18n/Idioma';
import { SelectorIdioma } from '@/i18n/Idioma';

import React, { ReactNode } from 'react';

/* Marco de las pantallas de acceso, con la columna ilustrada de Horizon UI a
   la izquierda y la tarjeta del formulario a la derecha. Basado en el
   DefaultAuthLayout de Horizon UI (variante de DATA-TRACK). */
export default function AuthLayout({
  titulo,
  subtitulo,
  children,
}: {
  titulo: string;
  subtitulo: string;
  children: ReactNode;
}) {
  const { tr } = useIdioma();
  return (
    <div className="relative flex min-h-screen w-full content-center items-center justify-center bg-[#0b1437]">
      <div
        className="absolute left-0 top-0 flex h-full w-full items-start justify-end bg-[linear-gradient(167deg,#422AFB_0%,#0b1437_60%)]"
      >
        <div className="mx-auto flex min-h-full w-full max-w-[1460px] flex-col items-center gap-6 overflow-hidden lg:flex-row lg:gap-0 lg:justify-around">
          <div className="hidden max-w-[520px] flex-col justify-center lg:flex">
            <div className="mb-8 flex items-center gap-3">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10 text-2xl text-white shadow-xl">
                ∫
              </span>
              <p className="font-poppins text-3xl font-bold uppercase text-white">
                LaTeX <span className="text-brand-200">Local</span>
              </p>
            </div>
            <h2 className="mb-4 font-poppins text-4xl font-bold leading-tight text-white">
              {tr("Tus documentos LaTeX, en un solo espacio.")}
            </h2>
            <p className="text-lg text-white/70">
              {tr("Editor con PDF al lado, historial de versiones, respaldos verificados y herramientas bibliográficas.")}
            </p>
          </div>
          <div className="mb-16 mt-16 flex h-full w-full items-center justify-center px-2 md:mx-0 md:px-0 lg:mb-10 lg:items-center lg:justify-start">
            <div className="mt-[6vh] w-full max-w-full flex-col items-center md:pl-4 lg:pl-0 xl:max-w-[420px]">
              <div className="rounded-[24px] bg-white bg-clip-border px-7 py-8 shadow-3xl shadow-shadow-500 dark:!bg-navy-800 dark:shadow-none sm:px-12">
                <div className="mb-4 flex justify-end"><SelectorIdioma compacto /></div>
                <h3 className="mb-2.5 text-4xl font-bold text-navy-700 dark:text-white">{titulo}</h3>
                <p className="mb-9 ml-1 text-base text-gray-600 dark:text-gray-400">{subtitulo}</p>
                {children}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
