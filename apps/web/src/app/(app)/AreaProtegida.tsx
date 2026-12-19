'use client';

import React, { ReactNode, useState } from 'react';
import SidebarHorizon, { type Ruta } from '@/components/sidebar';
import Navbar from '@/components/navbar';
import Footer from '@/components/footer/Footer';
import {
  PiBooksFill,
  PiGearSixFill,
  PiLayoutFill,
} from 'react-icons/pi';

/* Marco del área protegida: sidebar plegable, navbar flotante y pie. El sidebar
   se abre y se cierra con el botón del navbar; cerrado, el contenido ocupa todo
   el ancho. */
export default function AreaProtegida({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const rutas: Ruta[] = [
    { name: 'Proyectos', layout: '', path: '/proyectos', icon: <PiBooksFill className="h-6 w-6" /> },
    { name: 'Plantillas', layout: '', path: '/plantillas', icon: <PiLayoutFill className="h-6 w-6" /> },
    { name: 'Ajustes', layout: '', path: '/ajustes', icon: <PiGearSixFill className="h-6 w-6" /> },
  ];
  return (
    <div className="flex h-full w-full">
      <SidebarHorizon open={open} setOpen={setOpen} routes={rutas} />
      <main className="h-full w-full font-dm dark:bg-navy-900">
        {/* pt-4 deja el hueco donde se detiene el navbar (sticky top-4): sin él,
            el navegador corre el navbar 16 px hacia abajo y tapa el contenido. */}
        <div
          className={`mx-3.5 flex min-h-screen flex-col pe-3 ps-3 pt-4 md:me-0 md:pe-3 xl:transition-[margin] xl:duration-200 ${
            open ? 'xl:ms-[300px]' : 'xl:ms-0'
          }`}
        >
          <Navbar onOpenSidenav={() => setOpen(!open)} abierto={open} brandText="LaTeX Local" />
          {/* El mínimo de la zona descuenta navbar y pie (174 px): así el pie
              queda al fondo en páginas cortas sin provocar desplazamiento. */}
          <div className="mx-auto mb-auto h-full min-h-[calc(100vh-174px)] w-full pt-3">{children}</div>
          <Footer />
        </div>
      </main>
    </div>
  );
}
