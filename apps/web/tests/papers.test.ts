import { describe, expect, it } from 'vitest';
import {
  MAXIMO_PDF,
  coincideBusqueda,
  cuerpoDeFormulario,
  paperAFormulario,
  paperDeFila,
  validarPaperForm,
  type PaperFormulario,
} from '../src/features/papers/tipos';

const VACIO: PaperFormulario = {
  numero: '',
  nombre: '',
  anio: '',
  titulo: '',
  autores: '',
  resumen: '',
  palabrasClave: '',
  urlArticulo: '',
  revista: '',
  volumen: '',
  paginas: '',
  doi: '',
  fechaPublicacion: '',
  categoria: '',
  estado: '',
};

function llenar(cambios: Partial<PaperFormulario>): PaperFormulario {
  return { ...VACIO, ...cambios };
}

const COMPLETO = llenar({
  numero: '1',
  nombre: 'S. MAJUMDAR',
  anio: '1997',
  titulo: 'Correlation of Trabecular Bone Structure with Age',
  autores: 'S. MAJUMDAR, H.K. GENANT',
  categoria: 'Medicina',
  estado: 'Publicado',
});

describe('validarPaperForm', () => {
  it('un formulario completo no tiene errores', () => {
    expect(validarPaperForm(COMPLETO)).toEqual([]);
  });

  it('exige los campos requeridos', () => {
    const errores = validarPaperForm(VACIO);
    expect(errores).toContain('El número es requerido y debe ser un número válido');
    expect(errores).toContain('El nombre es requerido');
    expect(errores).toContain('El título es requerido');
    expect(errores).toContain('Al menos un autor es requerido');
    expect(errores).toContain('La categoría es requerida');
    expect(errores).toContain('El estado es requerido');
  });

  it('acota el año entre 1900 y cinco años adelante', () => {
    expect(validarPaperForm(llenar({ ...COMPLETO, anio: '1800' }))).toContainEqual(expect.stringContaining('El año debe estar entre'));
    expect(validarPaperForm(llenar({ ...COMPLETO, anio: String(new Date().getFullYear() + 6) }))).toContainEqual(expect.stringContaining('El año debe estar entre'));
  });

  it('rechaza DOI y URL mal formados', () => {
    expect(validarPaperForm(llenar({ ...COMPLETO, doi: 'mal-doi' }))).toContain('El formato del DOI no es válido');
    expect(validarPaperForm(llenar({ ...COMPLETO, urlArticulo: 'no-es-url' }))).toContain('La URL del artículo no es válida');
    expect(validarPaperForm(llenar({ ...COMPLETO, doi: '10.1359/jbmr.1997.12.1.111', urlArticulo: 'https://pubmed.ncbi.nlm.nih.gov/9240733/' }))).toEqual([]);
  });

  it('solo PDF y hasta 20 MB', () => {
    const pdf = { type: 'application/pdf', size: MAXIMO_PDF } as File;
    const otro = { type: 'image/png', size: 100 } as File;
    const enorme = { type: 'application/pdf', size: MAXIMO_PDF + 1 } as File;
    expect(validarPaperForm(llenar({ ...COMPLETO, archivo: pdf }))).toEqual([]);
    expect(validarPaperForm(llenar({ ...COMPLETO, archivo: otro }))).toContain('Solo se permiten archivos PDF');
    expect(validarPaperForm(llenar({ ...COMPLETO, archivo: enorme }))).toContain('El archivo no puede superar 20 MB');
  });
});

describe('cuerpoDeFormulario', () => {
  it('separa autores y palabras clave por coma y limpia vacíos', () => {
    const cuerpo = cuerpoDeFormulario(llenar({ ...COMPLETO, palabrasClave: ' Osteoporosis, , Hueso trabecular ' }));
    expect(cuerpo.autores).toEqual(['S. MAJUMDAR', 'H.K. GENANT']);
    expect(cuerpo.palabras_clave).toEqual(['Osteoporosis', 'Hueso trabecular']);
    expect(cuerpo.numero).toBe(1);
    expect(cuerpo.resumen).toBeNull();
  });
});

describe('paperDeFila y paperAFormulario', () => {
  it('convierte la fila de la base y vuelve al formulario sin perder nada', () => {
    const fila = {
      id: '0f7e2f4e-1111-4222-8333-444455556666',
      numero: 1,
      nombre: 'S. MAJUMDAR',
      anio: 1997,
      titulo: 'Correlation of Trabecular Bone Structure',
      autores: ['S. MAJUMDAR'],
      resumen: 'texto',
      palabras_clave: ['Osteoporosis'],
      url_articulo: 'https://pubmed.ncbi.nlm.nih.gov/9240733/',
      archivo_nombre: 'Majumdar_1997.pdf',
      revista: 'J Bone Miner Res',
      volumen: '12',
      paginas: '1-8',
      doi: '10.1359/jbmr.1997.12.1.111',
      fecha_publicacion: '1996-03-12',
      categoria: 'Medicina',
      estado: 'Publicado',
      creado_en: '2026-12-20T00:00:00Z',
      actualizado_en: '2026-12-20T00:00:00Z',
    };
    const paper = paperDeFila(fila);
    expect(paper.palabrasClave).toEqual(['Osteoporosis']);
    expect(paper.archivoNombre).toBe('Majumdar_1997.pdf');
    const form = paperAFormulario(paper);
    expect(form.numero).toBe('1');
    expect(form.autores).toBe('S. MAJUMDAR');
    expect(validarPaperForm(form)).toEqual([]);
  });
});

describe('coincideBusqueda', () => {
  const paper = paperDeFila({
    id: '0f7e2f4e-1111-4222-8333-444455556666',
    numero: 1,
    nombre: 'S. MAJUMDAR',
    anio: 1997,
    titulo: 'Correlation of Trabecular Bone Structure',
    autores: ['S. MAJUMDAR', 'H.K. GENANT'],
    palabras_clave: [],
    revista: 'J Bone Miner Res',
  });

  it('encuentra por título, revista, autor y año', () => {
    expect(coincideBusqueda(paper, 'trabecular')).toBe(true);
    expect(coincideBusqueda(paper, 'bone miner')).toBe(true);
    expect(coincideBusqueda(paper, 'genant')).toBe(true);
    expect(coincideBusqueda(paper, '1997')).toBe(true);
    expect(coincideBusqueda(paper, 'química')).toBe(false);
  });
});
