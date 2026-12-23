/* Worker de LaTeX Local: trabajos en segundo plano.
   Etapa 1: respaldo diario de la base con retención de 7 días.
   Etapa 2: política de commit automático (por_minutos) por proyecto.
   La sincronización con la nube llega con la Etapa 6 sobre esta base. */
import postgres from 'postgres';
import { execFile } from 'node:child_process';
import { mkdirSync, readdirSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { simpleGit } from 'simple-git';
import { correoActivo } from '../../../packages/correo/smtp';
import { iniciarCorreos } from './reuniones';
import { iniciarSync } from './sincronizar';

const sql = postgres(process.env.DATABASE_URL!, { max: 2 });
const RESPALDOS = process.env.LATEX_DATA_DIR ? join(process.env.LATEX_DATA_DIR, 'backups') : '/data/backups';
const PROYECTOS = process.env.LATEX_PROJECTS_DIR ?? '/data/projects';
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
}

/* Commits automáticos: solo agregan commits, nunca reescriben archivos. */
async function commitsAutomaticos(): Promise<void> {
  const filas = await sql`
    SELECT carpeta FROM proyectos
    WHERE archivado_en IS NULL AND auto_commit IN ('por_minutos', 'por_cambios')
  `;
  for (const fila of filas) {
    const carpeta = join(PROYECTOS, String(fila.carpeta));
    try {
      const git = simpleGit({ baseDir: carpeta });
      if (!(await git.checkIsRepo())) continue;
      const resumen = await git.status();
      if (!resumen.files.length) continue;
      const pendientes = await sql`
        SELECT creado_en FROM git_operaciones
        WHERE tipo = 'commit' AND detalle->>'automatico' = 'true'
        ORDER BY creado_en DESC LIMIT 1
      `;
      // por_minutos: como el ciclo corre cada 10 minutos, commit directo.
      // por_cambios: respaldo aquí si el editor no alcanzó a hacerlo.
      await git.add(['-A', '.']);
      await git.commit('[auto] respaldo periódico de cambios', {
        '--author': 'LaTeX Local <local@latex-local.app>',
      });
      await sql`
        INSERT INTO git_operaciones (proyecto_id, tipo, referencia, mensaje, estado, detalle)
        SELECT id, 'commit', '', 'respaldo periódico', 'ok', '{"automatico":true,"origen":"worker"}'::jsonb
        FROM proyectos WHERE carpeta = ${String(fila.carpeta)}
      `;
      void pendientes;
      console.log(`[worker] commit automático en ${String(fila.carpeta)}`);
    } catch (error) {
      console.error(`[worker] commit automático falló en ${String(fila.carpeta)}:`, error instanceof Error ? error.message : error);
    }
  }
}

async function ciclo(): Promise<void> {
  try {
    await respaldoDiario();
    await limpiarAntiguos();
    await commitsAutomaticos();
  } catch (error) {
    console.error('[worker] error en el ciclo:', error instanceof Error ? error.message : error);
  }
}

async function main(): Promise<void> {
  console.log('[worker] LaTeX Local en segundo plano');
  await sql`SELECT 1`; // falla rápido si la base no está lista
  await ciclo();
  iniciarSync();
  if (correoActivo()) iniciarCorreos(sql);
  setInterval(ciclo, 10 * 60 * 1000); // cada 10 minutos: política por_minutos y respaldo diario
}

main().catch((error) => {
  console.error('[worker] no pudo arrancar:', error);
  process.exit(1);
});
