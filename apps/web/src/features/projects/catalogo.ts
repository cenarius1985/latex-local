export interface Proyecto {
  registrado?: boolean;
  nombre: string;
  enlazada: boolean;
  disponible: boolean;
  carpeta: string;
  archivo_principal: string;
  motor: string;
  pdf: number | null;
}
export type Categoria = { id: string; nombre: string; proyectos: string[] };
export type Vista = 'previa' | 'detalles' | 'lista';
export type Orden = 'nombre' | 'pdf' | 'motor' | 'archivo_principal';
export type Ficha = Proyecto & { etiquetas: Categoria[] };
export type Filtros = {
  texto: string;
  categoria: string;
  orden: Orden;
  descendente: boolean;
  agrupar: boolean;
  pagina: number;
  cantidad: number;
};

const normalizar = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const comparar = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });

export function catalogo(proyectos: Proyecto[], categorias: Categoria[], f: Filtros) {
  const indice = new Map<string, Categoria[]>();
  for (const c of categorias)
    for (const p of c.proyectos) {
      if (!indice.has(p)) indice.set(p, []);
      indice.get(p)!.push(c);
    }
  const palabras = normalizar(f.texto).trim().split(/\s+/);
  const fichas = proyectos.map((p) => ({ ...p, etiquetas: indice.get(p.nombre) ?? [] }));
  const encontrados = fichas
    .filter((p) => {
      if (
        f.categoria === 'sin'
          ? p.etiquetas.length
          : f.categoria && !p.etiquetas.some((c) => c.id === f.categoria)
      )
        return false;
      const campo = normalizar(
        [p.nombre, p.archivo_principal, p.motor, ...p.etiquetas.map((c) => c.nombre)].join(' '),
      );
      return palabras.every((t) => campo.includes(t));
    })
    .sort((a, b) => {
      const diferencia =
        f.orden === 'pdf' ? (a.pdf ?? -1) - (b.pdf ?? -1) : comparar.compare(a[f.orden], b[f.orden]);
      return (f.descendente ? -diferencia : diferencia) || comparar.compare(a.nombre, b.nombre);
    });
  const total = encontrados.length;
  const paginas = Math.max(1, Math.ceil(total / f.cantidad));
  const pagina = Math.max(1, Math.min(paginas, f.pagina));
  const inicio = (pagina - 1) * f.cantidad;
  const visibles = encontrados.slice(inicio, inicio + f.cantidad);
  // Paginar proyectos únicos. Una ficha puede aparecer en dos secciones de la misma página.
  const grupos =
    f.agrupar && !f.categoria
      ? [
          ...categorias.map((c) => ({
            id: c.id,
            nombre: c.nombre,
            filas: visibles.filter((p) => p.etiquetas.includes(c)),
          })),
          { id: 'sin', nombre: 'Sin categoría', filas: visibles.filter((p) => !p.etiquetas.length) },
        ].filter((g) => g.filas.length)
      : [{ id: '', nombre: '', filas: visibles }];
  return {
    grupos,
    visibles,
    pagina,
    paginas,
    inicio,
    total,
    sin: fichas.filter((p) => !p.etiquetas.length).length,
  };
}
