'use client';
import { useIdioma } from '@/i18n/Idioma';

import { useCallback, useEffect, useRef, useState } from 'react';
import { PiMarkdownLogo, PiFileMd, PiPlus, PiFloppyDisk, PiArrowsClockwise } from 'react-icons/pi';
import { api, asegurarCsrfCliente, csrfToken } from '@/lib/client/api';
import { avisoError, confirmarAccion, pedirTexto } from '@/lib/client/avisos';
import type { Entrada } from '@/lib/client/archivos';
import Markdown, { type ControlMarkdown } from '../editor/Markdown';
import { Revisiones, useEquipo } from '../editor/Revisiones';
import { interpretarGuardado, type EstadoEnDisco } from '../editor/guardado';
import { listarMd, rutaMd, validarMd } from './rutas';

type Documento = EstadoEnDisco & { ruta: string; texto: string };
type Props = { proyecto: string; proyectos: string[]; revision: boolean; lector: boolean };
const campo = 'min-w-0 rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm text-navy-700 dark:border-white/20 dark:bg-navy-800 dark:text-white';
const boton = 'inline-flex items-center justify-center gap-2 rounded-xl bg-brand-500 px-4 py-2 text-sm font-bold text-white hover:bg-brand-600 disabled:opacity-50';
const detalle = (e: unknown) => e instanceof Error ? e.message : 'No se pudo completar la operación.';

