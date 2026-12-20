import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes, createHash, timingSafeEqual } from 'node:crypto';
import { bytesDeClaveMaestra } from '@latex-local/contracts';

/* Cifrado en reposo y tokens firmados. La clave maestra vive solo en .env:
   APP_ENCRYPTION_KEY (32 caracteres alfanuméricos, o 32 bytes en base64 como
   en las versiones anteriores). La leen la web y el worker con la misma regla,
   definida una sola vez en @latex-local/contracts. Cada credencial se cifra con
   AES-256-GCM usando como datos autenticados la tabla, la columna y el
   identificador del registro, para que un texto cifrado no se pueda
   trasladar de una columna a otra. */

let maestra: Buffer | null = null;

function claveMaestra(): Buffer {
  if (maestra) return maestra;
  const valor = process.env.APP_ENCRYPTION_KEY;
  if (!valor) {
    throw new Error('APP_ENCRYPTION_KEY no está definida. La genera coordinador.py al preparar el .env.');
  }
  maestra = Buffer.from(bytesDeClaveMaestra(valor));
  return maestra;
}

export interface Aad {
  tabla: string;
  columna: string;
  id: string;
}

export function cifrar(texto: string, aad: Aad): string {
  const iv = randomBytes(12);
  const cifrador = createCipheriv('aes-256-gcm', claveMaestra(), iv);
  cifrador.setAAD(Buffer.from(`${aad.tabla}|${aad.columna}|${aad.id}`, 'utf8'));
  const datos = Buffer.concat([cifrador.update(texto, 'utf8'), cifrador.final()]);
  const etiqueta = cifrador.getAuthTag();
  return `v1:${iv.toString('base64')}:${datos.toString('base64')}:${etiqueta.toString('base64')}`;
}

export function descifrar(guardado: string, aad: Aad): string {
  const [version, iv, datos, etiqueta] = guardado.split(':');
  if (version !== 'v1' || !iv || !datos || !etiqueta) throw new Error('Credencial guardada en formato desconocido.');
  const descifrador = createDecipheriv('aes-256-gcm', claveMaestra(), Buffer.from(iv, 'base64'));
  descifrador.setAAD(Buffer.from(`${aad.tabla}|${aad.columna}|${aad.id}`, 'utf8'));
  descifrador.setAuthTag(Buffer.from(etiqueta, 'base64'));
  return Buffer.concat([descifrador.update(Buffer.from(datos, 'base64')), descifrador.final()]).toString('utf8');
}

/* La firma de los tokens de doble envío se deriva de la misma clave maestra,
   para que el usuario administre un solo secreto. */
function claveFirma(): Buffer {
  return Buffer.from(hkdfSync('sha256', claveMaestra(), Buffer.from('latex-local'), Buffer.from('firma-csrf'), 32));
}

export function sha256hex(valor: string): string {
  return createHash('sha256').update(valor, 'utf8').digest('hex');
}

export function firmarToken(valor: string): string {
  return createHmac('sha256', claveFirma()).update(valor, 'utf8').digest('hex');
}

export function verificarTokenFirmado(valor: string, firma: string): boolean {
  const esperada = firmarToken(valor);
  const recibida = Buffer.from(firma);
  if (esperada.length !== recibida.length) return false;
  return timingSafeEqual(Buffer.from(esperada), recibida);
}

export function tokenAleatorio(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}
