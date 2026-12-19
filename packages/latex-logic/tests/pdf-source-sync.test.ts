import { describe, expect, it } from 'vitest';
import { coordinates } from '../src/pdf-source-sync';

describe('pdf-source-sync', () => {
  it('resuelve coordenadas con zoom, escala CSS y origen superior izquierdo', () => {
    for (const scale of [0.3, 0.8, 1, 1.5, 2.5]) {
      const viewport = {
        width: 600 * scale,
        height: 800 * scale,
        convertToPdfPoint: (x: number, y: number): [number, number] => [x / scale, 800 - y / scale],
      };
      for (const cssScale of [0.75, 1, 1.25]) {
        const rect = { left: 30, top: 50, width: viewport.width * cssScale, height: viewport.height * cssScale };
        const result = coordinates(viewport, [0, 0, 600, 800], rect, 30 + 123 * scale * cssScale, 50 + 456 * scale * cssScale);
        expect(Math.abs(result.x - 123)).toBeLessThan(1e-8);
        expect(Math.abs(result.y - 456)).toBeLessThan(1e-8);
      }
    }
  });

  it('resuelve con rotación', () => {
    const rotated = { width: 800, height: 600, convertToPdfPoint: (x: number, y: number): [number, number] => [y, x] };
    expect(coordinates(rotated, [0, 0, 600, 800], { left: 0, top: 0, width: 800, height: 600 }, 344, 123)).toEqual({
      x: 123,
      y: 456,
    });
  });
});
