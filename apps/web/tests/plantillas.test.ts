import { describe, expect, it } from 'vitest';
import { nombreDeProyectoSugerido, resumenDelFallo } from '../src/lib/client/plantillas';
import { textoSinMiniatura, urlMiniatura } from '../src/lib/client/proyectos';

describe('aviso de una plantilla que no compila (CP-E3-21, RF-E3-22)', () => {
  it('CP-E3-21 nombra hasta tres errores con su archivo y línea, cada mensaje una sola vez', () => {
    const texto = resumenDelFallo({
      log: '',
      diagnostics: [
        { file: 'main.tex', line: 4, message: 'Undefined control sequence.', severity: 'error' },
        { file: 'main.tex', line: 4, message: 'Undefined control sequence.', severity: 'error' },
        { message: 'Package babel Error: Unknown option `francais`.', severity: 'error' },
        { message: 'Emergency stop.', severity: 'error' },
        { file: 'main.tex', line: 9, message: 'Overfull \\hbox', severity: 'warning' },
      ],
    });
    expect(texto).toBe(
      'Undefined control sequence. (main.tex:4) · Package babel Error: Unknown option `francais`. · Emergency stop.'
    );
  });

  it('CP-E3-21 si el motor no identificó errores, muestra la cola del registro; nunca un aviso vacío', () => {
    expect(resumenDelFallo({ log: '  Latexmk: Errors, so I did not complete making targets  ' })).toBe(
      'Latexmk: Errors, so I did not complete making targets'
    );
    expect(resumenDelFallo({ log: '   ', diagnostics: [] })).toBe('El motor no entregó detalles del error.');
    expect(resumenDelFallo({ log: 'x'.repeat(500) })).toHaveLength(300);
  });

  it('CP-E3-21 un mensaje larguísimo se corta con puntos suspensivos', () => {
    const texto = resumenDelFallo({ log: '', diagnostics: [{ message: 'a'.repeat(400), severity: 'error' }] });
    expect(texto).toHaveLength(160);
    expect(texto.endsWith('…')).toBe(true);
  });
});

describe('nombre del proyecto que nace de una plantilla (CP-E3-23)', () => {
  it('CP-E3-23 sale del nombre de la plantilla sin acentos, espacios ni símbolos', () => {
    expect(nombreDeProyectoSugerido('  Artículo de Prueba: Elsevier (Harvard)  ')).toBe('articulo-de-prueba-elsevier-harvard');
    expect(nombreDeProyectoSugerido('---')).toBe('proyecto');
  });
});

describe('miniatura de la tarjeta de un proyecto (CP-E1-50, RF-E1-46)', () => {
  const base = { disponible: true, pdf: 1_700_000_000 };

  it('CP-E1-50 pide la miniatura del motor con el nombre codificado y la fecha del PDF', () => {
    expect(urlMiniatura({ ...base, nombre: 'zz-prueba uno/dos' })).toBe(
      '/api/motor/projects/zz-prueba%20uno%2Fdos/miniatura?v=1700000000'
    );
  });

  it('CP-E1-50 sin PDF o con la carpeta no disponible no se pide ninguna imagen', () => {
    expect(urlMiniatura({ ...base, nombre: 'a', pdf: null })).toBeNull();
    expect(urlMiniatura({ ...base, nombre: 'a', disponible: false })).toBeNull();
  });

  it('CP-E1-50 el hueco de la tarjeta dice por qué no hay imagen', () => {
    expect(textoSinMiniatura({ ...base, nombre: 'a' })).toBe('');
    expect(textoSinMiniatura({ ...base, nombre: 'a' }, true)).toBe('No se pudo leer la vista previa');
    expect(textoSinMiniatura({ ...base, nombre: 'a', pdf: null })).toBe('Sin PDF todavía');
    expect(textoSinMiniatura({ ...base, nombre: 'a', pdf: null, disponible: false })).toBe('Carpeta no disponible');
  });
});
