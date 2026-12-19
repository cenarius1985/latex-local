/**
 * Reglas del módulo 36 · Tareas — puro y testeado. Las usan el tablero
 * (cliente), las acciones y la campana, así «vencida», «sin movimiento» y la
 * política de archivo significan LO MISMO en toda la app.
 *
 * Vencimiento: `vence_en` guarda el FIN del día elegido en la zona de la
 * empresa (finDelDiaEnZona), así «vencida» ⇔ vence_en < ahora en la base, en
 * la campana y en el tablero, sin calcular tres veces lo mismo.
 */
import { claveDia, sumarDias } from './fecha';
import { instanteEnZona } from './fecha';
import type { ConfigTareas, Etiqueta, MotivoArchivo, Prioridad } from './tipos';

/** Una tarjeta sin movimiento desde hace esto se marca en el tablero (solo aviso). */
export const DIAS_SIN_MOVIMIENTO = 30;
export const DIAS_ARCHIVAR_DEFAULT = 7;
export const DIAS_PURGAR_DEFAULT = 365;
/** Vence «próximamente» si su día es mañana o pasado mañana. */
export const DIAS_PROXIMA = 2;

export const CONFIG_TAREAS_DEFAULT: ConfigTareas = { diasArchivar: DIAS_ARCHIVAR_DEFAULT, diasPurgar: DIAS_PURGAR_DEFAULT };

/** Días que acepta la política (0 = al completarse, solo para archivar). */
export const DIAS_POLITICA_MAX = 3650;

const CLAVE_DIA = /^(\d{4})-(\d{2})-(\d{2})$/;
const HORA_MS = 3_600_000;
const DIA_MS = 86_400_000;

/**
 * Un valor de la política: null (JSON) = nunca; entero de hasta 5 cifras
 * (número o texto de dígitos, igual que el regex de la base); el resto cae
 * al defecto. Espejo exacto de tareas_mantenimiento para que el panel nunca
 * prometa otra cosa que la que ejecuta el motor.
 */
function politicaDe(valor: unknown, defecto: number): number | null {
  if (valor === null) return null;
  if (typeof valor === 'number' && Number.isInteger(valor) && valor >= 0 && valor <= 99_999) return valor;
  if (typeof valor === 'string' && /^[0-9]{1,5}$/.test(valor)) return Number(valor);
  return defecto;
}

/** La política de Tareas desde projects.settings (ausente o rota → defecto). */
export function configTareasDe(settings: unknown): ConfigTareas {
  const c = (settings as { tareas?: unknown } | null)?.tareas;
  if (!c || typeof c !== 'object') return { ...CONFIG_TAREAS_DEFAULT };
  const r = c as { dias_archivar?: unknown; dias_purgar?: unknown };
  return {
    diasArchivar: politicaDe(r.dias_archivar, DIAS_ARCHIVAR_DEFAULT),
    diasPurgar: politicaDe(r.dias_purgar, DIAS_PURGAR_DEFAULT),
  };
}

/** Texto de la política para el panel: «7 días después de completarse». */
export function textoPolitica(dias: number | null, sustantivo: 'archivar' | 'purgar'): string {
  if (dias === null) return 'Nunca';
  if (dias === 0) return 'Al completarse la tarea';
  const s = dias === 1 ? '' : 's';
  return sustantivo === 'archivar' ? `${dias} día${s} después de completarse` : `${dias} día${s} después de archivarse`;
}

export function claveDiaValida(clave: string): boolean {
  // exec() entrega [toda_la_coincidencia, año, mes, día]: el mes y el día son
  // los grupos 2 y 3 (confundirlos con el 1 y el 2 dio un validador falso).
  const m = CLAVE_DIA.exec(clave);
  if (!m) return false;
  const mes = Number(m[2]);
  const dia = Number(m[3]);
  return mes >= 1 && mes <= 12 && dia >= 1 && dia <= 31 && sumarDias(clave, 0) === clave;
}

