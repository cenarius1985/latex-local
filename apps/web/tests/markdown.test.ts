import { expect, test } from 'vitest';
import { listarMd, rutaMd, validarMd } from '../src/features/markdown/rutas';

test('la sección Markdown muestra solo archivos md, incluidas subcarpetas', () => {
  expect(listarMd([{path:'main.tex'}, {path:'doc/04.MD'}, {path:'doc/2.md'},
    {path:'fotos.md',type:'dir'}, {path:'borrador.md.bak'}])).toEqual(['doc/2.md','doc/04.MD']);
});

test('conserva la extensión y normaliza la ruta antes de crear', () => {
  expect(rutaMd(' actas\\marzo ')).toBe('actas/marzo.md');
  expect(rutaMd('LEEME.MD')).toBe('LEEME.MD');
  expect(validarMd('actas/nota 1',[])).toBe('');
  expect(validarMd('actas/nota 1',['actas/nota 1.md'])).not.toBe('');
});

test('rechaza nombres vacíos, rutas absolutas y carpetas internas', () => {
  for (const ruta of ['', '/', '../nota','a/../b','.latex-local/nota','c:\\archivo','/nota', 'a//b','a/'])
    expect(validarMd(ruta,[])).not.toBe('');
});
