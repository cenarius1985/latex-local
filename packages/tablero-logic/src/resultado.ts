/* Lo que devuelve toda acción del servidor del tablero: el resultado y solo
   lo que cambió, para que el cliente lo adopte sin recargar la página.
   Port exacto del ResultadoAccion de DATA-TRACK (lib/empresa/tareas.ts). */
import type { DetalleTarjeta, ItemArchivo, ResumenTablero, TableroTareas, TarjetaTablero } from './tipos';

export interface ResultadoAccion {
  error: string | null;
  ok: boolean;
  message: string | null;
  /** El tablero completo, si cambió (el cliente lo adopta tal cual). */
  tablero?: TableroTareas | null;
  /** El selector de tableros y el total del Archivo, si cambiaron. */
  tableros?: ResumenTablero[];
  archivadas?: number;
  /** El detalle de una tarjeta, si la acción la tocó. */
  detalle?: DetalleTarjeta | null;
  /** Campos de una tarjeta que cambiaron y el tablero debe reflejar. */
  resumen?: Partial<TarjetaTablero>;
  /** La tarjeta recién creada. */
  tarjetaId?: string;
  /** El Archivo, si cambió. */
  archivo?: ItemArchivo[];
}

export const falloTareas = (error: string): ResultadoAccion => ({ error, ok: false, message: null });
