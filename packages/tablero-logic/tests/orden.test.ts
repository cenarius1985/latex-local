import { describe, expect, it } from 'vitest';
import {
  indiceReal,
  moverTarjeta,
  moverTarjetaALista,
  todasLasTarjetas,
  parchearTarjeta,
  payloadReorden,
  quitarTarjeta,
  reordenarListas,
} from '../src/orden';
import type { TableroTareas, TarjetaTablero } from '../src/tipos';

const tarjeta = (id: string, lista: string, orden: number, titulo = id): TarjetaTablero => ({
  id,
  lista_id: lista,
  titulo,
  descripcion: '',
  orden,
  vence_en: null,
  prioridad: 'normal',
  etiqueta_ids: [],
  asignados: [],
  completada_en: null,
  ultima_actividad_en: null,
  created_at: '2026-12-01T00:00:00Z',
  created_by: null,
  creador: null,
  checklist_total: 0,
  checklist_hechos: 0,
  comentarios: 0,
  adjuntos: 0,
});

function tablero(): TableroTareas {
  return {
    id: 't',
    proyecto_id: 'p',
    nombre: 'Operaciones',
    descripcion: '',
    etiquetas: [],
    archivado_en: null,
    listas: [
      { id: 'A', nombre: 'Por hacer', orden: 1, completa: false, tarjetas: [tarjeta('a', 'A', 1), tarjeta('b', 'A', 2), tarjeta('c', 'A', 3)] },
      { id: 'B', nombre: 'En curso', orden: 2, completa: false, tarjetas: [tarjeta('x', 'B', 1)] },
      { id: 'C', nombre: 'Hecho', orden: 3, completa: true, tarjetas: [] },
    ],
  };
}

const ids = (t: TableroTareas, lista: string) => t.listas.find((l) => l.id === lista)?.tarjetas.map((x) => x.id);
const ordenes = (t: TableroTareas, lista: string) => t.listas.find((l) => l.id === lista)?.tarjetas.map((x) => x.orden);

describe('moverTarjeta — el estado optimista del tablero', () => {
  it('a otra lista, al final y en medio, renumerando ambas', () => {
    const t = moverTarjeta(tablero(), { tarjetaId: 'a', origenId: 'A', destinoId: 'B', indice: 1 });
    expect(ids(t, 'A')).toEqual(['b', 'c']);
    expect(ordenes(t, 'A')).toEqual([1, 2]);
    expect(ids(t, 'B')).toEqual(['x', 'a']);
    expect(ordenes(t, 'B')).toEqual([1, 2]);
    expect(t.listas.find((l) => l.id === 'B')?.tarjetas[1].lista_id).toBe('B');
  });

  it('índice fuera de rango se acorta a los extremos', () => {
    expect(ids(moverTarjeta(tablero(), { tarjetaId: 'c', origenId: 'A', destinoId: 'B', indice: 99 }), 'B')).toEqual(['x', 'c']);
    expect(ids(moverTarjeta(tablero(), { tarjetaId: 'c', origenId: 'A', destinoId: 'B', indice: -4 }), 'B')).toEqual(['c', 'x']);
  });

  it('dentro de la misma lista (el índice es la posición final)', () => {
    // a b c → arrastrar c al inicio.
    expect(ids(moverTarjeta(tablero(), { tarjetaId: 'c', origenId: 'A', destinoId: 'A', indice: 0 }), 'A')).toEqual(['c', 'a', 'b']);
    // a b c → arrastrar a al lugar 1 (entre b y c).
    expect(ids(moverTarjeta(tablero(), { tarjetaId: 'a', origenId: 'A', destinoId: 'A', indice: 1 }), 'A')).toEqual(['b', 'a', 'c']);
    // a b c → arrastrar a al final.
    expect(ids(moverTarjeta(tablero(), { tarjetaId: 'a', origenId: 'A', destinoId: 'A', indice: 2 }), 'A')).toEqual(['b', 'c', 'a']);
    expect(ordenes(moverTarjeta(tablero(), { tarjetaId: 'c', origenId: 'A', destinoId: 'A', indice: 0 }), 'A')).toEqual([1, 2, 3]);
  });

  it('no muta el tablero original', () => {
    const original = tablero();
    moverTarjeta(original, { tarjetaId: 'a', origenId: 'A', destinoId: 'B', indice: 0 });
    expect(ids(original, 'A')).toEqual(['a', 'b', 'c']);
    expect(ids(original, 'B')).toEqual(['x']);
  });

  it('ids desconocidos o misma posición devuelven el mismo objeto', () => {
    const t = tablero();
    expect(moverTarjeta(t, { tarjetaId: 'zz', origenId: 'A', destinoId: 'B', indice: 0 })).toBe(t);
    expect(moverTarjeta(t, { tarjetaId: 'a', origenId: 'Z', destinoId: 'B', indice: 0 })).toBe(t);
    expect(moverTarjeta(t, { tarjetaId: 'a', origenId: 'A', destinoId: 'Z', indice: 0 })).toBe(t);
    expect(moverTarjeta(t, { tarjetaId: 'b', origenId: 'A', destinoId: 'A', indice: 1 })).toBe(t);
  });
});

