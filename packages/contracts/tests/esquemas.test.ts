import { describe, expect, it } from 'vitest';
import { esquemaConfigProyecto, esquemaResultadoCompilacion, esquemaTarjeta } from '../src/index';

describe('contratos', () => {
  it('valida una configuración de proyecto completa', () => {
    const resultado = esquemaConfigProyecto.safeParse({
      engine: 'pdflatex',
      mode: 'final',
      passes: 1,
      main_file: 'main.tex',
      linked_path: '',
    });
    expect(resultado.success).toBe(true);
  });

  it('rechaza un motor desconocido', () => {
    expect(esquemaConfigProyecto.safeParse({ engine: 'typst', mode: 'final', passes: 1, main_file: 'm.tex', linked_path: '' }).success).toBe(false);
  });

  it('valida un resultado de compilación', () => {
    const resultado = esquemaResultadoCompilacion.safeParse({
      success: false,
      log: '! Undefined control sequence.',
      has_pdf: false,
      duration: 1.2,
      diagnostics: [{ message: 'Undefined control sequence', severity: 'error' }],
      main_file: 'main.tex',
    });
    expect(resultado.success).toBe(true);
  });

  it('valida una tarjeta del tablero con sus columnas comunes', () => {
    const tarjeta = {
      id: '5f0d5b7a-1c2d-4e8f-9a0b-1c2d3e4f5a6b',
      tablero_id: '6f0d5b7a-1c2d-4e8f-9a0b-1c2d3e4f5a6b',
      lista_id: null,
      titulo: 'Revisar capítulo 1',
      descripcion: '',
      orden: 0,
      vence_en: null,
      prioridad: 'normal',
      etiqueta_ids: [],
      completada_en: null,
      version: 3,
      actualizado_en: '2026-12-19T12:00:00.000Z',
      dispositivo_id: 'instalacion-1',
      eliminado_en: null,
    };
    expect(esquemaTarjeta.safeParse(tarjeta).success).toBe(true);
    expect(esquemaTarjeta.safeParse({ ...tarjeta, prioridad: 'critica' }).success).toBe(false);
  });
});
