/* Perfiles de convención de la migración (PRD 00-24): la tabla rol -> carpeta
   con nombre. Puro: la validación vive aquí para probarla sin base de datos. */

export interface PerfilConvencion {
  principal: string;
  capitulos: string;
  imagenes: string;
  tablas: string;
  estilos: string;
  bibliografia: string;
  otros: string;
}

export const PERFIL_DEFECTO: PerfilConvencion = {
  principal: 'main.tex',
  capitulos: 'capitulos',
  imagenes: 'imagenes',
  tablas: 'tablas',
  estilos: 'estilos',
  bibliografia: 'referencias.bib',
  otros: 'otros',
};

const CLAVES = Object.keys(PERFIL_DEFECTO) as (keyof PerfilConvencion)[];

/** Un nombre de carpeta o de archivo seguro: relativo, sin trampas de ruta
    (la bibliografía lleva extensión, así que el punto vale; «..» no). */
function valorValido(valor: unknown): valor is string {
  return (
    typeof valor === 'string' &&
    valor.length > 0 &&
    valor.length <= 60 &&
    !valor.startsWith('/') &&
    !valor.includes('..') &&
    /^[A-Za-z0-9][A-Za-z0-9 ._-]*(\/[A-Za-z0-9][A-Za-z0-9 ._-]*)*$/.test(valor)
  );
}

export function validarPerfil(datos: unknown): PerfilConvencion | null {
  if (!datos || typeof datos !== 'object') return null;
  const fuente = datos as Record<string, unknown>;
  const salida = {} as PerfilConvencion;
  for (const clave of CLAVES) {
    const valor = fuente[clave];
    if (!valorValido(valor)) return null;
    salida[clave] = valor;
  }
  return salida;
}

export function validarNombrePerfil(nombre: unknown): string | null {
  if (typeof nombre !== 'string') return null;
  const limpio = nombre.trim();
  return limpio.length > 0 && limpio.length <= 60 ? limpio : null;
}
