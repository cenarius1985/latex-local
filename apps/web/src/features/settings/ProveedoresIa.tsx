'use client';
import { useIdioma } from '@/i18n/Idioma';

import { useEffect, useState } from 'react';
import { api } from '@/lib/client/api';
import { avisoError, avisoExito, confirmarAccion } from '@/lib/client/avisos';
import { PROVEEDORES_CONOCIDOS, type RolProveedorIa, type TipoProveedorIa } from '@/lib/ia-reglas';

/* Sección «Asistente de IA» de Ajustes: proveedor principal y de respaldo,
   proveedores con su llave cifrada, modelo vigente (catálogo) y alta de
   proveedores, incluidos servidores locales sin llave. La llave nunca vuelve
   del servidor: solo se muestra «…últimos4».
   Origen del recorrido (dos ranuras, catálogo vigente, alta con tope mensual):
   Datacef/agenda-ia@bfead3c (apps/web/src/components/plataforma/Modelos.tsx). */

interface ProveedorIaVista {
  id: string;
  nombre: string;
  tipo: TipoProveedorIa;
  url_base: string;
  modelo_predeterminado: string;
  es_local: boolean;
  limite_mensual_usd: number | null;
  autorizado_para_documentos: boolean;
  rol: RolProveedorIa;
  estado: EstadoVerificacion;
  ultimo_error: string | null;
  ultima_prueba_en: string | null;
  es_preset: boolean;
  configurado: boolean;
  clave_ultimos: string | null;
}

type EstadoVerificacion = 'sin_probar' | 'ok' | 'error';
type RespuestaGuardado = { estado: EstadoVerificacion; detail: string | null; modelos?: number };
type RespuestaPrueba = RespuestaGuardado & { ok: boolean; respuesta?: string };
type RespuestaCreado = RespuestaGuardado & { id: string };

interface Catalogo {
  cargando: boolean;
  modelos: string[] | null;
  error: string | null;
  busqueda: string;
}

/** Resultado de una operación, tal como se avisa: título corto y detalle. */
interface Aviso {
  tipo: 'ok' | 'error' | 'info';
  titulo: string;
  texto: string;
}

const ENTRADA = 'h-10 w-full min-w-0 rounded-xl border bg-white/0 p-2 text-sm dark:bg-white/5 dark:text-white';
const ETIQUETA = 'block text-xs text-gray-600 dark:text-white/70';
const PRIMARIO = 'rounded-xl bg-brand-500 px-4 py-2 text-sm font-medium text-white hover:bg-brand-600 disabled:opacity-50';
const SECUNDARIO =
  'rounded-xl border border-gray-300 px-4 py-2 text-sm text-navy-700 hover:bg-gray-100 disabled:opacity-50 dark:border-white/20 dark:text-white dark:hover:bg-white/10';
const ROL: Record<RolProveedorIa, string> = {
  ninguno: 'sin rol',
  principal: 'Proveedor principal',
  respaldo: 'Proveedor de respaldo',
};
/** Cuántos modelos se listan a la vez; el buscador reduce la lista. */
const MODELOS_VISIBLES = 60;

function textoError(error: unknown, respaldo: string): string {
  return error instanceof Error && error.message ? error.message : respaldo;
}

