import { expect, it } from 'vitest';
import { catalogo, type Filtros } from '../src/features/projects/catalogo';

const proyectos = ['T10', 'T2', 'Árbol'].map((nombre, i) => ({
  nombre,
  archivo_principal: 'main.tex',
  motor: 'pdflatex',
  carpeta: nombre,
  disponible: true,
  enlazada: false,
  pdf: i || null,
}));
const categorias = [
  { id: 'a', nombre: 'Física', proyectos: ['T2', 'Árbol'] },
  { id: 'b', nombre: 'Tesis', proyectos: ['T2'] },
];
function ver(f: Partial<Filtros>) {
  return catalogo(proyectos, categorias, {
    texto: '',
    categoria: '',
    orden: 'nombre',
    descendente: false,
    agrupar: false,
    pagina: 1,
    cantidad: 12,
    ...f,
  });
}
it('combina categorías y búsqueda sin acentos', () => {
  expect(ver({ texto: 'fisica ARBOL main pdf', categoria: 'a' }).visibles.map((p) => p.nombre)).toEqual([
    'Árbol',
  ]);
  expect(ver({ categoria: 'sin' }).visibles.map((p) => p.nombre)).toEqual(['T10']);
  expect(ver({ texto: 'zzz', pagina: 7 }).pagina).toBe(1);
});
it('pagina proyectos únicos antes de agrupar', () => {
  const d = ver({ agrupar: true, cantidad: 2 });
  expect(d.visibles.map((p) => p.nombre)).toEqual(['Árbol', 'T2']);
  expect(d.grupos.map((g) => g.filas.length)).toEqual([2, 1]);
  expect(d.paginas).toBe(2);
  expect(ver({ agrupar: true, cantidad: 2, pagina: 8 }).grupos[0].id).toBe('sin');
});
it('ordena por fecha dejando al final los proyectos sin PDF al ver los recientes', () => {
  expect(ver({ orden: 'pdf', descendente: true }).visibles.map((p) => p.pdf)).toEqual([2, 1, null]);
});
