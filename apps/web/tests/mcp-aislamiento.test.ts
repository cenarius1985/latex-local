import { it, expect, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { db } from '../src/lib/db';
import * as panel from '../src/app/api/proyectos/[nombre]/mcp/route';
import * as api from '../src/app/api/terminal/[...ruta]/route';
import { perfil, variable } from '../src/features/mcp/perfil';

const { session, auth } = vi.hoisted(() => {
  const session = { usuario_id:'', nombre:'Test', cuenta_id:'', rol_instalacion:'dueno', limitado:false };
  return {session, auth:()=>({exigirSesion:async()=>session, identidadActual:async()=>session, csrfValido:()=>true})};
});

vi.mock('@/lib/auth/session',auth);
vi.mock('../src/lib/auth/session',auth);
vi.mock('@/features/mcp/permisos',()=>import('../src/features/mcp/permisos'));
vi.mock('@/lib/mcp-operaciones',()=>import('../src/lib/mcp-operaciones'));
vi.mock('@/lib/db',()=>import('../src/lib/db'));
vi.mock('@/lib/crypto',()=>import('../src/lib/crypto'));
vi.mock('@/lib/engine',()=>import('../src/lib/engine'));
vi.mock('@/lib/auth/api-key',()=>import('../src/lib/auth/api-key'));
vi.mock('@/lib/auth/revision',()=>import('../src/lib/auth/revision'));
vi.mock('@/lib/auth/cambiar-clave',()=>({errorDeSesion:()=>null}));
vi.mock('@/i18n/respuestas',()=>import('../src/i18n/respuestas'));

it('genera perfiles independientes sin credenciales',()=>{
  const a=randomUUID(), b=randomUUID();
  for(const cliente of ['Codex','Cursor','Claude Code']) {
    const generar=(id:string)=>perfil(id,'C:/Test folder/mcp.py','https://example.invalid',cliente);
    expect(generar(a).nombre).not.toEqual(generar(b).nombre);
    expect(generar(a).texto).toContain(variable(a));
    expect(generar(a).texto).not.toContain('lx_');
  }
});

// Solo para PostgreSQL desechable con migraciones aplicadas.
const url=process.env.MCP_TEST_DB;
it.skipIf(!url)('aísla proyectos, propietarios y borradores y revalida cada solicitud',async()=>{
  if(!url || url!==process.env.DATABASE_URL || !/^postgres(?:ql)?:\/\/\w+@127\.0\.0\.1:\d+\/mcp_test_\w+$/.test(url)) throw Error('DB');
  const slug='p-'+randomUUID();
  const user=async (guest=false)=>(await db`INSERT INTO usuarios(correo,clave_hash,rol_instalacion,invitado,debe_cambiar_clave)
    VALUES (${randomUUID()+'@example.invalid'},'test',${guest?'miembro':'dueno'},${guest},false) RETURNING id`)[0].id;
  const a=await user(), b=await user(), guest=await user(true);
  session.usuario_id=a;
  const [{id:p}]=await db.begin(async tx=>{
    await tx`SELECT set_config('app.usuario_id',${a},true)`;
    return tx`INSERT INTO proyectos(nombre,carpeta) VALUES (${slug},${slug}),(${slug+'x'},${slug+'x'}) RETURNING id`;
  });
  await db`INSERT INTO proyecto_miembros(proyecto_id,usuario_id) VALUES (${p},${guest})`;
  const call=(method:'GET'|'POST'|'DELETE'|'PATCH',body?:object,nombre=slug)=>panel[method](
    new Request('http://localhost/',{method,body:JSON.stringify(body)}),{params:Promise.resolve({nombre})});
  const create=async(opts={})=>{
    const r=await call('POST',{nombre:'test',lectura:true,escritura:false,compilar:false,dias:3,limite:12,...opts});
    expect(r.status).toBe(201);
    return r.json();
  };
  const motor=vi.fn(async (_url:string,_init:RequestInit)=>Response.json({success:true,log:'private'}));
  vi.stubGlobal('fetch',motor);
  const use=(key:string,method:'GET'|'PUT'|'POST'='GET',path='files/main.tex')=>api[method](
    new Request('http://localhost/',{method,headers:{Authorization:'Bearer '+key,'x-latex-cuenta':randomUUID()},
      body:method==='GET'?undefined:JSON.stringify({content:'private',revision:'missing',proyecto:'other'})}),
    {params:Promise.resolve({ruta:path.split('/')})});
  const ops=(key:string, op:string, args={})=>api.POST(
    new Request('http://localhost/',{method:'POST',headers:{Authorization:'Bearer '+key},body:JSON.stringify(args)}),
    {params:Promise.resolve({ruta:['ops',op]})});
  const k=await create();
  for(const op of ['git_push','pr_merge','delete','upload','review_approve'])
    expect((await ops(k.clave,op)).status).toBe(403);
  expect((await call('POST',{proyecto:'other'})).status).toBe(403);
  expect((await call('DELETE',{id:k.id},slug+'x')).status).toBe(404);
  expect((await (await call('GET',undefined,slug+'x')).json()).claves).toEqual([]);
  expect((await use(k.clave,'PUT')).status).toBe(403);
  expect((await use(k.clave,'POST','compile')).status).toBe(403);
  expect((await use(k.clave,'GET','files/../other')).status).toBe(400);
  expect(motor).not.toHaveBeenCalled();
  expect((await use(k.clave)).status).toBe(200);
  expect(motor.mock.calls[0][0]).toContain('/projects/'+slug+'/files/main.tex');
  session.usuario_id=b;
  expect((await (await call('GET')).json()).claves).toEqual([]);
  expect((await call('DELETE',{id:k.id})).status).toBe(404);
  session.usuario_id=guest;
  session.rol_instalacion='miembro';
  session.limitado=true;
  expect((await call('POST',{lectura:true,escritura:true,permisos:['git_read']})).status).toBe(403);
  const draft=await create({escritura:true,permisos:['assets','pr','delete']});
  expect((await use(draft.clave)).status).toBe(401);
  expect((await call('PATCH',{id:draft.id})).status).toBe(403);
  Object.assign(session,{usuario_id:a,rol_instalacion:'dueno',limitado:false});
  expect((await call('PATCH',{id:draft.id})).status).toBe(200);
  expect((await use(draft.clave,'PUT')).status).toBe(200);
  expect(motor.mock.calls.at(-1)?.[1].headers).toMatchObject({'x-draft-user':guest,'x-draft-project':p});
  const image={path:'figures/test.png',revision:'missing',base64:'iVBORw0KGgo='};
  expect((await ops(draft.clave,'upload',image)).status).toBe(200);
  const [endpoint,upload]=motor.mock.calls.at(-1)!;
  expect(endpoint).toContain('/projects/'+slug+'/assets?path=figures%2Ftest.png&revision=missing');
  expect(upload.headers).toMatchObject({'x-draft-user':guest,'x-draft-project':p});
  expect(upload.body).toBeInstanceOf(FormData);
  expect((await ops(draft.clave,'delete',{path:'figures/test.png',revision:'a'.repeat(64)})).status).toBe(200);
  expect(motor.mock.calls.at(-1)?.[1].method).toBe('DELETE');
  expect((await ops(draft.clave,'upload',{...image,path:'../other/test.png'})).status).toBe(400);
  expect((await ops(draft.clave,'upload',{...image,path:'file.tex'})).status).toBe(400);
  expect((await ops(draft.clave,'delete',{path:'config.json',revision:'a'.repeat(64)})).status).toBe(400);
  expect((await ops(draft.clave,'pr_create')).status).toBe(403);
  expect((await ops(draft.clave,'git_commit')).status).toBe(403);
  expect((await ops(draft.clave,'review_submit',{title:'Test',role:'dueno',user:a})).status).toBe(200);
  expect(JSON.parse(String(motor.mock.calls.at(-1)?.[1].body))).toMatchObject({user:guest,role:'miembro',project:p});
  await db`DELETE FROM proyecto_miembros WHERE usuario_id=${guest} AND proyecto_id=${p}`;
  expect((await use(draft.clave)).status).toBe(401);
  const w=await create({escritura:true});
  expect((await ops(w.clave,'folder',{path:'figures'})).status).toBe(200);
  expect((await ops(w.clave,'upload',image)).status).toBe(403);
  expect((await ops(w.clave,'delete',image)).status).toBe(403);
  expect((await use(w.clave,'PUT','files/config.json')).status).toBe(403);
  expect((await use(w.clave,'PUT')).status).toBe(200);
  const [dest,options]=motor.mock.calls.at(-1)!;
  expect(dest).toContain('/projects/'+slug+'/files/main.tex');
  expect(options.headers).not.toHaveProperty('x-draft-user');
  expect(JSON.parse(String(options.body))).toEqual({content:'private',revision:'missing'});
  const c=await create({lectura:false,compilar:true});
  expect((await use(c.clave)).status).toBe(403);
  expect(await (await use(c.clave,'POST','compile')).json()).toEqual({success:true});
  const q=await create({limite:1});
  expect((await Promise.all([use(q.clave),use(q.clave)])).map(r=>r.status).sort()).toEqual([200,429]);
  await db`UPDATE claves_api SET vence_en=now() WHERE id=${q.id}`;
  expect((await use(q.clave)).status).toBe(401);
  expect((await call('DELETE',{id:k.id})).status).toBe(200);
  expect((await use(k.clave)).status).toBe(401);
  const list=await (await call('GET')).json();
  expect(list.eventos).toContainEqual(expect.objectContaining({accion:'write',archivo:'main.tex',estado:200}));
  expect(JSON.stringify(list)).not.toContain('private');
  expect(JSON.stringify(list)).not.toContain(k.clave);
  await db`UPDATE usuarios SET desactivado_en=now() WHERE id=${a}`;
  expect((await use(c.clave)).status).toBe(401);
  vi.unstubAllGlobals();
  await db.end();
},20000);
