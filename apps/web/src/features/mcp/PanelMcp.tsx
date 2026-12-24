'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api } from '@/lib/client/api';
import { confirmarAccion } from '@/lib/client/avisos';
import { permisos, permitidos, type Permiso } from './permisos';
import { perfil, puente, variable } from './perfil';
import { useIdioma } from '@/i18n/Idioma';

type Clave = {
  id:string; propia:boolean; nombre:string; correo:string; prefijo:string; lectura:boolean; escritura:boolean;
  permisos:Permiso[]; compilar:boolean; limite:number; borrador:boolean; pendiente:boolean; vencida:boolean;
  vence_en:string|null; ultimo_uso_en:string|null; revocado_en:string|null;
};
type Evento = { fecha:string; nombre:string; prefijo:string; correo:string; accion:string; archivo:string|null; estado:number };
type Panel = { admin:boolean; claves:Clave[]; eventos:Evento[] };

const box = 'rounded-2xl bg-white p-5 shadow-sm dark:bg-navy-800 border border-gray-200 dark:border-white/10';
const field = 'block w-full rounded-xl border border-gray-300 bg-white px-3 py-2 dark:bg-navy-900 dark:border-white/25';
const btn = 'rounded-xl bg-brand-500 px-4 py-2 font-semibold text-white hover:bg-brand-600 disabled:opacity-50';
const link = 'font-semibold text-brand-600 underline dark:text-brand-200';
const muted = 'text-gray-600 dark:text-gray-300';

