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

// Credenciales efímeras por proceso y origen. Nunca se guardan en las URL de Git.
async function sincronizar(proyecto: string, accion: 'fetch' | 'push') {
  if (!proyecto || /[\\/\x00-\x1f]/.test(proyecto) || ['.', '..'].includes(proyecto)) {
    throw new Error('Nombre de proyecto inválido.');
  }
  const repo = gitDe(proyecto);
  const origen = (await repo.getRemotes(true)).find(r => r.name === 'origin');
  if (!origen) throw new Error('Configura primero el remoto origin.');
  const url = origen.refs.fetch;
  const destino = new URL(url);
  const giteaLocal = destino.origin === 'http://gitea:3000';
  if ((!giteaLocal && destino.protocol !== 'https:') || destino.username || destino.password || destino.search || destino.hash) {
    throw new Error('Configura una URL HTTPS sin credenciales en origin.');
  }
  const rama = (await repo.raw(['symbolic-ref', '--short', 'HEAD'])).trim();
  const ref = 'refs/remotes/origin/' + rama;
  const github = destino.origin === 'https://github.com';
  const proveedor = github ? 'github' : 'gitea';
  const filas = await db`SELECT url_base, token_cifrado, id FROM conexiones_git
    WHERE proveedor = ${proveedor} AND token_cifrado IS NOT NULL ORDER BY creado_en DESC`;
  const fila = filas.find(f => github || (f.url_base && String(f.url_base).replace(/\/+$/, '') === destino.origin));
  const env: Record<string, string> = {
    GIT_TERMINAL_PROMPT: '0', GIT_CONFIG_COUNT: '2',
    GIT_CONFIG_KEY_0: 'http.followRedirects', GIT_CONFIG_VALUE_0: 'false',
    GIT_CONFIG_KEY_1: 'credential.helper', GIT_CONFIG_VALUE_1: '',
  };
  if (fila && !giteaLocal) {
    const token = descifrar(String(fila.token_cifrado), { tabla: 'conexiones_git', columna: 'token_cifrado', id: String(fila.id) });
    env.GIT_CONFIG_COUNT = '3';
    env.GIT_CONFIG_KEY_2 = 'http.' + destino.origin + '/.extraHeader';
    env.GIT_CONFIG_VALUE_2 = 'Authorization: Basic ' + Buffer.from((github ? 'x-access-token:' : 'oauth2:') + token).toString('base64');
  }
  const git = transporteGit(join(CARPETA_PROYECTOS, proyecto), env);
  try {
    if (accion === 'push') {
      await git.push(url, rama);
    } else {
      await git.raw(['fetch', '--no-tags', '--no-recurse-submodules', '--no-write-fetch-head',
        url, '+refs/heads/' + rama + ':' + ref]);
    }
  } catch {
    throw new Error('Git no pudo conectar con el remoto. Revisa origin, la rama y los permisos del token en Ajustes → Git.');
  }
  return { rama, commit: accion === 'fetch' ? (await git.revparse([ref])).trim() : '' };
}

// Lista cerrada para este transporte. No se acepta configuración del cliente.
export function transporteGit(baseDir: string, env: Record<string, string>) {
  return simpleGit({
    baseDir,
    timeout: { block: 60000 },
    allowEnvironment: Object.keys(env),
    allowConfig: ['credential.helper', 'http.followredirects', ...(env.GIT_CONFIG_KEY_2 ? [env.GIT_CONFIG_KEY_2] : [])],
  }).env({ PATH: process.env.PATH, HOME: process.env.HOME, ...env });
}

export function descargar(proyecto: string) {
  return sincronizar(proyecto, 'fetch');
}

export async function subir(proyecto: string, autor: Autor) {
  const { rama } = await sincronizar(proyecto, 'push');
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
