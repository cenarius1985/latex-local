/* Bucle de sincronización con la nube (Etapa 6).
   Cada conexión configurada (Neon o Supabase) se procesa según su intervalo
   de sondeo (3–60 s): envía la cola de salida y lee los cambios ajenos. La
   regla de conflicto vive en @latex-local/sync y es la misma en ambas
   direcciones. */
import postgres from 'postgres';
import { createDecipheriv } from 'node:crypto';
import { bytesDeClaveMaestra } from '@latex-local/contracts';
import { empujar, jalar, type ConfiguracionSync } from '@latex-local/sync';

const sqlLocal = postgres(process.env.DATABASE_URL!, { max: 3 });
const DISPOSITIVO = process.env.SYNC_DISPOSITIVO ?? 'local';

/* Descifra las credenciales guardadas por la web (AES-256-GCM, mismo formato
   que src/lib/crypto.ts: 'v1:iv:datos:etiqueta'). La clave maestra se lee con
   la misma regla que la web, definida en @latex-local/contracts. */
function descifrar(guardado: string, id: string): string {
  const [version, iv, datos, etiqueta] = guardado.split(':');
  if (version !== 'v1') throw new Error('Formato de credencial desconocido');
  const clave = Buffer.from(bytesDeClaveMaestra(process.env.APP_ENCRYPTION_KEY!));
  const descifrador = createDecipheriv('aes-256-gcm', clave, Buffer.from(iv, 'base64'));
  descifrador.setAAD(Buffer.from(`conexiones_nube|cadena_cifrada|${id}`, 'utf8'));
  descifrador.setAuthTag(Buffer.from(etiqueta, 'base64'));
  return Buffer.concat([descifrador.update(Buffer.from(datos, 'base64')), descifrador.final()]).toString('utf8');
}

let proximaCorrida = 0;

async function ciclo(): Promise<void> {
  const ahora = Date.now();
  if (ahora < proximaCorrida) return;
  let intervaloMinimo = 5_000;
  try {
    const conexiones = await sqlLocal`
      SELECT id, cadena_cifrada, token_cifrado, miembro_id, intervalo_sondeo_seg
      FROM conexiones_nube LIMIT 1
    `;
    const conexion = conexiones[0];
    if (!conexion) return; // sin nube configurada: nada que hacer
    const intervaloMs = Math.max(3, Math.min(60, Number(conexion.intervalo_sondeo_seg) || 5)) * 1000;
    intervaloMinimo = intervaloMs;
    if (ahora < proximaCorrida) return;
    proximaCorrida = ahora + intervaloMs;

    const cadenaNube = descifrar(String(conexion.cadena_cifrada), String(conexion.id));
    const pares = await sqlLocal`
      SELECT id, nube_id FROM proyectos WHERE archivado_en IS NULL AND nube_id IS NOT NULL
    `;
    const proyectos = new Map(pares.map((p) => [String(p.id), String(p.nube_id)]));
    if (!proyectos.size) return;

    const config: ConfiguracionSync = {
      local: sqlLocal,
      cadenaNube,
      miembroId: String(conexion.miembro_id),
      dispositivoId: DISPOSITIVO,
      proyectos,
    };
    const enviado = await empujar(config);
    const recibido = await jalar(config);
    await sqlLocal`
      UPDATE conexiones_nube
      SET ultimo_envio_en = now(), ultimo_pull_en = now(),
          ultimo_error = ${recibido.error ?? enviado.error}, ultimo_error_en = ${recibido.error || enviado.error ? new Date() : null}
      WHERE id = ${String(conexion.id)}::uuid
    `;
    if (enviado.enviados || recibido.recibidos) {
      console.log(`[sync] enviados ${enviado.enviados}, recibidos ${recibido.recibidos}, conflictos ${recibido.conflictos}`);
    }
  } catch (error) {
    console.error('[sync]', error instanceof Error ? error.message : error);
  } finally {
    void intervaloMinimo;
  }
}

export function iniciarSync(): void {
  setInterval(ciclo, 3_000); // tick corto: cada conexión decide su propio ritmo
  console.log('[sync] bucle de sincronización iniciado');
}