export default function PanelMcp({proyecto}:{proyecto:string}) {
  const english = useIdioma().idioma==='en';
  const t = (es:string,en:string) => english ? en : es;
  const fecha = (valor:string) => new Date(valor).toLocaleString(english?'en-US':'es-CL');
  const url = '/api/proyectos/'+encodeURIComponent(proyecto)+'/mcp';
  const [panel,setPanel] = useState<Panel>();
  const [error,setError] = useState('');
  const [actual,setActual] = useState('');
  const [secreto,setSecreto] = useState('');
  const [ocupado,setOcupado] = useState(false);
  const [archivo,setArchivo] = useState('');
  const [cliente,setCliente] = useState('Codex');
  const [leer,setLeer] = useState(true);
  const [editar,setEditar] = useState(false);
  const [extras,setExtras] = useState<Permiso[]>([]);
  const [compilar,setCompilar] = useState(false);
  const cargar = useCallback(async () => {
    const data = await api<Panel>(url,{cache:'no-store'});
    setPanel(data);
    setError('');
  },[url]);
  useEffect(()=>{ cargar().catch(e=>setError(e.message)); },[cargar]);

  async function crear(ev:FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    const form = ev.currentTarget;
    const datos = new FormData(form);
    setOcupado(true);
    try {
      const nueva = await api<{clave:string;id:string}>(url,{method:'POST',body:JSON.stringify({
        nombre:datos.get('nombre'), dias:Number(datos.get('dias')), limite:Number(datos.get('limite')),
        lectura:leer, escritura:editar, compilar, permisos:extras,
      })});
      setActual(nueva.id);
      setSecreto(nueva.clave);
      form.reset(); setExtras([]); setLeer(true); setEditar(false); setCompilar(false);
      await cargar();
    } catch(e) { setError((e as Error).message); }
    finally { setOcupado(false); }
  }
  async function cambiar(c:Clave, aprobar:boolean) {
    const titulo = aprobar?t('Aprobar acceso al borrador','Approve draft access'):t('Revocar clave','Revoke key');
    if (!await confirmarAccion(titulo, [proyecto,c.correo,c.nombre,c.prefijo+'…'].join(' · '),titulo,!aprobar)) return;
    setOcupado(true);
    try {
      await api(url,{method:aprobar?'PATCH':'DELETE',body:JSON.stringify({id:c.id})});
      if (!aprobar && actual===c.id) { setSecreto(''); setActual(''); }
      await cargar();
    } catch(e) { setError((e as Error).message); }
    finally { setOcupado(false); }
  }
  function descargar() {
    if (location.protocol!=='https:' && !['localhost','127.0.0.1','[::1]'].includes(location.hostname)) {
      setError(t('Abre la aplicación por HTTPS o desde localhost para descargar un perfil compatible.','Open this app over HTTPS or via localhost to download a compatible profile.'));
      return;
    }
    const datos = perfil(actual,archivo,window.location.origin,cliente);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([datos.texto],{type:'text/plain'}));
    a.download=datos.nombre;
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  }
  const textos:Record<string,string> = {
    assets:t('Subir y reemplazar imágenes','Upload and replace images'),delete:t('Eliminar archivos','Delete files'),
    git_read:t('Git · lectura','Git · read'), git_write:t('Git · escritura y sincronización','Git · write and sync'),
    pr:t('Propuestas y pull requests','Proposals and pull requests'), merge:t('Aprobar y fusionar','Approve and merge'),
    folder:t('Crear carpeta','Create folder'),state:t('Revisión del archivo','File revision'),upload:t('Subir archivo','Upload file'),
    git_status:t('Estado Git','Git status'),git_diff:t('Diferencias','Diff'),git_log:t('Historial Git','Git log'),
    git_branches:t('Ramas','Branches'),git_branch:t('Crear rama','Create branch'),git_switch:t('Cambiar rama','Switch branch'),
    git_commit:'Git commit',git_push:'Git push',git_pull:'Git pull',git_merge:'Git merge',
    pr_list:t('Listar PR','List PRs'),pr_get:t('Consultar PR','Get PR'),pr_create:t('Crear PR','Create PR'),
    pr_approve:t('Aprobar PR','Approve PR'),pr_merge:t('Fusionar PR','Merge PR'),
    review_list:t('Listar propuestas','List proposals'),review_submit:t('Enviar propuesta','Submit proposal'),
    review_compare:t('Comparar propuesta','Compare proposal'),review_preview:t('Compilar propuesta','Preview proposal'),
    review_approve:t('Aprobar propuesta','Approve proposal'),
    read:t('Lectura','Read'),write:t('Escritura','Write'),compile:t('Compilación','Compile'),
    list:t('Lista de archivos','File list'), project:t('Proyecto','Project'),flatten:t('Reorganización','Flatten'),
    create:t('Creación','Creation'), request:t('Solicitud','Request'),approve:t('Aprobación','Approval'),
    revoke:t('Revocación','Revocation'),invalid:t('Ruta inválida','Invalid route'),
  };
  return <main className="mx-auto max-w-5xl space-y-5 pb-10 text-sm text-navy-700 dark:text-white">
    <header className="flex flex-wrap items-center justify-between gap-2 pt-3">
      <h1 className="break-all text-2xl font-bold">MCP · {proyecto}</h1>
      <button className={link} onClick={()=>cargar().catch(e=>setError(e.message))}>{t('Actualizar','Refresh')}</button>
    </header>
    {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">{error}</p>}
    {!panel && !error && <p>{t('Cargando…','Loading…')}</p>}
    {panel && <>
      <section className={box}>
        <h2 className="text-lg font-bold">{t('Conectar un asistente','Connect an assistant')}</h2>
        <p className={muted}>{panel.admin
          ? t('Tus claves actúan solo en la versión oficial de este proyecto.','Your keys apply only to the official version of this project.')
          : t('El administrador debe aprobar tu clave. Solo trabajarás en tu borrador. Envía tus cambios a revisión desde el editor.','An administrator must approve your key. You can only work in your draft. Submit changes for review from the editor.')}</p>
        <form onSubmit={crear} className="mt-4 space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <label>{t('Nombre de la clave','Key name')}<input name="nombre" required maxLength={80} placeholder="Codex" className={field}/></label>
            <label>{t('Validez en días','Valid for days')}<input name="dias" className={field} type="number" min="1" max="365" required defaultValue="30"/></label>
            <label>{t('Solicitudes por minuto','Requests per minute')}<input name="limite" className={field} type="number" min="1" max="120" required defaultValue="60"/></label>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <label><input type="checkbox" checked={leer} onChange={e=>{setLeer(e.target.checked);if(!e.target.checked)setEditar(false);}}/> {textos.read}</label>
            <label><input type="checkbox" disabled={!leer} checked={editar} onChange={e=>setEditar(e.target.checked)}/> {textos.write}</label>
            <label><input type="checkbox" checked={compilar} onChange={e=>setCompilar(e.target.checked)}/> {textos.compile}</label>
          </div>
          <fieldset className="space-y-2">
            <legend className="font-semibold">{t('Permisos adicionales','Additional permissions')}</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {permisos.filter(p=>panel.admin||['assets','delete','pr'].includes(p)).map(p=>
                <label key={p}><input type="checkbox" checked={extras.includes(p)}
                  onChange={e=>setExtras(e.target.checked?[...extras,p]:extras.filter(k=>k!==p))}/> {textos[p]}</label>)}
            </div>
            <p className={muted}>{panel.admin
              ? t('Git escritura requiere lectura de Git y escritura de archivos. Para traer cambios o cambiar de rama incluye imágenes y eliminación. Para fusionar activa todos los permisos adicionales y escritura. Para aprobar borradores incluye compilación.','Git write requires Git read and file write. Pull and branch switching also require images and deletion. Merge requires every additional permission and file write. Draft approval also requires compile access.')
              : t('Las propuestas se envían al administrador desde tu borrador privado.','Proposals go to the administrator from your private draft.')}</p>
            {!permitidos(extras,panel.admin,leer,editar) && <p role="alert">{t('Revisa los requisitos y activa lectura.','Check requirements and enable read access.')}</p>}
          </fieldset>
          <div className="flex">
            <button className={btn+' sm:ml-auto'} disabled={ocupado||!!secreto||!permitidos(extras,panel.admin,leer,editar)||(!leer&&!compilar)}>{panel.admin?t('Crear clave','Create key'):t('Solicitar clave','Request key')}</button>
          </div>
        </form>
      </section>
      {secreto && <section role="status" className={box}>
        <strong>{t('Guarda la clave ahora. Solo se muestra una vez.','Save your key now. It is shown only once.')}</strong>
        <code className="my-2 block select-all break-all">{secreto}</code>
        <button className={link} onClick={()=>setSecreto('')}>{t('Ya la guardé','I saved it')}</button>
      </section>}
      <section className={box}>
        <h2 className="text-lg font-bold">{t('Claves del proyecto','Project keys')}</h2>
        {!panel.claves.length && <p className={muted}>{t('Aún no hay claves.','No keys yet.')}</p>}
        {panel.claves.map(c=>{
          const activa = !c.revocado_en && !c.vencida;
          return <article key={c.id} className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t pt-3 dark:border-white/10">
            <div className="min-w-0 space-y-1 break-words">
              <strong>{c.nombre}</strong> · <code>{c.prefijo}…</code> · {c.revocado_en?t('Revocada','Revoked'):c.vencida?t('Vencida','Expired'):c.pendiente?t('Pendiente','Pending'):t('Activa','Active')}
              <p>{c.correo} · {c.borrador?t('Borrador privado','Private draft'):t('Versión oficial','Official version')}</p>
              <p>{[c.lectura&&textos.read,c.escritura&&textos.write,c.compilar&&textos.compile,...c.permisos.map(p=>textos[p])].filter(Boolean).join(' · ')} · {c.limite}/min</p>
              <p className={muted}>{c.vence_en?t('Vence ','Expires ')+fecha(c.vence_en):t('Sin vencimiento','No expiry')}
                {c.ultimo_uso_en && ' · '+t('Último uso ','Last used ')+fecha(c.ultimo_uso_en)}</p>
            </div>
            {activa && <div className="flex flex-wrap gap-3">
              {panel.admin && c.pendiente && <button className={btn} disabled={ocupado} onClick={()=>cambiar(c,true)}>{t('Aprobar','Approve')}</button>}
              {c.propia && <button disabled={!!secreto} className={link} onClick={()=>setActual(c.id)}>{t('Configurar','Configure')}</button>}
              <button disabled={ocupado} className="font-semibold text-red-600 dark:text-red-300" onClick={()=>cambiar(c,false)}>{t('Revocar','Revoke')}</button>
            </div>}
          </article>;
        })}
      </section>
      {actual && <section className={box+' space-y-3'}>
        <h2 className="text-lg font-bold">{t('Configuración del cliente','Client setup')} · {panel.claves.find(c=>c.id===actual)?.nombre}</h2>
        <p className={muted}>{t('Para usar MCP por red necesitas HTTPS. En el servidor local también puedes abrir la aplicación desde localhost.','MCP over a network requires HTTPS. On the local server you can also open the app via localhost.')}</p>
        <p>1. <a className={link} href={'/'+puente} download>{t('Descargar','Download')} {puente}</a> · <code>python -m pip install "mcp[cli]==2.4.0"</code></p>
        <p className={muted}>{t('Para subir imágenes desde tu equipo, define LATEX_MCP_UPLOAD_DIR con la ruta de una carpeta exclusiva para esas imágenes.','To upload images from this computer, set LATEX_MCP_UPLOAD_DIR to a dedicated image folder.')}</p>
        <p>2. {t('Guarda tu clave fuera del repositorio en la variable de entorno','Store the key outside the repository in the environment variable')} <code className="select-all break-all">{variable(actual)}</code>.
          {' '}{t('También puedes usar una credencial genérica de Windows con ese nombre e instalar pywin32.','Alternatively use a Windows generic credential with that name and install pywin32.')}</p>
        <div className="grid items-end gap-3 sm:grid-cols-3">
          <label>3. {t('Cliente','Client')}<select className={field} value={cliente} onChange={e=>setCliente(e.target.value)}>
            {['Codex','Claude Code','Cursor','MCP JSON'].map(v=><option key={v}>{v}</option>)}
          </select></label>
          <label className="sm:col-span-2">{t('Ruta absoluta del script descargado','Absolute path to downloaded script')}
            <input value={archivo} placeholder={'C:\\MCP\\'+puente} onChange={e=>setArchivo(e.target.value)} className={field}/></label>
        </div>
        <button disabled={!/^(?:[a-z]:[\\/]|\/).+\.py$/i.test(archivo.trim())} className={btn} onClick={descargar}>{t('Descargar configuración','Download configuration')}</button>
        <p className={muted}>{t('Integra el fragmento sin reemplazar tu configuración. No contiene secretos.','Merge this snippet into your existing settings. It contains no secrets.')} {cliente==='Codex'?'~/.codex/config.toml':cliente==='Cursor'?'~/.cursor/mcp.json':cliente==='Claude Code'?'.mcp.json':'mcpServers'}
          {' '}{t('Reinicia el cliente y comprueba el proyecto con project_info si tiene lectura.','Restart the client and check project_info if read access is enabled.')}</p>
      </section>}
      <section className={box}>
        <h2 className="mb-2 text-lg font-bold">{t('Últimas 50 operaciones','Last 50 operations')}</h2>
        {!panel.eventos.length && <p className={muted}>{t('Sin actividad.','No activity.')}</p>}
        <ol className="divide-y dark:divide-white/10">{panel.eventos.map((e,i)=><li key={i} className="break-words py-2">
          <strong>{textos[e.accion] || e.accion}</strong> · {e.estado} · {e.nombre} · {e.prefijo}… {e.archivo && <code className="break-all">{e.archivo}</code>}
          <p className={muted}>{fecha(e.fecha)} · {e.correo}</p>
        </li>)}</ol>
      </section>
    </>}
  </main>;
}
