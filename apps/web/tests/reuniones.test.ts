import { expect, test } from 'vitest';
import { coincidencias } from '../src/features/reuniones/modelo';

test('cada integrante aporta un voto por bloque y se conservan los empates', () => {
  const { best, counts, max } = coincidencias([
    { nombre:'A', mia:true, bloques:['c','c','a','b'] },
    { nombre:'B', mia:false, bloques:['b','a'] },
    { nombre:'C', mia:false, bloques:[] },
  ]);
  expect(max).toBe(2);
  expect(counts.get('c')).toBe(1);
  expect([...best]).toEqual(['a','b']);
});

test('sin disponibilidad no se sugiere un horario', () => {
  expect(coincidencias([]).best.size).toBe(0);
});
