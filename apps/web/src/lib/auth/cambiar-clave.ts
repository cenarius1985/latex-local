import { validarClave } from './passwords';

/* Clave inicial de una instalación nueva y qué hacer mientras no se cambia. */

/* Clave con la que coordinador.py crea al dueño de una instalación nueva. Es
   pública (va en el manual de instalación): por eso esa cuenta nace marcada
   `debe_cambiar_clave` y la sesión no se usa para nada más hasta cambiarla. */
export const CLAVE_INICIAL = 'latexlocal';

export const MENSAJE_DEBE_CAMBIAR_CLAVE = 'Debes cambiar tu clave inicial antes de continuar.';

/* Comprueba un cambio de clave antes de tocar la base. Devuelve el primer
   problema encontrado, o null si el cambio vale. */
export function validarCambioDeClave(actual: string, nueva: string, confirmacion: string): string | null {
  if (!actual) return 'Escribe tu clave actual.';
  if (nueva !== confirmacion) return 'La clave nueva y su confirmación no coinciden.';
  if (nueva === actual) return 'La clave nueva tiene que ser distinta de la actual.';
  return validarClave(nueva);
}

/* El error de una sesión que no autoriza (inexistente, o con la clave inicial
   sin cambiar) dicho para el usuario y con su estado HTTP; null si no es de
   sesión. Lo usan todas las rutas, también las que traducen sus propios errores. */
export function errorDeSesion(error: unknown): { mensaje: string; estado: number } | null {
  const motivo = error instanceof Error ? error.message : '';
  if (motivo === 'SIN_PERMISO') return { mensaje: 'Acceso restringido', estado: 403 };
  if (motivo === 'NO_SESION') return { mensaje: 'Sin sesión activa', estado: 401 };
  if (motivo === 'DEBE_CAMBIAR_CLAVE') return { mensaje: MENSAJE_DEBE_CAMBIAR_CLAVE, estado: 403 };
  return null;
}