/**
 * El instante en que TERMINA ese día (AAAA-MM-DD) en la zona: 23:59:59 de la
 * pared local. Es lo que se guarda en vence_en. Lanza si la clave no sirve
 * (las acciones la validan con claveDiaValida antes).
 */
export function finDelDiaEnZona(clave: string, zona: string): Date {
  const m = CLAVE_DIA.exec(clave);
  if (!m) throw new Error(`Clave de día inválida: ${clave}`);
  return new Date(instanteEnZona(zona, Number(m[1]), Number(m[2]), Number(m[3]), 23, 59).getTime() + 59_000);
}

export type EstadoVencimiento = 'sin_fecha' | 'vencida' | 'hoy' | 'proxima' | 'normal';

/** PURO: vencida (ya pasó su día) / hoy / próxima (mañana o pasado mañana) / normal. */
export function estadoVencimiento(venceEn: string | null | undefined, ahora: Date, zona: string): EstadoVencimiento {
  if (!venceEn) return 'sin_fecha';
  const vence = new Date(venceEn);
  if (Number.isNaN(vence.getTime())) return 'sin_fecha';
  if (vence.getTime() < ahora.getTime()) return 'vencida';
  const hoy = claveDia(ahora, zona);
  const dia = claveDia(vence, zona);
  if (dia === hoy) return 'hoy';
  for (let i = 1; i <= DIAS_PROXIMA; i += 1) {
    if (dia === sumarDias(hoy, i)) return 'proxima';
  }
  return 'normal';
}

/** La clave AAAA-MM-DD de un vencimiento en la zona (para el input date). */
export function claveDeVencimiento(venceEn: string | null | undefined, zona: string): string {
  if (!venceEn) return '';
  const d = new Date(venceEn);
  return Number.isNaN(d.getTime()) ? '' : claveDia(d, zona);
}

type ParaMovimiento = { completada_en: string | null; ultima_actividad_en: string | null };

/** PURO: activa y sin actividad por DIAS_SIN_MOVIMIENTO o más (solo un aviso ámbar). */
export function sinMovimiento(t: ParaMovimiento, ahora: Date = new Date()): boolean {
  if (t.completada_en || !t.ultima_actividad_en) return false;
  const ultima = new Date(t.ultima_actividad_en).getTime();
  return Number.isFinite(ultima) && ahora.getTime() - ultima >= DIAS_SIN_MOVIMIENTO * DIA_MS;
}

// ---------------------------------------------------------------------------
// Filtros del tablero
// ---------------------------------------------------------------------------
export type FiltrosTareas = {
  busqueda: string;
  /** Solo tarjetas con el usuario como responsable. */
  misTareas: boolean;
  responsable: string;
  etiqueta: string;
  vencidas: boolean;
};

export const FILTROS_VACIOS: FiltrosTareas = { busqueda: '', misTareas: false, responsable: '', etiqueta: '', vencidas: false };

/** minúsculas, sin acentos y con espacios simples: «Camión  Rojo» = «camion rojo». */
export function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** Busca por palabras: todas deben aparecer en el título o la descripción. */
export function coincideBusqueda(titulo: string, descripcion: string, busqueda: string): boolean {
  const palabras = normalizar(busqueda).split(' ').filter(Boolean);
  if (palabras.length === 0) return true;
  const texto = `${normalizar(titulo)} ${normalizar(descripcion)}`;
  return palabras.every((p) => texto.includes(p));
}

export function contarFiltros(f: FiltrosTareas): number {
  return [f.busqueda.trim() !== '', f.misTareas, f.responsable !== '', f.etiqueta !== '', f.vencidas].filter(Boolean).length;
}

type ParaFiltro = { titulo: string; descripcion: string; asignados: string[]; etiqueta_ids: string[]; vence_en: string | null };

