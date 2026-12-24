import { expect, it, vi } from 'vitest';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

vi.mock('@/lib/crypto',()=>({descifrar:()=> 'temporary-token'}));
vi.mock('@/lib/db',()=>import('../src/lib/db'));
vi.mock('@/lib/auth/cambiar-clave',()=>({errorDeSesion:()=>null}));
vi.mock('../src/lib/db',()=>({db:async()=>[{id:'fixture',token_cifrado:'mock'}],cuentaEnCurso:()=>process.env.TEST_TEAM}));
vi.mock('../src/lib/crypto',()=>({descifrar:()=> 'temporary-token'}));

it('limita Git al repo activo y usa solo origin y el SHA revisado en GitHub',async()=>{
  const root=await mkdtemp(join(tmpdir(),'mcp-test-'));
  try {
    vi.stubEnv('LATEX_PROJECTS_DIR',root);
    const team='';
    vi.stubEnv('TEST_TEAM',team);
    const cwd=join(root,team,'same-name');
    await mkdir(cwd,{recursive:true});
    const git=(...args:string[])=>execFileSync('git',args,{cwd,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
    git('init','-b','main');
    git('config','user.name','Test');
    git('config','user.email','test@example.invalid');
    git('config','commit.gpgsign','false');
    git('remote','add','origin','https://github.com/example/test-repo.git');
    await writeFile(join(cwd,'.gitignore'),'.latex-local/\n');
    await writeFile(join(cwd,'main.tex'),'original\n');
    git('add','.');
    git('commit','-m','initial');
    const {gitMcp}=await import('../src/lib/mcp-git');
    const key={id:'fixture',nombre:'Test',correo:'test@example.invalid',proyecto:'same-name',proyectoId:'p',cuenta:team,
      usuarioId:'a',lectura:true,escritura:true,compilar:false,borrador:false,permisos:['git_read','pr']};
    const op=(name:string,args={})=>gitMcp(key,name,args);
    const status=await op('git_status');
    expect(status.status).toBe(200);
    expect((await status.json()).activo).toBe(true);
    expect((await op('git_commit',{message:'blocked'})).status).toBe(403);
    expect((await op('pr_merge')).status).toBe(403);
    await writeFile(join(cwd,'main.tex'),'updated\n');
    expect((await (await op('git_diff')).json()).diff).toContain('+updated');
    key.permisos.push('git_write');
    expect((await op('git_commit',{message:'updated'})).status).toBe(200);
    expect(git('log','-1','--format=%s')).toBe('updated');
    expect((await op('git_pull')).status).toBe(403);
    expect((await op('git_branch',{branch:'../other'})).status).toBe(400);
    const fetch=vi.fn(async(_url:string,_init:RequestInit)=>Response.json({number:1,merged:true}));
    vi.stubGlobal('fetch',fetch);
    expect((await op('pr_create',{head:'author:fork',base:'main',title:'test'})).status).toBe(400);
    expect((await op('pr_create',{head:'changes',base:'main',title:'test'})).status).toBe(200);
    expect(fetch.mock.calls[0][0]).toBe('https://api.github.com/repos/example/test-repo/pulls');
    key.permisos.push('merge','delete','assets');
    const sha=git('rev-parse','HEAD');
    expect((await op('pr_merge',{number:1,sha})).status).toBe(200);
    expect(JSON.parse(String(fetch.mock.calls.at(-1)?.[1].body))).toEqual({sha,merge_method:'merge'});
    git('remote','set-url','origin','https://example.invalid/other/repo.git');
    expect((await op('pr_list')).status).toBe(409);
    expect(fetch).toHaveBeenCalledTimes(2);
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    await rm(root,{recursive:true,force:true});
  }
},20000);
