import { describe, expect, it } from 'vitest';
import {
  CONFIG_TAREAS_DEFAULT,
  claveDeVencimiento,
  claveDiaValida,
  configTareasDe,
  estadoVencimiento,
  filtrarTarjetas,
  FILTROS_VACIOS,
  finDelDiaEnZona,
  iniciales,
  normalizar,
  sinMovimiento,
  textoActividad,
  textoFecha,
  textoPolitica,
  textoRelativo,
} from '../src/reglas';

type Mini = { titulo: string; descripcion: string; asignados: string[]; etiqueta_ids: string[]; vence_en: string | null };

const T = (titulo: string, extra: Partial<Mini> = {}): Mini => ({
  titulo,
  descripcion: '',
  asignados: [],
  etiqueta_ids: [],
  vence_en: null,
  ...extra,
});

describe('configTareasDe — espejo de la política que ejecuta la base', () => {
  it('sin configuración usa 7 y 365', () => {
    expect(configTareasDe(null)).toEqual(CONFIG_TAREAS_DEFAULT);
    expect(configTareasDe({})).toEqual(CONFIG_TAREAS_DEFAULT);
    expect(configTareasDe({ turnos: { x: 1 } })).toEqual(CONFIG_TAREAS_DEFAULT);
    expect(configTareasDe({ tareas: 'roto' })).toEqual(CONFIG_TAREAS_DEFAULT);
  });

  it('lee números y también dígitos en texto (el regex de la base los acepta)', () => {
    expect(configTareasDe({ tareas: { dias_archivar: 0, dias_purgar: 30 } })).toEqual({ diasArchivar: 0, diasPurgar: 30 });
    expect(configTareasDe({ tareas: { dias_archivar: '14', dias_purgar: '120' } })).toEqual({ diasArchivar: 14, diasPurgar: 120 });
  });

  it('JSON null = nunca; lo inválido cae al defecto', () => {
    expect(configTareasDe({ tareas: { dias_archivar: null, dias_purgar: null } })).toEqual({ diasArchivar: null, diasPurgar: null });
    expect(configTareasDe({ tareas: { dias_archivar: -1, dias_purgar: 'abc' } })).toEqual(CONFIG_TAREAS_DEFAULT);
    expect(configTareasDe({ tareas: { dias_archivar: 2.5, dias_purgar: 123456 } })).toEqual(CONFIG_TAREAS_DEFAULT);
  });

  it('texto de la política', () => {
    expect(textoPolitica(7, 'archivar')).toBe('7 días después de completarse');
    expect(textoPolitica(1, 'archivar')).toBe('1 día después de completarse');
    expect(textoPolitica(0, 'archivar')).toBe('Al completarse la tarea');
    expect(textoPolitica(30, 'purgar')).toBe('30 días después de archivarse');
    expect(textoPolitica(null, 'purgar')).toBe('Nunca');
  });
});

describe('finDelDiaEnZona — lo que se guarda en vence_en', () => {
  it('es las 23:59:59 de la pared local', () => {
    expect(finDelDiaEnZona('2026-12-10', 'UTC').toISOString()).toBe('2026-12-10T23:59:59.000Z');
  });

  it('en la zona de la empresa el día sigue siendo el elegido', () => {
    const fin = finDelDiaEnZona('2026-12-10', 'America/Santiago');
    expect(claveDeVencimiento(fin.toISOString(), 'America/Santiago')).toBe('2026-12-10');
    // Un segundo después ya es mañana en Santiago.
    expect(claveDeVencimiento(new Date(fin.getTime() + 1000).toISOString(), 'America/Santiago')).toBe('2026-12-11');
  });

  it('valida la clave antes de convertir', () => {
    expect(claveDiaValida('2026-12-10')).toBe(true);
    expect(claveDiaValida('2026-02-30')).toBe(false);
    expect(claveDiaValida('2026-13-01')).toBe(false);
    expect(claveDiaValida('10-12-2026')).toBe(false);
    expect(claveDiaValida('')).toBe(false);
  });
});

