import { describe, expect, it } from 'vitest';
import { PERFIL_DEFECTO, validarPerfil, validarNombrePerfil } from '../src/lib/perfiles';

/* Perfiles de convención de la migración (PRD 00-24, CP-E8-27): la tabla
   rol -> carpeta que se guarda con nombre y se reutiliza. */
describe('validarPerfil', () => {
  it('CP-E8-27 acepta el perfil por defecto y una tabla editada', () => {
    expect(validarPerfil(PERFIL_DEFECTO)).toEqual(PERFIL_DEFECTO);
    const editado = { ...PERFIL_DEFECTO, capitulos: 'content', imagenes: 'figures' };
    expect(validarPerfil(editado)?.capitulos).toBe('content');
  });

  it('CP-E8-27 rechaza rutas absolutas, salidas del proyecto y valores vacíos', () => {
    expect(validarPerfil({ ...PERFIL_DEFECTO, capitulos: '/etc' })).toBeNull();
    expect(validarPerfil({ ...PERFIL_DEFECTO, imagenes: '../fuera' })).toBeNull();
    expect(validarPerfil({ ...PERFIL_DEFECTO, otros: '' })).toBeNull();
    expect(validarPerfil({ ...PERFIL_DEFECTO, tablas: 42 })).toBeNull();
    expect(validarPerfil(null)).toBeNull();
    expect(validarPerfil({ ...PERFIL_DEFECTO, bibliografia: undefined })).toBeNull();
  });

  it('CP-E8-27 el nombre del perfil queda limpio y acotado', () => {
    expect(validarNombrePerfil('  Revista IEEE ')).toBe('Revista IEEE');
    expect(validarNombrePerfil('')).toBeNull();
    expect(validarNombrePerfil('x'.repeat(61))).toBeNull();
    expect(validarNombrePerfil(42)).toBeNull();
  });
});
