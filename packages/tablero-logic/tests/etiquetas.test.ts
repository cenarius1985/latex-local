import { beforeEach, describe, expect, it } from 'vitest';
import { ETIQUETAS_MAX, contrasteTexto, normalizarEtiquetas, type ResultadoEtiquetas } from '../src/etiquetas';

const UUIDS = [
  '11111111-1111-4111-8111-111111111111',
  '22222222-2222-4222-8222-222222222222',
  '33333333-3333-4333-8333-333333333333',
];
let n = 0;
const nuevoId = () => UUIDS[n++ % UUIDS.length] ?? UUIDS[0];

/**
 * El mensaje de un rechazo; falla la prueba si la entrada se aceptó. Se
 * compara con «=== false» y no por truthiness: el proyecto compila sin
 * strictNullChecks y «if (r.ok)» no estrecha una unión discriminada.
 */
function rechazo(r: ResultadoEtiquetas): string {
  if (r.ok !== false) throw new Error('Se esperaba un rechazo.');
  return r.error;
}

describe('normalizarEtiquetas — el catálogo del tablero', () => {
  beforeEach(() => {
    n = 0;
  });

  it('acepta etiquetas válidas, recorta el nombre y numera las nuevas', () => {
    const r = normalizarEtiquetas([{ nombre: '  Urgente ', color: '#DC2626' }, { id: UUIDS[2], nombre: 'Cliente', color: '#0ea5e9' }], nuevoId);
    expect(r).toEqual({
      ok: true,
      etiquetas: [
        { id: UUIDS[0], nombre: 'Urgente', color: '#dc2626' },
        { id: UUIDS[2], nombre: 'Cliente', color: '#0ea5e9' },
      ],
    });
  });

  it('rechaza lo que la base no aceptaría después', () => {
    expect(rechazo(normalizarEtiquetas('no soy lista', nuevoId))).toBe('Las etiquetas llegaron en un formato que no se entiende.');
    expect(rechazo(normalizarEtiquetas([null], nuevoId))).toBe('Etiqueta 1: formato inválido.');
    expect(rechazo(normalizarEtiquetas([{ nombre: '  ', color: '#000000' }], nuevoId))).toBe('Etiqueta 1: escribe un nombre.');
    expect(rechazo(normalizarEtiquetas([{ nombre: 'x'.repeat(31), color: '#000000' }], nuevoId))).toBe('Etiqueta 1: máximo 30 caracteres.');
    expect(rechazo(normalizarEtiquetas([{ nombre: 'A', color: 'rojo' }], nuevoId))).toBe('Etiqueta «A»: el color va en hexadecimal (#rrggbb).');
    expect(rechazo(normalizarEtiquetas([{ nombre: 'A', color: '#000000' }, { nombre: ' a ', color: '#000000' }], nuevoId))).toBe(
      'La etiqueta «a» está repetida.',
    );
    // Sin acentos ni mayúsculas: «á» y «A» son la misma etiqueta.
    expect(rechazo(normalizarEtiquetas([{ nombre: 'á', color: '#000000' }, { nombre: 'A', color: '#000000' }], nuevoId))).toBe(
      'La etiqueta «A» está repetida.',
    );
    expect(rechazo(normalizarEtiquetas([{ id: 'no-uuid', nombre: 'A', color: '#000000' }], nuevoId))).toBe('Etiqueta «A»: identificador inválido.');
    expect(
      rechazo(normalizarEtiquetas([{ id: UUIDS[0], nombre: 'A', color: '#000000' }, { id: UUIDS[0], nombre: 'B', color: '#000000' }], nuevoId)),
    ).toBe('La etiqueta «B» duplica su identificador.');
  });

  it('tope de etiquetas y lista vacía', () => {
    const muchas = Array.from({ length: ETIQUETAS_MAX + 1 }, (_, i) => ({ nombre: `e${i}`, color: '#000000' }));
    expect(rechazo(normalizarEtiquetas(muchas, nuevoId))).toBe('Un tablero admite hasta 30 etiquetas.');
    expect(normalizarEtiquetas([], nuevoId)).toEqual({ ok: true, etiquetas: [] });
    // «rechazo» no deja pasar un «ok» disfrazado de rechazo.
    expect(() => rechazo(normalizarEtiquetas([], nuevoId))).toThrow('Se esperaba un rechazo.');
  });
});

describe('contrasteTexto', () => {
  it('fondo oscuro → blanco; claro → oscuro; inválido → oscuro', () => {
    expect(contrasteTexto('#000000')).toBe('#ffffff');
    expect(contrasteTexto('#1d4ed8')).toBe('#ffffff');
    expect(contrasteTexto('#facc15')).toBe('#0f172a');
    expect(contrasteTexto('#ffffff')).toBe('#0f172a');
    expect(contrasteTexto('malo')).toBe('#0f172a');
  });
});
