'use client';
import { useIdioma } from '@/i18n/Idioma';

import type { PlanAcentos } from './tipos';

/* Vista previa de la conversión voluntaria de acentos, con antes y después.
   El archivo se guarda con respaldo: la operación queda en el historial. */
export default function DialogoAcentos(props: {
  plan: PlanAcentos | null;
  onCerrar: () => void;
  onAplicar: () => void;
}) {
  const { tr } = useIdioma();
  const { plan, onCerrar, onAplicar } = props;
  if (!plan) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={(e) => e.target === e.currentTarget && onCerrar()}>
      <div className="w-full max-w-3xl rounded-2xl bg-white p-6 shadow-2xl dark:!bg-navy-700">
        <h3 className="mb-1 text-xl font-bold text-navy-700 dark:text-white">{tr("Convertir acentos")}</h3>
        <p className="mb-4 text-sm text-gray-600 dark:text-gray-400">
          {plan.ruta} · {plan.plan.edits.length} {tr("acentos para convertir. Las claves, rutas y código literal no se tocan. La conversión se guarda con respaldo y puedes deshacerla con Ctrl+Z.")}
        </p>
        <div className="mb-4 grid grid-cols-2 gap-3">
          <div>
            <p className="mb-1 text-xs font-bold text-navy-700 dark:text-white">{tr("Antes")}</p>
            <pre className="h-64 overflow-auto rounded-lg bg-gray-100 p-2 text-xs dark:bg-navy-800 dark:text-white/80">{plan.plan.before}</pre>
          </div>
          <div>
            <p className="mb-1 text-xs font-bold text-navy-700 dark:text-white">{tr("Después")}</p>
            <pre className="h-64 overflow-auto rounded-lg bg-gray-100 p-2 text-xs dark:bg-navy-800 dark:text-white/80">{plan.plan.after}</pre>
          </div>
        </div>
        <div className="flex justify-end gap-2">
          <button onClick={onCerrar} className="rounded-xl border border-gray-300 px-4 py-2 text-sm text-navy-700 dark:border-white/20 dark:text-white">
            {tr("Cancelar")}
          </button>
          <button
            onClick={onAplicar}
            disabled={!plan.plan.edits.length}
            className="rounded-xl bg-brand-500 px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
          >
            {tr("Convertir y guardar")}
          </button>
        </div>
      </div>
    </div>
  );
}
