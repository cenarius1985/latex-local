import { describe, expect, it } from 'vitest';
import { bytesDeClaveMaestra, esquemaConfigProyecto, esquemaResultadoCompilacion, esquemaTarjeta } from '../src/index';

describe('CP-E1-53 · clave maestra de cifrado', () => {
  const alfanumerica = 'Tz4Wc7Lm2Qp9RxB5nH8yKd3sV6gJ1fAe';
  const comoTexto = (clave: Uint8Array) => Array.from(clave, (byte) => String.fromCharCode(byte)).join('');

  it('32 caracteres alfanuméricos (lo que genera coordinador.py) dan exactamente sus 32 bytes', () => {
    const clave = bytesDeClaveMaestra(alfanumerica);
    expect(clave).toHaveLength(32);
    expect(comoTexto(clave)).toBe(alfanumerica);
    expect(bytesDeClaveMaestra(`  ${alfanumerica}\n`)).toEqual(clave);
  });

  it('la clave de 32 bytes en base64 de las versiones anteriores sigue valiendo, con o sin relleno', () => {
    const cruda = '0123456789abcdef0123456789abcdef';
    const clave = bytesDeClaveMaestra(btoa(cruda));
    expect(clave).toHaveLength(32);
    expect(comoTexto(clave)).toBe(cruda);
    expect(bytesDeClaveMaestra(btoa(cruda).replace(/=$/, ''))).toEqual(clave);
  });

  it('cualquier otra cosa se rechaza: no se deriva una clave de un valor mal escrito', () => {
    for (const valor of ['', 'corta', 'a'.repeat(31), 'a'.repeat(33), 'con espacios y símbolos!!'.padEnd(32, 'x'),
      btoa('corto'), `${alfanumerica.slice(0, 31)}$`, '!'.repeat(32)]) {
      expect(() => bytesDeClaveMaestra(valor), valor).toThrow('APP_ENCRYPTION_KEY');
    }
  });
});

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

  it('CP-E1-32 admite las rutas de búsqueda de un proyecto real y las exige como lista de carpetas', () => {
    const real = { engine: 'pdflatex', mode: 'final', passes: 1, main_file: 'en/main.tex', linked_path: '' };
    expect(esquemaConfigProyecto.safeParse({ ...real, search_paths: ['.', 'estilos'] }).success).toBe(true);
    expect(esquemaConfigProyecto.safeParse({ ...real, search_paths: '.' }).success).toBe(false);
    expect(esquemaConfigProyecto.safeParse({ ...real, search_paths: [1] }).success).toBe(false);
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
