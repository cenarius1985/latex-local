import { describe, expect, it } from 'vitest';
import { ALTO_MINIMO, altoDelTablero, ANCHO_ESCRITORIO, esEscritorio, HUECO_ABAJO } from '../src/layout';

describe('altoDelTablero — el tablero llena lo que queda de ventana', () => {
  it('resta del alto de la ventana lo que tiene arriba y el relleno de abajo', () => {
    // Medido por el diag en una ventana de 900: el tablero arrancaba en 321 y en 375 con descripción.
    expect(altoDelTablero(900, 321)).toBe(900 - 321 - HUECO_ABAJO);
    expect(altoDelTablero(900, 375)).toBe(476);
  });

  it('mientras alcance para trabajar va exacto: techo + alto + relleno no pasa del alto de la ventana', () => {
    // El 768/400 es el borde: quedaban 319 y el mínimo (320) hacía sobresalir la página UN pixel.
    for (const [ventana, techo] of [
      [900, 375],
      [1080, 321],
      [768, 400],
      [700, 700 - 200 - HUECO_ABAJO], // justo el mínimo para ir exacto
    ]) {
      expect(techo + altoDelTablero(ventana, techo) + HUECO_ABAJO).toBe(ventana);
    }
  });

  it('lo que queda es menos que usable: se queda en el mínimo (ahí la página se desplaza)', () => {
    expect(altoDelTablero(600, 375)).toBe(ALTO_MINIMO);
    expect(altoDelTablero(700, 700 - 199 - HUECO_ABAJO)).toBe(ALTO_MINIMO);
    expect(altoDelTablero(150, 0)).toBe(ALTO_MINIMO);
    // Bajo pero usable: igual va exacto, sin desplazar la página.
    expect(altoDelTablero(300, 0)).toBe(300 - HUECO_ABAJO);
  });

  it('redondea y no se deja engañar por medidas imposibles', () => {
    expect(altoDelTablero(800.4, 100.2)).toBe(651);
    expect(altoDelTablero(NaN, 300)).toBe(ALTO_MINIMO);
    expect(altoDelTablero(900, undefined as unknown as number)).toBe(ALTO_MINIMO);
    expect(altoDelTablero(Infinity, 0)).toBe(ALTO_MINIMO);
  });
});

describe('esEscritorio — dónde manda el alto medido', () => {
  it('corta en lg (1024)', () => {
    expect(esEscritorio(1023)).toBe(false);
    expect(esEscritorio(ANCHO_ESCRITORIO)).toBe(true);
  });
});
