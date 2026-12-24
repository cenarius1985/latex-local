import { lstat, readFile, realpath } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { AccesoApi } from './auth/api-key';
import { db } from './db';
import { descifrar } from './crypto';
import { engineFetch } from './engine';
import { CARPETA_PROYECTOS, gitDe, guardarHito, subir, descargar, historial, estado, ramas, registrar } from './git';

const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const invalid=()=>reply({detail:'Solicitud no válida'},400);
const deny=()=>reply({detail:'Permiso insuficiente'},403);
const branch=(v:unknown):v is string=>typeof v==='string' && v.length<=160 &&
  v.split('/').every(x=>/^[A-Za-z0-9_][A-Za-z0-9_.-]*$/.test(x)&& !x.includes('..')&&!x.endsWith('.')&&!x.endsWith('.lock')) && v!=='HEAD';
const sha=(v:unknown):v is string=>typeof v==='string' && /^[a-f0-9]{40}$/.test(v);
type Input=Record<string,unknown>;
const text=(s:unknown,max:number):s is string=>typeof s==='string'&&!!s.trim()&&s.length<=max&&!s.includes('\0');

// Nunca se acepta un repositorio, URL o token del asistente.
async function pullRequest(project:string,op:string,d:Input) {
  const origin=(await gitDe(project).getRemotes(true)).find(r=>r.name==='origin')?.refs.fetch;
  const path=origin?.match(/^https:\/\/github\.com\/([a-zA-Z0-9-]+\/[a-zA-Z0-9_.-]+?)(?:\.git)?$/);
  if(!path || !branch(path[1])) return reply({detail:'Se requiere origin de GitHub por HTTPS.'},409);
  const [key]=await db`SELECT token_cifrado,id FROM conexiones_git WHERE proveedor='github'
    AND token_cifrado IS NOT NULL ORDER BY creado_en DESC LIMIT 1`;
  if(!key)return deny();
  const token=descifrar(key.token_cifrado,{tabla:'conexiones_git',columna:'token_cifrado',id:String(key.id)});
  async function github(suffix:string,method='GET',data?:object){
    const response=await fetch('https://api.github.com/repos/'+path![1]+'/pulls'+suffix,{
      method,headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','Content-Type':'application/json'},
      body:data&&JSON.stringify(data),redirect:'error',signal:AbortSignal.timeout(30000),cache:'no-store'
    });
    if(!response.ok) return reply({detail:'GitHub rechazó la operación.'},response.status);
    const value=await response.json();
    if(op==='pr_merge')return reply({merged:value.merged,sha:value.sha},value.merged?200:409);
    if(op==='pr_approve')return reply({state:value.state});
    const summary=(r:Record<string,any>)=>({number:r.number,title:r.title,state:r.state,url:r.html_url,
      head:r.head?.ref,sha:r.head?.sha,base:r.base?.ref,mergeable:r.mergeable,merged:r.merged});
    return reply(Array.isArray(value)?{pulls:value.map(summary)}:summary(value));
  }
  if(op==='pr_list')return github('?state=open&per_page=50');
  if(op==='pr_create'){
    if(!text(d.title,180)||!branch(d.head)||!branch(d.base)||d.base===d.head)return invalid();
    return github('','POST',{head:d.head,base:d.base,title:d.title,body:text(d.body,10000)?d.body:''});
  }
  if(typeof d.number!=='number'||!Number.isSafeInteger(d.number)||d.number<1)return invalid();
  const suffix='/'+d.number;
  if(op==='pr_get')return github(suffix);
  if(!sha(d.sha))return invalid();
  if(op==='pr_approve')return github(suffix+'/reviews','POST',{event:'APPROVE',commit_id:d.sha});
  if(op==='pr_merge')return github(suffix+'/merge','PUT',{sha:d.sha,merge_method:'merge'});
  return invalid();
}

const working=new Set<string>();
export async function gitMcp(a:AccesoApi,op:string,d:Input){
  const has=(name:string)=>a.permisos.includes(name);
  const pr=op.startsWith('pr_');
  if(a.borrador || !a.lectura || !has(pr?'pr':'git_read'))return deny();
  if(['pr_approve','pr_merge','git_merge'].includes(op)&&!has('merge'))return deny();
  if(!pr && !['git_status','git_diff','git_log','git_branches'].includes(op)
    && (!has('git_write')||!a.escritura)) return deny();
  if(['git_switch','git_pull','git_merge'].includes(op)&&(!has('delete')||!has('assets')))return deny();
  const p=a.proyecto;
  if(!p||p.startsWith('.')||/[\\/:]/.test(p)||working.has(a.proyectoId))return reply({detail:'Proyecto no disponible.'},409);
  working.add(a.proyectoId);
  try {
    const root=resolve(CARPETA_PROYECTOS,a.cuenta??'',p);
    const git=gitDe(p);
    if(await realpath(root)!==root || !(await lstat(join(root,'.git'))).isDirectory() ||
       resolve((await git.revparse(['--show-toplevel'])).trim())!==root)return deny();
    const config=await readFile(join(root,'config.json'),'utf8').catch(e=>{if(e.code!=='ENOENT')throw e;return '{}';});
    if(JSON.parse(config).linked_path)return deny();
    if(pr)return await pullRequest(p,op,d);
    const author={nombre:a.nombre,correo:a.correo};
    if(op==='git_status')return reply(await estado(p));
    if(op==='git_log')return reply({commits:await historial(p)});
    if(op==='git_branches')return reply({branches:await ramas(p),refs:(await git.raw(['for-each-ref','--format=%(refname:short) %(objectname)','refs/heads'])).trim().split('\n')});
    if(op==='git_diff'){
      if(d.branch && !branch(d.branch))return invalid();
      const scope=branch(d.branch)?'HEAD...refs/heads/'+d.branch:'HEAD';
      const diff=await git.raw(['diff','--no-ext-diff','--no-textconv',scope,'--','.',':(exclude).latex-local',':(exclude)config.json']);
      return reply({diff:diff.slice(0,300000),truncated:diff.length>300000});
    }
    if(op==='git_commit'){
      if(!text(d.message,500))return invalid();
      if(!(await git.checkIgnore(['.latex-local/storage.lock'])).length)return deny();
      return reply(await guardarHito(p,d.message,author));
    }
    if(op==='git_push')return reply(await subir(p,author));
    if(!['git_pull','git_switch','git_branch','git_merge'].includes(op))return invalid();
    if(op!=='git_pull'&&!branch(d.branch))return invalid();
    if(op==='git_merge' && (!sha(d.head)||!sha(d.target)))return invalid();
    const args=op==='git_pull'?await descargar(p):{
      rama:d.branch, head:d.head, target:d.target, resolutions:d.resolutions
    };
    const r=await engineFetch('/api/projects/'+encodeURIComponent(p)+'/git/mcp',{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...args,action:op})
    });
    const result=await r.json().catch(()=>null);
    if(!r.ok||!result)return reply({detail:'No se pudo aplicar el cambio de Git. Revisa la rama y los cambios pendientes.'},r.ok?502:r.status);
    if(result.conflicts)return reply(result);
    await registrar(p,author,op==='git_pull'?'pull':op==='git_merge'?'merge':'rama',String(args.rama),op,'ok',{});
    return reply(result);
  } catch {
    return reply({detail:'Operación Git fallida. Revisa el repositorio, la rama y los permisos.'},409);
  } finally {working.delete(a.proyectoId);}
}
