import { describe, expect, it } from 'vitest';
import { CLAVE_INICIAL, errorDeSesion, validarCambioDeClave } from '../src/lib/auth/cambiar-clave';

const NUEVA = 'Mi-clave-propia-2026';

/* Reglas puras del cambio de clave (PRD 00-25, RF-E1-47 y RF-E1-48). Lo que
   necesita la base (sesiones, marca, bloqueo) se comprueba en el recorrido de
   CP-E1-51, CP-E1-52 y CP-E1-54. */
describe('reglas del cambio de clave (CP-E1-53)', () => {
  it('CP-E1-53 un cambio válido pasa sin observaciones', () => {
    expect(validarCambioDeClave(CLAVE_INICIAL, NUEVA, NUEVA)).toBeNull();
  });

  it('CP-E1-53 exige la clave actual y que la confirmación coincida', () => {
    expect(validarCambioDeClave('', NUEVA, NUEVA)).toMatch(/clave actual/);
    expect(validarCambioDeClave(CLAVE_INICIAL, NUEVA, `${NUEVA}x`)).toMatch(/coinciden/);
  });

  it('CP-E1-53 la clave nueva no puede ser la actual ni la clave inicial de la instalación', () => {
    expect(validarCambioDeClave(NUEVA, NUEVA, NUEVA)).toMatch(/distinta/);
    expect(validarCambioDeClave('Otra-clave-2026', CLAVE_INICIAL, CLAVE_INICIAL)).toMatch(/común/);
  });

  it('CP-E1-53 la clave nueva pasa por las reglas de toda clave de la aplicación', () => {
    expect(validarCambioDeClave(CLAVE_INICIAL, 'corta', 'corta')).toMatch(/10 caracteres/);
    expect(validarCambioDeClave(CLAVE_INICIAL, 'contrasena', 'contrasena')).toMatch(/común/);
  });
});

describe('errores de sesión traducidos para todas las rutas (CP-E1-53, RF-E1-47)', () => {
  it('CP-E1-53 sin sesión es 401; con la clave inicial sin cambiar, 403 con la explicación', () => {
    expect(errorDeSesion(new Error('NO_SESION'))).toEqual({ mensaje: 'Sin sesión activa', estado: 401 });
    expect(errorDeSesion(new Error('DEBE_CAMBIAR_CLAVE'))).toEqual({
      mensaje: 'Debes cambiar tu clave inicial antes de continuar.',
      estado: 403,
    });
  });

  it('CP-E1-53 cualquier otro error no es de sesión', () => {
    expect(errorDeSesion(new Error('El motor respondió 500'))).toBeNull();
    expect(errorDeSesion(null)).toBeNull();
    expect(errorDeSesion('NO_SESION')).toBeNull();
  });
});