/** PURO: aplica búsqueda + filtros a las tarjetas de una lista. */
export function filtrarTarjetas<T extends ParaFiltro>(tarjetas: T[], userId: string, f: FiltrosTareas, ahora: Date = new Date()): T[] {
  return tarjetas.filter((t) => {
    if (f.misTareas && !t.asignados.includes(userId)) return false;
    if (f.responsable && !t.asignados.includes(f.responsable)) return false;
    if (f.etiqueta && !t.etiqueta_ids.includes(f.etiqueta)) return false;
    if (f.vencidas && !(t.vence_en && new Date(t.vence_en).getTime() < ahora.getTime())) return false;
    return coincideBusqueda(t.titulo, t.descripcion, f.busqueda);
  });
}

const DIAS_SEMANA = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** «vie 12 dic» (o «vie 12 dic 2027» si no es del año de `ahora`). Vacío sin fecha. */
export function textoFecha(iso: string | null | undefined, zona: string, ahora: Date = new Date()): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const partes = new Map(
    new Intl.DateTimeFormat('en-US', {
      timeZone: zona,
      weekday: 'short',
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    })
      .formatToParts(d)
      .map((p) => [p.type, p.value]),
  );
  const semana = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }[partes.get('weekday') ?? 'Sun'] ?? 0;
  const mes = { Jan: 1, Feb: 2, Mar: 3, Apr: 4, May: 5, Jun: 6, Jul: 7, Aug: 8, Sep: 9, Oct: 10, Nov: 11, Dec: 12 }[
    partes.get('month') ?? 'Jan'
  ];
  const dia = Number(partes.get('day'));
  const anio = Number(partes.get('year'));
  const actual = Number(claveDia(ahora, zona).slice(0, 4));
  return `${DIAS_SEMANA[semana]} ${dia} ${MESES[(mes ?? 1) - 1]}${anio === actual ? '' : ` ${anio}`}`;
}

/** «hace 5 min», «hace 3 h», «ayer», «hace 4 días» o la fecha. Para la actividad. */
export function textoRelativo(iso: string, zona: string, ahora: Date = new Date()): string {
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return '';
  const delta = ahora.getTime() - t;
  if (delta < HORA_MS) return `hace ${Math.max(0, Math.round(delta / 60_000))} min`;
  if (delta < DIA_MS) return `hace ${Math.round(delta / HORA_MS)} h`;
  const dias = Math.round(delta / DIA_MS);
  if (dias === 1) return 'ayer';
  if (dias < 7) return `hace ${dias} días`;
  return textoFecha(iso, zona, ahora);
}

