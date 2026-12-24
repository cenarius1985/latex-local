'use client';
import { useIdioma } from '@/i18n/Idioma';

import React, { ReactNode, useState } from 'react';
import { usePathname } from 'next/navigation';
import SidebarHorizon, { type Ruta } from '@/components/sidebar';
import Navbar from '@/components/navbar';
import Footer from '@/components/footer/Footer';
import {
  PiKey,
  PiMarkdownLogo,
  PiCalendarBlank,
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
export default function AreaProtegida({ children, limitado }: { limitado: boolean; children: ReactNode }) {
  const { tr } = useIdioma();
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
  const enEditor = segmentos[0] === 'markdown' || (enProyecto && segmentos[2] === 'editor');

  const rutas: Ruta[] = [
    { name: tr("Proyectos"), layout: '', path: '/proyectos', icon: <PiBooksFill className="h-6 w-6" /> },
    { name: tr("Archivados"), layout: '', path: '/proyectos/archivados', icon: <PiArchiveFill className="h-6 w-6" /> },
    { name: tr("Papers"), layout: '', path: '/papers', icon: <PiFilePdfFill className="h-6 w-6" /> },
    { name: tr("Plantillas"), layout: '', path: '/plantillas', icon: <PiLayoutFill className="h-6 w-6" /> },
    { name: tr("Ajustes"), layout: '', path: '/ajustes', icon: <PiGearSixFill className="h-6 w-6" /> },
  ];
  const rutasProyecto: Ruta[] = enProyecto
    ? [
        { name: 'Editor', layout: '', path: `${base}/editor`, icon: <PiFileText className="h-6 w-6" /> },
        { name: tr("Referencias"), layout: '', path: `${base}/referencias`, icon: <PiBookOpenText className="h-6 w-6" /> },
        { name: tr('Tablero'), layout: '', path: `${base}/tablero`, icon: <PiKanban className="h-6 w-6" /> },
        { name: tr("IA"), layout: '', path: `${base}/ia`, icon: <PiSparkle className="h-6 w-6" /> },
        { name: tr("Historial"), layout: '', path: `${base}/historial`, icon: <PiClockCounterClockwise className="h-6 w-6" /> },
        { name: 'Git', layout: '', path: `${base}/git`, icon: <PiGitBranch className="h-6 w-6" /> },
      ]
    : [];

  if (limitado) {
    rutas.splice(1);
    rutasProyecto.splice(5);
    rutasProyecto.splice(2, 2);
    if (!['reuniones', 'markdown'].includes(segmentos[0]) && (segmentos[0] !== 'proyectos' || (segmentos.length > 1 && !['editor', 'referencias', 'historial', 'mcp'].includes(segmentos[2])))) {
      return <a href="/proyectos">{tr("Volver a mis proyectos")}</a>;
    }
  }
  if (enProyecto) rutasProyecto.push({
    name: 'MCP', layout: '', path: `${base}/mcp`, icon: <PiKey className="h-6 w-6" />,
  });
  const contexto = enProyecto ? '?proyecto=' + encodeURIComponent(nombreProyecto) : '';
  rutas.splice(1, 0,
    { name: 'Markdown', layout: '', path: '/markdown' + contexto, icon: <PiMarkdownLogo className="h-6 w-6" /> },
    { name: tr("Reuniones"), layout: '', path: '/reuniones' + contexto, icon: <PiCalendarBlank className="h-6 w-6" /> }
  );
  return (
    <div className="flex h-full w-full">
      <SidebarHorizon open={open} setOpen={setOpen} routes={rutas} rutasProyecto={rutasProyecto} nombreProyecto={nombreProyecto} />
      <main className="h-full w-full font-dm dark:bg-navy-900">
        <div
          className={`mx-3.5 flex min-h-screen flex-col pe-3 ps-3 md:me-0 md:pe-3 xl:transition-[margin] xl:duration-200 ${enEditor ? 'pt-1' : 'pt-4'} ${
            open ? 'xl:ms-[300px]' : 'xl:ms-0'
          } ${enEditor ? 'xl:h-screen xl:overflow-hidden' : ''}`}
        >
          <Navbar onOpenSidenav={() => setOpen(!open)} abierto={open} brandText="LaTeX Local" compact={enEditor} />
          {/* En el editor, los paneles ocupan el espacio disponible bajo la barra
              compacta. El registro de compilación se ve desplazando esta zona;
              el canal del desplazamiento se reserva para evitar saltos de ancho. */}
          <div
            className={`mx-auto mb-auto w-full ${enEditor ? 'pt-1' : 'pt-3'} ${
              enEditor ? 'xl:min-h-0 xl:flex-1 xl:overflow-y-auto xl:[scrollbar-gutter:stable]' : 'h-full min-h-[calc(100vh-174px)]'
            }`}
          >
            {children}
          </div>
          {enEditor ? null : <Footer />}
        </div>
      </main>
    </div>
  );
}
