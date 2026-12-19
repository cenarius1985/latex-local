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

/* Marco del área protegida: sidebar fija, navbar flotante y pie. */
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
        <div className="mx-3.5 flex min-h-screen flex-col pe-3 ps-3 md:me-0 md:pe-3 xl:ms-[300px]">
          <Navbar onOpenSidenav={() => setOpen(!open)} brandText="LaTeX Local" />
          <div className="mx-auto mb-auto h-full min-h-[84vh] w-full">{children}</div>
          <Footer />
        </div>
      </main>
    </div>
  );
}
