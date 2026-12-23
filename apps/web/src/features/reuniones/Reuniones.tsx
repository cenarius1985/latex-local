'use client';
import { useIdioma } from '@/i18n/Idioma';

import Swal from 'sweetalert2';
import { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/client/api';
import { avisoError, avisoExito, confirmarAccion } from '@/lib/client/avisos';
import { CalendarMulti } from './CalendarMulti';
import { AvailabilityGrid } from './AvailabilityGrid';
import { coincidencias, type Agenda, type Reunion } from './modelo';
import { formatSlotInTz, generateSlots, validateConfig } from './slots';

const caja = 'min-w-0 rounded-2xl bg-white p-5 text-navy-700 shadow-sm dark:bg-navy-800 dark:text-white';
const campo = 'mt-1 block w-full rounded-xl border border-gray-200 bg-white p-2 text-sm text-navy-700';
const boton = 'rounded-xl bg-brand-500 px-4 py-2 text-sm font-bold text-white hover:bg-brand-600 disabled:opacity-50';
const get = () => api<Agenda>('/api/reuniones', { cache: 'no-store' });
type Accion = (datos: object, mensaje: string) => Promise<void>;

function Crear({ proyecto, enviar }: { proyecto: string; enviar: Accion }) {
  const { tr } = useIdioma();
  const [dates, setDates] = useState<string[]>([]);
  const [titulo, setTitulo] = useState('');
  const [timeStart, inicio] = useState('09:00');
  const [timeEnd, fin] = useState('18:00');
  const [slotMinutes, intervalo] = useState(30);
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const config = { dates, timeStart, timeEnd, slotMinutes, timezone };
  return <form className={caja + ' space-y-4'} onSubmit={e => {
    e.preventDefault();
    const valid = validateConfig(config);
    if (!valid.ok) return avisoError(tr("Revisa las fechas"), valid.error);
    void enviar({ accion:'crear', proyecto, titulo, config }, tr("Convocatoria publicada en la campana del equipo"));
  }}>
    <h2 className="text-xl font-bold">{tr("Nueva reunión")}</h2>
    <label className="block">{tr("Tema")}<input required maxLength={80} value={titulo} placeholder={tr("Revisión del manuscrito")} className={campo} onChange={e => setTitulo(e.target.value)}/></label>
    <div className="grid gap-6 md:grid-cols-2">
      <div className="rounded-xl bg-white p-3 text-navy-700"><CalendarMulti value={dates} onChange={setDates}/></div>
      <div className="space-y-4">
        <p>{tr("Elige los días posibles y el horario en que el equipo podrá marcar su disponibilidad.")}</p>
        <div className="grid grid-cols-2 gap-2">
          <label>{tr("Desde")}<input type="time" required className={campo} value={timeStart} onChange={e => inicio(e.target.value)}/></label>
          <label>{tr("Hasta")}<input type="time" required className={campo} value={timeEnd} onChange={e => fin(e.target.value)}/></label>
        </div>
        <label className="block">{tr("Duración")}<select className={campo} value={slotMinutes} onChange={e => intervalo(Number(e.target.value))}>
          {[15,30,60].map(n => <option key={n} value={n}>{n} {tr("minutos")}</option>)}
        </select></label>
        <p className="text-sm">{tr("Zona horaria ·")} {timezone}</p>
        <button className={boton} disabled={!dates.length || !titulo.trim()}>{tr("Convocar al equipo")}</button>
      </div>
    </div>
  </form>;
}

function Encuesta({ r, admin, enviar, url }: { url?: string; r: Reunion; admin: boolean; enviar: Accion }) {
  const { tr, locale } = useIdioma();
  const { config, id, respuestas } = r;
  const mia = respuestas.find(a => a.mia);
  const [slots, setSlots] = useState(() => new Set(mia?.bloques ?? []));
  const [horario, elegir] = useState('');
  const { counts, best, max } = useMemo(() => coincidencias(respuestas), [respuestas]);
  const posibles = useMemo(() => generateSlots(config).filter(s => Date.parse(s)>Date.now()), [config]);
  const formatter = new Intl.DateTimeFormat(locale, { timeZone: config.timezone, dateStyle: "medium", timeStyle: "short" });
  const hora = (s: string) => formatSlotInTz(s,config.timezone,locale);
  return <section className={caja + ' space-y-4'}>
    <div>
      <p className="text-sm font-bold text-brand-400">{r.carpeta} · {tr(r.estado)}</p>
      <h2 className="break-words text-xl font-bold"> {r.titulo}</h2>
      <button className="text-sm font-bold text-brand-500" onClick={() => Swal.fire({
        title: tr("Enlace de la reunión"), input: 'text', inputValue: (url || location.origin) + '/reuniones?id=' + r.id,
        inputAttributes: { readonly:'true' }, didOpen: () => Swal.getInput()?.select(),
        text: tr("Comparte este enlace con el equipo. Cada participante debe entrar con su propia cuenta desde la misma red."),
        confirmButtonText:tr("Cerrar"),
      })}>{tr("Compartir enlace")}</button>
      <p className="text-sm">{tr("Organiza")} {r.autor} · {config.timezone} · {config.slotMinutes} min</p>
    </div>
    {r.horario && <p className="rounded-xl bg-indigo-50 p-3 font-bold text-indigo-700">{tr("Horario confirmado ·")} {hora(r.horario)}</p>}
    {r.estado === 'abierta' && <>
      <p>{tr("Marca o arrastra sobre tus horarios disponibles. Cada número en la vista del equipo indica cuántas personas pueden asistir.")}</p>
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="min-w-0">
          <h3 className="mb-2 font-bold">{tr("Tu disponibilidad")} {mia && '· Respuesta guardada'}</h3>
          <div className="rounded-xl bg-white"><AvailabilityGrid mode="paint" config={config} selected={slots}
            onPaintSlot={(s,v) => setSlots(old => { const next = new Set(old); if (v) next.add(s); else next.delete(s); return next; })}/></div>
          <button className={boton + ' mt-3'} onClick={() => enviar({ accion:'responder', id, bloques:[...slots] }, tr("Respuesta guardada"))}>
            {slots.size ? tr("Guardar disponibilidad") : tr("No puedo en estos horarios")}
          </button>
        </div>
        <div className="min-w-0">
          <h3 className="mb-2 font-bold">{tr("Equipo ·")} {respuestas.length} {tr("respuestas")}</h3>
          <div className="rounded-xl bg-white"><AvailabilityGrid mode="heatmap" config={config} counts={counts} bestSlots={best}/></div>
          <p className="mt-3 text-sm">{max ? 'Mayor coincidencia · ' + max + ' de ' + respuestas.length + ' · ' + [...best].slice(0,3).map(hora).join(' / ') : tr("Aún no hay horarios disponibles.")}</p>
          <p className="text-sm">{respuestas.map(a => a.nombre + (a.bloques.length ? '' : tr(" (sin disponibilidad)"))).join(', ')}</p>
        </div>
      </div>
      {admin && <div className="flex flex-wrap items-end gap-2">
        <label>{tr("Horario definitivo")}<select className={campo} value={horario} onChange={e => elegir(e.target.value)}>
          <option value="">{tr("Seleccionar horario")}</option>
          {posibles.map(s => <option key={s} value={s}>{best.has(s) ? '★ ' : ''}{formatter.format(new Date(s))} · {counts.get(s) ?? 0} {tr("disponibles")}</option>)}
        </select></label>
        <button className={boton} disabled={!horario} onClick={async () => {
          if (await confirmarAccion(tr("Confirmar reunión"),hora(horario) + ' · ' + config.timezone,tr("Confirmar"),false))
            await enviar({ accion:'confirmar', id, horario }, tr("Horario confirmado"));
        }}>{tr("Confirmar horario")}</button>
      </div>}
    </>}
    {admin && r.estado !== 'cancelada' && <button className="text-sm font-semibold text-red-500" onClick={async () => {
      if (await confirmarAccion(tr("Cancelar reunión"),r.titulo,tr("Cancelar reunión")))
        await enviar({ accion:'cancelar', id }, tr("Reunión cancelada"));
    }}>{tr("Cancelar reunión")}</button>}
  </section>;
}

export default function Reuniones() {
  const { tr } = useIdioma();
  const [agenda, set] = useState<Agenda>();
  const [carpeta, proyecto] = useState('');
  const [id, abrir] = useState('');
  const [error, fallo] = useState('');
  const [busy, ocupado] = useState(false);
  const actual = agenda?.proyectos.find(p => p.carpeta === carpeta);
  const r = agenda?.reuniones.find(a => a.id === id);
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    get().then(a => {
      const target = a.reuniones.find(v => v.id === params.get('id'));
      set(a);
      proyecto(target?.carpeta ?? a.proyectos.find(p => p.carpeta === params.get('proyecto'))?.carpeta ?? a.proyectos[0]?.carpeta ?? '');
      abrir(target?.id ?? '');
      if (params.has('id') && !target) fallo(tr("Esta convocatoria ya no está disponible."));
    }).catch(e => fallo(e.message));
  }, []);
  useEffect(() => {
    if (!r || r.estado === 'abierta') return;
    void api('/api/reuniones', {method:'POST',body:JSON.stringify({ accion:'visto',id:r.id,estado:r.estado })})
      .then(() => window.dispatchEvent(new Event('actualizar-avisos'))).catch(() => fallo(tr("No se pudo marcar el aviso como leído.")));
  }, [r?.id,r?.estado]);
  useEffect(() => {
    if (busy || !r || r.estado !== 'abierta') return;
    let activo = true;
    const timer = setInterval(() => {
      if (!document.hidden) void get().then(a => { if (activo) set(a); }).catch(() => {});
    }, 30000);
    return () => { activo = false; clearInterval(timer); };
  }, [busy, r?.id, r?.estado]);
  const enviar: Accion = async (datos, mensaje) => {
    ocupado(true);
    try {
      const result = await api<{id:string;correos?:number}>('/api/reuniones',{method:'POST',body:JSON.stringify(datos)});
      window.dispatchEvent(new Event('actualizar-avisos'));
      const detalle = result.correos ? 'Convocatorias en cola de correo · ' + result.correos : 'accion' in datos && datos.accion === 'crear' ? tr("El equipo verá la convocatoria en la campana de esta instalación.") : '';
      set(await get()); abrir(result.id); avisoExito(mensaje, detalle);
    } catch (e) { avisoError(tr("Reuniones"),e instanceof Error ? e.message : tr("Inténtalo de nuevo.")); }
    finally { ocupado(false); }
  };
  const lista = agenda?.reuniones.filter(v => v.carpeta === carpeta) ?? [];
  return <div className="mx-auto max-w-6xl space-y-4 text-navy-700 dark:text-white">
    <h1 className="text-2xl font-bold">{tr("Reuniones")} <span className="text-base font-medium text-brand-400">{tr("· Equipo local")}</span></h1>
    {error && <p role="alert">{error}</p>}
    {!agenda ? !error && <p>{tr("Cargando agenda…")}</p> : !actual ? <p>{tr("No hay proyectos activos.")}</p> :
      <fieldset disabled={busy} className="grid min-w-0 gap-4 md:grid-cols-[260px_minmax(0,1fr)]">
        <aside className={caja + ' self-start space-y-3'}>
          <label className="block">{tr("Proyecto")}<select className={campo} value={carpeta} onChange={e => { proyecto(e.target.value); abrir(''); }}>
            {agenda.proyectos.map(p => <option key={p.id}>{p.carpeta}</option>)}
          </select></label>
          {actual.permiso !== 'lector' && <button className={boton + ' w-full'} onClick={() => abrir('nueva')}>{tr("+ Nueva reunión")}</button>}
          <button className="block text-sm font-bold text-brand-400" onClick={() => get().then(set).catch(e => avisoError(tr("Reuniones"),e.message))}>{tr("Actualizar respuestas")}</button>
          {lista.map(v => <button key={v.id} onClick={() => abrir(v.id)} aria-pressed={id === v.id}
            className={'block w-full break-words rounded-xl p-3 text-left text-sm ' + (id === v.id ? 'bg-indigo-50 text-indigo-700' : 'hover:bg-gray-100 dark:hover:bg-white/10')}>
            <b>{v.titulo}</b><br/>{v.estado} · {v.respuestas.length} {tr("respuestas")}
          </button>)}
        </aside>
        {id === 'nueva' ? <Crear key={carpeta} proyecto={actual.id} enviar={enviar}/> :
          r ? <Encuesta url={agenda.url} key={id} r={r} enviar={enviar} admin={r.propia || actual.permiso === 'dueno'}/> :
          <section className={caja}>{lista.length ? tr("Selecciona una reunión para ver las respuestas.") : tr("Este equipo aún no tiene reuniones.")}</section>}
      </fieldset>}
  </div>;
}
