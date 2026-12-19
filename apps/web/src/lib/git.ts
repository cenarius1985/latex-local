import { simpleGit } from 'simple-git';
import { join } from 'node:path';
import { db } from '@/lib/db';
import { cifrar, descifrar } from '@/lib/crypto';

/* Git del lado web: operaciones que solo agregan commits o leen el
   repositorio (ADR-07). Las que reescriben archivos de trabajo van al motor
   (cambiar de rama, volver atrás, traer cambios), que hace instantáneas de
   SafeStore antes y después. */

export const CARPETA_PROYECTOS = process.env.LATEX_PROJECTS_DIR ?? '/data/projects';

export function gitDe(proyecto: string) {
  return simpleGit({ baseDir: join(CARPETA_PROYECTOS, proyecto), timeout: { block: 60000 } });
}

export interface Autor {
  nombre: string;
  correo: string;
}

export interface EntradaLog {
  hash: string;
  autor: string;
  fecha: string;
  mensaje: string;
  /** Archivos que cambió el commit (para restaurar uno en particular). */
  archivos: string[];
}

export async function estado(proyecto: string) {
  const git = gitDe(proyecto);
  const activo = await git.checkIsRepo().catch(() => false);
  if (!activo) return { activo: false };
  // Un repo recién activado no tiene commits: HEAD no es resoluble y el log
  // falla. symbolic-ref sí da la rama aunque la rama esté sin nacer.
  const [rama, resumen, log] = await Promise.all([
    git.raw(['symbolic-ref', '--short', 'HEAD']).catch(() => 'main'),
    git.status(),
    git.log({ maxCount: 1 }).catch(() => null),
  ]);
  return {
    activo: true,
    rama,
    cambios: resumen.files.map((f) => ({ ruta: f.path, codigo: f.working_dir || f.index })),
    total: resumen.files.length,
    ultimo: log?.latest
      ? { hash: log.latest.hash, mensaje: log.latest.message, autor: log.latest.author_name, fecha: log.latest.date }
      : null,
  };
}

export async function historial(proyecto: string, maximo = 40): Promise<EntradaLog[]> {
  /* Un solo `log --name-only`: cada registro empieza con el separador de
     registro (\x1e) y su encabezado va separado por \x1f; las líneas que
     siguen al encabezado son los archivos que cambió ese commit (lo que el
     panel ofrece para restaurar), sin una llamada por commit. */
  const bruto = await gitDe(proyecto).raw([
    'log',
    '-n',
    String(maximo),
    '--name-only',
    '--pretty=format:%x1e%H%x1f%an%x1f%aI%x1f%s',
  ]);
  return bruto
    .split('\u001e')
    .map((bloque) => bloque.replace(/^\r?\n/, '').trim())
    .filter(Boolean)
    .map((bloque) => {
      const lineas = bloque.split('\n');
      const [hash = '', autor = '', fecha = '', mensaje = ''] = (lineas.shift() ?? '').split('\u001f');
      return {
        hash,
        autor,
        fecha,
        mensaje,
        archivos: lineas.map((l) => l.trim()).filter(Boolean),
      };
    });
}

export async function archivoDeCommit(proyecto: string, commit: string, archivo: string): Promise<string> {
  return gitDe(proyecto).show([`${commit}:${archivo}`]);
}

export async function guardarHito(proyecto: string, mensaje: string, autor: Autor, automatico = false) {
  const git = gitDe(proyecto);
  await git.add(['-A', '.']);
  const texto = automatico ? `[auto] ${mensaje}` : mensaje;
  await git.commit(texto, { '--author': `${autor.nombre || 'LaTeX Local'} <${autor.correo || 'local@latex-local.app'}>` });
  await registrar(proyecto, autor, automatico ? 'commit' : 'commit', '', texto, 'ok', { automatico });
  const resumen = await git.status();
  return { ok: true, hash: (await git.revparse(['HEAD'])).slice(0, 10), pendientes: resumen.files.length };
}

export async function ramas(proyecto: string) {
  const git = gitDe(proyecto);
  const lista = await git.branchLocal();
  return lista.all;
}

export async function crearRama(proyecto: string, rama: string, autor: Autor) {
  // Solo crea la referencia: no cambia archivos, así que no necesita motor.
  await gitDe(proyecto).branch([rama]);
  await registrar(proyecto, autor, 'rama', rama, `rama ${rama} creada`, 'ok', {});
  return { ok: true };
}

export async function crearEtiqueta(proyecto: string, nombre: string, mensaje: string, autor: Autor) {
  await gitDe(proyecto).tag([nombre, '-m', mensaje || nombre]);
  await registrar(proyecto, autor, 'etiqueta', nombre, mensaje, 'ok', {});
  return { ok: true };
}

export async function etiquetas(proyecto: string) {
  return gitDe(proyecto).tags();
}

export async function deshacerUltimo(proyecto: string, autor: Autor) {
  // reset --soft conserva los cambios en el directorio: no toca archivos.
  await gitDe(proyecto).reset(['--soft', 'HEAD~1']);
  await registrar(proyecto, autor, 'deshacer', '', 'último commit deshecho, cambios conservados', 'ok', {});
  return { ok: true };
}

