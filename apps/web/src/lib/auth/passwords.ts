import { hash, verify } from '@node-rs/argon2';
import { randomBytes } from 'node:crypto';

/* Argon2id con 64 MiB de memoria, 3 iteraciones y paralelismo 1. */
const parametros = {
  memorySize: 65536,
  timeCost: 3,
  parallelism: 1,
};

export async function hashClave(clave: string): Promise<string> {
  return hash(clave, parametros);
}

export async function verificarClave(claveHash: string, clave: string): Promise<boolean> {
  try {
    return await verify(claveHash, clave);
  } catch {
    return false;
  }
}

/* Lista corta de claves frecuentes; la comprobación no depende de internet.
   `latexlocal` es la clave inicial de una instalación nueva (PRD 00-25): nadie
   puede elegirla como clave propia, ni al registrarse ni al recuperarla. */
const clavesFrecuentes = new Set([
  '123456', '12345678', '123456789', 'password', 'contraseña', 'contrasena', 'qwerty', '111111',
  '123123', 'abc123', '1234', '12345', '000000', 'iloveyou', '1q2w3e4r', 'qwerty123', '987654321',
  'admin', 'admin123', 'root', 'toor', 'passw0rd', 'miemail', 'latex', 'latextesis', 'tesis', 'latexlocal',
]);

export function validarClave(clave: string): string | null {
  if (typeof clave !== 'string' || clave.length < 10) {
    return 'La clave debe tener al menos 10 caracteres.';
  }
  if (clavesFrecuentes.has(clave.toLowerCase())) {
    return 'Esa clave es demasiado común. Elige otra con letras, números y símbolos.';
  }
  if (/^(.)\1+$/.test(clave)) {
    return 'La clave no puede ser un solo carácter repetido.';
  }
  return null;
}

const alfabeto = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // sin caracteres ambiguos

export function generarRecuperacion(): string {
  const bytes = randomBytes(16);
  return Array.from(bytes, (b) => alfabeto[b % alfabeto.length]).reduce(
    (texto, letra, i) => (i > 0 && i % 4 === 0 ? texto + '-' + letra : texto + letra),
    ''
  );
}

export function generarInvitacion(): string {
  const bytes = randomBytes(12);
  return Array.from(bytes, (b) => alfabeto[b % alfabeto.length]).join('');
}

export function normalizarCorreo(correo: string): string {
  return correo.trim().toLowerCase();
}

export function esCorreoValido(correo: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(correo);
}
