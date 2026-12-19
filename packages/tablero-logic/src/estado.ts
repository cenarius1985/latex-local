/**
 * Estado del CLIENTE del módulo 36 · Tareas (puro, sin React): qué se
 * muestra y cómo se adopta lo que devuelve una acción de servidor.
 *
 * Las acciones no recargan la página: devuelven solo lo que cambió
 * (ResultadoAccion) y `reductor` lo mete al estado. Así el tablero no
 * parpadea al arrastrar ni al abrir una tarjeta.
 */
import type { ResultadoAccion } from './resultado';
import { parchearTarjeta } from './orden';
import { FILTROS_VACIOS, type FiltrosTareas } from './reglas';
import type { DetalleTarjeta, ItemArchivo, ResumenTablero, TableroTareas } from './tipos';

/** Qué se ve debajo del encabezado: el tablero, el Archivo o la política. */
export type VistaTareas = 'tablero' | 'archivo' | 'config';

export type Aviso = { tipo: 'ok' | 'error'; texto: string };

export type EstadoTareas = {
  /** El selector: tableros activos y archivados de la empresa. */
  tableros: ResumenTablero[];
  /** Cuántas tarjetas hay en el Archivo. */
  archivadas: number;
  /** El tablero abierto (null si la empresa no tiene ninguno). */
  tablero: TableroTareas | null;
  /** La tarjeta abierta en el detalle; null = cerrado. */
  detalle: DetalleTarjeta | null;
  /** Las tarjetas del Archivo; null = todavía no se cargan. */
  archivo: ItemArchivo[] | null;
  vista: VistaTareas;
  filtros: FiltrosTareas;
  aviso: Aviso | null;
};

export type AccionCliente =
  /** Lo que devolvió una acción de servidor. */
  | { tipo: 'resultado'; r: ResultadoAccion; tarjetaId?: string | null }
  /** El tablero tal como debe verse ya (optimista al arrastrar, o al cambiar de tablero). */
  | { tipo: 'tablero'; tablero: TableroTareas | null }
  | { tipo: 'detalle'; detalle: DetalleTarjeta | null }
  | { tipo: 'vista'; vista: VistaTareas }
  | { tipo: 'filtros'; filtros: Partial<FiltrosTareas> }
  | { tipo: 'aviso'; aviso: Aviso | null };

export const SIN_AVISO = 'No se pudo completar la solicitud. Intenta nuevamente.';

/**
 * True solo si la acción trajo la clave «tablero». Las lecturas de refresco
 * la omiten cuando fallan (la acción sigue siendo válida) y la ponen en null
 * cuando el tablero pedido ya no existe.
 */
function traeTablero(r: ResultadoAccion): boolean {
  return Object.prototype.hasOwnProperty.call(r, 'tablero');
}
function traeDetalle(r: ResultadoAccion): boolean {
  return Object.prototype.hasOwnProperty.call(r, 'detalle');
}

/** Abre otro tablero: se cierra la tarjeta y sueltan los filtros que no aplican. */
export function conTablero(estado: EstadoTareas, tablero: TableroTareas | null): EstadoTareas {
  const etiquetas = new Set((tablero?.etiquetas ?? []).map((e) => e.id));
  return {
    ...estado,
    tablero,
    detalle: null,
    vista: 'tablero',
    filtros: {
      ...estado.filtros,
      etiqueta: tablero && etiquetas.has(estado.filtros.etiqueta) ? estado.filtros.etiqueta : '',
    },
  };
}

export function reductor(estado: EstadoTareas, accion: AccionCliente): EstadoTareas {
  switch (accion.tipo) {
    case 'tablero':
      return conTablero(estado, accion.tablero);
    case 'detalle':
      return { ...estado, detalle: accion.detalle };
    case 'vista':
      return { ...estado, vista: accion.vista };
    case 'filtros':
      return { ...estado, filtros: { ...estado.filtros, ...accion.filtros } };
    case 'aviso':
      return { ...estado, aviso: accion.aviso };
    case 'resultado': {
      const r = accion.r;
      let s: EstadoTareas = { ...estado, aviso: null };
      if (r.tableros) s = { ...s, tableros: r.tableros };
      if (typeof r.archivadas === 'number') s = { ...s, archivadas: r.archivadas };
      // El tablero de la respuesta manda sobre el optimista. Si la acción lo
      // pidió y ya no existe (null), se cierra con todo lo suyo.
      if (traeTablero(r)) {
        s = r.tablero ? { ...s, tablero: r.tablero } : { ...s, tablero: null, detalle: null, vista: 'tablero' as VistaTareas };
      }
      // Un resumen (título, responsables…) se parchea sobre el tablero abierto.
      if (r.resumen && accion.tarjetaId && s.tablero) {
        s = { ...s, tablero: parchearTarjeta(s.tablero, accion.tarjetaId, r.resumen) };
      }
      if (traeDetalle(r)) s = { ...s, detalle: r.detalle ?? null };
      if (r.archivo) s = { ...s, archivo: r.archivo };
      s = {
        ...s,
        aviso: r.error ? { tipo: 'error', texto: r.error } : r.message ? { tipo: 'ok', texto: r.message } : null,
      };
      return s;
    }
    default:
      return estado;
  }
}

/** La dirección que reproduce lo que se ve (se guarda con history.replaceState). */
export function urlTareas(
  projectId: string,
  e: { tablero: Pick<TableroTareas, 'id'> | null; vista: VistaTareas; filtros: Pick<FiltrosTareas, 'misTareas' | 'vencidas'> },
  detalleId: string | null,
): string {
  const q = new URLSearchParams();
  if (e.tablero) q.set('tablero', e.tablero.id);
  if (detalleId) q.set('tarjeta', detalleId);
  if (e.vista === 'archivo') q.set('archivo', '1');
  if (e.vista === 'config') q.set('config', '1');
  if (e.filtros.misTareas) q.set('mias', '1');
  if (e.filtros.vencidas) q.set('vencidas', '1');
  const s = q.toString();
  return `/empresa/${projectId}/tareas${s ? `?${s}` : ''}`;
}

/**
 * PURO: ¿dos direcciones piden lo mismo? Compara la consulta sin importar el
 * orden ni el formato (la campana arma la suya con URLSearchParams y el enlace
 * puede traerla escrita de otra manera). Solo cuenta la consulta: es la misma
 * página.
 */
export function mismaDireccion(a: string, b: string): boolean {
  const consulta = (u: string) => {
    const i = u.indexOf('?');
    return [...new URLSearchParams(i === -1 ? '' : u.slice(i + 1).replace(/#.*$/, '')).entries()].sort();
  };
  return JSON.stringify(consulta(a)) === JSON.stringify(consulta(b));
}

export function estadoInicial(parcial: {
  tableros: ResumenTablero[];
  archivadas: number;
  tablero: TableroTareas | null;
  detalle?: DetalleTarjeta | null;
  vista?: VistaTareas;
  filtros?: Partial<FiltrosTareas>;
}): EstadoTareas {
  return {
    tableros: parcial.tableros,
    archivadas: parcial.archivadas,
    tablero: parcial.tablero,
    detalle: parcial.detalle ?? null,
    archivo: null,
    vista: parcial.vista ?? 'tablero',
    filtros: { ...FILTROS_VACIOS, ...(parcial.filtros ?? {}) },
    aviso: null,
  };
}
