import { describe, expect, it } from 'vitest';
import { descartado, rutaDentroDeCarpeta } from '../src/lib/client/cargar';

/* Filtro del navegador para la subida de una carpeta del equipo (PRD 00-24,
   RF-E8-05): lo mismo que deja fuera el motor, evitado antes de subir. */
describe('descartado (carga de una carpeta)', () => {
  it('CP-E8-05 deja fuera generados, respaldos, ocultos y carpetas de control', () => {
    expect(descartado('articulo/main.aux')).toBe(true);
    expect(descartado('articulo/main.bbl')).toBe(true);
    expect(descartado('articulo/main.fdb_latexmk')).toBe(true);
    expect(descartado('articulo/main.synctex.gz')).toBe(true);
    expect(descartado('articulo/viejo.bak')).toBe(true);
    expect(descartado('articulo/viejo.tex~')).toBe(true);
    expect(descartado('articulo/.git/HEAD')).toBe(true);
    expect(descartado('articulo/.gitignore')).toBe(true);
    expect(descartado('articulo/.DS_Store')).toBe(true);
    expect(descartado('articulo/config.json')).toBe(true);
    expect(descartado('__MACOSX/._main.tex')).toBe(true);
  });

  it('CP-E8-05 conserva el contenido y la pista .latexmkrc', () => {
    expect(descartado('articulo/main.tex')).toBe(false);
    expect(descartado('articulo/capitulos/intro.tex')).toBe(false);
    expect(descartado('articulo/figuras/esquema.pdf')).toBe(false);
    expect(descartado('articulo/.latexmkrc')).toBe(false);
  });
});

describe('rutaDentroDeCarpeta', () => {
  it('sube el contenido de la carpeta elegida a la raíz del proyecto', () => {
    expect(rutaDentroDeCarpeta('proyecto-ejemplo/main.tex')).toBe('main.tex');
    expect(rutaDentroDeCarpeta('proyecto-ejemplo/capitulos/Content/3_Methods.tex')).toBe('capitulos/Content/3_Methods.tex');
    expect(rutaDentroDeCarpeta('main.tex')).toBe('');
  });
});
