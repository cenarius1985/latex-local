'use client';
import { useIdioma } from '@/i18n/Idioma';

import { useEffect, useRef, useState } from 'react';
import { PiImage, PiUploadSimple, PiX } from 'react-icons/pi';
import { api, subirArchivo } from '@/lib/client/api';
import type { Entrada } from '@/lib/client/archivos';
import { aceptar, enlaceImagen, formatos, nombreDisponible, posiciones, validarImagen, type Figura } from './imagenes';

export type SolicitudImagen = {
  inicial?: Figura;
  fichero?: File;
  insertar: (figura: Figura, nueva: boolean) => void;
};

function etiqueta(ruta: string) {
  return ruta.split('/').pop()!.replace(/\.[^.]+$/, '').replace(/[_-]+/g,' ');
}

export default function ImagenMarkdown({ proyecto, solicitud, cerrar }: {
  proyecto: string; solicitud: SolicitudImagen; cerrar: () => void;
}) {
  const { tr } = useIdioma();
  const dialogo = useRef<HTMLDialogElement>(null);
  const base = '/api/motor/projects/' + encodeURIComponent(proyecto);
  const [lista, listar] = useState<string[]>();
  const [filtro, buscar] = useState('');
  const [fichero, adjuntar] = useState<File>();
  const [url, previsualizar] = useState('');
  const [figura, ajustar] = useState<Figura>(solicitud.inicial ?? { archivo:'', alt:'', ancho:80, posicion:'centro' });
  const [ocupado, esperar] = useState(false);
  const [error, fallo] = useState('');
  const [invalida, invalidar] = useState(false);
  const [cargada, cargar] = useState('');
  const origen = fichero ? url : figura.archivo ? enlaceImagen(proyecto,figura.archivo) : '';
  const visibles = lista?.filter(r => formatos.test(r) && r.toLowerCase().includes(filtro.trim().toLowerCase()));

  function seleccionar(archivo: string, file?: File) {
    const problema = file && validarImagen(file);
    if (problema) { fallo(problema); adjuntar(undefined); ajustar(prev => ({ ...prev, archivo:'' })); return; }
    fallo(''); invalidar(false);
    if (file) previsualizar('');
    adjuntar(file);
    ajustar(prev => ({ ...prev, archivo, alt:etiqueta(archivo) }));
  }

  useEffect(() => {
    const el = dialogo.current!;
    el.showModal();
    const abort = new AbortController();
    if (solicitud.fichero) seleccionar(solicitud.fichero.name,solicitud.fichero);
    api<Entrada[]>(base + '/files?folders=true', { signal:abort.signal })
      .then(items => listar(items.filter(i => i.type !== 'dir').map(i => i.path).sort()))
      .catch(() => { if (!abort.signal.aborted) fallo(tr("No se pudo consultar la lista de imágenes.")); });
    return () => { abort.abort(); el.close(); };
  }, [base,solicitud]);

  useEffect(() => {
    if (!fichero) return;
    const local = URL.createObjectURL(fichero);
    previsualizar(local);
    return () => URL.revokeObjectURL(local);
  }, [fichero]);

  async function confirmar() {
    if (!lista || ocupado || !origen || invalida || cargada !== origen) return;
    esperar(true); fallo('');
    try {
      let archivo = figura.archivo;
      if (fichero) {
        archivo = nombreDisponible(fichero.name,lista);
        await subirArchivo(base + '/assets?path=' + encodeURIComponent(archivo),fichero);
      }
      solicitud.insertar({ ...figura, archivo },!!fichero);
      cerrar();
    } catch (e) {
      fallo(e instanceof Error ? e.message : tr("No se pudo insertar la imagen."));
      esperar(false);
    }
  }

  return <dialog ref={dialogo} aria-label={tr("Imagen de Markdown")} className="md-figura"
    onCancel={e => { e.preventDefault(); if (!ocupado) cerrar(); }}
    onPaste={e => { const f = e.clipboardData.files[0]; if (f && !ocupado) { e.preventDefault(); seleccionar(f.name,f); } }}
    onDragOver={e => e.preventDefault()} onDrop={e => {
      e.preventDefault(); const f = e.dataTransfer.files[0]; if (f && !ocupado) seleccionar(f.name,f);
    }}>
    <form onSubmit={e => { e.preventDefault(); void confirmar(); }}>
      <header className="mb-4 flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-xl font-bold"><PiImage/>{solicitud.inicial ? tr("Editar imagen") : tr("Insertar imagen")}</h2>
        <button type="button" disabled={ocupado} aria-label={tr("Cerrar")} onClick={cerrar}><PiX/></button>
      </header>
      <fieldset disabled={ocupado} className="grid min-w-0 gap-5 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="min-w-0">
          <label className="md-cargar">
            <PiUploadSimple className="text-2xl"/> {tr("Subir imagen")}
            <small>{tr("Arrastra o pega con Ctrl+V")}</small>
            <small>{tr("PNG, JPEG o WebP · hasta 50 MB")}</small>
            <input className="sr-only" type="file" accept={aceptar} onChange={e => {
              const f = e.target.files?.[0]; if (f) seleccionar(f.name,f); e.target.value='';
            }}/>
          </label>
          <h3 className="mb-2 mt-4 font-bold">{tr("Imágenes del proyecto")}</h3>
          <input type="search" placeholder={tr("Buscar por nombre o carpeta")} aria-label={tr("Buscar imágenes")} value={filtro} onChange={e => buscar(e.target.value)}/>
          <div className="mt-2 max-h-52 overflow-y-auto">
            {!visibles ? tr("Cargando…") : !visibles.length ? tr("Sin imágenes para mostrar.") :
              visibles.map(r => <button key={r} type="button" aria-pressed={!fichero && figura.archivo === r}
                className="flex w-full items-center gap-2 rounded-lg p-2 text-left text-xs hover:bg-gray-100 aria-pressed:bg-indigo-50 aria-pressed:text-indigo-700 dark:hover:bg-white/10"
                onClick={() => seleccionar(r)}>
                <img loading="lazy" alt="" className="h-10 w-12 shrink-0 rounded-md bg-white object-contain" src={enlaceImagen(proyecto,r)}/>
                <span className="min-w-0 break-words">{r}</span>
              </button>)}
          </div>
        </div>
        <div className="min-w-0 space-y-3">
          <div className="flex h-44 items-center rounded-xl border border-gray-200 bg-gray-50 p-3 text-gray-600"
            style={{justifyContent:figura.posicion === 'centro' ? 'center' : figura.posicion === 'derecha' ? 'flex-end' : 'flex-start'}}>
            {origen ? <img key={origen} alt={figura.alt} src={origen} className="max-h-full object-contain"
              style={{width:figura.ancho + '%',objectPosition:figura.posicion === 'centro' ? 'center' : figura.posicion === 'derecha' ? 'right' : 'left'}}
              onError={() => invalidar(true)} onLoad={() => { invalidar(false); cargar(origen); }}/> : tr("Selecciona una imagen")}
          </div>
          <p className="break-words text-xs">{fichero ? nombreDisponible(fichero.name,lista ?? []) : figura.archivo}</p>
          <label className="block">{tr("Texto alternativo")}
            <input type="text" value={figura.alt} maxLength={300} placeholder={tr("Describe la figura")} onChange={e => ajustar({ ...figura, alt:e.target.value })}/>
          </label>
          <label className="block">{tr("Ancho ·")} {figura.ancho} %
            <input className="block w-full accent-brand-500" type="range" min="1" max="100" value={figura.ancho}
              onChange={e => ajustar({ ...figura, ancho:Number(e.target.value) })}/>
          </label>
          <div role="group" aria-label={tr("Alineación")} className="flex rounded-xl border border-gray-200 p-1">
            {posiciones.map(posicion => <button type="button" key={posicion} aria-pressed={figura.posicion === posicion}
              className="flex-1 rounded-lg py-2 text-sm capitalize aria-pressed:bg-brand-500 aria-pressed:text-white"
              onClick={() => ajustar({ ...figura, posicion })}>{posicion}</button>)}
          </div>
        </div>
      </fieldset>
      {(error || invalida) && <p role="alert" className="mt-3 text-red-500">{error || tr("No se puede mostrar esta imagen.")}</p>}
      <footer className="mt-5 flex flex-wrap items-center justify-end gap-4">
        <button type="button" disabled={ocupado} onClick={cerrar}>{tr("Cancelar")}</button>
        <button disabled={ocupado || !origen || !lista || invalida || cargada !== origen} className="rounded-xl bg-brand-500 px-5 py-2 font-bold text-white disabled:opacity-50">
          {ocupado ? tr("Guardando…") : solicitud.inicial ? tr("Aplicar cambios") : tr("Insertar")}
        </button>
      </footer>
    </form>
  </dialog>;
}