/** «12 dic 14:05» para el archivo y la actividad de fecha completa. */
export function textoFechaHora(iso: string | null | undefined, zona: string, ahora: Date = new Date()): string {
  const fecha = textoFecha(iso, zona, ahora);
  if (!fecha || !iso) return fecha;
  const hora = new Intl.DateTimeFormat('es-CL', { timeZone: zona, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(
    new Date(iso),
  );
  return `${fecha} ${hora}`;
}

/** Dos iniciales como avatar: «Ana María Soto» → «AS». */
export function iniciales(nombre: string | null | undefined): string {
  const palabras = (nombre ?? '').trim().split(/\s+/).filter(Boolean);
  if (palabras.length === 0) return '?';
  if (palabras.length === 1) return palabras[0].slice(0, 2).toUpperCase();
  return (palabras[0][0] + palabras[palabras.length - 1][0]).toUpperCase();
}

// ---------------------------------------------------------------------------
// Textos legibles del historial y del archivo
// ---------------------------------------------------------------------------
export const MOTIVO_ARCHIVO_TEXTO: Record<MotivoArchivo, string> = {
  manual: 'a mano',
  auto: 'por la política de archivo',
  lista: 'al eliminar su lista',
  tablero: 'al archivar el tablero',
};

export const PRIORIDAD_TEXTO: Record<Prioridad, string> = {
  baja: 'Baja',
  normal: 'Normal',
  alta: 'Alta',
  urgente: 'Urgente',
};

const CAMPO_TEXTO: Record<string, string> = {
  titulo: 'el título',
  descripcion: 'la descripción',
  vence_en: 'el vencimiento',
  prioridad: 'la prioridad',
  etiquetas: 'las etiquetas',
  responsables: 'los responsables',
};

export type ContextoActividad = {
  /** id de lista → nombre (las archivadas pueden haber perdido la suya). */
  nombresLista: Map<string, string>;
};

function lista(ctx: ContextoActividad, id: unknown): string {
  return (typeof id === 'string' && ctx.nombresLista.get(id)) || 'una lista que ya no existe';
}

function enumerar(items: string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`;
}

/**
 * PURO: la frase del historial, sin sujeto (lo pone la UI: la persona o
 * «Sistema»). Detalle solo con ids y valores de dominio, igual que la base.
 */
export function textoActividad(e: { tipo: string; detalle: Record<string, unknown> }, ctx: ContextoActividad): string {
  const d = e.detalle ?? {};
  switch (e.tipo) {
    case 'creada':
      return `Creada en «${lista(ctx, d.lista_id)}»`;
    case 'movida':
      return `Movida de «${lista(ctx, d.origen)}» a «${lista(ctx, d.destino)}»`;
    case 'completada':
      return d.por_lista === true
        ? `Marcada como completada («${lista(ctx, d.lista_id)}» pasó a ser lista de fin)`
        : `Completada: de «${lista(ctx, d.origen)}» a «${lista(ctx, d.destino)}»`;
    case 'reabierta':
      return d.por_lista === true
        ? `Reabierta («${lista(ctx, d.lista_id)}» dejó de ser lista de fin)`
        : `Reabierta: de «${lista(ctx, d.origen)}» a «${lista(ctx, d.destino)}»`;
    case 'archivada':
      return `Archivada (${MOTIVO_ARCHIVO_TEXTO[(d.motivo as MotivoArchivo) ?? 'manual'] ?? MOTIVO_ARCHIVO_TEXTO.manual})`;
    case 'restaurada':
      return `Restaurada en «${lista(ctx, d.lista_id)}»`;
    case 'actualizada': {
      const campos = Array.isArray(d.campos) ? d.campos.map((c) => CAMPO_TEXTO[String(c)]).filter(Boolean) : [];
      return campos.length > 0 ? `Cambió ${enumerar(campos)}` : 'Actualizada';
    }
    case 'comentario':
      return 'Comentó';
    case 'comentario_quitado':
      return 'Quitó un comentario';
    case 'checklist_agregada':
      return 'Agregó un ítem al checklist';
    case 'checklist_hecha':
      return 'Marcó un ítem del checklist';
    case 'checklist_deshecha':
      return 'Desmarcó un ítem del checklist';
    case 'checklist_quitada':
      return 'Quitó un ítem del checklist';
    default:
      return 'Actualizó la tarjeta';
  }
}

/** El borde de la tarjeta según la prioridad (vacío = sin realce). */
export function colorPrioridad(p: Prioridad | string): string {
  if (p === 'urgente') return '#dc2626';
  if (p === 'alta') return '#ea580c';
  if (p === 'baja') return '#94a3b8';
  return '';
}

/** Etiqueta legible del filtro «Mis tareas» para el contador del tablero. */
export function resumenFiltros(f: FiltrosTareas, total: number): string {
  if (contarFiltros(f) === 0) return '';
  return `${total} resultado${total === 1 ? '' : 's'} con los filtros`;
}

/** Busca una etiqueta por id en un catálogo (las tarjetas archivadas pueden citar una que ya no existe). */
export function etiquetaPorId(etiquetas: Etiqueta[] | undefined, id: string): Etiqueta | null {
  return (etiquetas ?? []).find((e) => e.id === id) ?? null;
}
