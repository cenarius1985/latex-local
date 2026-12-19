// Ejecuta las migraciones SQL numeradas en orden. Cada archivo se aplica una
// sola vez y queda registrado en _migraciones. Se ejecuta al iniciar el
// contenedor web (compose) o a mano: npm run migrate.
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';

const aqui = dirname(fileURLToPath(import.meta.url));
const carpeta = join(aqui, '..', 'migrations');
const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL no está definida.');
  process.exit(1);
}
const sql = postgres(url, { max: 1 });
await sql`CREATE TABLE IF NOT EXISTS _migraciones (nombre text PRIMARY KEY, aplicada_en timestamptz NOT NULL DEFAULT now())`;
const aplicadas = new Set((await sql`SELECT nombre FROM _migraciones`).map((r) => r.nombre));
const archivos = readdirSync(carpeta).filter((f) => f.endsWith('.sql')).sort();
let cambios = 0;
for (const archivo of archivos) {
  if (aplicadas.has(archivo)) continue;
  const contenido = readFileSync(join(carpeta, archivo), 'utf8');
  await sql.begin(async (tx) => {
    await tx.unsafe(contenido);
    await tx`INSERT INTO _migraciones (nombre) VALUES (${archivo})`;
  });
  console.log('aplicada:', archivo);
  cambios++;
}
await sql.end();
console.log(cambios ? `Migraciones aplicadas: ${cambios}.` : 'El esquema ya está al día.');
