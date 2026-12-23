// Ejecutar desde la raíz con node scripts/test-equipo.cjs.
// Las rutas usan una base temporal sin datos del usuario. Se simulan sesión, CSRF y correo.
process.env.TSX_TSCONFIG_PATH = require('node:path').resolve('apps/web/tsconfig.json');
require('tsx/cjs');
const { execFileSync } = require('node:child_process');
const { setTimeout: pausa } = require('node:timers/promises');
const assert = require('node:assert/strict');
const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8' }).trim();
async function probar() {
  const password = crypto.randomUUID();
  const idDocker = docker(
    'run',
    '--rm',
    '-d',
    '-e',
    'POSTGRES_PASSWORD=' + password,
    '-p',
    '127.0.0.1::5432',
    'postgres:17',
  );
  assert.match(idDocker, /^[0-9a-f]{64}$/);
  try {
    const puerto = docker('port', idDocker, '5432/tcp').split(':').pop();
    assert.match(puerto, /^[0-9]+$/);
    Object.assign(process.env, {
      DATABASE_URL: 'postgres://postgres:' + password + '@127.0.0.1:' + puerto + '/postgres',
      LATEX_SMTP_ACTIVO: '0',
      LATEX_LAN_URL: '',
      ENGINE_URL: 'http://127.0.0.1:1',
      LATEX_ENGINE_TOKEN: '',
    });
    for (let i = 0; i < 50; i++) {
      try {
        docker('exec', idDocker, 'pg_isready', '-h', '127.0.0.1', '-U', 'postgres');
        break;
      } catch {
        await pausa(300);
      }
    }
    execFileSync(process.execPath, ['scripts/migrate.mjs'], { cwd: 'apps/web' });

    require('../apps/web/src/lib/auth/session');
    const { db } = require('../apps/web/src/lib/db');

    let actor;
    require.cache[require.resolve('../apps/web/src/lib/auth/session')].exports = {
      sesionActual: async () => actor,
      COOKIE_SESION: 'latex_session',
      exigirSesion: async () => actor,
      csrfValido: async () => true,
      crearSesion: async () => {},
      asegurarCsrf: async () => {},
    };
    const { GET, POST } = require('../apps/web/src/app/api/reuniones/route');
    const get = async (query = '') => {
      const res = await GET(new Request('http://localhost/' + query));
      const data = await res.json();
      assert.equal(res.status, 200, JSON.stringify(data));
      return data;
    };
    const post = async (d, status = 200, handler = POST) => {
      const res = await handler(
        new Request('http://localhost/', { method: 'POST', body: JSON.stringify(d) }),
      );
      const val = await res.json();
      assert.equal(res.status, status, JSON.stringify(val));
      return val;
    };

    const team = [];
    for (let i = 0; i < 3; i++) {
      const [u] =
        await db`insert into usuarios(correo,clave_hash) values(${crypto.randomUUID() + '@example.org'},'x') returning id`;
      team.push({
        nombre: 'Test',
        usuario_id: u.id,
        rol_instalacion: i === 0 ? 'dueno' : 'miembro',
        limitado: i !== 0,
      });
    }
    const [a, b, c] = team;
    await db`update usuarios set rol_instalacion='dueno' where id=${a.usuario_id}`;
    const p = await db.begin(async (tx) => {
      await tx`select set_config('app.usuario_id',${a.usuario_id},true)`;
      const [p] =
        await tx`insert into proyectos(nombre,carpeta) values('demo',${crypto.randomUUID()}) returning id`;
      await tx`insert into proyecto_miembros(usuario_id,proyecto_id) values(${b.usuario_id},${p.id})`;
      return p.id;
    });
    const inv = require('../apps/web/src/app/api/colaboradores/route').POST;
    const reg = require('../apps/web/src/app/api/auth/registro/route').POST;
    const proyecto = (await db`select carpeta from proyectos where id=${p}`)[0].carpeta;
    const correo = crypto.randomUUID() + '@example.org';
    actor = a;
    const { codigo } = await post({ correo, proyecto }, 200, inv);
    assert.ok(codigo);
    const clave = crypto.randomUUID();
    await post({ correo: 'wrong@example.org', clave, invitacion: codigo }, 403, reg);
    await post({ correo, clave, invitacion: codigo }, 200, reg);
    await post({ correo, clave, invitacion: codigo }, 403, reg);
    const [nuevo] =
      await db`select id as usuario_id,rol_instalacion,invitado from usuarios where correo=${correo}`;
    assert.ok(nuevo.invitado);
    assert.equal((await post({ correo, proyecto }, 200, inv)).asignado, true);
    actor = nuevo;
    assert.equal((await get()).proyectos.length, 1);
    const config = {
      dates: ['2032-10-15'],
      timeStart: '10:00',
      timeEnd: '11:00',
      timezone: 'UTC',
      slotMinutes: 30,
    };
    const { id } = await post({ accion: 'crear', titulo: 'Prueba', proyecto: p, config });
    actor = c;
    assert.equal((await get()).reuniones.length, 0);
    await post({ accion: 'cancelar', id }, 403);
    actor = b;
    assert.equal((await get('?avisos=1')).avisos[0].id, id);
    const horario = '2032-10-15T10:00:00.000Z';
    await post({ accion: 'responder', id, bloques: [horario] });
    assert.equal((await get('?avisos=1')).avisos.length, 0);
    await post({ accion: 'confirmar', id, horario }, 403);
    actor = nuevo;
    assert.equal((await get()).reuniones[0].respuestas.length, 1);
    await post({ accion: 'confirmar', id, horario });
    actor = b;
    assert.equal((await get('?avisos=1')).avisos[0].id, id);
    await post({ accion: 'visto', id, estado: 'confirmada' });
    assert.equal((await get('?avisos=1')).avisos.length, 0);
    actor = a;
    const keys = require('../apps/web/src/app/api/claves-api/route');
    const { accesoPorClave } = require('../apps/web/src/lib/auth/api-key');
    const { clave: apiKey } = await post({ nombre: 'test', proyecto }, 200, keys.POST);
    const req = new Request('http://localhost/', { headers: { authorization: 'Bearer ' + apiKey } });
    assert.equal((await accesoPorClave(req)).proyecto, proyecto);
    const key = (await (await keys.GET()).json()).claves[0];
    assert.ok(!JSON.stringify(key).includes(apiKey));
    const terminal = require('../apps/web/src/app/api/terminal/[...ruta]/route');
    assert.equal(
      (await terminal.GET(req, { params: { ruta: ['files', '.latex-local', 'history'] } })).status,
      400,
    );
    await post({ id: key.id }, 200, keys.DELETE);
    assert.equal(await accesoPorClave(req), null);
    actor = b;
    await post({ nombre: 'test', proyecto }, 403, keys.POST);
    actor = a;
    const email = crypto.randomUUID() + '@example.org';
    const alta = { correo: email, proyecto, modo: 'provisional' };
    const temp = await post(alta, 200, inv);
    assert.ok(temp.clave);
    assert.ok(!(await post(alta, 200, inv)).clave);
    const [user] =
      await db`select id, debe_cambiar_clave, provisional_hasta>now() as vigente from usuarios where correo=${email}`;
    assert.ok(user.vigente && user.debe_cambiar_clave);
    await db`update usuarios set provisional_hasta=now()-interval '1 day' where id=${user.id}`;
    const nuevoIngreso = await post(alta, 200, inv);
    assert.ok(nuevoIngreso.clave && nuevoIngreso.clave !== temp.clave);
    const sid = crypto.randomUUID();
    await db`insert into sesiones (id,usuario_id,expira_en) values(${sid},${user.id},now()+interval '1 day')`;
    actor = { usuario_id: user.id, sesion_id: sid, invitado: true, debe_cambiar_clave: true };
    const cambio = require('../apps/web/src/app/api/auth/cambiar-clave/route').POST;
    const clave2 = crypto.randomUUID();
    const resp = await post({ actual: nuevoIngreso.clave, nueva: clave2, confirmacion: clave2 }, 200, cambio);
    assert.equal(resp.salir, true);
    assert.equal((await db`select * from sesiones where usuario_id=${user.id}`).length, 0);
    actor = a;
    assert.ok(!(await post(alta, 200, inv)).clave);
    const [updated] = await db`select clave_hash from usuarios where id=${user.id}`;
    assert.ok(await require('../apps/web/src/lib/auth/passwords').verificarClave(updated.clave_hash, clave2));
    Object.assign(process.env, {
      LATEX_SMTP_ACTIVO: '1',
      LATEX_URL: 'https://editor.example.org',
      SMTP_HOST: 'localhost',
      SMTP_USER: 'test@example.org',
      SMTP_PASS: crypto.randomUUID(),
    });
    const { procesarCorreo } = require('../apps/worker/src/reuniones');
    const cola = await post({ accion: 'crear', titulo: 'Demo', proyecto: p, config });
    assert.equal(cola.correos, 3);
    const enviados = [];
    await Promise.all([1, 2, 3, 4].map(() => procesarCorreo(db, async (m) => enviados.push(m))));
    assert.equal(new Set(enviados.map((m) => m.to.address)).size, 3);
    assert.ok(enviados.every((m) => m.text.includes(cola.id)));
    console.log('OK MCP, permisos, revocacion, provisional, caducidad, cambio, logout y SMTP simulado');
    await db.end();
    console.log(
      'OK: invitacion local, correo, registro unico, aislamiento, convocatoria, respuesta, confirmacion y campana',
    );
  } finally {
    docker('stop', idDocker);
  }
}
probar().catch((e) => {
  console.error(e);
  process.exit(1);
});
