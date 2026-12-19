/**
 * Etiquetas del tablero (módulo 36) — puro y testeado. El catálogo vive en
 * tareas_tableros.etiquetas como [{ id, nombre, color }]; la base exige que
 * toda etiqueta de una tarjeta esté en este catálogo.
 */
import type { Etiqueta } from './tipos';

export const ETIQUETAS_MAX = 30;
export const ETIQUETA_NOMBRE_MAX = 30;

/** Colores suficientemente distintos entre sí, con texto blanco legible. */
export const PALETA_ETIQUETAS = [
  '#0284c7',
  '#16a34a',
  '#ca8a04',
  '#ea580c',
  '#dc2626',
  '#db2777',
  '#9333ea',
  '#4f46e5',
  '#0d9488',
  '#475569',
  '#65a30d',
  '#e11d48',
] as const;

const HEX6 = /^#[0-9a-fA-F]{6}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function colorValido(color: unknown): color is string {
  return typeof color === 'string' && HEX6.test(color);
}

export type EtiquetaEntrada = { id?: string; nombre: string; color: string };

export type ResultadoEtiquetas = { ok: true; etiquetas: Etiqueta[] } | { ok: false; error: string };

/** Sin acentos ni mayúsculas, para no repetir «Urgente» y «urgente». */
function claveNombre(nombre: string): string {
  return nombre
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * PURO: valida el catálogo que llegó del formulario. Las etiquetas sin id son
 * nuevas (`nuevoId` las numera); con id, este debe ser un UUID. Sin nombres
 * repetidos y a lo más ETIQUETAS_MAX.
 */
export function normalizarEtiquetas(entradas: unknown, nuevoId: () => string): ResultadoEtiquetas {
  if (!Array.isArray(entradas)) return { ok: false, error: 'Las etiquetas llegaron en un formato que no se entiende.' };
  if (entradas.length > ETIQUETAS_MAX) {
    return { ok: false, error: `Un tablero admite hasta ${ETIQUETAS_MAX} etiquetas.` };
  }
  const etiquetas: Etiqueta[] = [];
  const nombres = new Set<string>();
  const ids = new Set<string>();
  for (let i = 0; i < entradas.length; i += 1) {
    const cruda = entradas[i] as Partial<Etiqueta> | null;
    if (!cruda || typeof cruda !== 'object') return { ok: false, error: `Etiqueta ${i + 1}: formato inválido.` };
    const nombre = typeof cruda.nombre === 'string' ? cruda.nombre.trim() : '';
    if (!nombre) return { ok: false, error: `Etiqueta ${i + 1}: escribe un nombre.` };
    if (nombre.length > ETIQUETA_NOMBRE_MAX) {
      return { ok: false, error: `Etiqueta ${i + 1}: máximo ${ETIQUETA_NOMBRE_MAX} caracteres.` };
    }
    if (!colorValido(cruda.color)) return { ok: false, error: `Etiqueta «${nombre}»: el color va en hexadecimal (#rrggbb).` };
    const clave = claveNombre(nombre);
    if (nombres.has(clave)) return { ok: false, error: `La etiqueta «${nombre}» está repetida.` };
    nombres.add(clave);
    let id = typeof cruda.id === 'string' ? cruda.id : '';
    if (id && !UUID.test(id)) return { ok: false, error: `Etiqueta «${nombre}»: identificador inválido.` };
    if (!id) id = nuevoId();
    if (ids.has(id)) return { ok: false, error: `La etiqueta «${nombre}» duplica su identificador.` };
    ids.add(id);
    etiquetas.push({ id, nombre, color: cruda.color.toLowerCase() });
  }
  return { ok: true, etiquetas };
}

/** Texto blanco o oscuro según la luminancia del fondo (contraste WCAG). */
export function contrasteTexto(hex: string): '#ffffff' | '#0f172a' {
  if (!colorValido(hex)) return '#0f172a';
  const n = Number.parseInt(hex.slice(1), 16);
  const canal = (v: number): number => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const r = canal((n >> 16) & 255);
  const g = canal((n >> 8) & 255);
  const b = canal(n & 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.45 ? '#0f172a' : '#ffffff';
}
