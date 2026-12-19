import { beforeEach, describe, expect, it, vi } from 'vitest';

/* SweetAlert2 se sustituye por un espía: aquí solo importa qué se le pide. */
vi.mock('sweetalert2', () => ({ default: { fire: vi.fn() } }));

import Swal from 'sweetalert2';
import { avisoErrorGuardado, avisoGuardado, avisoNadaQueGuardar } from '../src/lib/client/avisos';

const fire = vi.mocked(Swal.fire);

describe('avisos de guardado', () => {
  beforeEach(() => fire.mockClear());

  it('el guardado con cambios se confirma con el estilo habitual: éxito que se cierra solo', () => {
    avisoGuardado('capitulos/01.tex', true);
    expect(fire).toHaveBeenCalledTimes(1);
    expect(fire.mock.calls[0][0]).toMatchObject({
      icon: 'success',
      title: 'Guardado satisfactoriamente',
      text: 'capitulos/01.tex se guardó correctamente.',
      showConfirmButton: false,
    });
    expect(fire.mock.calls[0][0].timer).toBeGreaterThan(0);
  });

  it('sin cambios pendientes también confirma, y lo aclara', () => {
    avisoGuardado('main.tex', false);
    expect(fire.mock.calls[0][0]).toMatchObject({
      icon: 'success',
      title: 'Guardado satisfactoriamente',
      text: 'main.tex no tenía cambios pendientes: ya estaba guardado.',
    });
  });

  it('devuelve el foco al editor en cuanto se abre el aviso', () => {
    const reenfocar = vi.fn();
    avisoGuardado('main.tex', true, reenfocar);
    fire.mock.calls[0][0].didOpen?.({} as HTMLElement);
    expect(reenfocar).toHaveBeenCalledTimes(1);
  });

  it('el fallo se avisa con el detalle y un botón de aceptar', () => {
    avisoErrorGuardado('disco lleno');
    expect(fire.mock.calls[0][0]).toMatchObject({
      icon: 'error',
      title: 'Error al guardar',
      text: 'disco lleno',
      confirmButtonText: 'Aceptar',
    });
    expect(fire.mock.calls[0][0].timer).toBeUndefined();
  });

  it('sin archivo abierto lo indica', () => {
    avisoNadaQueGuardar();
    expect(fire.mock.calls[0][0]).toMatchObject({ icon: 'info', title: 'Nada que guardar' });
  });
});
