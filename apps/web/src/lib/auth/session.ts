import { cookies } from 'next/headers';
import { db } from '@/lib/db';
import { sha256hex, tokenAleatorio, firmarToken, verificarTokenFirmado } from '@/lib/crypto';
import { asignado } from './proyecto';

/* Sesiones: el token son 32 bytes aleatorios; la base guarda su resumen
   SHA-256, de modo que un volcado de la base no permite suplantar a nadie.
   Cookie latex_session httpOnly, SameSite=Lax, Secure bajo HTTPS. */
export const COOKIE_SESION = 'latex_session';
export const COOKIE_CSRF = 'latex_csrf';
const DURACION_DIAS = 30;

export interface SesionUsuario {
  invitado: boolean;
  limitado: boolean;
  sesion_id: string;
  usuario_id: string;
  correo: string;
  nombre: string;
  rol_instalacion: 'dueno' | 'miembro';
  /** True mientras la cuenta conserve la clave inicial de la instalación
      (RF-E1-47): hasta cambiarla, la sesión solo sirve para eso y para salir. */
  debe_cambiar_clave: boolean;
}

function segura(): boolean {
  const url = process.env.LATEX_URL ?? '';
  return url.startsWith('https://') || !!process.env.LATEX_LAN_URL?.startsWith('https://');
}

export async function crearSesion(usuarioId: string, agente: string, hashEsperado?: string): Promise<string> {
  const token = tokenAleatorio(32);
  const id = sha256hex(token);
  const creada = await db`
    INSERT INTO sesiones (id, usuario_id, expira_en, agente)
    SELECT ${id}, id, now() + make_interval(days => ${DURACION_DIAS}), ${agente.slice(0, 200)}
    FROM usuarios WHERE id = ${usuarioId} AND desactivado_en IS NULL AND (provisional_hasta IS NULL OR provisional_hasta>now())
      AND (${hashEsperado ?? null}::text IS NULL OR clave_hash = ${hashEsperado ?? null})
    FOR UPDATE RETURNING id
  `;
  if (!creada.length) return '';
  const deposito = await cookies();
  deposito.set(COOKIE_SESION, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: segura(),
    path: '/',
    maxAge: DURACION_DIAS * 24 * 60 * 60,
  });
  return token;
}

export async function sesionActual(): Promise<SesionUsuario | null> {
  const deposito = await cookies();
  const token = deposito.get(COOKIE_SESION)?.value;
  if (!token) return null;
  const id = sha256hex(token);
  const filas = await db`
    SELECT u.invitado, s.id, s.ultimo_uso_en, s.expira_en, u.id AS usuario_id, u.correo, u.nombre, u.rol_instalacion, u.debe_cambiar_clave
    FROM sesiones s JOIN usuarios u ON u.id = s.usuario_id
    WHERE s.id = ${id} AND s.expira_en > now() AND u.desactivado_en IS NULL AND (u.provisional_hasta IS NULL OR u.provisional_hasta>now())

    LIMIT 1
  `;
  const fila = filas[0];
  if (!fila) return null;
  const rol: 'dueno' | 'miembro' = fila.rol_instalacion === 'dueno' ? 'dueno' : 'miembro';
  // Renovación al usarse, con límite de escritura (una vez por día por sesión).
  const ultimo = new Date(fila.ultimo_uso_en);
  if (Date.now() - ultimo.getTime() > 24 * 60 * 60 * 1000) {
    await db`
      UPDATE sesiones
      SET ultimo_uso_en = now(), expira_en = now() + make_interval(days => ${DURACION_DIAS})
      WHERE id = ${id}
    `;
  }
  return {
    invitado: Boolean(fila.invitado),
    limitado: Boolean(fila.invitado),
    sesion_id: String(fila.id),
    usuario_id: String(fila.usuario_id),
    correo: String(fila.correo),
    nombre: String(fila.nombre),
    rol_instalacion: rol,
    debe_cambiar_clave: Boolean(fila.debe_cambiar_clave),
  };
}

export async function exigirSesion(alcance: 'global' | 'lista' | { proyecto: string } = 'global'): Promise<SesionUsuario> {
  const sesion = await sesionActual();
  if (!sesion) throw new Error('NO_SESION');
  if (sesion.debe_cambiar_clave) throw new Error('DEBE_CAMBIAR_CLAVE');
  if (sesion.limitado && alcance === 'global') throw new Error('SIN_PERMISO');
  if (sesion.limitado && typeof alcance === 'object' && !(await asignado(sesion.usuario_id, alcance.proyecto))) {
    throw new Error('SIN_PERMISO');
  }
  return sesion;
}

export async function cerrarSesion(): Promise<void> {
  const deposito = await cookies();
  const token = deposito.get(COOKIE_SESION)?.value;
  if (token) await db`DELETE FROM sesiones WHERE id = ${sha256hex(token)}`;
  deposito.delete(COOKIE_SESION);
}

export async function cerrarTodasLasSesiones(usuarioId: string): Promise<void> {
  await db`DELETE FROM sesiones WHERE usuario_id = ${usuarioId}`;
  const deposito = await cookies();
  deposito.delete(COOKIE_SESION);
}

/* Token de doble envío contra CSRF: el valor vive en una cookie legible y la
   operación debe repetirlo en la cabecera x-csrf; la cookie va firmada con
   una clave derivada de APP_ENCRYPTION_KEY. */
export async function asegurarCsrf(): Promise<string> {
  const deposito = await cookies();
  const existente = deposito.get(COOKIE_CSRF)?.value;
  if (existente) return existente.split('.')[0];
  const valor = tokenAleatorio(16);
  deposito.set(COOKIE_CSRF, `${valor}.${firmarToken(valor)}`, {
    httpOnly: false,
    sameSite: 'lax',
    secure: segura(),
    path: '/',
    maxAge: DURACION_DIAS * 24 * 60 * 60,
  });
  return valor;
}

export async function csrfValido(request: Request): Promise<boolean> {
  const deposito = await cookies();
  const cookie = deposito.get(COOKIE_CSRF)?.value ?? '';
  const [valor, firma] = cookie.split('.');
  const cabecera = request.headers.get('x-csrf') ?? '';
  if (!valor || !firma || !cabecera || cabecera !== valor) return false;
  return verificarTokenFirmado(valor, firma);
}
