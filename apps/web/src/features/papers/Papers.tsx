'use client';
import { useIdioma } from '@/i18n/Idioma';

import { useState } from 'react';
import { MdAdd } from 'react-icons/md';
import type { Paper, ProyectoPaper } from './tipos';
import PapersTabla from './PapersTabla';
import PaperFormulario from './PaperFormulario';
import PaperDetalles from './PaperDetalles';

/* Catálogo de papers (migrado completo del módulo de MRI-US, con la plantilla
   de LaTeX Local): lista con búsqueda y filtros, crear/editar, detalles y PDF
   que vive solo en el disco del equipo. */

type Vista = 'lista' | 'crear' | 'editar' | 'detalles';

export default function Papers() {
  const { tr } = useIdioma();
  const [vista, setVista] = useState<Vista>('lista');
  const [seleccionado, setSeleccionado] = useState<Paper | null>(null);
  const [filtro, setFiltro] = useState('activos');
  const [proyectos, setProyectos] = useState<ProyectoPaper[]>([]);
  const [recargar, setRecargar] = useState(0);

  const volver = () => {
    setSeleccionado(null);
    setVista('lista');
    setRecargar((n) => n + 1);
  };

  return (
    <div className="mt-3">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold text-navy-700 dark:text-white">{tr("Papers")}</h1>
        {vista === 'lista' ? (
          <button
            onClick={() => {
              setSeleccionado(null);
              setVista('crear');
            }}
            className="flex items-center gap-2 rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-brand-600"
          >
            <MdAdd className="h-4 w-4" /> {tr("Nuevo paper")}
          </button>
        ) : null}
      </div>

      {vista === 'lista' ? <PapersTabla key={recargar + filtro} filtro={filtro} cambiarFiltro={setFiltro} proyectos={proyectos} alCargar={setProyectos} onVer={(p) => { setSeleccionado(p); setVista('detalles'); }} onEditar={(p) => { setSeleccionado(p); setVista('editar'); }} /> : null}

      {vista === 'crear' || vista === 'editar' ? (
        <PaperFormulario proyectos={proyectos} filtro={filtro} paper={vista === 'editar' ? seleccionado ?? undefined : undefined} alExito={volver} alCancelar={volver} />
      ) : null}

      {vista === 'detalles' && seleccionado ? (
        <PaperDetalles paper={seleccionado} onEditar={() => setVista('editar')} onCerrar={volver} />
      ) : null}
    </div>
  );
}
