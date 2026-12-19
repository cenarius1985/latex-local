/**
 * Orden del tablero (módulo 36) — puro y testeado. El tablero se actualiza
 * al soltar la tarjeta (lo que ve el usuario es lo que se envía a
 * tareas_reordenar); estas funciones producen ese estado y el cuerpo de la
 * llamada. Si el servidor rechaza, la UI vuelve al estado anterior.
 */
import type { ListaTablero, TableroTareas, TarjetaTablero } from './tipos';

export type MovimientoTarjeta = { tarjetaId: string; origenId: string; destinoId: string; indice: number };

/** Lo que espera tareas_reordenar: [{ lista_id, tarjetas: [{ id }] }]. */
export type ListaReorden = { lista_id: string; tarjetas: { id: string }[] };

function renumerar(tarjetas: TarjetaTablero[]): TarjetaTablero[] {
  return tarjetas.map((t, i) => (t.orden === i + 1 ? t : { ...t, orden: i + 1 }));
}

/**
 * Posición FINAL de la tarjeta arrastrada en la lista destino, para `moverTarjeta`
 * (que la saca y luego la inserta: el índice es sobre la lista SIN ella).
 *
 * `indiceVisible` es el índice que da la librería de arrastre: cuenta solo las
 * tarjetas que están a la vista, con la arrastrada ya en su lugar. `visibles` son
 * las visibles de esa lista. La arrastrada cae justo detrás de la visible anterior
 * a su hueco, o justo delante de la primera si va al comienzo: así las que los
 * filtros esconden no cambian de sitio y no se les pasa por encima de más.
 */
export function indiceReal(lista: ListaTablero, visibles: TarjetaTablero[], indiceVisible: number, arrastradaId: string): number {
  const sin = lista.tarjetas.filter((t) => t.id !== arrastradaId);
  const entran = visibles.filter((t) => t.id !== arrastradaId);
  if (indiceVisible <= 0) {
    const primera = entran[0];
    const posicion = primera ? sin.findIndex((t) => t.id === primera.id) : -1;
    return posicion < 0 ? 0 : posicion;
  }
  const anterior = entran[indiceVisible - 1];
  if (!anterior) return sin.length;
  const posicion = sin.findIndex((t) => t.id === anterior.id);
  return posicion < 0 ? sin.length : posicion + 1;
}

/**
 * PURO: mueve una tarjeta a `indice` (su posición FINAL en la lista destino,
 * como numera el destino del arrastre) y renumera las listas tocadas de 1 a n.
 * Sin cambios (misma posición, ids desconocidos) devuelve el mismo objeto.
 */
export function moverTarjeta(tablero: TableroTareas, m: MovimientoTarjeta): TableroTareas {
  if (m.origenId === m.destinoId) {
    const lista = tablero.listas.find((l) => l.id === m.origenId);
    if (!lista) return tablero;
    const actual = lista.tarjetas.findIndex((t) => t.id === m.tarjetaId);
    if (actual < 0) return tablero;
    const destino = Math.max(0, Math.min(m.indice, lista.tarjetas.length - 1));
    if (actual === destino) return tablero;
    const tarjetas = [...lista.tarjetas];
    const [tarjeta] = tarjetas.splice(actual, 1);
    tarjetas.splice(destino, 0, tarjeta);
    return { ...tablero, listas: tablero.listas.map((l) => (l.id === lista.id ? { ...l, tarjetas: renumerar(tarjetas) } : l)) };
  }

  const origen = tablero.listas.find((l) => l.id === m.origenId);
  const destinoLista = tablero.listas.find((l) => l.id === m.destinoId);
  if (!origen || !destinoLista) return tablero;
  const tarjeta = origen.tarjetas.find((t) => t.id === m.tarjetaId);
  if (!tarjeta) return tablero;
  const salen = origen.tarjetas.filter((t) => t.id !== m.tarjetaId);
  const entran = [...destinoLista.tarjetas];
  entran.splice(Math.max(0, Math.min(m.indice, entran.length)), 0, { ...tarjeta, lista_id: destinoLista.id });
  return {
    ...tablero,
    listas: tablero.listas.map((l) => {
      if (l.id === origen.id) return { ...l, tarjetas: renumerar(salen) };
      if (l.id === destinoLista.id) return { ...l, tarjetas: renumerar(entran) };
      return l;
    }),
  };
}

/** Las listas indicadas con sus tarjetas en orden: el cuerpo de tareas_reordenar. */
export function payloadReorden(tablero: TableroTareas, listaIds: string[]): ListaReorden[] {
  const ids = [...new Set(listaIds)];
  return ids
    .map((id) => tablero.listas.find((l) => l.id === id))
    .filter((l): l is ListaTablero => Boolean(l))
    .map((l) => ({ lista_id: l.id, tarjetas: l.tarjetas.map((t) => ({ id: t.id })) }));
}

/** Ordena las listas como `ordenIds` (las que no vienen quedan al final) y renumera 1..n. */
export function reordenarListas(listas: ListaTablero[], ordenIds: string[]): ListaTablero[] {
  const posicion = new Map(ordenIds.map((id, i) => [id, i] as const));
  return listas
    .map((l) => ({ l, i: posicion.has(l.id) ? (posicion.get(l.id) as number) : ordenIds.length + l.orden }))
    .sort((a, b) => a.i - b.i)
    .map((x, i) => (x.l.orden === i + 1 ? x.l : { ...x.l, orden: i + 1 }));
}

/** Saca una tarjeta del tablero (archivar o eliminar) y renumera su lista. */
export function quitarTarjeta(tablero: TableroTareas, tarjetaId: string): TableroTareas {
  return {
    ...tablero,
    listas: tablero.listas.map((l) => {
      const resto = l.tarjetas.filter((t) => t.id !== tarjetaId);
      return resto.length === l.tarjetas.length ? l : { ...l, tarjetas: renumerar(resto) };
    }),
  };
}

/** Cambia la tarjeta de lista dentro del tablero (mover desde el detalle) y renumera. */
export function moverTarjetaALista(tablero: TableroTareas, tarjetaId: string, destinoId: string): TableroTareas {
  const origen = tablero.listas.find((l) => l.tarjetas.some((t) => t.id === tarjetaId));
  if (!origen || origen.id === destinoId) return tablero;
  const destino = tablero.listas.find((l) => l.id === destinoId);
  if (!destino) return tablero;
  return moverTarjeta(tablero, { tarjetaId, origenId: origen.id, destinoId, indice: destino.tarjetas.length });
}

/** Parchea el resumen de una tarjeta en el tablero (lo que cambió en el detalle). */
export function parchearTarjeta(tablero: TableroTareas, tarjetaId: string, parche: Partial<TarjetaTablero>): TableroTareas {
  return {
    ...tablero,
    listas: tablero.listas.map((l) => {
      let toco = false;
      const tarjetas = l.tarjetas.map((t) => {
        if (t.id !== tarjetaId) return t;
        toco = true;
        return { ...t, ...parche };
      });
      return toco ? { ...l, tarjetas } : l;
    }),
  };
}

/** Las tarjetas de todas las listas, para contar y filtrar. */
export function todasLasTarjetas(tablero: TableroTareas | null): TarjetaTablero[] {
  return (tablero?.listas ?? []).flatMap((l) => l.tarjetas);
}