describe('indiceReal — dónde cae lo que se suelta', () => {
  const lista = tablero().listas[0]; // a b c
  const visiblesDe = (l: typeof lista, excepto: string[]) => l.tarjetas.filter((x) => !excepto.includes(x.id));
  /** Lo mismo que hace el tablero al soltar: traducir el índice y mover. */
  const soltar = (t: TableroTareas, tarjetaId: string, visibles: TarjetaTablero[], indice: number) => {
    const l = t.listas[0];
    return moverTarjeta(t, { tarjetaId, origenId: 'A', destinoId: 'A', indice: indiceReal(l, visibles, indice, tarjetaId) });
  };

  it('sin filtros, hacia abajo cae donde se soltó (no una posición más abajo)', () => {
    // a b c → arrastrar a al hueco 1 (entre b y c).
    expect(indiceReal(lista, visiblesDe(lista, ['a']), 1, 'a')).toBe(1);
    expect(ids(soltar(tablero(), 'a', visiblesDe(lista, ['a']), 1), 'A')).toEqual(['b', 'a', 'c']);
    // a b c → arrastrar b al hueco 2 (el final).
    expect(ids(soltar(tablero(), 'b', visiblesDe(lista, ['b']), 2), 'A')).toEqual(['a', 'c', 'b']);
  });

  it('sin filtros, hacia arriba y al principio', () => {
    expect(ids(soltar(tablero(), 'c', visiblesDe(lista, ['c']), 1), 'A')).toEqual(['a', 'c', 'b']);
    expect(ids(soltar(tablero(), 'c', visiblesDe(lista, ['c']), 0), 'A')).toEqual(['c', 'a', 'b']);
  });

  it('hacia abajo varias posiciones, con cuatro tarjetas', () => {
    const cuatro: TableroTareas = { ...tablero(), listas: [{ ...lista, tarjetas: [...lista.tarjetas, tarjeta('d', 'A', 4)] }] };
    const l = cuatro.listas[0];
    const visibles = visiblesDe(l, ['a']);
    // a b c d → arrastrar a al hueco 2 (entre c y d).
    expect(indiceReal(l, visibles, 2, 'a')).toBe(2);
    expect(ids(soltar(cuatro, 'a', visibles, 2), 'A')).toEqual(['b', 'c', 'a', 'd']);
  });

  it('con filtros, la que está oculta no cambia de sitio ni se le pasa por encima de más', () => {
    // T4 T5 «Otra cosa»; con el filtro solo se ven T4 y T5. Se arrastra T4 por debajo de T5.
    const tres: TableroTareas = { ...tablero(), listas: [{ ...lista, tarjetas: [tarjeta('T4', 'A', 1), tarjeta('T5', 'A', 2), tarjeta('otra', 'A', 3)] }] };
    expect(indiceReal(tres.listas[0], [tarjeta('T5', 'A', 2)], 1, 'T4')).toBe(1);
    expect(ids(soltar(tres, 'T4', [tarjeta('T5', 'A', 2)], 1), 'A')).toEqual(['T5', 'T4', 'otra']);
    expect(ordenes(soltar(tres, 'T4', [tarjeta('T5', 'A', 2)], 1), 'A')).toEqual([1, 2, 3]);
  });

  it('con filtros, la oculta del comienzo sigue primera y la del medio no se adelanta', () => {
    const ocultaAlInicio: TableroTareas = { ...tablero(), listas: [{ ...lista, tarjetas: [tarjeta('x', 'A', 1), tarjeta('a', 'A', 2), tarjeta('c', 'A', 3)] }] };
    const visiblesAC = [tarjeta('a', 'A', 2), tarjeta('c', 'A', 3)];
    // x a c, se ve a y c; se arrastra c encima de a.
    expect(indiceReal(ocultaAlInicio.listas[0], visiblesAC, 0, 'c')).toBe(1);
    expect(ids(soltar(ocultaAlInicio, 'c', visiblesAC, 0), 'A')).toEqual(['x', 'c', 'a']);
    // a b c, b oculta; se arrastra a por debajo de c: cae después de c (b queda en medio, como estaba).
    expect(ids(soltar(tablero(), 'a', visiblesDe(lista, ['a', 'b']), 1), 'A')).toEqual(['b', 'c', 'a']);
  });

  it('si las visibles todavía traen la arrastrada, se ignora; y un índice imposible manda al final', () => {
    // El llamador filtra la arrastrada; si no lo hiciera, el resultado es el mismo.
    expect(indiceReal(lista, lista.tarjetas, 1, 'a')).toBe(1);
    expect(indiceReal(lista, visiblesDe(lista, ['c']), 9, 'c')).toBe(2);
    // De otra lista (ahí no está la arrastrada): al final de lo que hay.
    const b = tablero().listas[1];
    expect(indiceReal(b, b.tarjetas, 5, 'a')).toBe(1);
  });
});

