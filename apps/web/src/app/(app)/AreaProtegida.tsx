'use client';

import React, { ReactNode, useState } from 'react';
import { usePathname } from 'next/navigation';
import SidebarHorizon, { type Ruta } from '@/components/sidebar';
import Navbar from '@/components/navbar';
import Footer from '@/components/footer/Footer';
import {
  PiArchiveFill,
  PiBookOpenText,
  PiBooksFill,
  PiClockCounterClockwise,
  PiFilePdfFill,
  PiFileText,
  PiGearSixFill,
  PiGitBranch,
  PiKanban,
  PiLayoutFill,
  PiSparkle,
} from 'react-icons/pi';

/* Marco del área protegida: sidebar plegable, navbar flotante y pie. El sidebar
   se abre y se cierra con el botón del navbar; cerrado, el contenido ocupa todo
   el ancho. Dentro de un proyecto, el sidebar lista además los módulos del proyecto. */
export default function AreaProtegida({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const segmentos = (usePathname() ?? '').split('/').filter(Boolean);
  // /proyectos/<id>/<módulo>: el identificador viaja tal cual viene en la ruta.
  const enProyecto = segmentos[0] === 'proyectos' && segmentos.length >= 3;
  const base = enProyecto ? `/proyectos/${segmentos[1]}` : '';
  let nombreProyecto = '';
  if (enProyecto) {
    try {
      nombreProyecto = decodeURIComponent(segmentos[1]);
    } catch {
      nombreProyecto = segmentos[1];
    }
  }
  const enEditor = enProyecto && segmentos[2] === 'editor';

  const rutas: Ruta[] = [
    { name: 'Proyectos', layout: '', path: '/proyectos', icon: <PiBooksFill className="h-6 w-6" /> },
    { name: 'Archivados', layout: '', path: '/proyectos/archivados', icon: <PiArchiveFill className="h-6 w-6" /> },
    { name: 'Papers', layout: '', path: '/papers', icon: <PiFilePdfFill className="h-6 w-6" /> },
    { name: 'Plantillas', layout: '', path: '/plantillas', icon: <PiLayoutFill className="h-6 w-6" /> },
    { name: 'Ajustes', layout: '', path: '/ajustes', icon: <PiGearSixFill className="h-6 w-6" /> },
  ];
  const rutasProyecto: Ruta[] = enProyecto
    ? [
        { name: 'Editor', layout: '', path: `${base}/editor`, icon: <PiFileText className="h-6 w-6" /> },
        { name: 'Referencias', layout: '', path: `${base}/referencias`, icon: <PiBookOpenText className="h-6 w-6" /> },
        { name: 'Tablero', layout: '', path: `${base}/tablero`, icon: <PiKanban className="h-6 w-6" /> },
        { name: 'IA', layout: '', path: `${base}/ia`, icon: <PiSparkle className="h-6 w-6" /> },
        { name: 'Historial', layout: '', path: `${base}/historial`, icon: <PiClockCounterClockwise className="h-6 w-6" /> },
        { name: 'Git', layout: '', path: `${base}/git`, icon: <PiGitBranch className="h-6 w-6" /> },
      ]
    : [];

  return (
    <div className="flex h-full w-full">
      <SidebarHorizon open={open} setOpen={setOpen} routes={rutas} rutasProyecto={rutasProyecto} nombreProyecto={nombreProyecto} />
      <main className="h-full w-full font-dm dark:bg-navy-900">
        {/* pt-4 deja el hueco donde se detiene el navbar (sticky top-4): sin él,
            el navegador corre el navbar 16 px hacia abajo y tapa el contenido. */}
        <div
          className={`mx-3.5 flex min-h-screen flex-col pe-3 ps-3 pt-4 md:me-0 md:pe-3 xl:transition-[margin] xl:duration-200 ${
            open ? 'xl:ms-[300px]' : 'xl:ms-0'
          } ${enEditor ? 'xl:h-screen xl:overflow-hidden' : ''}`}
        >
          <Navbar onOpenSidenav={() => setOpen(!open)} abierto={open} brandText="LaTeX Local" />
          {/* El mínimo de la zona descuenta navbar y pie (174 px): así el pie
              queda al fondo en páginas cortas sin provocar desplazamiento. En el
              editor, la zona mide exactamente el hueco entre navbar y pie: los
              paneles llenan esa altura aunque la barra de acciones ocupe dos
              líneas, y lo que sobra (el registro de la compilación) se ve
              desplazando la zona. El canal de la barra de desplazamiento se
              reserva siempre: así los paneles no cambian de ancho cuando aparece. */}
          <div
            className={`mx-auto mb-auto w-full pt-3 ${
              enEditor ? 'xl:min-h-0 xl:flex-1 xl:overflow-y-auto xl:[scrollbar-gutter:stable]' : 'h-full min-h-[calc(100vh-174px)]'
            }`}
          >
            {children}
          </div>
          <Footer />
        </div>
      </main>
    </div>
  );
}
