/* Migraciones automáticas en la nube: aplicar el esquema, crear el rol de
   aplicación y registrar a esta instalación como miembro. Todo con las
   credenciales de dueño que el usuario pegó en Ajustes; los secretos generados
   (clave del rol, token del miembro) se devuelven una sola vez a la web. */
import postgres from 'postgres';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cadenaComoApp } from './cadena';

const AQUI = dirname(fileURLToPath(import.meta.url));

export function sqlEsquema(): string {
  // El esquema vive como archivo en infra/sql/nube; también se lo copia la
  // imagen web. Si el archivo no está (paquete instalado solo), se usa la
  // copia embebida mínima de respaldo.
  const candidatos = [
    join(AQUI, '../../../../infra/sql/nube/esquema.sql'),
    join(AQUI, 'esquema.sql'),
  ];
  for (const ruta of candidatos) {
    try {
      return readFileSync(ruta, 'utf8');
    } catch {
      /* siguiente candidato */
    }
  }
  throw new Error('No se encontró infra/sql/nube/esquema.sql en la instalación.');
}

export interface ResultadoMigracion {
  cadenaApp: string;
  miembroId: string;
  token: string;
  proyectoNubeId: string | null;
  pasos: string[];
}

/** Probar conexión antes de tocar nada. */
export async function probar(cadena: string): Promise<{ ok: boolean; detalle: string }> {
  try {
    const sql = postgres(cadena, { max: 1, connect_timeout: 10 });
    const filas = await sql`select version() as v`;
    await sql.end();
    const version = String(filas[0]?.v ?? '');
    return { ok: true, detalle: version.split(',')[0] };
  } catch (error) {
    const detalle = error instanceof Error ? error.message : 'No se pudo conectar';
    return { ok: false, detalle: detalle.replace(/(postgres(?:ql)?:\/\/[^@]+@)/g, 'postgresql://…@') };
  }
}

export interface OpcionesMigrar {
  cadenaDueno: string;
  nombreMiembro: string;
  correoMiembro: string;
  nombreProyecto: string;
  esLider: boolean;
}

/**
 * Aplica el esquema (idempotente), crea el rol latex_app con clave generada
 * y registra a esta instalación como miembro con un token personal.
 * El token se muestra UNA sola vez al líder; la base solo guarda su resumen.
 */
export async function migrar(opciones: OpcionesMigrar): Promise<ResultadoMigracion> {
  const pasos: string[] = [];
  const dueno = postgres(opciones.cadenaDueno, { max: 1, connect_timeout: 15 });

  try {
    await dueno.unsafe(sqlEsquema());
    pasos.push('Esquema de nube aplicado (tablas, registro numerado, políticas RLS).');

    // Clave nueva para el rol de aplicación, generada y fijada en cada conexión
    // del dueño (rota la anterior sin dañar nada).
    const claveApp = randomBytes(24).toString('base64url');
    await dueno.unsafe(`alter role latex_app with login password '${claveApp.replace(/'/g, "''")}'`);
    pasos.push('Rol de aplicación latex_app con clave generada.');

    const urlDueno = new URL(opciones.cadenaDueno);
    const cadenaApp = cadenaComoApp(urlDueno, 'latex_app', claveApp);

    // Miembro de esta instalación (idempotente por correo + nombre).
    const token = randomBytes(32).toString('base64url');
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const existente = await dueno`
      select id from sync_miembros
      where correo = ${opciones.correoMiembro} and desactivado_en is null limit 1
    `;
    let miembroId: string;
    if (existente.length) {
      miembroId = String(existente[0].id);
      await dueno`update sync_miembros set token_hash = ${tokenHash}, nombre = ${opciones.nombreMiembro} where id = ${miembroId}::uuid`;
      pasos.push('Miembro existente actualizado con un token nuevo (el anterior dejó de servir).');
    } else {
      const filas = await dueno`
        insert into sync_miembros (nombre, correo, rol, token_hash)
        values (${opciones.nombreMiembro}, ${opciones.correoMiembro}, ${opciones.esLider ? 'lider' : 'miembro'}, ${tokenHash})
        returning id
      `;
      miembroId = String(filas[0].id);
      pasos.push('Miembro registrado con token personal (se muestra una sola vez).');
    }

    // Proyecto compartido con ese nombre, con el miembro dentro.
    let proyectoNubeId: string | null = null;
    const proyectos = await dueno`select id from sync_proyectos where nombre = ${opciones.nombreProyecto} limit 1`;
    if (proyectos.length) {
      proyectoNubeId = String(proyectos[0].id);
    } else {
      const filas = await dueno`insert into sync_proyectos (nombre) values (${opciones.nombreProyecto}) returning id`;
      proyectoNubeId = String(filas[0].id);
      pasos.push('Proyecto compartido creado en la nube.');
    }
    await dueno`
      insert into sync_miembros_proyectos (miembro_id, proyecto_id)
      values (${miembroId}::uuid, ${proyectoNubeId}::uuid)
      on conflict do nothing
    `;

    return { cadenaApp, miembroId, token, proyectoNubeId, pasos };
  } finally {
    await dueno.end();
  }
}

/** Verifica que la cadena de APLICACIÓN sirve y el miembro ve el proyecto. */
export async function verificarApp(
  cadenaApp: string,
  miembroId: string,
  proyectoNubeId: string
): Promise<{ ok: boolean; detalle: string }> {
  try {
    const sql = postgres(cadenaApp, { max: 1, connect_timeout: 10 });
    await sql.begin(async (tx) => {
      await tx`select set_config('app.miembro_id', ${miembroId}, true)`;
      const filas = await tx`select 1 as ok from sync_proyectos where id = ${proyectoNubeId}::uuid`;
      if (!filas.length) throw new Error('El proyecto compartido no es visible para este miembro.');
    });
    await sql.end();
    return { ok: true, detalle: 'La conexión de aplicación funciona y las políticas RLS dejan ver el proyecto.' };
  } catch (error) {
    const detalle = error instanceof Error ? error.message : 'No se pudo verificar';
    return { ok: false, detalle: detalle.replace(/(postgres(?:ql)?:\/\/[^@]+@)/g, 'postgresql://…@') };
  }
}
