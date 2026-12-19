/* Worker de LaTeX Local: trabajos en segundo plano.
   Etapa 1: respaldo diario de la base de datos y latido para comprobar que
   vive. Las sincronizaciones con la nube y los commits automáticos llegan
   con las Etapas 2 y 6 sobre esta misma base. */
import postgres from 'postgres';
import { execFile } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const sql = postgres(process.env.DATABASE_URL!, { max: 2 });
const RESPALDOS = process.env.LATEX_DATA_DIR ? join(process.env.LATEX_DATA_DIR, 'backups') : '/data/backups';
const RETENCION = 7; // respaldos diarios conservados

function ejecutar(comando: string, argumentos: string[]): Promise<void> {
  return new Promise((resolver, rechazar) => {
    execFile(comando, argumentos, { timeout: 10 * 60 * 1000 }, (error) => (error ? rechazar(error) : resolver()));
  });
}

let ultimoRespaldo = '';

async function respaldoDiario(): Promise<void> {
  const hoy = new Date().toISOString().slice(0, 10);
  if (hoy === ultimoRespaldo) return;
  mkdirSync(RESPALDOS, { recursive: true });
  const destino = join(RESPALDOS, `base-${hoy}.sql`);
  const url = new URL(process.env.DATABASE_URL!);
  await ejecutar('pg_dump', [
    '-h', url.hostname,
    '-p', url.port || '5432',
    '-U', decodeURIComponent(url.username),
    '-d', url.pathname.slice(1),
    '-f', destino,
  ]);
  ultimoRespaldo = hoy;
  console.log(`[worker] respaldo diario listo: ${destino}`);
}

async function limpiarAntiguos(): Promise<void> {
  const { readdirSync, unlinkSync, statSync } = await import('node:fs');
  let archivos: string[];
  try {
    archivos = readdirSync(RESPALDOS).filter((f) => f.startsWith('base-') && f.endsWith('.sql')).sort();
  } catch {
    return;
  }
  for (const archivo of archivos.slice(0, Math.max(0, archivos.length - RETENCION))) {
    try {
      unlinkSync(join(RESPALDOS, archivo));
      console.log(`[worker] respaldo antiguo eliminado: ${archivo}`);
    } catch {
      /* ocupado por otra cosa */
    }
  }
  void statSync;
}

async function ciclo(): Promise<void> {
  try {
    await respaldoDiario();
    await limpiarAntiguos();
  } catch (error) {
    console.error('[worker] error en el ciclo:', error instanceof Error ? error.message : error);
  }
}

async function main(): Promise<void> {
  console.log('[worker] LaTeX Local en segundo plano');
  await sql`SELECT 1`; // falla rápido si la base no está lista
  await ciclo();
  setInterval(ciclo, 60 * 60 * 1000); // cada hora; el respaldo se hace una vez al día
}

main().catch((error) => {
  console.error('[worker] no pudo arrancar:', error);
  process.exit(1);
});
