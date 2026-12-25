'use client';
import { useIdioma } from '@/i18n/Idioma';

import { useState } from 'react';
import { api, subirArchivo } from '@/lib/client/api';
import { avisoError, avisoExito } from '@/lib/client/avisos';
import {
  CATEGORIAS,
  ESTADOS,
  cuerpoDeFormulario,
  paperAFormulario,
  validarPaperForm,
  type Paper,
  type PaperFormulario as Formulario,
} from './tipos';

const ENTRADA = 'h-10 w-full min-w-0 rounded-xl border bg-white/0 p-2 text-sm dark:bg-white/5 dark:text-white';
const ETIQUETA = 'block text-xs text-gray-600 dark:text-white/70';
const SECUNDARIO =
  'rounded-xl border border-gray-300 px-4 py-2.5 text-sm font-medium text-navy-700 transition hover:bg-gray-100 dark:border-white/20 dark:text-white dark:hover:bg-white/10';
const VACIO: Formulario = {
  numero: '',
  nombre: '',
  anio: '',
  titulo: '',
  autores: '',
  resumen: '',
  palabrasClave: '',
  urlArticulo: '',
  revista: '',
  volumen: '',
  paginas: '',
  doi: '',
  fechaPublicacion: '',
  categoria: '',
  estado: '',
};

/* Formulario de crear/editar paper: los mismos campos y validaciones que
   MRI-US. El PDF se sube después de guardar los datos y queda SOLO en el
   disco del equipo (data/papers), nunca en la nube. */
