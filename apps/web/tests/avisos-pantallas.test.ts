import { beforeEach, describe, expect, it, vi } from 'vitest';

/* Mismo sustituto que en avisos.test.ts: aquí solo importa qué se le pide a
   SweetAlert2. Cubre los avisos que usan Ajustes › Asistente de IA y, desde el
   PRD 00-22, el cuadro de texto y los avisos del árbol de archivos y de Referencias. */
vi.mock('sweetalert2', () => ({ default: { fire: vi.fn(), showValidationMessage: vi.fn() } }));

import Swal from 'sweetalert2';
import { avisoAtencion, avisoError, avisoExito, confirmarAccion, pedirTexto } from '../src/lib/client/avisos';

const fire = vi.mocked(Swal.fire);

describe('avisos de Ajustes › Asistente de IA', () => {
  beforeEach(() => fire.mockClear());

  it('lo que sale bien se cierra solo y lleva el detalle aparte del título', () => {
    avisoExito('Modelo vigente de Bonsai', 'bonsai-27b');
    expect(fire).toHaveBeenCalledTimes(1);
    expect(fire.mock.calls[0][0]).toMatchObject({
      icon: 'success',
      title: 'Modelo vigente de Bonsai',
      text: 'bonsai-27b',
      showConfirmButton: false,
    });
    expect(fire.mock.calls[0][0].timer).toBeGreaterThan(0);
  });

  it('sin detalle, el aviso que se cierra solo muestra solo el título', () => {
    avisoExito('Bonsai eliminado.');
    expect(fire.mock.calls[0][0]).toMatchObject({ icon: 'success', title: 'Bonsai eliminado.', text: '' });
  });

  it('el fallo se queda con el detalle y el botón rojo de aceptar', () => {
    avisoError('Bonsai no respondió', 'No se pudo conectar con el proveedor.');
    expect(fire.mock.calls[0][0]).toMatchObject({
      icon: 'error',
      title: 'Bonsai no respondió',
      text: 'No se pudo conectar con el proveedor.',
      confirmButtonText: 'Aceptar',
      confirmButtonColor: '#dc2626',
    });
    expect(fire.mock.calls[0][0].timer).toBeUndefined();
  });

  it('la confirmación de borrado solo sigue si el usuario la acepta', async () => {
    fire.mockResolvedValueOnce({ isConfirmed: true } as never);
    fire.mockResolvedValueOnce({ isConfirmed: false } as never);
    const pregunta = ['¿Eliminar «Bonsai»?', 'Su llave guardada y su historial de gasto se borran.', 'Eliminar'] as const;
    expect(await confirmarAccion(...pregunta)).toBe(true);
    expect(await confirmarAccion(...pregunta)).toBe(false);
    expect(fire.mock.calls[0][0]).toMatchObject({ icon: 'warning', showCancelButton: true, confirmButtonText: 'Eliminar' });
  });
});

describe('pedirTexto (CP-E1-19, CP-E1-24 y CP-E1-26: los nombres del árbol se piden con SweetAlert2)', () => {
  beforeEach(() => {
    fire.mockClear();
    vi.mocked(Swal.showValidationMessage).mockClear();
  });

  it('CP-E1-19 pide el nombre en un cuadro de texto, con el valor inicial y la opción de cancelar', async () => {
    fire.mockResolvedValueOnce({ isConfirmed: true, value: '  capitulos/teoria  ' } as never);
    expect(await pedirTexto('Nueva carpeta', 'Nombre o ruta:', 'capitulos/', 'Crear')).toBe('capitulos/teoria');
    expect(fire.mock.calls[0][0]).toMatchObject({
      title: 'Nueva carpeta',
      text: 'Nombre o ruta:',
      input: 'text',
      inputValue: 'capitulos/',
      confirmButtonText: 'Crear',
      showCancelButton: true,
    });
  });

  it('CP-E1-19 cancelar devuelve null en vez de un nombre vacío', async () => {
    fire.mockResolvedValueOnce({ isConfirmed: false } as never);
    expect(await pedirTexto('Nueva carpeta', 'Nombre o ruta:')).toBeNull();
  });

  it('CP-E1-19 un nombre vacío se rechaza en el mismo cuadro, sin cerrarlo', async () => {
    fire.mockResolvedValueOnce({ isConfirmed: true, value: 'x' } as never);
    await pedirTexto('Nueva carpeta', 'Nombre o ruta:');
    const confirmar = fire.mock.calls[0][0].preConfirm!;
    expect(confirmar('   ')).toBe(false);
    expect(Swal.showValidationMessage).toHaveBeenLastCalledWith('Escribe un nombre.');
    expect(confirmar(' teoria ')).toBe('teoria');
  });

  it('CP-E1-26 cada pantalla puede añadir su propia validación', async () => {
    fire.mockResolvedValueOnce({ isConfirmed: true, value: 'x' } as never);
    await pedirTexto('Usar como archivo principal', '', 'main.tex', 'Usar', (valor) => (valor.endsWith('.tex') ? '' : 'Tiene que ser un archivo .tex'));
    const confirmar = fire.mock.calls[0][0].preConfirm!;
    expect(confirmar('figuras.png')).toBe(false);
    expect(Swal.showValidationMessage).toHaveBeenLastCalledWith('Tiene que ser un archivo .tex');
    expect(confirmar('capitulos/informe.tex')).toBe('capitulos/informe.tex');
  });
});

describe('avisos del árbol de archivos y de Referencias (CP-E1-23, CP-E1-24 y CP-E1-28)', () => {
  beforeEach(() => fire.mockClear());

  it('CP-E1-24 lo que conviene leer (dónde se sigue nombrando un archivo movido) se queda abierto, con Aceptar en azul', () => {
    avisoAtencion('Renombrado a capitulos/resumen.tex', '2 líneas siguen nombrando «marco»: apuntes.md:1, main.tex:12.');
    expect(fire.mock.calls[0][0]).toMatchObject({
      icon: 'warning',
      title: 'Renombrado a capitulos/resumen.tex',
      text: '2 líneas siguen nombrando «marco»: apuntes.md:1, main.tex:12.',
      confirmButtonText: 'Aceptar',
      confirmButtonColor: '#422AFB',
    });
    expect(fire.mock.calls[0][0].timer).toBeUndefined();
    expect(fire.mock.calls[0][0].showCancelButton).toBeUndefined();
  });

  it('CP-E1-28 confirmar algo que no borra (crear referencias.bib) no lleva el botón rojo', async () => {
    fire.mockResolvedValueOnce({ isConfirmed: true } as never);
    expect(await confirmarAccion('Crear referencias.bib', 'Se declara en el documento principal.', 'Crear', false)).toBe(true);
    expect(fire.mock.calls[0][0]).toMatchObject({
      icon: 'warning',
      showCancelButton: true,
      cancelButtonText: 'Cancelar',
      confirmButtonText: 'Crear',
      confirmButtonColor: '#422AFB',
    });
  });

  it('CP-E1-23 por defecto la confirmación sigue siendo de cuidado: botón rojo', async () => {
    fire.mockResolvedValueOnce({ isConfirmed: false } as never);
    expect(await confirmarAccion('Reemplazar archivos', '2 archivos ya existen.', 'Reemplazar')).toBe(false);
    expect(fire.mock.calls[0][0]).toMatchObject({ confirmButtonText: 'Reemplazar', confirmButtonColor: '#dc2626' });
  });
});
