'use client';
import { useIdioma } from '@/i18n/Idioma';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/client/api';

interface EstadoGit {
  activo: boolean;
  rama?: string;
  cambios?: Array<{ ruta: string; codigo: string }>;
  total?: number;
  ultimo?: { hash: string; mensaje: string; autor: string; fecha: string } | null;
}

interface Commit {
  hash: string;
  autor: string;
  fecha: string;
  mensaje: string;
  archivos: string[];
}

interface BitacoraFila {
  tipo: string;
  referencia: string;
  mensaje: string;
  estado: string;
  creado_en: string;
}

interface Conexion {
  id: string;
  proveedor: string;
  nombre: string;
  url_base: string;
  usuario: string;
}

const POLITICAS: Array<[string, string]> = [
  ['apagado', 'Apagado'],
  ['por_cambios', 'Al acumular cambios al guardar'],
  ['por_minutos', 'Cada pocos minutos (worker)'],
  ['al_cerrar', 'Al cerrar el proyecto'],
];

/* Panel Git: hitos, historial con restauración, ramas y remoto. Las
   operaciones que reescriben archivos pasan por el motor con instantáneas. */
export default function PanelGit(props: { nombre: string }) {
  const { tr, locale } = useIdioma();
  const { nombre } = props;
  const proyectoCod = encodeURIComponent(nombre);
  const [estado, setEstado] = useState<EstadoGit>({ activo: false });
  const [log, setLog] = useState<Commit[]>([]);
  const [ramas, setRamas] = useState<string[]>([]);
  const [bitacora, setBitacora] = useState<BitacoraFila[]>([]);
  const [politica, setPolitica] = useState('apagado');
  const [aviso, setAviso] = useState<{ texto: string; tipo: 'error' | 'ok' } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [seccion, setSeccion] = useState<'historial' | 'ramas' | 'remoto' | 'equipo'>('historial');
  const [comparacion, setComparacion] = useState<{ ruta: string; inserciones: number; borrados: number }[] | null>(null);
  const [miembros, setMiembros] = useState<Array<{ correo: string; nombre: string; rol: string }>>([]);
  const [miRol, setMiRol] = useState<string | null>(null);
  const [miembrosEquipo, setMiembrosEquipo] = useState<string[]>([]);

  async function cargar() {
    try {
      const datos = await api<{
        estado: EstadoGit;
        log: Commit[];
        ramas: string[];
        bitacora: BitacoraFila[];
      }>(`/api/git/${proyectoCod}`);
      setEstado(datos.estado);
      setLog(datos.log);
      setRamas(datos.ramas);
      setBitacora(datos.bitacora);
      const lista = await api<{ proyectos: Array<{ nombre: string; auto_commit: string }> }>('/api/proyectos');
      setPolitica(lista.proyectos.find((p) => p.nombre === nombre)?.auto_commit ?? 'apagado');
      const equipo = await api<{ miembros: Array<{ correo: string; nombre: string; rol: string }>; mi_rol: string | null }>(`/api/equipo/${proyectoCod}`).catch(() => ({ miembros: [], mi_rol: null }));
      setMiembros(equipo.miembros);
      setMiRol(equipo.mi_rol);
      setMiembrosEquipo(datos.ramas.filter((r) => r.startsWith('equipo/')));
    } catch (error) {
      setAviso({ texto: error instanceof Error ? error.message : tr("No se pudo cargar Git"), tipo: 'error' });
    }
  }

  useEffect(() => {
    cargar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nombre]);

  async function accion(datos: Record<string, unknown>, okTexto?: string) {
    setOcupado(true);
    setAviso(null);
    try {
      const respuesta = await api<Record<string, unknown>>(`/api/git/${proyectoCod}`, {
        method: 'POST',
        body: JSON.stringify(datos),
      });
      if (okTexto) setAviso({ texto: okTexto, tipo: 'ok' });
      await cargar();
      return respuesta;
    } catch (error) {
      setAviso({ texto: error instanceof Error ? error.message : tr("La operación falló"), tipo: 'error' });
      return null;
    } finally {
      setOcupado(false);
    }
  }

  function pedirMensaje(titulo: string): string | null {
    const mensaje = prompt(titulo);
    return mensaje?.trim() || null;
  }

  async function fusionarRama(rama: string): Promise<Record<string, unknown> | null> {
    return accion({ accion: 'fusionar_rama', rama });
  }

  void fusionarRama;

  return (
    <div className="mt-3">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold text-navy-700 dark:text-white">{tr("Git ·")} {nombre}</h1>
          {estado.activo ? (
            <p className="text-sm text-gray-600 dark:text-gray-400">
              {tr("Rama")} <b>{estado.rama}</b> · {estado.total} {tr("cambio")}{estado.total === 1 ? '' : 's'} {tr("pendiente")}{estado.total === 1 ? '' : 's'}
            </p>
          ) : (
            <p className="text-sm text-gray-600 dark:text-gray-400">{tr("Este proyecto aún no usa Git.")}</p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/proyectos/${proyectoCod}/editor`} className="rounded-xl border border-gray-300 px-4 py-2 text-sm text-navy-700 dark:border-white/20 dark:text-white">
            {tr("← Editor")}
          </Link>
          {!estado.activo ? (
            <button
              onClick={() => accion({ accion: 'activar' }, tr("Git activado con .gitignore de LaTeX."))}
              disabled={ocupado}
              className="rounded-xl bg-brand-500 px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
            >
              {tr("Activar Git")}
            </button>
          ) : (
            <button
              onClick={() => {
                const mensaje = pedirMensaje(tr("Mensaje del hito (obligatorio):"));
                if (mensaje) accion({ accion: 'commit', mensaje }, tr("Hito guardado."));
              }}
              disabled={ocupado}
              className="rounded-xl bg-brand-500 px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
            >
              {tr("Guardar hito")}
            </button>
          )}
        </div>
      </div>

      {aviso ? (
        <p className={`mb-4 rounded-lg px-4 py-3 text-sm ${aviso.tipo === 'error' ? 'bg-red-100 text-red-700' : 'bg-brand-50 text-brand-600'}`}>{aviso.texto}</p>
      ) : null}

      {estado.activo ? (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-2">
            {(['historial', 'ramas', 'remoto', 'equipo'] as const).map((s) => (
              <button
                key={s}
                onClick={() => setSeccion(s)}
                className={`rounded-xl px-4 py-2 text-sm font-medium capitalize ${
                  seccion === s ? 'bg-brand-500 text-white' : 'border border-gray-300 text-navy-700 dark:border-white/20 dark:text-white'
                }`}
              >
                {s}
              </button>
            ))}
            <select
              value={politica}
              onChange={(e) => accion({ accion: 'politica', auto_commit: e.target.value }, tr("Política de commit automático actualizada."))}
              className="ml-auto h-10 rounded-xl border bg-white p-2 text-sm dark:bg-navy-800 dark:text-white"
              title={tr("Commit automático")}
            >
              {POLITICAS.map(([v, t]) => (
                <option key={v} value={v}>{tr("Auto:")} {tr(t)}</option>
              ))}
            </select>
          </div>

          {seccion === 'historial' ? (
            <div className="rounded-2xl bg-white p-4 shadow-xl shadow-shadow-500 dark:!bg-navy-700 dark:shadow-none">
              {log.length === 0 ? (
                <p className="text-sm text-gray-500">{tr("Sin commits todavía. Guarda el primer hito.")}</p>
              ) : (
                <ul className="space-y-2">
                  {log.map((c) => (
                    <li key={c.hash} className="rounded-xl border border-gray-200 p-3 dark:border-white/10">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold text-navy-700 dark:text-white">{c.mensaje}</p>
                          <p className="text-xs text-gray-500 dark:text-white/60">
                            <code>{c.hash.slice(0, 10)}</code> · {c.autor} · {new Date(c.fecha).toLocaleString(locale)}
                            {c.archivos.length ? ` · ${c.archivos.length} archivos` : ''}
                          </p>
                        </div>
                        <div className="flex gap-2 text-xs">
                          <button
                            onClick={() => {
                              if (confirm(tr("¿Volver el proyecto completo a este commit? Se crea un commit nuevo; nada se pierde.")))
                                accion({ accion: 'restaurar', commit: c.hash }, tr("Proyecto restaurado (commit nuevo creado)."));
                            }}
                            className="text-gray-500 hover:underline dark:text-white/70"
                          >
                            {tr("Volver a este punto")}
                          </button>
                        </div>
                      </div>
                      {c.archivos.length ? (
                        <ul className="mt-2 space-y-0.5 border-t border-gray-100 pt-2 dark:border-white/5">
                          {c.archivos.map((archivo) => (
                            <li key={archivo} className="flex items-center justify-between gap-2 text-xs">
                              <code className="truncate text-gray-600 dark:text-white/70" title={archivo}>{archivo}</code>
                              <button
                                onClick={() =>
                                  accion(
                                    { accion: 'restaurar', commit: c.hash, archivo },
                                    tr("{0} restaurado a como estaba en {1}.", archivo, c.hash.slice(0, 10))
                                  )
                                }
                                className="shrink-0 text-brand-500 hover:underline"
                                title={tr("Devuelve ese archivo a cómo estaba en este commit (con respaldo de SafeStore)")}
                              >
                                {tr("Restaurar")}
                              </button>
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : null}

          {seccion === 'ramas' ? (
            <div className="rounded-2xl bg-white p-4 shadow-xl shadow-shadow-500 dark:!bg-navy-700 dark:shadow-none">
              <div className="mb-3 flex flex-wrap gap-2">
                <button
                  onClick={() => {
                    const rama = pedirMensaje(tr("Nombre de la rama nueva:"));
                    if (rama) accion({ accion: 'crear-rama', rama }, tr("Rama {0} creada.", rama));
                  }}
                  disabled={ocupado}
                  className="rounded-xl bg-brand-500 px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
                >
                  {tr("Crear rama")}
                </button>
                <button
                  onClick={() => {
                    const rama = pedirMensaje(tr("Cambiar a la rama (se guardan instantáneas):"));
                    if (rama) accion({ accion: 'rama', rama, crear: !ramas.includes(rama) }, tr("Cambiado a {0}.", rama));
                  }}
                  disabled={ocupado}
                  className="rounded-xl border border-gray-300 px-4 py-2 text-sm text-navy-700 dark:border-white/20 dark:text-white"
                >
                  {tr("Cambiar de rama")}
                </button>
                <button
                  onClick={() => {
                    const rama = pedirMensaje(tr("Comparar qué rama con main:"));
                    if (rama)
                      api<{ archivos: { ruta: string; inserciones: number; borrados: number }[] }>(`/api/git/${proyectoCod}`, {
                        method: 'POST',
                        body: JSON.stringify({ accion: 'comparar', rama }),
                      }).then((r) => setComparacion(r.archivos)).catch(() => setComparacion([]));
                  }}
                  className="rounded-xl border border-gray-300 px-4 py-2 text-sm text-navy-700 dark:border-white/20 dark:text-white"
                >
                  {tr("Comparar con main")}
                </button>
              </div>
              <p className="mb-2 text-sm text-gray-600 dark:text-white/70">{tr("Ramas:")} {ramas.join(', ') || tr("solo main")}</p>
              {comparacion ? (
                <ul className="text-xs">
                  {comparacion.map((f) => (
                    <li key={f.ruta} className="py-0.5">
                      {f.ruta} · <span className="text-green-600">+{f.inserciones}</span> <span className="text-red-600">-{f.borrados}</span>
                    </li>
                  ))}
                  {comparacion.length === 0 ? <li className="text-gray-500">{tr("Sin diferencias con main.")}</li> : null}
                </ul>
              ) : null}
            </div>
          ) : null}

          {seccion === 'remoto' ? (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="rounded-2xl bg-white p-4 shadow-xl shadow-shadow-500 dark:!bg-navy-700 dark:shadow-none">
                <h4 className="mb-3 text-sm font-bold text-navy-700 dark:text-white">{tr("Sincronizar")}</h4>
                <div className="flex gap-2">
                  <button
                    onClick={() => accion({ accion: 'push' }, tr("Proyecto subido al remoto."))}
                    disabled={ocupado}
                    className="rounded-xl bg-brand-500 px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
                  >
                    {tr("Subir (push)")}
                  </button>
                  <button
                    onClick={() => accion({ accion: 'pull' }, tr("Cambios traídos con instantáneas."))}
                    disabled={ocupado}
                    className="rounded-xl border border-gray-300 px-4 py-2 text-sm text-navy-700 dark:border-white/20 dark:text-white"
                  >
                    {tr("Traer (pull)")}
                  </button>
                </div>
                <form
                  className="mt-3 flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const datos = new FormData(e.currentTarget);
                    accion({ accion: 'remoto', url: datos.get('url') }, tr("Remoto origin configurado."));
                  }}
                >
                  <input
                    name="url"
                    placeholder="https://github.com/usuario/repo.git"
                    className="h-10 flex-1 rounded-xl border bg-white/0 p-3 text-sm text-navy-700 outline-none dark:bg-white/5 dark:text-white"
                  />
                  <button className="rounded-xl border border-gray-300 px-3 py-2 text-sm text-navy-700 dark:border-white/20 dark:text-white">{tr("Fijar origin")}</button>
                </form>
                <p className="mt-2 text-xs text-gray-500 dark:text-white/60">
                  {tr("El token de GitHub o Gitea se configura en Ajustes › Git y viaja cifrado.")}
                </p>
              </div>
              <div className="rounded-2xl bg-white p-4 shadow-xl shadow-shadow-500 dark:!bg-navy-700 dark:shadow-none">
                <h4 className="mb-3 text-sm font-bold text-navy-700 dark:text-white">{tr("Clonar un repositorio")}</h4>
                <form
                  className="flex flex-col gap-2"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const datos = new FormData(e.currentTarget);
                    const respuesta = await accion({ accion: 'clonar', url: datos.get('url'), nombre: datos.get('nombre') });
                    if (respuesta) window.location.href = `/proyectos/${datos.get('nombre')}/editor`;
                  }}
                >
                  <input name="url" required placeholder={tr("URL HTTPS del repositorio")} className="h-10 rounded-xl border bg-white/0 p-3 text-sm text-navy-700 outline-none dark:bg-white/5 dark:text-white" />
                  <input name="nombre" required placeholder={tr("Nombre del proyecto local")} className="h-10 rounded-xl border bg-white/0 p-3 text-sm text-navy-700 outline-none dark:bg-white/5 dark:text-white" />
                  <button disabled={ocupado} className="rounded-xl bg-brand-500 px-4 py-2 text-sm font-medium text-white disabled:opacity-60">
                    {tr("Clonar como proyecto nuevo")}
                  </button>
                </form>
              </div>
            </div>
          ) : null}

          {seccion === 'equipo' ? (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="rounded-2xl bg-white p-4 shadow-xl shadow-shadow-500 dark:!bg-navy-700 dark:shadow-none">
                <h4 className="mb-3 text-sm font-bold text-navy-700 dark:text-white">{tr("Miembros del proyecto")}</h4>
                <ul className="mb-3 space-y-1 text-sm">
                  {miembros.map((m) => (
                    <li key={m.correo} className="flex items-center justify-between gap-2">
                      <span className="text-navy-700 dark:text-white">{m.nombre || m.correo} · {m.correo}</span>
                      <span className="text-xs text-gray-500 dark:text-white/60">{m.rol}</span>
                    </li>
                  ))}
                  {miembros.length === 0 ? <li className="text-xs text-gray-500">{tr("Solo tú por ahora.")}</li> : null}
                </ul>
                {miRol === 'lider' ? (
                  <form
                    className="flex flex-wrap gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const datos = new FormData(e.currentTarget);
                      api(`/api/equipo/${proyectoCod}`, {
                        method: 'POST',
                        body: JSON.stringify({ accion: 'agregar', correo: datos.get('correo'), rol: datos.get('rol') }),
                      })
                        .then(() => cargar())
                        .catch((error) => setAviso({ texto: error instanceof Error ? error.message : tr("Falló"), tipo: 'error' }));
                    }}
                  >
                    <input name="correo" type="email" required placeholder={tr("correo del integrante (cuenta de esta instalación)")} className="h-9 flex-1 rounded-lg border bg-white/0 p-2 text-sm dark:bg-white/5 dark:text-white" />
                    <select name="rol" className="h-9 rounded-lg border bg-white p-2 text-sm dark:bg-navy-800 dark:text-white">
                      <option value="miembro">{tr("Miembro")}</option>
                      <option value="lider">{tr("Líder")}</option>
                    </select>
                    <button className="rounded-lg bg-brand-500 px-3 py-1.5 text-xs font-medium text-white">{tr("Agregar")}</button>
                  </form>
                ) : null}
                <p className="mt-2 text-xs text-gray-500 dark:text-white/60">
                  {tr("En modo distribuido, cada integrante clona el repositorio desde el remoto (GitHub, Gitea u otra instalación) y trabaja en su rama «equipo/…».")}
                </p>
              </div>
              <div className="rounded-2xl bg-white p-4 shadow-xl shadow-shadow-500 dark:!bg-navy-700 dark:shadow-none">
                <h4 className="mb-3 text-sm font-bold text-navy-700 dark:text-white">{tr("Ramas de integrantes y fusión")}</h4>
                <div className="mb-3 flex gap-2">
                  <button
                    onClick={() => accion({ accion: 'mi_rama' }, tr("Rama propia creada."))}
                    className="rounded-xl bg-brand-500 px-3 py-2 text-xs font-medium text-white"
                  >
                    {tr("Crear mi rama")}
                  </button>
                  <button
                    onClick={() => {
                      const rama = pedirMensaje(tr("Cambiar a mi rama (equipo/…):"));
                      if (rama) accion({ accion: 'rama', rama, crear: !ramas.includes(rama) }, tr("Cambiado a {0}.", rama));
                    }}
                    className="rounded-xl border border-gray-300 px-3 py-2 text-xs text-navy-700 dark:border-white/20 dark:text-white"
                  >
                    {tr("Trabajar en una rama")}
                  </button>
                </div>
                <ul className="space-y-1 text-sm">
                  {miembrosEquipo.map((rama) => (
                    <li key={rama} className="flex items-center justify-between gap-2">
                      <code className="text-navy-700 dark:text-white/80">{rama}</code>
                      <div className="flex gap-2 text-xs">
                        <button
                          onClick={() =>
                            api<{ archivos: { ruta: string; inserciones: number; borrados: number }[] }>(`/api/git/${proyectoCod}`, {
                              method: 'POST',
                              body: JSON.stringify({ accion: 'comparar', rama }),
                            })
                              .then((r) => {
                                setSeccion('ramas');
                                setComparacion(r.archivos);
                              })
                              .catch(() => undefined)
                          }
                          className="text-brand-500 hover:underline"
                        >
                          {tr("comparar con main")}
                        </button>
                        {miRol === 'lider' || miRol === null ? (
                          <button
                            onClick={() => {
                              if (!confirm(tr("¿Aprobar y fusionar {0} en {1}? Se guardan instantáneas y queda en la bitácora.", rama, estado.rama))) return;
                              accion({ accion: 'fusionar_rama', rama }, tr("Fusión aprobada y realizada."));
                            }}
                            className="font-medium text-green-700 hover:underline"
                          >
                            {tr("aprobar y fusionar")}
                          </button>
                        ) : null}
                      </div>
                    </li>
                  ))}
                  {miembrosEquipo.length === 0 ? <li className="text-xs text-gray-500">{tr("Sin ramas de integrantes todavía.")}</li> : null}
                </ul>
              </div>
            </div>
          ) : null}

          <div className="mt-4 rounded-2xl bg-white p-4 shadow-xl shadow-shadow-500 dark:!bg-navy-700 dark:shadow-none">
            <h4 className="mb-2 text-sm font-bold text-navy-700 dark:text-white">{tr("Bitácora de operaciones")}</h4>
            <ul className="max-h-52 overflow-y-auto text-xs">
              {bitacora.map((b, i) => (
                <li key={i} className="border-b border-gray-100 py-1 dark:border-white/5">
                  <b>{b.tipo}</b> {b.referencia && `· ${b.referencia}`} — {b.mensaje}{' '}
                  <span className={b.estado === 'ok' ? 'text-green-600' : 'text-red-600'}>({b.estado})</span>{' '}
                  <span className="text-gray-400">{new Date(b.creado_en).toLocaleString(locale)}</span>
                </li>
              ))}
              {bitacora.length === 0 ? <li className="text-gray-500">{tr("Sin operaciones registradas.")}</li> : null}
            </ul>
          </div>
        </>
      ) : null}
    </div>
  );
}
