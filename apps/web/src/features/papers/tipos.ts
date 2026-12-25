/* Tipos y validación del catálogo de papers (migrado de MRI-US; misma forma de
   datos, PDF solo local). Módulo puro: lo usan el navegador y las rutas /api. */

export type ProyectoPaper = { id: string; nombre: string; archivado: boolean };

export interface Paper {
  proyectos: string[];
  archivado: boolean;

  id: string;
  numero: number;
  nombre: string;
  anio: number;
  titulo: string;
  autores: string[];
  resumen: string;
  palabrasClave: string[];
  urlArticulo: string;
  /** Nombre original del PDF guardado localmente; vacío si no hay archivo. */
  archivoNombre: string;
  revista: string;
  volumen: string;
  paginas: string;
  doi: string;
  fechaPublicacion: string;
  categoria: string;
  estado: string;
  creadoEn: string;
  actualizadoEn: string;
}

export interface PaperFormulario {
  numero: string;
  nombre: string;
  anio: string;
  titulo: string;
  autores: string;
  resumen: string;
  palabrasClave: string;
  urlArticulo: string;
  archivo?: File;
  revista: string;
  volumen: string;
  paginas: string;
  doi: string;
  fechaPublicacion: string;
  categoria: string;
  estado: string;
}

export interface FiltrosPaper {
  anioDesde?: number;
  anioHasta?: number;
  categoria?: string;
  estado?: string;
  autor?: string;
  revista?: string;
}

export interface OpcionesPaginacion {
  pagina: number;
  limite: number;
  ordenarPor: 'anio' | 'titulo' | 'numero';
  ordenAscendente: boolean;
}

export interface ResultadoPaginado {
  datos: Paper[];
  total: number;
  pagina: number;
  limite: number;
  totalPaginas: number;
}

export const CATEGORIAS = [
  'Medicina',
  'Ingeniería',
  'Tecnología',
  'Ciencias Básicas',
  'Ciencias Sociales',
  'Interdisciplinario',
  'Revisión',
  'Caso de Estudio',
] as const;

export const ESTADOS = ['Borrador', 'En Revisión', 'Publicado', 'Rechazado', 'Archivado'] as const;

/** Máximo del PDF local: 20 MB (decisión de Fernando: archivos grandes no van a la nube). */
export const MAXIMO_PDF = 20 * 1024 * 1024;

/** La misma validación que el formulario de MRI-US, con el PDF hasta 20 MB. */
export function validarPaperForm(form: PaperFormulario): string[] {
  const errores: string[] = [];
  if (!form.numero || Number.isNaN(parseInt(form.numero))) {
    errores.push('El número es requerido y debe ser un número válido');
  }
  if (!form.nombre.trim()) errores.push('El nombre es requerido');
  if (!form.anio || Number.isNaN(parseInt(form.anio))) {
    errores.push('El año es requerido y debe ser un número válido');
  } else {
    const anio = parseInt(form.anio);
    const anioActual = new Date().getFullYear();
    if (anio < 1900 || anio > anioActual + 5) {
      errores.push(`El año debe estar entre 1900 y ${anioActual + 5}`);
    }
  }
  if (!form.titulo.trim()) errores.push('El título es requerido');
  if (!form.autores.trim()) errores.push('Al menos un autor es requerido');
  if (!form.categoria) errores.push('La categoría es requerida');
  if (!form.estado) errores.push('El estado es requerido');
  if (form.urlArticulo.trim()) {
    try {
      new URL(form.urlArticulo);
    } catch {
      errores.push('La URL del artículo no es válida');
    }
  }
  if (form.doi.trim()) {
    const doi = /^10\.\d{4,}\/[-._;()//:a-zA-Z0-9]+$/;
    if (!doi.test(form.doi)) errores.push('El formato del DOI no es válido');
  }
  if (form.archivo) {
    if (form.archivo.type !== 'application/pdf') errores.push('Solo se permiten archivos PDF');
    if (form.archivo.size > MAXIMO_PDF) errores.push('El archivo no puede superar 20 MB');
  }
  return errores;
}

/** El formulario en el cuerpo que espera la API (los arrays van separados). */
export function cuerpoDeFormulario(form: PaperFormulario): Record<string, unknown> {
  const lista = (texto: string) =>
    texto
      .split(',')
      .map((t) => t.trim())
      .filter((t) => t.length > 0);
  return {
    numero: parseInt(form.numero),
    nombre: form.nombre.trim(),
    anio: parseInt(form.anio),
    titulo: form.titulo.trim(),
    autores: lista(form.autores),
    resumen: form.resumen.trim() || null,
    palabras_clave: lista(form.palabrasClave),
    url_articulo: form.urlArticulo.trim() || null,
    revista: form.revista.trim() || null,
    volumen: form.volumen.trim() || null,
    paginas: form.paginas.trim() || null,
    doi: form.doi.trim() || null,
    fecha_publicacion: form.fechaPublicacion || null,
    categoria: form.categoria,
    estado: form.estado,
  };
}

/** Una fila de la base (snake_case) en el Paper del navegador. */
/* eslint-disable @typescript-eslint/no-explicit-any */
export function paperDeFila(f: any): Paper {
  return {
    id: String(f.id),
    numero: Number(f.numero),
    nombre: String(f.nombre ?? ''),
    anio: Number(f.anio),
    titulo: String(f.titulo ?? ''),
    autores: (f.autores as string[]) ?? [],
    resumen: f.resumen ?? '',
    palabrasClave: (f.palabras_clave as string[]) ?? [],
    urlArticulo: f.url_articulo ?? '',
    proyectos: Array.isArray(f.proyectos) ? f.proyectos : [],
    archivado: Boolean(f.archivado),
    archivoNombre: f.archivo_nombre ?? '',
    revista: f.revista ?? '',
    volumen: f.volumen ?? '',
    paginas: f.paginas ?? '',
    doi: f.doi ?? '',
    fechaPublicacion: f.fecha_publicacion ?? '',
    categoria: f.categoria ?? '',
    estado: f.estado ?? '',
    creadoEn: String(f.creado_en ?? ''),
    actualizadoEn: String(f.actualizado_en ?? ''),
  };
}

export function paperAFormulario(p: Paper): PaperFormulario {
  return {
    numero: String(p.numero),
    nombre: p.nombre,
    anio: String(p.anio),
    titulo: p.titulo,
    autores: p.autores.join(', '),
    resumen: p.resumen ?? '',
    palabrasClave: p.palabrasClave.join(', '),
    urlArticulo: p.urlArticulo ?? '',
    revista: p.revista ?? '',
    volumen: p.volumen ?? '',
    paginas: p.paginas ?? '',
    doi: p.doi ?? '',
    fechaPublicacion: p.fechaPublicacion ?? '',
    categoria: String(p.categoria),
    estado: String(p.estado),
  };
}

/** Búsqueda de texto del catálogo: nombre, título, año o autor exacto. */
export function coincideBusqueda(p: Paper, termino: string): boolean {
  const t = termino.trim().toLowerCase();
  if (!t) return true;
  const anio = parseInt(t, 10);
  return (
    p.nombre.toLowerCase().includes(t) ||
    p.titulo.toLowerCase().includes(t) ||
    (p.revista ?? '').toLowerCase().includes(t) ||
    (!Number.isNaN(anio) && p.anio === anio) ||
    p.autores.some((a) => a.toLowerCase().includes(t))
  );
}
