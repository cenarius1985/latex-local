import type { AccesoApi } from './auth/api-key';
import { engineFetch } from './engine';
import { db } from './db';
import { gitMcp } from './mcp-git';

const json = (data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const deny = ()=>json({detail:'Permiso insuficiente'},403);
const invalid = ()=>json({detail:'Solicitud no válida'},400);
const hash = /^[a-f0-9]{64}$/;
const fileActions = ['state','upload','delete','folder'];
const reviewActions = ['list','submit','compare','preview','approve'];
export const acciones = [...fileActions,...reviewActions.map(x=>'review_'+x),
  ...['status','diff','log','branches','branch','switch','commit','push','pull','merge'].map(x=>'git_'+x),
  'pr_list','pr_get','pr_create','pr_approve','pr_merge'];

export function rutaSegura(path:unknown):path is string {
  return typeof path==='string' && path.length<=1024 && path.toLowerCase()!=='config.json' &&
    path.split('/').every(p=>!!p && !p.startsWith('.') && !/[\\:\x00-\x1f]/.test(p) && !/[ .]$/.test(p));
}

function imagen(path:string, data:Buffer) {
  const ext=path.split('.').pop()?.toLowerCase();
  if(ext==='png') return data.subarray(0,8).toString('hex')==='89504e470d0a1a0a';
  if(ext==='jpg'||ext==='jpeg') return data.subarray(0,3).toString('hex')==='ffd8ff';
  if(ext==='webp') return data.subarray(0,4).toString()==='RIFF' && data.subarray(8,12).toString()==='WEBP';
  return ext==='pdf' && data.subarray(0,5).toString()==='%PDF-';
}

export async function operacion(a:AccesoApi, op:string, request:Request, audit:{archivo:string|null}) {
  if(!a.lectura || !acciones.includes(op)) return deny();
  const has=(p:string)=>a.permisos.includes(p);
  const limit=op==='upload'?28_000_000:2_100_000;
  if(Number(request.headers.get('content-length'))>limit) return json({detail:'Archivo demasiado grande para esta API'},413);
  const d=await request.json().catch(()=>null);
  if(!d||typeof d!=='object'||Array.isArray(d)||'proyecto' in d||'url' in d||'project' in d) return invalid();
  const name=encodeURIComponent(a.proyecto);
  const base='/api/projects/'+name+'/';
  async function send(route:string,init:RequestInit){
    const r=await engineFetch(route,{...init,cache:'no-store'});
    const result=await r.json().catch(()=>null);
    if(!r.ok||result===null) return json({detail:result?.detail||'Error del motor'},r.ok?502:r.status);
    return json(result);
  }
  if(fileActions.includes(op)){
    if((op==='upload'&&!has('assets'))||(op==='folder'&&!a.escritura)||(op==='delete'&&!has('delete'))) return deny();
    if(!rutaSegura(d.path)) return invalid();
    audit.archivo=d.path;
    const headers:Record<string,string>=a.borrador?{'x-draft-user':a.usuarioId,'x-draft-project':a.proyectoId}:{};
    const path=encodeURIComponent(d.path);
    if(op==='state') return send(base+'file-state?file='+path,{headers});
    if(op==='folder') return send(base+'folders',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({path:d.path})});
    if(typeof d.revision!=='string'||!(hash.test(d.revision)||(op==='upload'&&d.revision==='missing'))) return invalid();
    if(op==='delete') return send(base+'files/'+d.path.split('/').map(encodeURIComponent).join('/')+'?revision='+d.revision,{method:'DELETE',headers});
    if(typeof d.base64!=='string'||d.base64.length>27_962_028) return invalid();
    const data=Buffer.from(d.base64,'base64');
    if(data.length>20*1024*1024||data.toString('base64')!==d.base64||!imagen(d.path,data)) return invalid();
    const form=new FormData();
    form.append('file',new Blob([new Uint8Array(data)]),d.path.split('/').pop());
    return send(base+'assets?path='+path+'&revision='+d.revision,{method:'POST',headers,body:form});
  }
  if(op.startsWith('review_')){
    const action=op.slice(7);
    if(!has('pr') || (action==='submit'&&!a.borrador) ||
       (['preview','approve'].includes(action)&&(a.borrador||!has('merge')||!a.compilar))) return deny();
    if(action==='submit' && (typeof d.title!=='string'||!d.title.trim()||d.title.length>180)) return invalid();
    if(!['list','submit'].includes(action) && typeof d.id!=='string') return invalid();
    const review=(action:string,args:object)=>send('/internal/reviews/'+name,{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({...args,action,user:a.usuarioId,author:a.nombre,project:a.proyectoId,role:a.borrador?'miembro':'dueno'})
    });
    if(action==='approve'){
      const list=await review('list',{});
      if(!list.ok)return list;
      const item=(await list.json()).items.find((x:{id:string})=>x.id===d.id);
      if(!item||item.user===a.usuarioId||item.revert) return deny();
      const [member]=await db`SELECT 1 FROM proyecto_miembros m JOIN usuarios u ON u.id=m.usuario_id
        WHERE m.usuario_id=${item.user} AND m.proyecto_id=${a.proyectoId} AND u.desactivado_en IS NULL
        AND m.permiso IN ('miembro','revisor')`;
      if(!member)return deny();
    }
    return review(action,{id:d.id,title:d.title,resolutions:d.resolutions??{},version:d.version,token:d.token});
  }
  if(a.borrador) return deny();
  return gitMcp(a,op,d);
}