describe('payloadReorden — el cuerpo de tareas_reordenar', () => {
  it('lista_id + tarjetas como objetos con id; sin repetir listas', () => {
    const t = moverTarjeta(tablero(), { tarjetaId: 'a', origenId: 'A', destinoId: 'B', indice: 0 });
    expect(payloadReorden(t, ['A', 'B', 'A'])).toEqual([
      { lista_id: 'A', tarjetas: [{ id: 'b' }, { id: 'c' }] },
      { lista_id: 'B', tarjetas: [{ id: 'a' }, { id: 'x' }] },
    ]);
  });
  it('ignora listas que no existen', () => {
    expect(payloadReorden(tablero(), ['Z'])).toEqual([]);
  });
});

describe('listas y parches', () => {
  it('reordenarListas ordena por los ids dados y renumera', () => {
    const r = reordenarListas(tablero().listas, ['C', 'A']);
    expect(r.map((l) => [l.id, l.orden])).toEqual([
      ['C', 1],
      ['A', 2],
      ['B', 3],
    ]);
  });
  it('quitarTarjeta saca la tarjeta y renumera', () => {
    const t = quitarTarjeta(tablero(), 'a');
    expect(ids(t, 'A')).toEqual(['b', 'c']);
    expect(ordenes(t, 'A')).toEqual([1, 2]);
    expect(ids(quitarTarjeta(tablero(), 'zz'), 'A')).toEqual(['a', 'b', 'c']);
  });
  it('moverTarjetaALista la deja al final de la destino', () => {
    const t = moverTarjetaALista(tablero(), 'a', 'B');
    expect(ids(t, 'A')).toEqual(['b', 'c']);
    expect(ids(t, 'B')).toEqual(['x', 'a']);
    const misma = tablero();
    expect(moverTarjetaALista(misma, 'a', 'A')).toBe(misma);
  });
  it('parchearTarjeta cambia solo el resumen de esa tarjeta', () => {
    const t = parchearTarjeta(tablero(), 'b', { titulo: 'Nuevo', comentarios: 2 });
    expect(t.listas[0].tarjetas[1]).toMatchObject({ id: 'b', titulo: 'Nuevo', comentarios: 2, orden: 2 });
    expect(t.listas[0].tarjetas[0].titulo).toBe('a');
  });
  it('todasLasTarjetas aplana', () => {
    expect(todasLasTarjetas(tablero()).map((t) => t.id)).toEqual(['a', 'b', 'c', 'x']);
    expect(todasLasTarjetas(null)).toEqual([]);
  });
});
