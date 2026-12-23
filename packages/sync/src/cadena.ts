/* Cadenas de conexión y credenciales de la nube.
   Neon: el usuario pega la cadena de conexión directa (con sslmode=require).
   Supabase: el usuario entrega host, puerto, base, usuario y contraseña; se
   arma la cadena aquí. Las dos terminan siendo una URL postgres estándar. */

export interface CredencialesSupabase {
  host: string;
  puerto: number;
  base: string;
  usuario: string;
  contrasena: string;
}

export function cadenaSupabase(c: CredencialesSupabase): string {
  return `postgresql://${encodeURIComponent(c.usuario)}:${encodeURIComponent(c.contrasena)}@${c.host}:${c.puerto}/${c.base}?sslmode=require`;
}

/** Valida y normaliza una cadena de conexión entrante. */
export function normalizarCadena(cadena: string): { url: URL; error: string | null } {
  try {
    const url = new URL(cadena.trim());
    if (url.protocol !== 'postgresql:' && url.protocol !== 'postgres:') {
      return { url, error: 'La cadena debe empezar por postgresql://' };
    }
    if (!url.hostname || !url.pathname.slice(1)) {
      return { url, error: 'La cadena necesita host y base de datos.' };
    }
    if (!url.password || !url.username) {
      return { url, error: 'La cadena necesita usuario y contraseña.' };
    }
    if (!url.searchParams.has('sslmode')) url.searchParams.set('sslmode', 'require');
    return { url, error: null };
  } catch {
    return { url: new URL('postgresql://invalido'), error: 'La cadena de conexión no es válida.' };
  }
}

/** La misma cadena, autenticada como el rol de aplicación en lugar del dueño. */
export function cadenaComoApp(url: URL, usuarioApp: string, claveApp: string): string {
  const copia = new URL(url.toString());
  copia.username = encodeURIComponent(usuarioApp);
  copia.password = encodeURIComponent(claveApp);
  return copia.toString();
}

/** Pistas para la pantalla de Ajustes: qué credenciales pide cada proveedor. */
export const CAMPOS_NUBE: Record<string, Array<{ nombre: string; etiqueta: string; ayuda: string; secreto?: boolean }>> = {
  neon: [
    {
      nombre: 'cadena',
      etiqueta: 'Cadena de conexión',
      ayuda: 'Neon Console › tu proyecto › Connection string. Usa la cadena directa (sin -pooler) para el aviso en vivo.',
      secreto: true,
    },
  ],
  supabase: [
    { nombre: 'host', etiqueta: 'Host', ayuda: 'db.<referencia>.supabase.co (directo) o aws-0-<región>.pooler.supabase.com (session pooler, puerto 5432)' },
    { nombre: 'puerto', etiqueta: 'Puerto', ayuda: '5432 (directo o session pooler). El 6543 (transaction pooler) funciona sin aviso en vivo.' },
    { nombre: 'base', etiqueta: 'Base de datos', ayuda: 'postgres (la que trae Supabase por defecto)' },
    { nombre: 'usuario', etiqueta: 'Usuario', ayuda: 'postgres' },
    { nombre: 'contrasena', etiqueta: 'Contraseña de la base', ayuda: 'Supabase › Project Settings › Database › Database password', secreto: true },
  ],
};