export default function PaperFormulario({
  paper, proyectos, filtro,
  alExito,
  alCancelar,
}: {
  paper?: Paper;
  proyectos: import('./tipos').ProyectoPaper[];
  filtro: string;
  alExito: () => void;
  alCancelar: () => void;
}) {
  const { tr } = useIdioma();
  const [ids, setIds] = useState<string[]>(() => paper?.proyectos ??
    proyectos.filter(p => p.id === filtro && !p.archivado).map(p => p.id));
  const [form, setForm] = useState<Formulario>(paper ? paperAFormulario(paper) : VACIO);
  const [ocupado, setOcupado] = useState(false);
  const poner = (campo: keyof Formulario) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [campo]: e.target.value }));

  async function guardar() {
    const soloVinculos = paper && JSON.stringify(form) === JSON.stringify(paperAFormulario(paper));
    const errores = soloVinculos ? [] : validarPaperForm(form);
    if (errores.length) {
      avisoError(tr("Revisa el formulario"), errores.join('\n'));
      return;
    }
    setOcupado(true);
    try {
      const cuerpo = JSON.stringify({ ...(soloVinculos ? {} : cuerpoDeFormulario(form)), proyectos: ids, proyectosAnteriores: paper?.proyectos ?? [] });
      let id = paper?.id;
      if (paper) {
        await api('/api/papers/' + paper.id, { method: 'PATCH', body: cuerpo });
      } else {
        const creado = await api<{ id: string }>('/api/papers', { method: 'POST', body: cuerpo });
        id = creado.id;
      }
      if (form.archivo && id) {
        await subirArchivo(`/api/papers/${id}/archivo`, form.archivo);
      }
      avisoExito(paper ? tr("Paper actualizado") : tr("Paper creado"), tr("«{0}» quedó en el catálogo.", form.nombre.trim()));
      alExito();
    } catch (error_) {
      avisoError(tr("No se pudo guardar el paper"), error_ instanceof Error ? error_.message : tr("Error inesperado"));
    } finally {
      setOcupado(false);
    }
  }

  const campo = (etiqueta: string, clave: keyof Formulario, extra?: Record<string, string>) => (
    <div>
      <label className={ETIQUETA}>{etiqueta}</label>
      <input value={String(form[clave] ?? '')} onChange={poner(clave)} className={ENTRADA} {...extra} />
    </div>
  );

  return (
    <div className="rounded-2xl bg-white shadow-xl shadow-shadow-500 dark:!bg-navy-700 dark:shadow-none">
      <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4 dark:border-white/10">
        <h2 className="text-xl font-semibold text-navy-700 dark:text-white">{paper ? tr("Editar paper") : tr("Crear nuevo paper")}</h2>
        <button onClick={alCancelar} className="text-gray-400 hover:text-gray-600 dark:hover:text-white" title={tr("Volver a la lista")}>✕</button>
      </div>
      <div className="grid grid-cols-1 gap-4 p-6 md:grid-cols-2">
        <fieldset className="md:col-span-2">
          <legend className="font-semibold">{tr("Proyectos asociados")}</legend>
          <p className="mb-2 text-sm">{tr("Puedes elegir varios. El artículo se archiva cuando todos sus proyectos están archivados.")}</p>
          <div className="flex max-h-40 flex-wrap gap-3 overflow-auto">
            {proyectos.filter(p => !p.archivado || paper?.proyectos.includes(p.id)).map(p =>
              <label key={p.id} className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm">
                <input type="checkbox" checked={ids.includes(p.id)} onChange={() =>
                  setIds(prev => prev.includes(p.id) ? prev.filter(id => id !== p.id) : [...prev, p.id])} />
                {p.nombre} {p.archivado && tr(" (archivado)")}
              </label>)}
          </div>
          {!ids.length && <span className="text-sm">{tr("Sin asignar")}</span>}
        </fieldset>
        {campo(tr("Número"), 'numero', { type: 'number', min: '1' })}
        {campo(tr("Nombre (referencia corta)"), 'nombre')}
        {campo(tr("Año"), 'anio', { type: 'number' })}
        {campo(tr("Revista"), 'revista')}
        <div className="md:col-span-2">
          <label className={ETIQUETA}>{tr("Título")}</label>
          <textarea value={form.titulo} onChange={poner('titulo')} rows={2} className="min-h-[60px] w-full rounded-xl border bg-white/0 p-2 text-sm dark:bg-white/5 dark:text-white" />
        </div>
        <div className="md:col-span-2">
          <label className={ETIQUETA}>{tr("Autores (separados por coma)")}</label>
          <input value={form.autores} onChange={poner('autores')} className={ENTRADA} placeholder={tr("S. MAJUMDAR, H.K. GENANT")} />
        </div>
        <div className="md:col-span-2">
          <label className={ETIQUETA}>{tr("Resumen")}</label>
          <textarea value={form.resumen} onChange={poner('resumen')} rows={6} className="min-h-[120px] w-full rounded-xl border bg-white/0 p-2 text-sm dark:bg-white/5 dark:text-white" />
        </div>
        <div className="md:col-span-2">
          <label className={ETIQUETA}>{tr("Palabras clave (separadas por coma)")}</label>
          <input value={form.palabrasClave} onChange={poner('palabrasClave')} className={ENTRADA} />
        </div>
        {campo(tr("URL del artículo"), 'urlArticulo', { type: 'url', placeholder: 'https://pubmed.ncbi.nlm.nih.gov/…' })}
        {campo('DOI', 'doi', { placeholder: '10.1359/jbmr.…' })}
        {campo(tr("Volumen"), 'volumen')}
        {campo(tr("Páginas"), 'paginas', { placeholder: '1-8' })}
        {campo(tr("Fecha de publicación"), 'fechaPublicacion', { type: 'date' })}
        <div>
          <label className={ETIQUETA}>{tr("Categoría")}</label>
          <select value={form.categoria} onChange={poner('categoria')} className={ENTRADA}>
            <option value="">{tr("Elige una…")}</option>
            {CATEGORIAS.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>
        <div>
          <label className={ETIQUETA}>{tr("Estado")}</label>
          <select value={form.estado} onChange={poner('estado')} className={ENTRADA}>
            <option value="">{tr("Elige uno…")}</option>
            {ESTADOS.map((e) => (
              <option key={e} value={e}>{tr(e)}</option>
            ))}
          </select>
        </div>
        <div className="md:col-span-2">
          <label className={ETIQUETA}>{tr("PDF (solo local, hasta 20 MB — no va a la nube)")}</label>
          <input
            type="file"
            accept="application/pdf"
            onChange={(e) => setForm((f) => ({ ...f, archivo: e.target.files?.[0] }))}
            className="mt-1 w-full rounded-xl border bg-white/0 p-2 text-sm dark:bg-white/5 dark:text-white"
          />
          {paper?.archivoNombre && !form.archivo ? (
            <p className="mt-1 text-xs text-gray-500 dark:text-white/60">
              {tr("Ya tiene un PDF local:")} {paper.archivoNombre}{tr(". Se reemplaza si eliges otro.")}
            </p>
          ) : null}
          {form.archivo ? <p className="mt-1 text-xs text-brand-500">{form.archivo.name} {tr("se subirá al guardar.")}</p> : null}
        </div>
        <div className="flex gap-3 md:col-span-2">
          <button onClick={guardar} disabled={ocupado} className="rounded-xl bg-brand-500 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-brand-600 disabled:opacity-50">
            {ocupado ? tr("Guardando…") : paper ? tr("Guardar cambios") : tr("Crear paper")}
          </button>
          <button onClick={alCancelar} className={SECUNDARIO}>{tr("Cancelar")}</button>
        </div>
      </div>
    </div>
  );
}
