'use client';
import { useIdioma } from '@/i18n/Idioma';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/client/api';
import { avisoError } from '@/lib/client/avisos';
import type { PlanOrden, InformeMigracion } from '@/lib/tipos-orden';
import SelectorPerfil from './SelectorPerfil';
import { PERFIL_DEFECTO, PerfilConvencion } from '@/lib/perfiles';

/* «Ordenar a la convención…» sobre un proyecto ya cargado (PRD 00-24,
   RF-E8-15): vista previa del plan en seco, casillas para incluir lo que el
   principal no usa, y migración con verificación por compilación. El resultado
   nace como «<nombre>-ordenado»; el proyecto de origen queda intacto. */

const ESTILO_BOTON_SECUNDARIO =
  'rounded-xl border border-gray-300 px-4 py-2.5 text-sm text-navy-700 dark:border-white/20 dark:text-white';

export default function MigrarProyecto({ nombre, abierto, cerrar }: { nombre: string; abierto: boolean; cerrar: () => void }) {
  const { tr } = useIdioma();
  const [plan, setPlan] = useState<PlanOrden | null>(null);
  const [incluirSinUso, setIncluirSinUso] = useState<string[]>([]);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fallo, setFallo] = useState<InformeMigracion | null>(null);
  const [perfilTabla, setPerfilTabla] = useState<PerfilConvencion>({ ...PERFIL_DEFECTO });
  const [entregado, setEntregado] = useState<{ name: string; informe: InformeMigracion } | null>(null);
  const router = useRouter();

  useEffect(() => {
    if (!abierto) return;
    setPlan(null);
    setIncluirSinUso([]);
    setError(null);
    setFallo(null);
    setEntregado(null);
    setOcupado(true);
    api<PlanOrden>(`/api/motor/projects/${encodeURIComponent(nombre)}/ordenar/vista`, { method: 'POST', body: JSON.stringify({ incluir_sin_uso: [] }) })
      .then(setPlan)
      .catch((error_: unknown) => setError(error_ instanceof Error ? error_.message : tr("La vista previa falló")))
      .finally(() => setOcupado(false));
  }, [abierto, nombre]);

  async function verPlan(incluir: string[]) {
    setOcupado(true);
    setError(null);
    try {
      setPlan(await api<PlanOrden>(`/api/motor/projects/${encodeURIComponent(nombre)}/ordenar/vista`, { method: 'POST', body: JSON.stringify({ incluir_sin_uso: incluir, perfil: perfilTabla }) }));
      setIncluirSinUso(incluir);
    } catch (error_) {
      setError(error_ instanceof Error ? error_.message : tr("La vista previa falló"));
    } finally {
      setOcupado(false);
    }
  }

  async function migrar() {
    setOcupado(true);
    setError(null);
    try {
      const respuesta = await api<{ name: string; informe: InformeMigracion }>(`/api/motor/projects/${encodeURIComponent(nombre)}/ordenar`, { method: 'POST', body: JSON.stringify({ incluir_sin_uso: incluirSinUso, perfil: perfilTabla }) });
      setEntregado(respuesta);
      // El ordenado nace en el motor: se registra en la base para que el
      // asistente, el tablero y el Git lo encuentren.
      await api('/api/proyectos', { method: 'POST', body: JSON.stringify({
        accion: 'registrar', nombre: respuesta.name,
        archivo_principal: respuesta.informe.archivo_principal, motor: respuesta.informe.motor,
      }) }).catch(() => undefined);
    } catch (error_) {
      const fallo_ = error_ as Error & { informe?: InformeMigracion };
      if (fallo_.informe) {
        setFallo(fallo_.informe);
        setError(fallo_.message);
      } else {
        setError(fallo_.message);
      }
    } finally {
      setOcupado(false);
    }
  }

  async function archivarOrdenado(name: string) {
    await api('/api/proyectos/' + encodeURIComponent(name), { method: 'DELETE', body: '{}' }).catch((error_: unknown) =>
      avisoError(tr("No se pudo archivar"), error_ instanceof Error ? error_.message : tr("Error inesperado"))
    );
  }

  if (!abierto) return null;
  const exito = entregado?.informe.compilacion?.success;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4" onClick={(e) => e.target === e.currentTarget && cerrar()}>
      <div className="my-8 w-full max-w-2xl rounded-2xl bg-white p-6 shadow-2xl dark:!bg-navy-700">
        <h3 className="mb-1 text-xl font-bold text-navy-700 dark:text-white">{tr("Ordenar «")}{nombre}{tr("» a la convención")}</h3>
        <p className="mb-4 text-sm text-gray-600 dark:text-gray-400">
          {tr("Nace «")}{entregado?.name ?? `${nombre}-ordenado`}{tr("»; este proyecto queda intacto para comparar.")}
        </p>

        {error ? <p className="mb-3 rounded-lg bg-error-100 px-3 py-2 text-sm text-error-600" role="alert">{error}</p> : null}
        {fallo && !entregado ? (
          <div className="mb-3 rounded-lg bg-error-100 px-3 py-2 text-sm text-error-600" role="alert">
            <p className="font-medium">{fallo.motivo}</p>
            {fallo.compilacion?.log ? <pre className="mt-2 max-h-32 overflow-auto text-xs">{fallo.compilacion.log.slice(-800)}</pre> : null}
          </div>
        ) : null}

        {ocupado && !plan ? <p className="text-sm text-gray-600 dark:text-gray-400">{tr("Calculando el plan en seco…")}</p> : null}

        {plan && !entregado ? (
          <>
            {plan.ya_ordenado ? (
              <p className="mb-3 text-sm text-navy-700 dark:text-white">{tr("Este proyecto ya sigue la convención: no hay nada que cambiar.")}</p>
            ) : (
              <p className="mb-2 text-sm font-medium text-navy-700 dark:text-white">
                {tr("Se mueven")} {plan.movimientos.length} {tr("archivos · Se renombran")} {plan.movimientos.filter((m) => m.renombrado).length} {tr("· Se reescriben")} {plan.reescrituras.length} {tr("referencias · Dejan fuera")} {plan.sin_uso.reduce((n, s) => n + s.archivos.length, 0)} {tr("· Sin resolver")} {plan.no_resueltas.length} {tr("· Colisiones")} {plan.colisiones.length}
              </p>
            )}
            <details className="mb-3 text-sm text-gray-600 dark:text-gray-400" open>
              <summary className="cursor-pointer">{tr("Movimientos")}</summary>
              <ul className="ml-4 mt-2 max-h-40 list-disc overflow-y-auto text-xs">
                {plan.movimientos.slice(0, 60).map((m) => (
                  <li key={m.de}>
                    <code>{m.de}</code> → <code>{m.a}</code>
                    {m.renombrado ? ` (${m.renombrado})` : ''}
                  </li>
                ))}
              </ul>
            </details>
            {plan.sin_uso.length > 0 ? (
              <div className="mb-3 text-sm text-gray-600 dark:text-gray-400">
                <p className="mb-1">{tr("Se dejan fuera (el original lo conserva siempre):")}</p>
                {plan.sin_uso.map((s) => (
                  <label key={s.carpeta} className="ml-2 flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={incluirSinUso.includes(s.carpeta)}
                      onChange={(e) => {
                        const incluir = e.target.checked
                          ? [...incluirSinUso, s.carpeta]
                          : incluirSinUso.filter((c) => c !== s.carpeta);
                        setIncluirSinUso(incluir);
                        void verPlan(incluir);
                      }}
                      disabled={ocupado}
                    />
                    <code>{s.carpeta}/</code> ({s.archivos.length} {tr("archivos) — incluir en otros/")}
                  </label>
                ))}
              </div>
            ) : null}
            <SelectorPerfil perfil={perfilTabla} alCambiar={setPerfilTabla} />
            <p className="mb-3 text-xs text-gray-500 dark:text-white/60">
              {tr("Al confirmar se compilan el original (en una copia temporal) y el resultado con el mismo motor y se comparan página a página; si no coinciden, no se entrega nada.")}
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={cerrar} className={ESTILO_BOTON_SECUNDARIO}>
                {tr("Cerrar")}
              </button>
              <button
                type="button"
                disabled={ocupado || plan.ya_ordenado}
                onClick={() => void migrar()}
                className="rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-medium text-white disabled:opacity-60"
              >
                {ocupado ? tr("Migrando y verificando…") : tr("Migrar")}
              </button>
            </div>
          </>
        ) : null}

        {entregado ? (
          <>
            <p className="mb-2 text-lg font-medium text-navy-700 dark:text-white">
              {exito
                ? tr("Migración verificada: original {0} página(s), ordenado {1} página(s)", entregado.informe.compilacion_origen?.paginas ?? '?', entregado.informe.compilacion?.paginas ?? '?')
                : tr("La migración no pasó la verificación")}
            </p>
            {(entregado.informe.paginas_distintas?.length ?? 0) > 0 ? (
              <p className="mb-3 text-sm text-gray-600 dark:text-gray-400">
                {tr("Páginas con texto distinto del original (sin bloquear):")} {entregado.informe.paginas_distintas?.join(', ')}
              </p>
            ) : null}
            <p className="mb-3 text-sm text-gray-600 dark:text-gray-400">
              {tr("Principal")} <code>{entregado.informe.archivo_principal}</code> {tr("· motor")} {entregado.informe.motor} ·
              {' '}{entregado.informe.movimientos} {tr("archivos movidos ·")} {entregado.informe.reescrituras} {tr("referencias reescritas. El informe quedó guardado con el proyecto nuevo.")}
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => void archivarOrdenado(entregado.name).then(() => { cerrar(); })}
                className={ESTILO_BOTON_SECUNDARIO}
              >
                {tr("Archivar el ordenado")}
              </button>
              <button
                type="button"
                onClick={() => router.push(`/proyectos/${encodeURIComponent(entregado.name)}/editor`)}
                className="rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-medium text-white"
              >
                {tr("Abrir el ordenado")}
              </button>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