export default function ProveedoresIa() {
  const { tr, locale } = useIdioma();
  function hora(fecha: string | null): string {
    return fecha ? new Date(fecha).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }) : '';
  }

  /* Estado de la llave tal como se muestra: «sin llave» cuando no hay ninguna guardada. */
  function estadoLlave(p: ProveedorIaVista): string {
    return p.clave_ultimos ? tr('llave {0}', p.clave_ultimos) : tr('sin llave');
  }

  function verificacion(p: ProveedorIaVista): { texto: string; tono: string } {
    if (p.estado === 'ok') return { texto: tr('verificada {0}', hora(p.ultima_prueba_en)), tono: 'text-green-600' };
    if (p.estado === 'error') return { texto: tr('con errores'), tono: 'text-red-600' };
    return { texto: p.configurado ? tr('sin probar') : tr('sin configurar'), tono: 'text-gray-500 dark:text-white/60' };
  }

  function avisoDe(nombre: string, r: RespuestaGuardado, titulo = tr('Guardado satisfactoriamente')): Aviso {
    if (r.estado === 'ok') return { tipo: 'ok', titulo, texto: tr('{0}: verificado, {1} modelos en el catálogo.', nombre, r.modelos ?? 0) };
    if (r.estado === 'error') {
      return { tipo: 'error', titulo: tr('{0}: guardado con errores', nombre), texto: tr('La verificación falló: {0}.', r.detail ?? tr('error desconocido')) };
    }
    return { tipo: 'info', titulo: tr('{0}: guardado', nombre), texto: tr('Le falta la llave para poder usarse.') };
  }


  const [esDueno, setEsDueno] = useState(false);
  const [proveedores, setProveedores] = useState<ProveedorIaVista[]>([]);
  /** Identificador de la operación en curso, para deshabilitar sus botones. */
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [catalogos, setCatalogos] = useState<Record<string, Catalogo>>({});
  /** Cambia al agregar un proveedor: rearma el formulario con la ficha elegida. */
  const [formVersion, setFormVersion] = useState(0);
  const [nuevoIndice, setNuevoIndice] = useState(0);
  const [nuevoNombre, setNuevoNombre] = useState(PROVEEDORES_CONOCIDOS[0].nombre);
  const [nuevoUrl, setNuevoUrl] = useState(PROVEEDORES_CONOCIDOS[0].url_base);
  const ficha = PROVEEDORES_CONOCIDOS[nuevoIndice] ?? PROVEEDORES_CONOCIDOS[0];

  useEffect(() => {
    void cargar();
  }, []);

  function elegir(indice: number) {
    const f = PROVEEDORES_CONOCIDOS[indice] ?? PROVEEDORES_CONOCIDOS[0];
    setNuevoIndice(PROVEEDORES_CONOCIDOS.indexOf(f));
    setNuevoNombre(f.nombre);
    setNuevoUrl(f.url_base);
  }

  async function cargar() {
    try {
      const datos = await api<{ es_dueno: boolean; proveedores: ProveedorIaVista[] }>('/api/ia/proveedores');
      setProveedores(datos.proveedores);
      setEsDueno(datos.es_dueno);
    } catch (error) {
      setProveedores([]);
      avisoError(tr("No se pudieron cargar"), textoError(error, tr("No se pudieron cargar los proveedores.")));
    }
  }

  /** Ejecuta una operación, avisa con el estilo habitual y vuelve a leer el
      estado del servidor: lo que sale bien se cierra solo y el error se queda
      con su detalle hasta que el usuario lo acepta. */
  async function operar(clave: string, trabajo: () => Promise<Aviso>): Promise<void> {
    setOcupado(clave);
    try {
      const resultado = await trabajo();
      if (resultado.tipo === 'error') avisoError(resultado.titulo, resultado.texto);
      else avisoExito(resultado.titulo, resultado.texto);
    } catch (error) {
      avisoError(tr("No se pudo completar"), textoError(error, tr("La operación falló.")));
    } finally {
      setOcupado(null);
      await cargar();
    }
  }

  function probar(p: ProveedorIaVista): Promise<Aviso> {
    return api<RespuestaPrueba>('/api/ia/proveedores', {
      method: 'POST',
      body: JSON.stringify({ accion: 'probar', id: p.id }),
    }).then((r) =>
      r.ok
        ? { tipo: 'ok', titulo: tr("{0} respondió", p.nombre), texto: String(r.respuesta ?? '').trim() || 'listo' }
        : { tipo: 'error', titulo: tr("{0} no respondió", p.nombre), texto: r.detail ?? tr("error desconocido") }
    );
  }

  async function guardar(formulario: HTMLFormElement, p: ProveedorIaVista, probarDespues: boolean) {
    const datos = new FormData(formulario);
    const clave = String(datos.get('clave') ?? '').trim();
    // La llave tecleada no se deja en el formulario después de guardarla.
    const campoClave = formulario.elements.namedItem('clave');
    if (campoClave instanceof HTMLInputElement) campoClave.value = '';
    await operar(p.id, async () => {
      const guardado = await api<RespuestaGuardado>('/api/ia/proveedores', {
        method: 'POST',
        body: JSON.stringify({
          accion: 'guardar',
          id: p.id,
          url_base: datos.get('url_base'),
          modelo: datos.get('modelo'),
          clave,
          limite: datos.get('limite'),
          autorizado_para_documentos: datos.get('autorizado') === 'on',
        }),
      });
      if (guardado.estado === 'error' && probarDespues) {
        return {
          tipo: 'error',
          titulo: `${p.nombre}: guardado con errores`,
          texto: tr("La verificación falló: {0}.", guardado.detail ?? tr("error desconocido")),
        };
      }
      return probarDespues ? probar(p) : avisoDe(p.nombre, guardado);
    });
  }

  function asignarRol(rol: 'principal' | 'respaldo', id: string | null) {
    const actual = proveedores.find((p) => p.rol === rol);
    const destino = id ?? actual?.id;
    if (!destino) return;
    const nombre = proveedores.find((p) => p.id === destino)?.nombre ?? tr("Proveedor");
    void operar(`${rol}:${destino}`, async () => {
      await api('/api/ia/proveedores', { method: 'POST', body: JSON.stringify({ accion: 'rol', rol: id ? rol : 'ninguno', id: destino }) });
      return id
        ? { tipo: 'ok', titulo: `${nombre} es ahora el ${ROL[rol].toLowerCase()}.`, texto: '' }
        : { tipo: 'info', titulo: `${ROL[rol]}: sin asignar.`, texto: '' };
    });
  }

  function activarModelo(p: ProveedorIaVista, modelo: string) {
    void operar(p.id, async () => {
      await api('/api/ia/proveedores', { method: 'POST', body: JSON.stringify({ accion: 'modelo', id: p.id, modelo }) });
      cerrarCatalogo(p.id);
      return { tipo: 'ok', titulo: tr("Modelo vigente de {0}", p.nombre), texto: modelo };
    });
  }

  function cerrarCatalogo(id: string) {
    setCatalogos((prev) => {
      const siguiente = { ...prev };
      delete siguiente[id];
      return siguiente;
    });
  }

  async function verModelos(p: ProveedorIaVista) {
    if (catalogos[p.id]) return cerrarCatalogo(p.id);
    setCatalogos((prev) => ({ ...prev, [p.id]: { cargando: true, modelos: null, error: null, busqueda: '' } }));
    try {
      const datos = await api<{ modelos: string[] }>(`/api/ia/proveedores/modelos?id=${encodeURIComponent(p.id)}`);
      setCatalogos((prev) => ({ ...prev, [p.id]: { cargando: false, modelos: datos.modelos, error: null, busqueda: '' } }));
    } catch (error) {
      setCatalogos((prev) => ({
        ...prev,
        [p.id]: { cargando: false, modelos: null, error: textoError(error, 'No se pudo consultar el catálogo.'), busqueda: '' },
      }));
    }
  }

  function buscar(id: string, busqueda: string) {
    setCatalogos((prev) => (prev[id] ? { ...prev, [id]: { ...prev[id], busqueda } } : prev));
  }

  async function crear(formulario: HTMLFormElement) {
    const datos = new FormData(formulario);
    const url = nuevoUrl.trim() || ficha.url_base;
    if (!url) {
      avisoError(tr("Falta la URL base"), tr("Escribe la URL base del proveedor."));
      return;
    }
    const clave = String(datos.get('clave') ?? '').trim();
    await operar('nuevo', async () => {
      const creado = await api<RespuestaCreado>('/api/ia/proveedores', {
        method: 'POST',
        body: JSON.stringify({
          accion: 'crear',
          nombre: nuevoNombre,
          tipo: ficha.tipo,
          es_local: ficha.es_local,
          url_base: url,
          clave,
          limite: datos.get('limite'),
          autorizado_para_documentos: datos.get('autorizado') === 'on',
        }),
      });
      // El formulario se rearma desde la ficha elegida: la llave tecleada no
      // queda en pantalla y el nombre vuelve al de la ficha.
      const base = PROVEEDORES_CONOCIDOS[nuevoIndice] ?? PROVEEDORES_CONOCIDOS[0];
      setNuevoNombre(base.nombre);
      setNuevoUrl(base.url_base);
      setFormVersion((v) => v + 1);
      return avisoDe(nuevoNombre || ficha.nombre, creado, tr("Proveedor agregado"));
    });
  }

  async function eliminar(p: ProveedorIaVista) {
    const seguro = await confirmarAccion(
      tr("¿Eliminar «{0}»?", p.nombre),
      tr("Su llave guardada y su historial de gasto se borran."),
      tr("Eliminar")
    );
    if (!seguro) return;
    void operar(p.id, async () => {
      await api('/api/ia/proveedores', { method: 'POST', body: JSON.stringify({ accion: 'eliminar', id: p.id }) });
      return { tipo: 'info', titulo: `${p.nombre} eliminado.`, texto: '' };
    });
  }

  const ranura = (rol: 'principal' | 'respaldo') => {
    const activo = proveedores.find((p) => p.rol === rol);
    const otro: RolProveedorIa = rol === 'principal' ? 'respaldo' : 'principal';
    return (
      <div className="rounded-xl border border-gray-200 p-3 dark:border-white/10">
        <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-white/60">{ROL[rol]}</p>
        {esDueno ? (
          <select
            value={activo?.id ?? ''}
            onChange={(e) => asignarRol(rol, e.target.value || null)}
            className={`${ENTRADA} mt-2 bg-white dark:bg-navy-800`}
          >
            <option value="">{tr("Sin asignar")}</option>
            {proveedores.map((p) => (
              <option key={p.id} value={p.id} disabled={p.rol === otro}>
                {p.nombre}
              </option>
            ))}
          </select>
        ) : (
          <p className="mt-2 text-sm font-bold text-navy-700 dark:text-white">{activo?.nombre ?? tr("Sin asignar")}</p>
        )}
        {activo ? (
          <p className="mt-2 text-sm text-navy-700 dark:text-white">
            {estadoLlave(activo)} · <span className={verificacion(activo).tono}>{verificacion(activo).texto}</span>
            <br />
            {tr("Modelo:")} <b>{activo.modelo_predeterminado || tr("sin modelo")}</b>
          </p>
        ) : (
          <p className="mt-2 text-xs text-gray-500 dark:text-white/60">
            {rol === 'principal'
              ? tr("Sin principal: se usa el primer proveedor disponible.")
              : tr("Sin respaldo: si el principal falla, el envío falla.")}
          </p>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <p className="text-xs text-gray-500 dark:text-white/60">
        {tr("La llave se guarda cifrada y no vuelve al navegador. Los proveedores locales (Ollama, LM Studio, llama.cpp, vLLM) funcionan sin llave. Si el proveedor principal falla, contesta el de respaldo. «Autorizado para documentos» permite enviar fragmentos del .tex al proveedor, siempre con tu consentimiento en cada envío.")}
      </p>

      {!esDueno ? (
        <p className="rounded-lg bg-gray-100 px-4 py-3 text-sm text-navy-700 dark:bg-white/10 dark:text-white">
          {tr("Solo el dueño de la instalación puede cambiar los proveedores de IA. Aquí ves el estado.")}
        </p>
      ) : null}

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {ranura('principal')}
        {ranura('respaldo')}
      </div>

      <ul className="space-y-2">
        {proveedores.map((p) => {
          const catalogo = catalogos[p.id];
          const filtro = (catalogo?.busqueda ?? '').toLowerCase();
          const visibles = (catalogo?.modelos ?? []).filter((m) => m.toLowerCase().includes(filtro));
          const estado = verificacion(p);
          return (
            <li key={p.id}>
              <details className="rounded-xl border border-gray-200 dark:border-white/10">
                <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 p-3 [&::-webkit-details-marker]:hidden">
                  <b className="text-sm text-navy-700 dark:text-white">{p.nombre}</b>
                  {p.rol !== 'ninguno' ? (
                    <span className="rounded-full bg-brand-500/10 px-2 py-0.5 text-xs font-medium text-brand-600 dark:text-brand-300">
                      {ROL[p.rol]}
                    </span>
                  ) : null}
                  {p.es_local ? (
                    <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-600 dark:bg-white/10 dark:text-white/70">local</span>
                  ) : null}
                  <span className="text-xs text-gray-600 dark:text-white/70">{estadoLlave(p)}</span>
                  <span className={`text-xs ${estado.tono}`}>{estado.texto}</span>
                  <span className="ml-auto text-xs text-gray-500 dark:text-white/60">{p.modelo_predeterminado || tr("sin modelo")}</span>
                </summary>

                {esDueno ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void guardar(e.currentTarget, p, false);
                    }}
                    className="grid grid-cols-1 gap-3 border-t border-gray-200 p-3 md:grid-cols-2 dark:border-white/10"
                  >
                    <label className={ETIQUETA}>
                      {tr("Base URL (opcional)")}
                      <input
                        key={`url-${p.url_base}`}
                        name="url_base"
                        defaultValue={p.url_base}
                        placeholder="https://…/v1"
                        autoComplete="off"
                        className={`${ENTRADA} mt-1`}
                      />
                    </label>
                    <label className={ETIQUETA}>
                      {tr("Modelo vigente")}
                      <span className="mt-1 flex gap-2">
                        <input
                          key={`modelo-${p.modelo_predeterminado}`}
                          name="modelo"
                          defaultValue={p.modelo_predeterminado}
                          placeholder={tr("nombre del modelo")}
                          className={`${ENTRADA} min-w-0 flex-1`}
                        />
                        <button
                          type="button"
                          onClick={() => void verModelos(p)}
                          aria-expanded={Boolean(catalogo)}
                          className={`${SECUNDARIO} shrink-0 px-3 text-xs`}
                        >
                          {catalogo?.cargando ? tr("Consultando…") : tr("Ver modelos vigentes")}
                        </button>
                      </span>
                    </label>
                    <label className={ETIQUETA}>
                      {tr("Llave del proveedor")}{p.es_local ? ' (opcional)' : ''}
                      <input
                        name="clave"
                        type="password"
                        autoComplete="off"
                        placeholder={p.clave_ultimos ? tr("Guardada {0}; escribe para cambiarla", p.clave_ultimos) : p.es_local ? tr("Vacío = sin llave") : tr("sk-… / AIza… / clave")}
                        className={`${ENTRADA} mt-1`}
                      />
                    </label>
                    <label className={ETIQUETA}>
                      {tr("Tope de gasto mensual (USD)")}
                      <input
                        key={`limite-${p.limite_mensual_usd ?? '20'}`}
                        name="limite"
                        type="number"
                        min="0"
                        step="1"
                        defaultValue={p.limite_mensual_usd ?? 20}
                        className={`${ENTRADA} mt-1`}
                      />
                    </label>

                    {catalogo ? (
                      <div className="rounded-xl border border-gray-200 p-2 md:col-span-2 dark:border-white/10">
                        <input
                          autoFocus
                          placeholder={tr("Buscar modelo…")}
                          value={catalogo.busqueda}
                          onChange={(e) => buscar(p.id, e.target.value)}
                          className={ENTRADA}
                        />
                        {catalogo.cargando ? <p className="p-2 text-xs text-gray-500 dark:text-white/60">{tr("Consultando…")}</p> : null}
                        {catalogo.error ? <p className="p-2 text-xs text-red-600">{catalogo.error}</p> : null}
                        {catalogo.modelos ? (
                          visibles.length ? (
                            <>
                              <ul className="mt-2 grid grid-cols-1 gap-1 sm:grid-cols-2 xl:grid-cols-3">
                                {visibles.slice(0, MODELOS_VISIBLES).map((m) => (
                                  <li key={m} className="flex items-center gap-2 text-xs">
                                    <code className="min-w-0 flex-1 truncate font-mono text-navy-700 dark:text-white" title={m}>
                                      {m}
                                    </code>
                                    {m === p.modelo_predeterminado ? (
                                      <span className="shrink-0 text-green-600">{tr("vigente")}</span>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => activarModelo(p, m)}
                                        disabled={Boolean(ocupado)}
                                        className="shrink-0 rounded-lg border border-gray-300 px-2 py-0.5 text-xs text-navy-700 hover:bg-gray-100 disabled:opacity-50 dark:border-white/20 dark:text-white dark:hover:bg-white/10"
                                      >
                                        {tr("Activar")}
                                      </button>
                                    )}
                                  </li>
                                ))}
                              </ul>
                              {visibles.length > MODELOS_VISIBLES ? (
                                <p className="p-2 text-xs text-gray-500 dark:text-white/60">
                                  {tr("Se muestran")} {MODELOS_VISIBLES} {tr("de")} {visibles.length}{tr(": escribe para filtrar.")}
                                </p>
                              ) : null}
                            </>
                          ) : (
                            <p className="p-2 text-xs text-gray-500 dark:text-white/60">
                              {tr("Sin modelos")}{filtro ? tr(" que coincidan") : ''}{tr(". Comprueba que el servidor esté encendido.")}
                            </p>
                          )
                        ) : null}
                      </div>
                    ) : null}

                    <label className="flex items-center gap-2 text-xs text-gray-600 dark:text-white/70">
                      <input
                        key={`aut-${p.autorizado_para_documentos}`}
                        type="checkbox"
                        name="autorizado"
                        defaultChecked={p.autorizado_para_documentos}
                      />
                      {tr("Autorizado para documentos")}
                    </label>
                    <div className="flex flex-wrap gap-2 md:col-span-2">
                      <button type="submit" disabled={Boolean(ocupado)} className={PRIMARIO}>
                        {tr("Guardar")}
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(ocupado)}
                        onClick={(e) => {
                          const formulario = e.currentTarget.closest('form');
                          if (formulario) void guardar(formulario, p, true);
                        }}
                        className={SECUNDARIO}
                      >
                        {tr("Guardar y probar")}
                      </button>
                      {!p.es_preset ? (
                        <button
                          type="button"
                          disabled={Boolean(ocupado)}
                          onClick={() => eliminar(p)}
                          className="rounded-xl px-4 py-2 text-sm text-red-600 hover:bg-red-50 disabled:opacity-50 dark:hover:bg-red-500/10"
                        >
                          {tr("Eliminar")}
                        </button>
                      ) : null}
                    </div>
                    {p.estado === 'error' && p.ultimo_error ? (
                      <p className="text-xs text-red-600 md:col-span-2">{tr("Último error:")} {p.ultimo_error}</p>
                    ) : null}
                  </form>
                ) : (
                  <div className="space-y-1 border-t border-gray-200 p-3 text-sm text-navy-700 dark:border-white/10 dark:text-white">
                    <p>{tr("Base URL:")} {p.url_base || '—'}</p>
                    <p>{tr("Modelo:")} {p.modelo_predeterminado || '—'}</p>
                    {p.estado === 'error' && p.ultimo_error ? <p className="text-xs text-red-600">{tr("Último error:")} {p.ultimo_error}</p> : null}
                  </div>
                )}
              </details>
            </li>
          );
        })}
      </ul>

      {esDueno ? (
        <form
          key={formVersion}
          onSubmit={(e) => {
            e.preventDefault();
            void crear(e.currentTarget);
          }}
          className="rounded-xl border border-dashed border-gray-300 p-3 dark:border-white/20"
        >
          <p className="mb-2 text-sm font-bold text-navy-700 dark:text-white">{tr("Agregar proveedor")}</p>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            <label className={ETIQUETA}>
              {tr("Proveedor")}
              <select
                value={nuevoIndice}
                onChange={(e) => elegir(Number(e.target.value))}
                className={`${ENTRADA} mt-1 bg-white dark:bg-navy-800`}
              >
                {PROVEEDORES_CONOCIDOS.map((f, i) => (
                  <option key={f.nombre} value={i}>
                    {f.nombre}
                  </option>
                ))}
              </select>
            </label>
            <label className={ETIQUETA}>
              {tr("Nombre")}
              <input name="nombre" value={nuevoNombre} onChange={(e) => setNuevoNombre(e.target.value)} required maxLength={80} className={`${ENTRADA} mt-1`} />
            </label>
            <label className={ETIQUETA}>
              {tr("Base URL (opcional)")}
              <input
                name="url_base"
                value={nuevoUrl}
                onChange={(e) => setNuevoUrl(e.target.value)}
                placeholder="https://…/v1 (vacío = la del proveedor)"
                autoComplete="off"
                className={`${ENTRADA} mt-1`}
              />
            </label>
            <label className={ETIQUETA}>
              {tr("Llave del proveedor")}{ficha.es_local ? ' (opcional)' : ''}
              <input
                name="clave"
                type="password"
                autoComplete="off"
                placeholder={ficha.es_local ? tr("Vacío = sin llave") : tr("sk-… / AIza… / clave")}
                className={`${ENTRADA} mt-1`}
              />
            </label>
            <label className={ETIQUETA}>
              {tr("Tope de gasto mensual (USD)")}
              <input name="limite" type="number" min="0" step="1" defaultValue="20" className={`${ENTRADA} mt-1`} />
            </label>
            <label className="flex items-center gap-2 pb-2 text-xs text-gray-600 dark:text-white/70">
              <input type="checkbox" name="autorizado" />
              {tr("Autorizado para documentos")}
            </label>
          </div>
          <button type="submit" disabled={Boolean(ocupado)} className={`${PRIMARIO} mt-3`}>
            {tr("Agregar proveedor")}
          </button>
          <p className="mt-2 text-xs text-gray-500 dark:text-white/60">
            {ficha.es_local
              ? tr("Servidor local: con el perfil local-ai del compose usa http://ollama:11434/v1; instalado en tu equipo usa http://host.docker.internal:11434/v1 (LM Studio: puerto 1234). llama.cpp y vLLM sirven la misma API en su puerto.")
              : tr("Los proveedores de nube exigen https y su llave. Para tener dos modelos a la vez del mismo proveedor, agrégalo dos veces con distinto modelo.")}
          </p>
        </form>
      ) : null}
    </div>
  );
}