export default function EspacioMarkdown({ proyecto, proyectos, revision, lector }: Props) {
  const { tr } = useIdioma();
  const base = '/api/motor/projects/' + encodeURIComponent(proyecto);
  const archivo = useCallback((ruta: string) => base + '/files/' + ruta.split('/').map(encodeURIComponent).join('/'), [base]);
  const [lista, archivos] = useState<string[]>([]);
  const [filtro, filtrar] = useState('');
  const [doc, mostrar] = useState<Documento>();
  const [ocupado, esperar] = useState(true);
  const [guardando, enviando] = useState(false);
  const [conflicto, comparar] = useState<EstadoEnDisco>();
  const [error, fallo] = useState('');
  const control = useRef<ControlMarkdown | null>(null);
  const salto = useRef(null);
  const vuelo = useRef(false);
  const equipo = useEquipo(proyecto, revision, doc?.ruta ?? '', 'editor', () => control.current?.linea() ?? 0);
  const lectura = lector || equipo.role === 'lector';
  const pendiente = !!doc && doc.texto !== doc.content;
  const bloquear = ocupado || guardando || pendiente || !!conflicto;
  const visibles = lista.filter(r => r.toLowerCase().includes(filtro.toLowerCase().trim()));

  const cargar = useCallback(async (ruta?: string, signal?: AbortSignal) => {
    esperar(true); fallo('');
    try {
      let destino = ruta;
      if (!destino) {
        const rutas = listarMd(await api<Entrada[]>(base + '/files?folders=true', { signal }));
        if (signal?.aborted) return;
        archivos(rutas);
        destino = rutas[0];
      }
      if (!destino) { mostrar(undefined); return; }
      const datos = await api<EstadoEnDisco>(archivo(destino), { signal });
      if (!signal?.aborted) mostrar({ ...datos, ruta: destino, texto: datos.content });
    } catch (e) { if (!signal?.aborted) fallo(detalle(e)); }
    finally { if (!signal?.aborted) esperar(false); }
  }, [archivo,base]);

  useEffect(() => {
    const abort = new AbortController();
    void cargar(undefined, abort.signal);
    return () => abort.abort();
  }, [cargar]);

  async function crear() {
    const nombre = await pedirTexto(tr("Nuevo archivo Markdown"), tr("Puedes usar una carpeta, por ejemplo notas/reunión.md. Se añade .md si lo omites."),
      '', tr("Crear"), v => validarMd(v, lista));
    if (!nombre) return;
    const ruta = rutaMd(nombre);
    esperar(true);
    try {
      await api(archivo(ruta), { method:'POST' });
      archivos(prev => [...prev, ruta].sort((a,b) => a.localeCompare(b,'es',{numeric:true})));
      filtrar('');
      await cargar(ruta);
    } catch (e) { esperar(false); avisoError(tr("No se pudo crear el archivo"), detalle(e)); }
  }

  const guardar = useCallback(async () => {
    if (!doc || !pendiente || vuelo.current || ocupado || lectura || conflicto) return;
    vuelo.current = true; enviando(true); fallo('');
    try {
      await asegurarCsrfCliente();
      const resultado = await interpretarGuardado(fetch(archivo(doc.ruta), {
        method:'PUT', headers:{'Content-Type':'application/json','x-csrf':csrfToken()},
        body:JSON.stringify({ content:doc.texto, revision:doc.revision }),
      }), () => api<EstadoEnDisco>(base + '/file-state?file=' + encodeURIComponent(doc.ruta)));
      if (resultado.estado === 'conflicto') comparar({ content:resultado.contenido, revision:resultado.revision });
      else if (resultado.estado === 'error') fallo(resultado.mensaje);
      else mostrar(prev => prev && { ...prev, content:doc.texto, revision:resultado.revision });
    } catch (e) { fallo(detalle(e)); }
    finally { vuelo.current = false; enviando(false); }
  }, [doc, pendiente, ocupado, lectura, conflicto, base, archivo]);

  useEffect(() => {
    if (!pendiente || error || guardando || conflicto || lectura) return;
    const timer = setTimeout(guardar,1200);
    return () => clearTimeout(timer);
  }, [guardar,pendiente,error,guardando,conflicto,lectura]);

  useEffect(() => {
    function atajo(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault(); void guardar();
      }
    }
    function salir(e: BeforeUnloadEvent) { e.preventDefault(); e.returnValue = true; }
    window.addEventListener('keydown',atajo);
    if (pendiente || guardando || conflicto) window.addEventListener('beforeunload',salir);
    return () => { window.removeEventListener('keydown',atajo); window.removeEventListener('beforeunload',salir); };
  }, [guardar,pendiente,guardando,conflicto]);

  async function resolver(usarPropio: boolean) {
    if (!conflicto || !doc) return;
    if (!await confirmarAccion(usarPropio ? tr("Conservar tu texto") : tr("Cargar la versión del servidor"),
      usarPropio ? tr("Se guardará el texto del editor sobre la versión que estás comparando.") : tr("Se descartarán tus cambios locales."),
      usarPropio ? tr("Guardar mi versión") : tr("Cargar del servidor"))) return;
    mostrar({ ...conflicto, ruta: doc.ruta, texto: usarPropio ? doc.texto : conflicto.content });
    comparar(undefined); fallo('');
  }

  return <div className="flex h-full min-h-0 flex-col gap-3 pb-2 text-navy-700 dark:text-white">
    <header className="flex flex-wrap items-center gap-3">
      <h1 className="flex items-center gap-2 text-xl font-bold"><PiMarkdownLogo className="text-3xl text-brand-400"/>Markdown</h1>
      <select aria-label={tr("Proyecto")} value={proyecto} disabled={bloquear} className={campo + ' max-w-full'}
        onChange={e => window.location.assign('/markdown?proyecto=' + encodeURIComponent(e.target.value))}>
        {proyectos.map(p => <option key={p}>{p}</option>)}
      </select>
      {revision && <Revisiones equipo={equipo} nombre={proyecto} sucio={pendiente || guardando || !!conflicto}/>}
      <span className="ml-auto text-sm" role="status">{ocupado ? tr("Cargando…") : lectura ? tr("Solo lectura") : conflicto ? tr("Conflicto de versiones") :
        guardando ? tr("Guardando…") : pendiente ? tr("Cambios sin guardar") : doc ? tr("Guardado") : ''}</span>
      {!lectura && <button className={boton} disabled={!pendiente || guardando || ocupado || !!conflicto} onClick={guardar} title={tr("Guardar (Ctrl+S)")}>
        <PiFloppyDisk/> {tr("Guardar")}
      </button>}
    </header>
    {error && <div role="alert" className="rounded-xl bg-red-50 p-3 text-red-700">{error}</div>}
    <div className="grid min-h-0 flex-1 gap-3 md:grid-cols-[240px_minmax(0,1fr)]">
      <aside className="flex min-h-0 flex-col gap-3 rounded-2xl bg-white p-3 shadow-sm dark:bg-navy-800">
        <div className="flex items-center justify-between">
          <h2 className="font-bold">{tr("Archivos .md ·")} {lista.length}</h2>
          <button aria-label={tr("Actualizar archivos")} disabled={bloquear} className="p-1 text-lg" onClick={() => { filtrar(''); void cargar(); }}><PiArrowsClockwise/></button>
        </div>
        {!lectura && <button disabled={bloquear} className={boton} onClick={crear}><PiPlus/>{tr("Nuevo archivo")}</button>}
        <input type="search" aria-label={tr("Buscar archivos Markdown")} placeholder={tr("Buscar por nombre")} className={campo} value={filtro} onChange={e => filtrar(e.target.value)}/>
        <div className="max-h-48 overflow-y-auto md:max-h-none">
          {visibles.map(ruta => <button key={ruta} aria-pressed={ruta === doc?.ruta} disabled={bloquear} onClick={() => void cargar(ruta)}
            className={'flex w-full items-start gap-2 rounded-xl p-2 text-left text-sm ' + (ruta === doc?.ruta ?
              'bg-indigo-50 font-bold text-indigo-700' : 'hover:bg-gray-100 dark:hover:bg-white/10')}>
            <PiFileMd className="mt-0.5 shrink-0 text-lg"/><span className="min-w-0 break-words">{ruta}</span>
          </button>)}
          {!visibles.length && !ocupado && <p className="p-2 text-sm">{lista.length ? tr("Sin coincidencias.") : tr("Sin archivos Markdown.")}</p>}
        </div>
      </aside>
      <section className="flex min-h-[60vh] min-w-0 flex-col overflow-auto rounded-2xl bg-white p-3 shadow-sm dark:bg-navy-800 xl:min-h-0">
        {doc ? <>
          <h2 className="mb-2 truncate text-sm font-bold" title={doc.ruta}>{doc.ruta}</h2>
          {conflicto && <div className="mb-2 rounded-xl bg-indigo-50 p-3 text-sm text-navy-700">
            <b>{tr("El archivo cambió. Compara el contenido del servidor con tu texto antes de guardar.")}</b>
            <pre className="my-2 max-h-32 overflow-auto whitespace-pre-wrap">{conflicto.content}</pre>
            <button className={boton} onClick={() => resolver(true)}>{tr("Conservar mi texto")}</button>
            <button className="ml-3 underline" onClick={() => resolver(false)}>{tr("Usar versión del servidor")}</button>
          </div>}
          <div className="h-[64vh] min-h-[40vh] xl:h-auto xl:flex-1 [&_.latex-markdown]:h-full">
            <Markdown proyecto={proyecto} key={doc.ruta} ruta={doc.ruta} valor={doc.texto} lector={lectura || ocupado}
              cambiar={texto => mostrar(prev => prev && { ...prev,texto })} control={control} salto={salto}/>
          </div>
        </> : <div className="m-auto max-w-md space-y-3 p-5 text-center">
          <PiMarkdownLogo className="mx-auto text-6xl text-brand-400"/>
          <h2 className="text-xl font-bold">{ocupado ? tr("Cargando archivos…") : lista.length ? tr("Selecciona un archivo") : tr("Markdown para tu proyecto")}</h2>
          {!ocupado && !lectura && !lista.length && <><p>{tr("Escribe notas, actas o borradores. Se guardan en")} {proyecto}.</p>
            <button className={boton} onClick={crear}>{tr("Crear primer archivo .md")}</button></>}
        </div>}
      </section>
    </div>
  </div>;
}

export function SinProyectosMarkdown() {
  const { tr } = useIdioma();
  return (
    <section className="p-6 text-navy-700 dark:text-white">
      <h1 className="text-2xl font-bold">Markdown</h1>
      <p>{tr("No tienes proyectos activos.")} <a className="underline" href="/proyectos">{tr("Ver proyectos")}</a></p>
    </section>
  );
}
