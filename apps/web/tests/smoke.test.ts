import { describe, expect, it } from 'vitest';
import { plan, compare, coordinates } from '@latex-local/latex-logic';
import { esquemaConfigProyecto } from '@latex-local/contracts';

/* Prueba de humo: la web consume latex-logic y contracts y funcionan juntas. */
describe('integración de paquetes', () => {
  it('latex-logic convierte acentos desde la web', () => {
    expect(plan('árbol').after).toBe("\\'arbol");
  });

  it('latex-logic compara versiones', () => {
    expect(compare('a\n', 'b\n').added).toBe(1);
  });

  it('contracts valida la configuración del proyecto', () => {
    expect(
      esquemaConfigProyecto.safeParse({ engine: 'xelatex', mode: 'final', passes: 1, main_file: 'main.tex', linked_path: '' }).success
    ).toBe(true);
  });

  it('coordinates resuelve el punto con zoom', () => {
    const punto = coordinates(
      { width: 600, height: 800, convertToPdfPoint: (x, y) => [x, 800 - y] },
      [0, 0, 600, 800],
      { left: 0, top: 0, width: 600, height: 800 },
      10,
      300
    );
    // clic en y=300 del navegador → punto PDF y=500 → coordenada de fuente 800-500.
    expect(punto).toEqual({ x: 10, y: 300 });
  });
});
