import { acciones, operacion, rutaSegura } from '@/lib/mcp-operaciones';
import { conIdioma } from '@/i18n/respuestas';
import { accesoPorClave, registrarMcp, reservar, type AccesoApi } from '@/lib/auth/api-key';
import { db } from '@/lib/db';
import { engineFetch } from '@/lib/engine';

type Contexto = { params: Promise<{ ruta: string[] }> };
const json = (data: unknown, status=200) => Response.json(data, {status, headers: {'Cache-Control':'no-store'}});
const error = (detail: string, status: number) => json({detail},status);
const valido = (s:string) => s && !s.startsWith('.') && !/[\\/\x00-\x1f]/.test(s);
export const dynamic = 'force-dynamic';

async function operar(a:AccesoApi, audit:{archivo:string|null}, ruta:string[], metodo:string, request:Request) {
  const [recurso,...partes] = ruta;
  const archivo = partes.join('/');
  const leer = metodo==='GET';
  const post = metodo==='POST';
  const denegado = () => error('Permiso insuficiente',403);
  if (!valido(a.proyecto) || partes.some(p=>!valido(p))) return error('Ruta de archivo inválida',400);
  if (post && recurso==='ops' && partes.length===1) return operacion(a,partes[0],request,audit);
  const base = '/api/projects/' + encodeURIComponent(a.proyecto) + '/';
  const headers:Record<string,string> = {'Content-Type':'application/json'};
  if (a.borrador) {
    headers['x-draft-user'] = a.usuarioId;
    headers['x-draft-project'] = a.proyectoId;
  }
  // Nunca reenviar cabeceras ni destino suministrados por el cliente.
  async function motor(path:string, body?:object) {
    const res = await engineFetch(base+path, {method:metodo, headers, cache:'no-store',
      body:body===undefined ? undefined : JSON.stringify(body)});
    const data = await res.json().catch(()=>null);
    if (!res.ok || data===null) return error(a.lectura && typeof data?.detail==='string' ? data.detail : 'Error del motor',res.ok?502:res.status);
    if (path==='config') {
      const {main_file,engine,mode,passes,search_paths} = data;
      return json({proyecto:a.proyecto, borrador:a.borrador, permisos:{lectura:a.lectura,escritura:a.escritura,compilar:a.compilar,extras:a.permisos}, config:{main_file,engine,mode,passes,search_paths}});
    }
    if (path==='files') return json({files:data});
    if (path==='compile' && !a.lectura) return json({success:data.success,has_pdf:data.has_pdf});
    if (path==='flatten') await db`UPDATE proyectos SET archivo_principal='main.tex', actualizado_en=now()
      WHERE id=${a.proyectoId} AND archivado_en IS NULL`;
    return json(data,res.status);
  }
  if (leer && !a.lectura) return denegado();
  if (leer && !archivo && recurso==='project') return motor('config');
  if (leer && !archivo && recurso==='files') return motor('files');
  if (archivo && recurso==='files') {
    const path = 'files/'+partes.map(encodeURIComponent).join('/');
    if (leer) return rutaSegura(archivo) ? motor(path) : denegado();
    if (metodo==='PUT') {
      if (!a.escritura || !a.lectura || !rutaSegura(archivo)) return denegado();
      const d = await request.json().catch(()=>null);
      if (typeof d?.content!=='string' || typeof d.revision!=='string' || !/^(missing|[a-f0-9]{64})$/.test(d.revision))
        return error('Se requieren content y revision',400);
      if (d.content.length>2_000_000) return error('Archivo demasiado grande para esta API',413);
      return motor(path,{content:d.content,revision:d.revision});
    }
  }
  if (post && !archivo && recurso==='compile') return a.compilar ? motor('compile',{}) : denegado();
  if (post && !archivo && recurso==='flatten') {
    if (!a.escritura || !a.lectura || a.borrador) return denegado();
    const d = await request.json().catch(()=>null);
    if (typeof d?.revision!=='string' || !/^[a-f0-9]{64}$/.test(d.revision)) return error('Revisión inválida',400);
    return motor('flatten',{revision:d.revision});
  }
  return error('Operación no disponible',404);
}

async function ejecutar(request: Request, ctx: Contexto, metodo:string) {
  try {
    const a = await accesoPorClave(request);
    if (!a) return error('Clave API inválida o revocada',401);
    if (!await reservar(a)) return Response.json({detail:'Límite de solicitudes alcanzado'},
      {status:429,headers:{'Retry-After':'60','Cache-Control':'no-store'}});
    const { ruta } = await ctx.params;
    const accion = ruta[0]==='ops' && acciones.includes(ruta[1]) ? ruta[1] : ruta[0]==='files' ? (metodo==='PUT'?'write':ruta.length>1?'read':'list')
      : ['compile','project','flatten'].includes(ruta[0]) ? ruta[0] : 'invalid';
    const archivo = ruta[0]==='files' && ruta.length>1 ? ruta.slice(1).join('/').slice(0,1024) : null;
    const audit = {archivo};
    const tarea = async () => {
      let respuesta:Response;
      try { respuesta = await operar(a,audit,ruta,metodo,request); }
      catch { respuesta = error('Error del motor',502); }
      await registrarMcp(a.id,a.usuarioId,accion,audit.archivo,respuesta.status);
      return respuesta;
    };
    return await tarea();
  } catch { return error('Operación no disponible',503); }
}

export const GET = conIdioma((request: Request, ctx: Contexto) => ejecutar(request, ctx, 'GET'));
export const PUT = conIdioma((request: Request, ctx: Contexto) => ejecutar(request, ctx, 'PUT'));
export const POST = conIdioma((request: Request, ctx: Contexto) => ejecutar(request, ctx, 'POST'));
