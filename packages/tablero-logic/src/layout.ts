/**
 * El alto del tablero en escritorio (módulo 36): lo que le queda de ventana
 * hacia abajo, para que la página no se desplace nunca. Si sobresale un solo
 * pixel, la librería de arrastre la mueve sola al acercar una tarjeta al borde
 * de una lista, y el soltado cae fuera de la zona.
 */

/** Lo que queda debajo del tablero: el relleno de la página y el del área de empresa (más un pixel de sobra). */
export const HUECO_ABAJO = 49;
/** Con esto ya se trabaja sin que la página se desplace; con menos, manda el mínimo. */
export const ALTO_JUSTO = 200;
/** Más bajo que esto el tablero no baja: en una ventana muy chata la página se desplaza. */
export const ALTO_MINIMO = 320;
/** Desde este ancho el tablero llena la ventana (el mismo corte `lg` de Tailwind). */
export const ANCHO_ESCRITORIO = 1024;

/**
 * El alto del tablero: lo que queda de la ventana debajo de `techo` (la
 * posición del tablero en el documento, no en la pantalla), redondeado.
 * Mientras eso alcance para trabajar va EXACTO — la página no sobresale ni un
 * pixel; si queda menos, el tablero se queda en el mínimo y la página se
 * desplaza (ventana muy chata).
 */
export function altoDelTablero(altoVentana: number, techo: number): number {
  const resto = Math.round(altoVentana - techo - HUECO_ABAJO);
  return Number.isFinite(resto) && resto >= ALTO_JUSTO ? resto : ALTO_MINIMO;
}

/** En este ancho el tablero llena la ventana; más angosto, la página se desplaza y manda el alto fijo de las clases. */
export const esEscritorio = (anchoVentana: number) => anchoVentana >= ANCHO_ESCRITORIO;
