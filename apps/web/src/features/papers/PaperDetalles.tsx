'use client';
import { useIdioma } from '@/i18n/Idioma';

import { api, subirArchivo } from '@/lib/client/api';
import { avisoError, avisoExito, confirmarAccion } from '@/lib/client/avisos';
import type { Paper } from './tipos';

const ETIQUETA = 'text-xs uppercase tracking-wider text-gray-500 dark:text-white/50';
const VALOR = 'text-sm text-navy-700 dark:text-white';
const SECUNDARIO =
  'rounded-xl border border-gray-300 px-4 py-2.5 text-sm font-medium text-navy-700 transition hover:bg-gray-100 dark:border-white/20 dark:text-white dark:hover:bg-white/10';

/* Vista de detalles (👁️ de la tabla): todo el registro, enlaces externo y
   PDF local, subir/reemplazar o quitar el archivo. */
export default function PaperDetalles({
  paper,
  onEditar,
  onCerrar,
}: {
  paper: Paper;
  onEditar: () => void;
  onCerrar: () => void;
}) {
  const { tr } = useIdioma();
  async function subirPdf(archivo: File) {
    try {
      await subirArchivo(`/api/papers/${paper.id}/archivo`, archivo);
      avisoExito(tr("PDF guardado"), tr("El archivo quedó solo en el disco de este equipo."));
      onCerrar();
    } catch (error_) {
      avisoError(tr("No se pudo subir el PDF"), error_ instanceof Error ? error_.message : tr("Error inesperado"));
    }
  }

  async function quitarPdf() {
    const seguir = await confirmarAccion(tr("¿Quitar el PDF local?"), tr("El archivo se borra del disco; los datos del paper se conservan."), tr("Quitar"), true);
    if (!seguir) return;
    try {
      await api(`/api/papers/${paper.id}/archivo`, { method: 'DELETE', body: '{}' });
      avisoExito(tr("PDF quitado"), tr("El paper sigue en el catálogo, sin archivo local."));
      onCerrar();
    } catch (error_) {
      avisoError(tr("No se pudo quitar el PDF"), error_ instanceof Error ? error_.message : tr("Error inesperado"));
    }
  }

  return (
    <div className="rounded-2xl bg-white shadow-xl shadow-shadow-500 dark:!bg-navy-700 dark:shadow-none">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 px-6 py-4 dark:border-white/10">
        <div>
          <p className="text-xs text-gray-500 dark:text-white/50">{tr("Paper nº")} {paper.numero} · {paper.anio}</p>
          <h2 className="text-xl font-semibold text-navy-700 dark:text-white">{paper.titulo}</h2>
        </div>
        <div className="flex gap-2">
          <button onClick={onEditar} className="rounded-xl bg-brand-500 px-4 py-2 text-sm font-medium text-white hover:bg-brand-600">{tr("✏️ Editar")}</button>
          <button onClick={onCerrar} className={SECUNDARIO}>{tr("Volver")}</button>
        </div>
      </div>
      <div className="grid grid-cols-1 gap-5 p-6 md:grid-cols-2">
        <div>
          <p className={ETIQUETA}>{tr("Nombre")}</p>
          <p className={VALOR}>{paper.nombre}</p>
        </div>
        <div>
          <p className={ETIQUETA}>{tr("Autores")}</p>
          <p className={VALOR}>{paper.autores.join(', ')}</p>
        </div>
        <div>
          <p className={ETIQUETA}>{tr("Revista")}</p>
          <p className={VALOR}>{paper.revista || '—'}</p>
        </div>
        <div>
          <p className={ETIQUETA}>{tr("Volumen · Páginas")}</p>
          <p className={VALOR}>{[paper.volumen, paper.paginas].filter(Boolean).join(' · ') || '—'}</p>
        </div>
        <div>
          <p className={ETIQUETA}>DOI</p>
          <p className={VALOR}>{paper.doi || '—'}</p>
        </div>
        <div>
          <p className={ETIQUETA}>{tr("Fecha de publicación")}</p>
          <p className={VALOR}>{paper.fechaPublicacion || '—'}</p>
        </div>
        <div>
          <p className={ETIQUETA}>{tr("Categoría")}</p>
          <p className={VALOR}>{paper.categoria}</p>
        </div>
        <div>
          <p className={ETIQUETA}>{tr("Estado")}</p>
          <p className={VALOR}>{paper.estado}</p>
        </div>
        <div className="md:col-span-2">
          <p className={ETIQUETA}>{tr("Palabras clave")}</p>
          <div className="mt-1 flex flex-wrap gap-2">
            {paper.palabrasClave.length ? paper.palabrasClave.map((k) => (
              <span key={k} className="rounded-full bg-brand-100 px-2.5 py-0.5 text-xs font-medium text-brand-600 dark:!bg-brand-500/20 dark:text-brand-300">{k}</span>
            )) : <p className={VALOR}>—</p>}
          </div>
        </div>
        <div className="md:col-span-2">
          <p className={ETIQUETA}>{tr("Resumen")}</p>
          <p className={`whitespace-pre-line ${VALOR}`}>{paper.resumen || '—'}</p>
        </div>
        <div className="md:col-span-2">
          <p className={ETIQUETA}>{tr("Enlaces y archivo")}</p>
          <div className="mt-1 flex flex-wrap items-center gap-3">
            {paper.urlArticulo ? (
              <a href={paper.urlArticulo} target="_blank" rel="noopener noreferrer" className="text-sm font-medium text-brand-500 hover:text-brand-600">{tr("🔗 Ver artículo online")}</a>
            ) : null}
            {paper.archivoNombre ? (
              <>
                <a href={`/api/papers/${paper.id}/archivo`} target="_blank" rel="noopener noreferrer" className="text-sm font-medium text-brand-500 hover:text-brand-600">{tr("📄 Abrir PDF local (")}{paper.archivoNombre})</a>
                <button onClick={quitarPdf} className="text-sm text-error-600 hover:opacity-70">{tr("Quitar PDF")}</button>
              </>
            ) : null}
          </div>
          <input
            type="file"
            accept="application/pdf"
            onChange={(e) => {
              const archivo = e.target.files?.[0];
              if (archivo) subirPdf(archivo);
            }}
            className="mt-2 w-full rounded-xl border bg-white/0 p-2 text-sm dark:bg-white/5 dark:text-white"
          />
          <p className="mt-1 text-xs text-gray-500 dark:text-white/50">
            {tr("El PDF se guarda solo en el disco de este equipo (data/papers); nunca se sube a la nube.")}
          </p>
        </div>
      </div>
    </div>
  );
}
