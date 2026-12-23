'use client';
import { useIdioma } from '@/i18n/Idioma';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { DragDropContext, Droppable, Draggable, type DropResult } from '@hello-pangea/dnd';
import {
  conTablero,
  estadoInicial,
  indiceReal,
  moverTarjeta,
  payloadReorden,
  reductor,
  textoRelativo,
  colorPrioridad,
  PRIORIDAD_TEXTO,
  type EstadoTareas,
  type TableroTareas,
  type TarjetaTablero,
  type DetalleTarjeta,
  type FiltrosTareas,
  FILTROS_VACIOS,
} from '@latex-local/tablero-logic';
import { api, csrfToken } from '@/lib/client/api';
import { MdAdd, MdArchive, MdDelete } from 'react-icons/md';

/* Tablero Kanban del proyecto. Port de DATA-TRACK: misma lógica pura
   (orden y reductor de estado) y mismas reglas, sin roles de empresa. */
export default function Tablero(props: { nombre: string }) {
  const { tr, locale } = useIdioma();
  const { nombre } = props;
  const proyectoCod = encodeURIComponent(nombre);
  const [estado, setEstado] = useState<EstadoTareas>(
    estadoInicial({ tableros: [], archivadas: 0, tablero: null })
  );
  const [detalle, setDetalle] = useState<DetalleTarjeta | null>(null);
  const [filtros, setFiltros] = useState<FiltrosTareas>(FILTROS_VACIOS);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const cargar = useCallback(
    async (tableroId?: string) => {
      try {
        const datos = await api<{ tablero: TableroTareas | null; tableros: { tableros: EstadoTareas['tableros']; archivadas: number }; archivo: unknown[] }>(
          `/api/tablero/${proyectoCod}${tableroId ? `?tablero=${tableroId}` : ''}`
        );
        setEstado({
          ...estadoInicial({
            tableros: datos.tableros.tableros,
            archivadas: datos.tableros.archivadas,
            tablero: datos.tablero,
          }),
          archivo: (datos.archivo as never[]) ?? [],
        });
      } catch (error) {
        setAviso(error instanceof Error ? error.message : tr("No se pudo cargar el tablero"));
      }
    },
    [proyectoCod]
  );

  useEffect(() => {
    cargar();
  }, [cargar]);

  async function accion(datos: Record<string, unknown>): Promise<Record<string, unknown> | null> {
    setOcupado(true);
    try {
      const respuesta = await api<Record<string, unknown>>(`/api/tablero/${proyectoCod}`, {
        method: 'POST',
        body: JSON.stringify(datos),
      });
      if (!respuesta.ok && respuesta.error) {
        setAviso(String(respuesta.error));
        return null;
      }
      setEstado((previo) => reductor(previo, { tipo: 'resultado', r: respuesta as never }));
      return respuesta;
    } catch (error) {
      setAviso(error instanceof Error ? error.message : tr("La operación falló"));
      return null;
    } finally {
      setOcupado(false);
    }
  }

  const tablero = estado.tablero;

  function visibles(tarjetas: TarjetaTablero[]): TarjetaTablero[] {
    const q = filtros.busqueda.trim().toLocaleLowerCase();
    return tarjetas.filter((t) => {
      if (filtros.vencidas && !(t.vence_en && new Date(t.vence_en).getTime() < Date.now())) return false;
      if (filtros.etiqueta && !t.etiqueta_ids.includes(filtros.etiqueta)) return false;
      return !q || (t.titulo + ' ' + t.descripcion).toLocaleLowerCase().includes(q);
    });
  }

  async function alSoltar(resultado: DropResult) {
    if (!tablero || !resultado.destination) return;
    const { source, destination, draggableId } = resultado;
    if (source.droppableId === destination.droppableId && source.index === destination.index) return;
    const origen = tablero.listas.find((l) => l.id === source.droppableId);
    const destinoL = tablero.listas.find((l) => l.id === destination.droppableId);
    if (!origen || !destinoL) return;
    // Estado optimista con la lógica portada; si el servidor rechaza, vuelve.
    const anterior = tablero;
    const indice = indiceReal(destinoL, visibles(destinoL.tarjetas), destination.index, draggableId);
    const propuesto = moverTarjeta(tablero, { tarjetaId: draggableId, origenId: origen.id, destinoId: destinoL.id, indice });
    setEstado((previo) => conTablero(previo, propuesto));
    const respuesta = await accion({
      accion: 'reordenar',
      tablero_id: tablero.id,
      listas: payloadReorden(propuesto, [origen.id, destinoL.id]),
    });
    if (!respuesta) setEstado((previo) => conTablero(previo, anterior));
  }

  const etiquetaPorId = useCallback(
    (id: string) => tablero?.etiquetas.find((e) => e.id === id) ?? null,
    [tablero]
  );

  const tarjetasTodas = useMemo(() => (tablero?.listas ?? []).flatMap((l) => l.tarjetas), [tablero]);

  return (
    <div className="mt-3">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold text-navy-700 dark:text-white">Tablero · {nombre}</h1>
          <p className="text-sm text-gray-600 dark:text-gray-400">
            {estado.tableros.length} {tr("tablero")}{estado.tableros.length === 1 ? '' : 's'} · {estado.archivadas} {estado.archivadas === 1 ? tr("archivada") : tr("archivadas")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/proyectos/${proyectoCod}/editor`} className="rounded-xl border border-gray-300 px-4 py-2 text-sm text-navy-700 dark:border-white/20 dark:text-white">
            {tr("← Editor")}
          </Link>
          <button
            onClick={async () => {
              const nombreTablero = prompt(tr("Nombre del tablero:"), 'Notas');
              if (nombreTablero) await accion({ accion: 'crear_tablero', nombre: nombreTablero });
            }}
            className="rounded-xl bg-brand-500 px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
            disabled={ocupado}
          >
            {tr("Nuevo tablero")}
          </button>
        </div>
      </div>

      {aviso ? <p className="mb-3 rounded-lg bg-red-100 px-4 py-2 text-sm text-red-700">{aviso}</p> : null}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <select
          value={tablero?.id ?? ''}
          onChange={(e) => cargar(e.target.value)}
          className="h-10 rounded-xl border bg-white p-2 text-sm dark:bg-navy-800 dark:text-white"
        >
          {estado.tableros.map((t) => (
            <option key={t.id} value={t.id}>
              {t.nombre} ({t.total}){t.archivado_en ? tr(" · archivado") : ''}
            </option>
          ))}
        </select>
        <input
          value={filtros.busqueda}
          onChange={(e) => setFiltros({ ...filtros, busqueda: e.target.value })}
          placeholder={tr("Buscar tarjetas…")}
          className="h-10 w-56 rounded-xl border bg-white/0 p-3 text-sm text-navy-700 outline-none dark:bg-white/5 dark:text-white"
        />
        <label className="flex items-center gap-1 text-xs text-gray-600 dark:text-white/70">
          <input type="checkbox" checked={filtros.vencidas} onChange={(e) => setFiltros({ ...filtros, vencidas: e.target.checked })} />
          {tr("Vencidas")}
        </label>
        {tablero ? (
          <>
            <button
              onClick={async () => {
                if (!confirm(tr("¿Archivar este tablero? Sus tarjetas activas se archivan con él. Puedes restaurarlo después.")))
                  return;
                await accion({ accion: 'archivar_tablero', tablero_id: tablero.id });
              }}
              className="rounded-xl border border-gray-300 px-3 py-2 text-xs text-navy-700 dark:border-white/20 dark:text-white"
            >
              {tr("Archivar tablero")}
            </button>
            {tablero.archivado_en ? (
              <button
                onClick={() => accion({ accion: 'restaurar_tablero', tablero_id: tablero.id })}
                className="rounded-xl bg-brand-500 px-3 py-2 text-xs font-medium text-white"
              >
                {tr("Restaurar tablero")}
              </button>
            ) : null}
          </>
        ) : null}
        <span className="ml-auto text-xs text-gray-500 dark:text-white/60">
          {tarjetasTodas.length} {tr("tarjeta")}{tarjetasTodas.length === 1 ? '' : 's'}
        </span>
      </div>

      {tablero ? (
        <DragDropContext onDragEnd={alSoltar}>
          <div className="flex gap-4 overflow-x-auto pb-4">
            {tablero.listas.map((lista) => {
              const visiblesLista = visibles(lista.tarjetas);
              return (
                <div key={lista.id} className="w-[280px] shrink-0 rounded-2xl bg-white p-3 shadow-xl shadow-shadow-500 dark:!bg-navy-700 dark:shadow-none">
                  <div className="mb-2 flex items-center justify-between">
                    <h4 className="text-sm font-bold text-navy-700 dark:text-white">
                      {lista.nombre} <span className="text-gray-400">· {visiblesLista.length}</span>
                    </h4>
                    <div className="flex gap-1">
                      {lista.completa ? <span title={tr("Lista de fin: al entrar, la tarjeta queda completada")} className="text-green-600">✓</span> : null}
                      <button
                        title={tr("Eliminar lista (archiva sus tarjetas)")}
                        onClick={async () => {
                          if (!confirm(tr("¿Eliminar la lista \"{0}\"? Sus tarjetas se archivan y se pueden restaurar.", lista.nombre))) return;
                          await accion({ accion: 'eliminar_lista', lista_id: lista.id, tablero_id: tablero.id });
                        }}
                        className="text-gray-400 hover:text-red-600"
                      >
                        <MdDelete className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                  <Droppable droppableId={lista.id}>
                    {(proveedor) => (
                      <div ref={proveedor.innerRef} {...proveedor.droppableProps} className="min-h-[40px] space-y-2">
                        {visiblesLista.map((tarjeta, indice) => (
                          <Draggable key={tarjeta.id} draggableId={tarjeta.id} index={indice}>
                            {(dado) => (
                              <div
                                ref={dado.innerRef}
                                {...dado.draggableProps}
                                {...dado.dragHandleProps}
                                onClick={() => api(`/api/tablero/${proyectoCod}`, { method: 'POST', body: JSON.stringify({ accion: 'cargar_tarjeta', tarjeta_id: tarjeta.id }) }).then((d) => setDetalle((d as { detalle: DetalleTarjeta }).detalle ?? null))}
                                className="cursor-pointer rounded-xl border border-gray-200 bg-white p-3 text-sm shadow-sm hover:shadow-md dark:border-white/10 dark:bg-navy-800"
                                style={{ ...dado.draggableProps.style, borderLeft: `4px solid ${colorPrioridad(tarjeta.prioridad) || '#e5e7eb'}` }}
                              >
                                <p className={`font-medium ${tarjeta.completada_en ? 'text-gray-400 line-through' : 'text-navy-700 dark:text-white'}`}>
                                  {tarjeta.titulo}
                                </p>
                                {tarjeta.vence_en ? (
                                  <p className={new Date(tarjeta.vence_en).getTime() < Date.now() ? 'text-xs text-red-600' : 'text-xs text-gray-500 dark:text-white/60'}>
                                    {tr("vence")} {new Date(tarjeta.vence_en).toLocaleDateString(locale)}
                                  </p>
                                ) : null}
                                <div className="mt-1 flex flex-wrap gap-1">
                                  {tarjeta.etiqueta_ids.map((id) => {
                                    const etiqueta = etiquetaPorId(id);
                                    return etiqueta ? (
                                      <span key={id} className="rounded-full px-2 py-0.5 text-xs" style={{ backgroundColor: etiqueta.color + '33', color: etiqueta.color }}>
                                        {etiqueta.nombre}
                                      </span>
                                    ) : null;
                                  })}
                                </div>
                                <div className="mt-1 flex gap-2 text-xs text-gray-400">
                                  {tarjeta.checklist_total > 0 ? <span>☑ {tarjeta.checklist_hechos}/{tarjeta.checklist_total}</span> : null}
                                  {tarjeta.comentarios > 0 ? <span>💬 {tarjeta.comentarios}</span> : null}
                                  {tarjeta.adjuntos > 0 ? <span>📎 {tarjeta.adjuntos}</span> : null}
                                </div>
                              </div>
                            )}
                          </Draggable>
                        ))}
                        {proveedor.placeholder}
                      </div>
                    )}
                  </Droppable>
                  <button
                    onClick={async () => {
                      const titulo = prompt(tr("Título de la tarjeta:"));
                      if (!titulo) return;
                      const origen = tablero.listas.find((l) => l.id === lista.id)!;
                      const respuesta = await accion({
                        accion: 'nueva_tarjeta',
                        tablero_id: tablero.id,
                        lista_id: lista.id,
                        titulo,
                        orden: indiceReal(origen, visiblesLista, visiblesLista.length, '__nueva__'),
                      });
                      void respuesta;
                    }}
                    className="mt-2 flex w-full items-center gap-1 rounded-lg px-2 py-1.5 text-xs text-gray-500 hover:bg-gray-100 dark:text-white/60 dark:hover:bg-white/10"
                  >
                    <MdAdd className="h-4 w-4" /> {tr("Añadir tarjeta")}
                  </button>
                </div>
              );
            })}
            <div className="w-[280px] shrink-0">
              <button
                onClick={async () => {
                  const nombreLista = prompt(tr("Nombre de la lista:"));
                  if (nombreLista && tablero) await accion({ accion: 'nueva_lista', tablero_id: tablero.id, nombre: nombreLista, orden: tablero.listas.length + 1 });
                }}
                className="flex w-full items-center gap-1 rounded-2xl border border-dashed border-gray-300 p-3 text-sm text-gray-500 dark:border-white/20 dark:text-white/60"
              >
                <MdAdd className="h-4 w-4" /> {tr("Añadir lista")}
              </button>
              <div className="mt-3 rounded-2xl bg-white p-3 text-xs shadow-xl shadow-shadow-500 dark:!bg-navy-700 dark:shadow-none">
                <p className="mb-2 font-bold text-navy-700 dark:text-white">{tr("Archivo (")}{estado.archivadas})</p>
                <ul className="max-h-48 space-y-1 overflow-y-auto">
                  {(estado.archivo as Array<{ id: string; titulo: string }>).slice(0, 20).map((t) => (
                    <li key={t.id} className="flex items-center justify-between gap-1">
                      <span className="truncate text-navy-700 dark:text-white/80">{t.titulo}</span>
                      <button
                        onClick={() => accion({ accion: 'restaurar_tarjeta', tarjeta_id: t.id })}
                        title={tr("Restaurar")}
                        className="text-brand-500 hover:underline"
                      >
                        ↺
                      </button>
                    </li>
                  ))}
                </ul>
                {estado.archivadas > 0 ? (
                  <button
                    onClick={async () => {
                      if (!confirm(tr("¿Vaciar el archivo? Las tarjetas archivadas se eliminan para siempre (los documentos LaTeX no se tocan)."))) return;
                      await accion({ accion: 'vaciar_archivo' });
                    }}
                    className="mt-2 w-full rounded-lg bg-red-100 px-2 py-1.5 text-red-700"
                  >
                    {tr("Vaciar archivo")}
                  </button>
                ) : null}
                <div className="mt-3 border-t border-gray-100 pt-2 dark:border-white/10">
                  <p className="mb-1 font-bold text-navy-700 dark:text-white">{tr("Etiquetas")}</p>
                  {(tablero.etiquetas as Array<{ id: string; nombre: string; color: string }>).map((e) => (
                    <span key={e.id} className="mr-1 inline-block rounded-full px-2 py-0.5" style={{ backgroundColor: e.color + '33', color: e.color }}>
                      {e.nombre}
                    </span>
                  ))}
                  <button
                    onClick={async () => {
                      const nombreEtiqueta = prompt(tr("Nombre de la etiqueta:"));
                      if (!nombreEtiqueta) return;
                      const colores = ['#422AFB', '#01B574', '#EE5D50', '#F0B429', '#728FEA'];
                      const etiquetas = [...(tablero.etiquetas as never[]), { id: crypto.randomUUID(), nombre: nombreEtiqueta, color: colores[(tablero.etiquetas as never[]).length % colores.length] }];
                      await accion({ accion: 'etiquetas', tablero_id: tablero.id, etiquetas });
                    }}
                    className="mt-1 text-brand-500 hover:underline"
                  >
                    {tr("+ etiqueta")}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </DragDropContext>
      ) : (
        <div className="rounded-2xl border border-dashed border-gray-300 p-16 text-center dark:border-white/20">
          <p className="mb-2 text-lg font-medium text-navy-700 dark:text-white">{tr("Este proyecto no tiene tablero")}</p>
          <p className="mb-4 text-sm text-gray-600 dark:text-gray-400">
            {tr("Crea uno para organizar tus notas y pendientes del documento: listas «Por hacer», «En curso» y «Hecho».")}
          </p>
          <button
            onClick={async () => {
              await accion({ accion: 'crear_tablero', nombre: 'Notas' });
            }}
            className="rounded-xl bg-brand-500 px-5 py-2.5 text-sm font-medium text-white"
          >
            {tr("Crear tablero de notas")}
          </button>
        </div>
      )}

      {detalle ? (
        <DetalleTarjetaPanel
          detalle={detalle}
          proyectoCod={proyectoCod}
          onCerrar={() => setDetalle(null)}
          onCambio={(nuevoDetalle) => {
            setDetalle(nuevoDetalle);
            if (tablero) cargar(tablero.id);
          }}
          onArchivar={async () => {
            await accion({ accion: 'archivar_tarjeta', tarjeta_id: detalle.tarjeta.id });
            setDetalle(null);
          }}
        />
      ) : null}
    </div>
  );
}

/* Detalle de la tarjeta: edición, checklist, comentarios y actividad. */
function DetalleTarjetaPanel(props: {
  detalle: DetalleTarjeta;
  proyectoCod: string;
  onCerrar: () => void;
  onCambio: (detalle: DetalleTarjeta) => void;
  onArchivar: () => void;
}) {
  const { tr } = useIdioma();
  const { detalle, proyectoCod, onCerrar, onCambio, onArchivar } = props;
  const [titulo, setTitulo] = useState(detalle.tarjeta.titulo);
  const [descripcion, setDescripcion] = useState(detalle.tarjeta.descripcion);
  const [item, setItem] = useState('');
  const [comentario, setComentario] = useState('');

  async function enviar(datos: Record<string, unknown>): Promise<DetalleTarjeta | null> {
    try {
      const respuesta = await api<{ detalle: DetalleTarjeta }>(`/api/tablero/${proyectoCod}`, {
        method: 'POST',
        body: JSON.stringify(datos),
      });
      if (respuesta.detalle) onCambio(respuesta.detalle);
      return respuesta.detalle;
    } catch (error) {
      setAvisoLocal(error instanceof Error ? error.message : tr("Falló la operación"));
      return null;
    }
  }

  const [avisoLocal, setAvisoLocal] = useState<string | null>(null);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={(e) => e.target === e.currentTarget && onCerrar()}>
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl dark:!bg-navy-700">
        <div className="mb-4 flex items-start justify-between gap-3">
          <input
            value={titulo}
            onChange={(e) => setTitulo(e.target.value)}
            onBlur={() => titulo !== detalle.tarjeta.titulo && enviar({ accion: 'actualizar_tarjeta', tarjeta_id: detalle.tarjeta.id, titulo })}
            className="w-full rounded-xl border bg-white/0 p-2 text-xl font-bold text-navy-700 outline-none dark:bg-white/5 dark:text-white"
          />
          <button onClick={onCerrar} className="shrink-0 rounded-lg px-2 py-1 text-gray-400 hover:bg-gray-100 dark:hover:bg-white/10">✕</button>
        </div>

        <div className="mb-4 flex flex-wrap items-center gap-2 text-xs">
          <select
            value={detalle.tarjeta.prioridad}
            onChange={(e) => enviar({ accion: 'actualizar_tarjeta', tarjeta_id: detalle.tarjeta.id, prioridad: e.target.value })}
            className="h-9 rounded-lg border bg-white p-2 dark:bg-navy-800 dark:text-white"
          >
            {Object.entries(PRIORIDAD_TEXTO).map(([v, t]) => (
              <option key={v} value={v}>{t}</option>
            ))}
          </select>
          <input
            type="date"
            defaultValue={detalle.tarjeta.vence_en ? new Date(detalle.tarjeta.vence_en).toISOString().slice(0, 10) : ''}
            onChange={(e) => enviar({ accion: 'actualizar_tarjeta', tarjeta_id: detalle.tarjeta.id, vence_en: e.target.value || null })}
            className="h-9 rounded-lg border bg-white p-2 dark:bg-navy-800 dark:text-white"
          />
          {detalle.listas.map((l) => (
            <button
              key={l.id}
              onClick={() => enviar({ accion: 'actualizar_tarjeta', tarjeta_id: detalle.tarjeta.id, lista_id: l.id })}
              className={`rounded-lg px-2 py-1.5 ${detalle.tarjeta.lista_id === l.id ? 'bg-brand-500 text-white' : 'border border-gray-300 text-navy-700 dark:border-white/20 dark:text-white'}`}
            >
              {l.completa ? '✓ ' : ''}{l.nombre}
            </button>
          ))}
          <button onClick={onArchivar} className="ml-auto flex items-center gap-1 text-red-600 hover:underline">
            <MdArchive className="h-4 w-4" /> {tr("Archivar tarjeta")}
          </button>
        </div>

        <p className="mb-1 text-xs font-bold text-navy-700 dark:text-white">{tr("Descripción")}</p>
        <textarea
          value={descripcion}
          onChange={(e) => setDescripcion(e.target.value)}
          onBlur={() => descripcion !== detalle.tarjeta.descripcion && enviar({ accion: 'actualizar_tarjeta', tarjeta_id: detalle.tarjeta.id, descripcion })}
          className="mb-4 h-24 w-full rounded-xl border bg-white/0 p-3 text-sm text-navy-700 outline-none dark:bg-white/5 dark:text-white"
        />

        <p className="mb-1 text-xs font-bold text-navy-700 dark:text-white">{tr("Checklist")}</p>
        <ul className="mb-2 space-y-1">
          {detalle.tarjeta.checklist.map((k) => (
            <li key={k.id} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={k.hecho}
                onChange={(e) => enviar({ accion: 'checklist', operacion: 'marcar', tarjeta_id: detalle.tarjeta.id, item_id: k.id, hecho: e.target.checked })}
              />
              <span className={k.hecho ? 'text-gray-400 line-through' : 'text-navy-700 dark:text-white'}>{k.titulo}</span>
              <button
                onClick={() => enviar({ accion: 'checklist', operacion: 'quitar', tarjeta_id: detalle.tarjeta.id, item_id: k.id })}
                className="text-gray-300 hover:text-red-600"
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
        <div className="mb-4 flex gap-2">
          <input
            value={item}
            onChange={(e) => setItem(e.target.value)}
            placeholder={tr("Nuevo ítem…")}
            className="h-9 flex-1 rounded-lg border bg-white/0 p-2 text-sm dark:bg-white/5 dark:text-white"
          />
          <button
            onClick={() => item && enviar({ accion: 'checklist', operacion: 'agregar', tarjeta_id: detalle.tarjeta.id, titulo: item }).then(() => setItem(''))}
            className="rounded-lg bg-brand-500 px-3 text-sm text-white"
          >
            {tr("Añadir")}
          </button>
        </div>

        <p className="mb-1 text-xs font-bold text-navy-700 dark:text-white">{tr("Comentarios")}</p>
        <ul className="mb-2 space-y-2">
          {detalle.tarjeta.comentarios.map((c) => (
            <li key={c.id} className="rounded-lg bg-gray-100 p-2 text-sm dark:bg-white/5">
              <p className="text-navy-700 dark:text-white">{c.texto}</p>
              <p className="text-xs text-gray-500 dark:text-white/50">
                {c.autor ?? tr("Anónimo")} · {textoRelativo(c.creado_en, 'America/Santiago')}
                <button
                  onClick={() => enviar({ accion: 'comentario', quitar: true, tarjeta_id: detalle.tarjeta.id, comentario_id: c.id })}
                  className="ml-2 text-red-500 hover:underline"
                >
                  {tr("quitar")}
                </button>
              </p>
            </li>
          ))}
        </ul>
        <div className="mb-4 flex gap-2">
          <input
            value={comentario}
            onChange={(e) => setComentario(e.target.value)}
            placeholder={tr("Escribe un comentario…")}
            className="h-9 flex-1 rounded-lg border bg-white/0 p-2 text-sm dark:bg-white/5 dark:text-white"
          />
          <button
            onClick={() => comentario && enviar({ accion: 'comentario', tarjeta_id: detalle.tarjeta.id, texto: comentario }).then(() => setComentario(''))}
            className="rounded-lg bg-brand-500 px-3 text-sm text-white"
          >
            {tr("Comentar")}
          </button>
        </div>

        {avisoLocal ? <p className="mb-2 text-sm text-red-600">{avisoLocal}</p> : null}

        <p className="mb-1 text-xs font-bold text-navy-700 dark:text-white">{tr("Actividad")}</p>
        <ul className="space-y-1 text-xs text-gray-500 dark:text-white/60">
          {detalle.tarjeta.actividad.map((a) => (
            <li key={a.id}>
              {a.usuario ?? tr("Sistema")} · {a.tipo} · {textoRelativo(a.creado_en, 'America/Santiago')}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
