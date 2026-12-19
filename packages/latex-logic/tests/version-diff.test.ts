import { describe, expect, it } from 'vitest';
import { compare } from '../src/version-diff';

const types = (result: { rows: Array<{ type: string }> }) => result.rows.map((r) => r.type).join(',');

describe('version-diff', () => {
  it('sin cambios devuelve todo igual', () => {
    const result = compare('a\nb\n', 'a\nb\n');
    expect(types(result)).toBe('same,same');
    expect(result.added).toBe(0);
    expect(result.removed).toBe(0);
  });

  it('marca agregados y eliminados en orden', () => {
    const result = compare('uno\ndos\ntres\n', 'uno\ndos y medio\ntres\ncuatro\n');
    expect(types(result)).toBe('same,remove,add,same,add');
    expect(result.added).toBe(2);
    expect(result.removed).toBe(1);
  });

  it('texto vacío frente a contenido', () => {
    const result = compare('', 'hola\n');
    expect(types(result)).toBe('add');
  });

  it('cambia al modo grueso cuando el trabajo sería enorme', () => {
    const a = Array.from({ length: 3000 }, (_, i) => 'línea ' + i).join('\n');
    const b = Array.from({ length: 3000 }, (_, i) => 'otra ' + i).join('\n');
    const result = compare(a, b);
    expect(result.coarse).toBe(true);
    expect(result.removed).toBe(3000);
    expect(result.added).toBe(3000);
  });

  it('conserva el prefijo y sufijo comunes aunque el centro cambie', () => {
    const result = compare('inicio\nA\nfin\n', 'inicio\nB\nfin\n');
    expect(result.rows[0]).toEqual({ type: 'same', text: 'inicio\n', old: 1, now: 1 });
    expect(result.rows[result.rows.length - 1]).toEqual({ type: 'same', text: 'fin\n', old: 3, now: 3 });
  });
});
