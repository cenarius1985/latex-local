/** Un cambio se limita a la versión y al rango que el usuario vio al pedirlo. */
export function reemplazoRedaccion(original: string, vigente: string, desde: number, hasta: number, propuesta: string): string | null {
  if (original !== vigente || desde < 0 || hasta < desde || hasta > vigente.length) return null;
  return vigente.slice(0, desde) + propuesta + vigente.slice(hasta);
}

/** Los entornos y las llaves que quedan abiertos al final del fragmento
 * pertenecen al texto circundante, por lo que deben conservar su balance. */
export function cambioLimitesLatex(antes: string, despues: string): boolean {
  const balance = (texto: string) => {
    const entornos = new Map<string, number>();
    for (const coincidencia of texto.matchAll(/\\(begin|end)\{([^}]+)\}/g)) {
      const nombre = coincidencia[2];
      entornos.set(nombre, (entornos.get(nombre) ?? 0) + (coincidencia[1] === 'begin' ? 1 : -1));
    }
    const llaves = texto.replace(/\\[{}]/g, '').match(/[{}]/g) ?? [];
    return JSON.stringify([
      llaves.reduce((total, llave) => total + (llave === '{' ? 1 : -1), 0),
      [...entornos.entries()].filter(([, cantidad]) => cantidad !== 0).sort(([a], [b]) => a.localeCompare(b)),
    ]);
  };
  return balance(antes) !== balance(despues);
}

export const ACCIONES_REDACCION = [
  { id: 'mejorar', etiqueta: 'Mejorar', instruccion: 'Mejora la claridad, precisión académica y fluidez. Conserva el contenido y su idioma.' },
  { id: 'gramatica', etiqueta: 'Gramática', instruccion: 'Corrige la ortografía, gramática y puntuación, conservando el contenido y el estilo.' },
  { id: 'ampliar', etiqueta: 'Ampliar', instruccion: 'Desarrolla las ideas presentes con mayor detalle, sin inventar datos ni referencias.' },
  { id: 'resumir', etiqueta: 'Resumir', instruccion: 'Resume el fragmento conservando sus ideas principales y su idioma original.' },
  { id: 'ingles', etiqueta: 'Inglés', instruccion: 'Traduce al inglés académico formal.' },
  { id: 'personalizada', etiqueta: 'Pedir a IA', instruccion: '' },
] as const;