describe('estadoVencimiento — vencida ⇔ ya pasó su día', () => {
  const ahora = new Date('2026-12-10T10:00:00Z');

  it('sin fecha o fecha rota', () => {
    expect(estadoVencimiento(null, ahora, 'UTC')).toBe('sin_fecha');
    expect(estadoVencimiento('no es fecha', ahora, 'UTC')).toBe('sin_fecha');
  });

  it('ayer venció, hoy aún no, mañana y pasado mañana son próximas', () => {
    expect(estadoVencimiento('2026-12-09T23:59:59Z', ahora, 'UTC')).toBe('vencida');
    expect(estadoVencimiento('2026-12-10T23:59:59Z', ahora, 'UTC')).toBe('hoy');
    expect(estadoVencimiento('2026-12-11T23:59:59Z', ahora, 'UTC')).toBe('proxima');
    expect(estadoVencimiento('2026-12-12T23:59:59Z', ahora, 'UTC')).toBe('proxima');
    expect(estadoVencimiento('2026-12-13T23:59:59Z', ahora, 'UTC')).toBe('normal');
  });

  it('no depende del reloj del servidor sino del día de la empresa', () => {
    const fin = finDelDiaEnZona('2026-12-10', 'America/Santiago');
    // En UTC ya es 11, en Santiago todavía es 10: la tarjeta vence HOY.
    expect(estadoVencimiento(fin.toISOString(), new Date('2026-12-11T02:00:00Z'), 'America/Santiago')).toBe('hoy');
    // Terminado el día de Santiago, vencida.
    expect(estadoVencimiento(fin.toISOString(), new Date(fin.getTime() + 1000), 'America/Santiago')).toBe('vencida');
  });
});

describe('sinMovimiento — el aviso ámbar', () => {
  const ahora = new Date('2026-12-10T12:00:00Z');
  const hace = (dias: number) => new Date(ahora.getTime() - dias * 86_400_000).toISOString();

  it('activa y 30 días o más sin actividad', () => {
    expect(sinMovimiento({ completada_en: null, ultima_actividad_en: hace(30) }, ahora)).toBe(true);
    expect(sinMovimiento({ completada_en: null, ultima_actividad_en: hace(90) }, ahora)).toBe(true);
  });
  it('con actividad reciente, completada o sin fecha, no', () => {
    expect(sinMovimiento({ completada_en: null, ultima_actividad_en: hace(29) }, ahora)).toBe(false);
    expect(sinMovimiento({ completada_en: hace(60), ultima_actividad_en: hace(60) }, ahora)).toBe(false);
    expect(sinMovimiento({ completada_en: null, ultima_actividad_en: null }, ahora)).toBe(false);
  });
});

describe('filtros del tablero', () => {
  const ahora = new Date('2026-12-10T10:00:00Z');
  const vencida = '2026-12-09T23:59:59Z';
  const tarjetas: Mini[] = [
    T('Revisar camión', { asignados: ['u1'], etiqueta_ids: ['e1'], vence_en: vencida }),
    T('Enviar factura', { descripcion: 'Al cliente ACME', asignados: ['u2'] }),
    T('LLAMAR AL CLIENTE', { asignados: ['u1', 'u2'], etiqueta_ids: ['e2'], vence_en: '2026-12-20T23:59:59Z' }),
  ];

  it('sin filtros devuelve todo', () => {
    expect(filtrarTarjetas(tarjetas, 'u1', FILTROS_VACIOS, ahora)).toHaveLength(3);
  });

  it('búsqueda sin acentos, mayúsculas ni importar el orden parcial: todas las palabras', () => {
    expect(filtrarTarjetas(tarjetas, 'u1', { ...FILTROS_VACIOS, busqueda: '  camion  ' }, ahora)).toEqual([tarjetas[0]]);
    expect(filtrarTarjetas(tarjetas, 'u1', { ...FILTROS_VACIOS, busqueda: 'cliente acme' }, ahora)).toEqual([tarjetas[1]]);
    expect(filtrarTarjetas(tarjetas, 'u1', { ...FILTROS_VACIOS, busqueda: 'cliente  acme  ya' }, ahora)).toEqual([]);
  });

  it('mis tareas, responsable, etiqueta y vencidas; y se combinan', () => {
    expect(filtrarTarjetas(tarjetas, 'u1', { ...FILTROS_VACIOS, misTareas: true }, ahora)).toEqual([tarjetas[0], tarjetas[2]]);
    expect(filtrarTarjetas(tarjetas, 'u9', { ...FILTROS_VACIOS, responsable: 'u2' }, ahora)).toEqual([tarjetas[1], tarjetas[2]]);
    expect(filtrarTarjetas(tarjetas, 'u9', { ...FILTROS_VACIOS, etiqueta: 'e2' }, ahora)).toEqual([tarjetas[2]]);
    expect(filtrarTarjetas(tarjetas, 'u9', { ...FILTROS_VACIOS, vencidas: true }, ahora)).toEqual([tarjetas[0]]);
    expect(filtrarTarjetas(tarjetas, 'u9', { ...FILTROS_VACIOS, misTareas: true, vencidas: true }, ahora)).toEqual([]);
    expect(filtrarTarjetas(tarjetas, 'u1', { ...FILTROS_VACIOS, misTareas: true, vencidas: true }, ahora)).toEqual([tarjetas[0]]);
  });

  it('normalizar quita acentos y colapsa espacios', () => {
    expect(normalizar('  Camión   Rojo ')).toBe('camion rojo');
  });
});

