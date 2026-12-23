import ingles from './en.json';

export type Idioma = 'es' | 'en';
export const preferencia = 'latex_local_idioma';
export const esIdioma = (valor: unknown): valor is Idioma => valor === 'es' || valor === 'en';
export function inicial(elegido?: string, instalacion?: string): Idioma {
  return esIdioma(elegido) ? elegido : esIdioma(instalacion) ? instalacion : 'es';
}

// Las claves son mensajes de la interfaz. Nunca pasar el contenido de un documento.
export function traducir(idioma: Idioma, mensaje: string, ...valores: unknown[]) {
  const texto = idioma === 'en' && Object.hasOwn(ingles, mensaje)
    ? ingles[mensaje as keyof typeof ingles] : mensaje;
  return valores.length ? texto.replace(/\{(\d+)\}/g, (marca, i) =>
    Number(i) < valores.length ? String(valores[Number(i)]) : marca) : texto;
}