export async function compararRama(proyecto: string, rama: string) {
  const git = gitDe(proyecto);
  const resumen = await git.diffSummary(['main...' + rama]);
  return {
    archivos: resumen.files.map((f) => ({
      ruta: f.file,
      inserciones: 'insertions' in f ? f.insertions : 0,
      borrados: 'deletions' in f ? f.deletions : 0,
    })),
    total: resumen.files.length,
  };
}

/* --- Remoto --- */

export interface ConexionGit {
  id: string;
  proveedor: 'local' | 'github' | 'gitea';
  nombre: string;
  url_base: string;
  usuario: string;
}

export async function conexiones(): Promise<Array<Omit<ConexionGit, 'token'>>> {
  const filas = await db<{ id: string; proveedor: 'local' | 'github' | 'gitea'; nombre: string; url_base: string; usuario: string }[]>`
    SELECT id, proveedor, nombre, url_base, usuario FROM conexiones_git ORDER BY creado_en
  `;
  return filas;
}

export async function guardarConexion(proveedor: string, nombre: string, url_base: string, usuario: string, token: string, id?: string) {
  if (id) {
    const existente = await db`SELECT id FROM conexiones_git WHERE id = ${id} LIMIT 1`;
    if (existente.length) {
      if (token) {
        await db`UPDATE conexiones_git SET proveedor = ${proveedor}, nombre = ${nombre}, url_base = ${url_base}, usuario = ${usuario}, token_cifrado = ${cifrar(token, { tabla: 'conexiones_git', columna: 'token_cifrado', id })} WHERE id = ${id}`;
      } else {
        await db`UPDATE conexiones_git SET proveedor = ${proveedor}, nombre = ${nombre}, url_base = ${url_base}, usuario = ${usuario} WHERE id = ${id}`;
      }
      return id;
    }
  }
  const [fila] = await db`
    INSERT INTO conexiones_git (proveedor, nombre, url_base, usuario, token_cifrado)
    VALUES (${proveedor}, ${nombre}, ${url_base}, ${usuario}, ${null})
    RETURNING id
  `;
  const idNuevo = String(fila.id);
  if (token) {
    await db`UPDATE conexiones_git SET token_cifrado = ${cifrar(token, { tabla: 'conexiones_git', columna: 'token_cifrado', id: idNuevo })} WHERE id = ${idNuevo}`;
  }
  return idNuevo;
}

async function urlRemotaConToken(proyecto: string): Promise<string> {
  const git = gitDe(proyecto);
  const remotos = await git.getRemotes(true);
  const origen = remotos.find((r) => r.name === 'origin') ?? remotos[0];
  if (!origen) throw new Error('El proyecto no tiene un remoto configurado. Agrega origin con la URL del repositorio.');
  const url = origen.refs.fetch;
  const filas = await db`SELECT proveedor, token_cifrado, id FROM conexiones_git ORDER BY creado_en DESC LIMIT 1`;
  const fila = filas[0];
  if (!fila?.token_cifrado) return url;
  const token = descifrar(String(fila.token_cifrado), { tabla: 'conexiones_git', columna: 'token_cifrado', id: String(fila.id) });
  if (/^https:\/\/github\.com/.test(url)) return url.replace('https://', `https://x-access-token:${token}@`);
  if (/^https:\/\//.test(url)) return url.replace('https://', `https://oauth2:${token}@`);
  return url;
}

export async function subir(proyecto: string, autor: Autor) {
  const git = gitDe(proyecto);
  const remotos = await git.getRemotes(true);
  if (!remotos.length) throw new Error('Configura primero el remoto en Ajustes › Git.');
  const conToken = await urlRemotaConToken(proyecto);
  const rama = await git.revparse(['--abbrev-ref', 'HEAD']);
  await git.push(conToken, rama);
  await registrar(proyecto, autor, 'push', rama, 'subido al remoto', 'ok', {});
  return { ok: true };
}

export async function agregarRemoto(proyecto: string, url: string) {
  const git = gitDe(proyecto);
  const remotos = await git.getRemotes(true);
  if (remotos.some((r) => r.name === 'origin')) {
    await git.remote(['set-url', 'origin', url]);
  } else {
    await git.addRemote('origin', url);
  }
  return { ok: true };
}

export async function registrar(
  proyecto: string,
  autor: Autor,
  tipo: string,
  referencia: string,
  mensaje: string,
  estado: 'ok' | 'error',
  detalle: Record<string, unknown>
) {
  const filas = await db`SELECT id FROM proyectos WHERE carpeta = ${proyecto} LIMIT 1`;
  await db`
    INSERT INTO git_operaciones (proyecto_id, usuario_id, tipo, referencia, mensaje, estado, detalle)
    SELECT ${filas[0]?.id ?? null}, id, ${tipo}, ${referencia}, ${mensaje}, ${estado},
      ${JSON.stringify({ ...detalle, autor: autor.nombre })}::jsonb
    FROM usuarios WHERE correo = ${autor.correo} LIMIT 1
  `;
}
