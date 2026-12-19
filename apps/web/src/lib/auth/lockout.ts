import { db } from '@/lib/db';

/* Bloqueo por intentos fallidos (RF-E1-04): 5 intentos fallidos en 15
   minutos bloquean el acceso durante 15 minutos, por cuenta y por dirección. */
const VENTANA_MINUTOS = 15;
const INTENTOS_MAXIMOS = 5;

export async function estaBloqueado(clave: string): Promise<boolean> {
  const filas = await db`
    SELECT bloqueado_hasta FROM bloqueos_login
    WHERE clave = ${clave} AND bloqueado_hasta > now() LIMIT 1
  `;
  return filas.length > 0;
}

export async function registrarFallo(clave: string): Promise<void> {
  await db`
    INSERT INTO bloqueos_login (clave, intentos, ultimo_intento_en)
    VALUES (${clave}, 1, now())
    ON CONFLICT (clave) DO UPDATE SET
      intentos = CASE
        WHEN bloqueos_login.ultimo_intento_en < now() - make_interval(mins => ${VENTANA_MINUTOS}) THEN 1
        ELSE bloqueos_login.intentos + 1 END,
      ultimo_intento_en = now(),
      bloqueado_hasta = CASE
        WHEN (CASE
          WHEN bloqueos_login.ultimo_intento_en < now() - make_interval(mins => ${VENTANA_MINUTOS}) THEN 1
          ELSE bloqueos_login.intentos + 1 END) >= ${INTENTOS_MAXIMOS}
        THEN now() + make_interval(mins => ${VENTANA_MINUTOS})
        ELSE bloqueos_login.bloqueado_hasta END
  `;
}

export async function limpiarFallos(clave: string): Promise<void> {
  await db`DELETE FROM bloqueos_login WHERE clave = ${clave}`;
}

export async function minutosRestantes(clave: string): Promise<number> {
  const filas = await db`
    SELECT EXTRACT(EPOCH FROM (bloqueado_hasta - now()))/60 AS minutos
    FROM bloqueos_login WHERE clave = ${clave} AND bloqueado_hasta > now() LIMIT 1
  `;
  return filas[0] ? Math.ceil(Number(filas[0].minutos)) : 0;
}
