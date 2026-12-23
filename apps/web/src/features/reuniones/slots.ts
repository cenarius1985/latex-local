/**
 * Corazón de DacefSync: generación y conversión de slots (UTC ↔ zona horaria).
 * Sin dependencias externas: solo Intl (DST-safe por diseño, ADR-003).
 */

export const SLOT_GRANULARITIES = [15, 30, 60] as const;
export const MAX_DATES = 60;
export const MAX_EVENT_NAME = 80;
export const MAX_PARTICIPANT_NAME = 40;

export type EventConfig = {
  /** fechas en formato YYYY-MM-DD */
  dates: string[];
  /** HH:MM */
  timeStart: string;
  /** HH:MM */
  timeEnd: string;
  slotMinutes: number;
  timezone: string;
};

export type ValidationResult = { ok: true } | { ok: false; error: string };

// ─────────────────────────── validación ───────────────────────────

export function isValidDateString(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function isValidTimeString(s: string): boolean {
  return /^([01]\d|2[0-3]):([0-5]\d)$/.test(s);
}

export function isValidTimezone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function timeToMinutes(t: string): number {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}

export function minutesToTime(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** Valida la configuración completa del evento (server-side, caso de prueba 2 y 11). */
export function validateConfig(config: EventConfig): ValidationResult {
  if (!config || typeof config !== "object") return { ok: false, error: "Configuración inválida" };
  if (!Array.isArray(config.dates) || config.dates.length === 0)
    return { ok: false, error: "Selecciona al menos una fecha" };
  if (config.dates.length > MAX_DATES)
    return { ok: false, error: `Máximo ${MAX_DATES} fechas por evento` };
  if (!config.dates.every(isValidDateString))
    return { ok: false, error: "Hay fechas inválidas" };
  if (new Set(config.dates).size !== config.dates.length)
    return { ok: false, error: "Hay fechas repetidas" };
  if (!isValidTimeString(config.timeStart) || !isValidTimeString(config.timeEnd))
    return { ok: false, error: "Horario inválido" };
  const start = timeToMinutes(config.timeStart);
  const end = timeToMinutes(config.timeEnd);
  if (end <= start) return { ok: false, error: "La hora de término debe ser posterior al inicio" };
  if (!SLOT_GRANULARITIES.includes(config.slotMinutes as (typeof SLOT_GRANULARITIES)[number]))
    return { ok: false, error: "Granularidad inválida (15, 30 o 60 minutos)" };
  const span = end - start;
  if (span % config.slotMinutes !== 0)
    return { ok: false, error: "La franja horaria debe ser múltiplo de la granularidad" };
  if (!isValidTimezone(config.timezone)) return { ok: false, error: "Zona horaria inválida" };
  return { ok: true };
}

// ─────────────────────────── zona horaria ───────────────────────────

/** Offset (ms) de la tz en un instante UTC dado, vía Intl (DST-safe). */
let lastZone: { timezone: string; fmt: Intl.DateTimeFormat } | undefined;
function tzOffsetMs(utcMs: number, timezone: string): number {
  const dtf = lastZone?.timezone === timezone ? lastZone.fmt : new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const map: Record<string, string> = {};
  lastZone = { timezone, fmt: dtf };
  for (const p of dtf.formatToParts(new Date(utcMs))) map[p.type] = p.value;
  const asUtc = Date.UTC(
    Number(map.year),
    Number(map.month) - 1,
    Number(map.day),
    Number(map.hour),
    Number(map.minute),
    Number(map.second),
  );
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}

/**
 * Convierte una hora de pared (fecha + HH:MM en la tz del evento) al instante UTC.
 * Dos pasadas de offset para cruzar boundaries de DST correctamente.
 */
export function zonedToUtc(dateStr: string, timeStr: string, timezone: string): Date {
  const [y, mo, d] = dateStr.split("-").map(Number);
  const [h, mi] = timeStr.split(":").map(Number);
  const naive = Date.UTC(y, mo - 1, d, h, mi);
  let ts = naive - tzOffsetMs(naive, timezone);
  ts = naive - tzOffsetMs(ts, timezone);
  return new Date(ts);
}

/** Partes locales (en la tz dada) de un instante UTC. */
export function utcToZonedParts(
  utcMs: number,
  timezone: string,
): { date: string; time: string; weekday: string } {
  const fmt = new Intl.DateTimeFormat("es-CL", {
    timeZone: timezone,
    hourCycle: "h23",
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
  const map: Record<string, string> = {};
  for (const p of fmt.formatToParts(new Date(utcMs))) map[p.type] = p.value;
  return {
    date: `${map.year}-${map.month}-${map.day}`,
    time: `${map.hour}:${map.minute}`,
    weekday: map.weekday ?? "",
  };
}

// ─────────────────────────── slots ───────────────────────────

/** Cantidad de slots por día. */
export function slotsPerDay(config: Pick<EventConfig, "timeStart" | "timeEnd" | "slotMinutes">): number {
  return (timeToMinutes(config.timeEnd) - timeToMinutes(config.timeStart)) / config.slotMinutes;
}

/** Horas de pared del eje Y: ["09:00","09:15",…]. */
export function timesOfDay(config: Pick<EventConfig, "timeStart" | "timeEnd" | "slotMinutes">): string[] {
  const out: string[] = [];
  for (let m = timeToMinutes(config.timeStart); m < timeToMinutes(config.timeEnd); m += config.slotMinutes) {
    out.push(minutesToTime(m));
  }
  return out;
}

/**
 * Todos los slots válidos del evento como ISO UTC, ascendentes y únicos.
 * Cada fecha × hora de pared se convierte por separado (DST-safe): si dos
 * horas de pared colapsan al mismo instante (retroceso de hora), se deduplica.
 */
export function generateSlots(config: EventConfig): string[] {
  const set = new Set<number>();
  for (const date of config.dates) {
    for (const t of timesOfDay(config)) {
      set.add(zonedToUtc(date, t, config.timezone).getTime());
    }
  }
  return [...set].sort((a, b) => a - b).map((ms) => new Date(ms).toISOString());
}

/** Conjunto de slots válidos (para validar escrituras server-side). */
export function slotSet(config: EventConfig): Set<string> {
  return new Set(generateSlots(config));
}

/** Etiqueta legible de un slot: "mié 3 sep, 12:15". */
export function formatSlotInTz(iso: string, timezone: string, locale = "es-CL"): string {
  if (locale.startsWith("en")) return new Intl.DateTimeFormat(locale, {
    weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: timezone,
  }).format(new Date(iso));
  const p = utcToZonedParts(new Date(iso).getTime(), timezone);
  return `${p.weekday} ${Number(p.date.slice(8, 10))} ${formatMonthShort(p.date)}, ${p.time}`;
}

function formatMonthShort(dateStr: string): string {
  const months = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  return months[Number(dateStr.slice(5, 7)) - 1];
}

/** Encabezado de columna: "lun 1 sep". */
export function formatDateHeader(dateStr: string, locale = "es-CL"): string {
  const d = new Date(`${dateStr}T12:00:00Z`);
  if (locale.startsWith("en")) return new Intl.DateTimeFormat(locale, {
    weekday: "short", month: "short", day: "numeric", timeZone: "UTC",
  }).format(d);
  const wd = new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" }).format(d);
  return `${wd} ${Number(dateStr.slice(8, 10))} ${formatMonthShort(dateStr)}`;
}