describe('textos legibles', () => {
  const ctx = { nombresLista: new Map([['l1', 'Por hacer'], ['l2', 'Hecho']]) };

  it('frases del historial', () => {
    expect(textoActividad({ tipo: 'creada', detalle: { lista_id: 'l1' } }, ctx)).toBe('Creada en «Por hacer»');
    expect(textoActividad({ tipo: 'movida', detalle: { origen: 'l1', destino: 'l2' } }, ctx)).toBe('Movida de «Por hacer» a «Hecho»');
    expect(textoActividad({ tipo: 'completada', detalle: { origen: 'l1', destino: 'l2' } }, ctx)).toBe('Completada: de «Por hacer» a «Hecho»');
    expect(textoActividad({ tipo: 'completada', detalle: { lista_id: 'l2', por_lista: true } }, ctx)).toBe(
      'Marcada como completada («Hecho» pasó a ser lista de fin)',
    );
    expect(textoActividad({ tipo: 'reabierta', detalle: { origen: 'l2', destino: 'l1' } }, ctx)).toBe('Reabierta: de «Hecho» a «Por hacer»');
    expect(textoActividad({ tipo: 'archivada', detalle: { motivo: 'auto' } }, ctx)).toBe('Archivada (por la política de archivo)');
    expect(textoActividad({ tipo: 'archivada', detalle: { motivo: 'lista' } }, ctx)).toBe('Archivada (al eliminar su lista)');
    expect(textoActividad({ tipo: 'archivada', detalle: {} }, ctx)).toBe('Archivada (a mano)');
    expect(textoActividad({ tipo: 'restaurada', detalle: { lista_id: 'l1' } }, ctx)).toBe('Restaurada en «Por hacer»');
    expect(textoActividad({ tipo: 'actualizada', detalle: { campos: ['titulo'] } }, ctx)).toBe('Cambió el título');
    expect(textoActividad({ tipo: 'actualizada', detalle: { campos: ['titulo', 'vence_en', 'etiquetas'] } }, ctx)).toBe(
      'Cambió el título, el vencimiento y las etiquetas',
    );
    expect(textoActividad({ tipo: 'checklist_hecha', detalle: {} }, ctx)).toBe('Marcó un ítem del checklist');
    expect(textoActividad({ tipo: 'comentario', detalle: {} }, ctx)).toBe('Comentó');
    expect(textoActividad({ tipo: 'desconocido', detalle: {} }, ctx)).toBe('Actualizó la tarjeta');
  });

  it('una lista que ya no existe no rompe la frase', () => {
    expect(textoActividad({ tipo: 'movida', detalle: { origen: null, destino: 'l2' } }, ctx)).toBe(
      'Movida de «una lista que ya no existe» a «Hecho»',
    );
  });

  it('fecha corta en la zona, con año solo si cambia', () => {
    const ahora = new Date('2026-12-09T12:00:00Z');
    expect(textoFecha('2026-12-12T15:00:00Z', 'UTC', ahora)).toBe('sáb 12 dic');
    expect(textoFecha('2027-01-05T15:00:00Z', 'UTC', ahora)).toBe('mar 5 ene 2027');
    expect(textoFecha(null, 'UTC', ahora)).toBe('');
  });

  it('relativo', () => {
    const ahora = new Date('2026-12-10T12:00:00Z');
    expect(textoRelativo(new Date(ahora.getTime() - 5 * 60_000).toISOString(), 'UTC', ahora)).toBe('hace 5 min');
    expect(textoRelativo(new Date(ahora.getTime() - 3 * 3_600_000).toISOString(), 'UTC', ahora)).toBe('hace 3 h');
    expect(textoRelativo(new Date(ahora.getTime() - 26 * 3_600_000).toISOString(), 'UTC', ahora)).toBe('ayer');
    expect(textoRelativo(new Date(ahora.getTime() - 4 * 86_400_000).toISOString(), 'UTC', ahora)).toBe('hace 4 días');
    expect(textoRelativo(new Date(ahora.getTime() - 30 * 86_400_000).toISOString(), 'UTC', ahora)).toBe('mar 10 nov');
  });

  it('iniciales', () => {
    expect(iniciales('Ana María Soto')).toBe('AS');
    expect(iniciales('Cristian')).toBe('CR');
    expect(iniciales('  ')).toBe('?');
    expect(iniciales(null)).toBe('?');
  });
});
