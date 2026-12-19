/* Ayudas de fecha y zona para el tablero (port de las utilidades de
   DATA-TRACK que la lógica pura necesita: solo claveDia, sumarDias e
   instanteEnZona, con Intl y sin depender del reloj UTC del servidor). */

const FORMATO = /^(\d{4})-(\d{2})-(\d{2})$/;

type Partes = { anio: number; mes1: number; diaMes: number };

function partesDe(clave: string): Partes {
  const m = FORMATO.exec(clave);
  if (!m) throw new Error(`Clave de día inválida: ${clave}`);
  return { anio: Number(m[1]), mes1: Number(m[2]), diaMes: Number(m[3]) };
}

function claveDe(anio: number, mes0: number, diaMes: number): string {
  return (
    `${String(anio).padStart(4, '0')}-` +
    `${String(mes0 + 1).padStart(2, '0')}-` +
    `${String(diaMes).padStart(2, '0')}`
  );
}

/** La clave AAAA-MM-DD de un instante EN la zona (Intl, nunca UTC). */
export function claveDia(momento: Date, zona: string): string {
  return momento.toLocaleDateString('en-CA', { timeZone: zona });
}

/** Suma (o resta) n días a una clave AAAA-MM-DD, sin pasar por UTC local. */
export function sumarDias(clave: string, n: number): string {
  const { anio, mes1, diaMes } = partesDe(clave);
  const t = new Date(Date.UTC(anio, mes1 - 1, diaMes + n));
  return claveDe(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate());
}

function zonaValida(zona: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zona });
    return true;
  } catch {
    return false;
  }
}

/** Un Date para año, mes (1..12), día, horas y minutos EN la zona. */
export function instanteEnZona(
  zona: string,
  anio: number,
  mes: number,
  diaMes: number,
  horas: number,
  minutos: number
): Date {
  if (!zonaValida(zona)) throw new Error(`Zona horaria inválida: ${zona}`);
  // Con Intl se prueba hacia atrás: se busca el instante UTC cuya hora en la
  // zona sea la pedida (maneja DST sin tablas).
  const objetivo = Date.UTC(anio, mes - 1, diaMes, horas, minutos);
  let estimado = new Date(objetivo);
  for (let i = 0; i < 3; i++) {
    const formato = new Intl.DateTimeFormat('en-US', {
      timeZone: zona,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(estimado);
    const partes = new Map(formato.map((p) => [p.type, p.value]));
    const comoUtc = Date.UTC(
      Number(partes.get('year')),
      Number(partes.get('month')) - 1,
      Number(partes.get('day')),
      Number(partes.get('hour')),
      Number(partes.get('minute'))
    );
    if (comoUtc === objetivo) break;
    estimado = new Date(objetivo + (objetivo - comoUtc));
  }
  return estimado;
}

export const ZONA_DEFAULT = 'America/Santiago';
