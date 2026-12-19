'use client';

import { useEffect, useState } from 'react';
import { api, csrfToken } from '@/lib/client/api';

interface SesionInfo {
  sesion: { correo: string; nombre: string; rol: string } | null;
}

interface ConexionGit {
  id: string;
  proveedor: string;
  nombre: string;
  url_base: string;
  usuario: string;
  token_ultimos: string | null;
  configurado: boolean;
}

interface ProveedorIaVista {
  id: string;
  nombre: string;
  url_base: string;
  modelo_predeterminado: string;
  es_local: boolean;
  limite_mensual_usd: number | null;
  autorizado_para_documentos: boolean;
  configurado: boolean;
  clave_ultimos: string | null;
}

interface ConexionNube {
  id: string;
  proveedor: string;
  nombre: string;
  configurado_token: boolean;
  intervalo_sondeo_seg: number;
  ultimo_envio_en: string | null;
  ultimo_pull_en: string | null;
  ultimo_error: string | null;
  ultimo_error_en: string | null;
}

interface EstadoNube {
  conexion: ConexionNube | null;
  proyectos: Array<{ nombre: string; nube_id: string }>;
  conflictos: Array<{ id: string; tabla: string; resuelto: string }>;
}

/* Ajustes de la instalación. La sección de cuenta funciona desde la Etapa 1;
   Git, IA, Nube y Equipo se habilitan con sus etapas (2, 5, 6 y 7). */
export default function Ajustes() {
  const [sesion, setSesion] = useState<SesionInfo['sesion']>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [invitacion, setInvitacion] = useState<string | null>(null);
  const [conexiones, setConexiones] = useState<ConexionGit[]>([]);
  const [proveedores, setProveedores] = useState<ProveedorIaVista[]>([]);
  const [pruebas, setPruebas] = useState<Record<string, { ok: boolean; texto: string }>>({});
  const [nube, setNube] = useState<EstadoNube | null>(null);
  const [tokenNube, setTokenNube] = useState<string | null>(null);
  const [pasosNube, setPasosNube] = useState<string[] | null>(null);
  const [intervalo, setIntervalo] = useState(5);
  const [proyectosNube, setProyectosNube] = useState<Array<{ nombre: string }>>([]);

  useEffect(() => {
    api<SesionInfo>('/api/sesion').then((d) => setSesion(d.sesion)).catch(() => undefined);
    cargarConexiones();
    cargarProveedores();
    cargarNube();
  }, []);

  async function cargarNube() {
    try {
      const datos = await api<EstadoNube>('/api/nube');
      setNube(datos);
      setIntervalo(datos.conexion?.intervalo_sondeo_seg ?? 5);
      const lista = await api<{ proyectos: Array<{ nombre: string }> }>('/api/proyectos');
      setProyectosNube(lista.proyectos);
    } catch {
      setNube({ conexion: null, proyectos: [], conflictos: [] });
    }
  }

  async function conectarNube(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const datos = new FormData(evento.currentTarget);
    setAviso(null);
    setPasosNube(null);
    try {
      const respuesta = await fetch('/api/nube', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-csrf': csrfToken() },
        body: JSON.stringify({
          accion: 'conectar',
          proveedor: datos.get('proveedor'),
          proyecto: datos.get('proyecto'),
          cadena: datos.get('cadena'),
          host: datos.get('host'),
          puerto: datos.get('puerto'),
          base: datos.get('base'),
          usuario: datos.get('usuario'),
          contrasena: datos.get('contrasena'),
          intervalo: datos.get('intervalo'),
        }),
      });
      const cuerpo = await respuesta.json();
      if (!respuesta.ok) throw new Error(String(cuerpo.detail ?? 'La conexión falló'));
      setTokenNube(String(cuerpo.token ?? ''));
      setPasosNube((cuerpo.pasos as string[]) ?? null);
      setAviso(String(cuerpo.aviso ?? 'Nube conectada.'));
      await cargarNube();
    } catch (error) {
      setAviso(error instanceof Error ? error.message : 'La conexión falló');
    }
  }

  async function accionNube(datos: Record<string, unknown>, okTexto?: string) {
    try {
      await fetch('/api/nube', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-csrf': csrfToken() },
        body: JSON.stringify(datos),
      });
      if (okTexto) setAviso(okTexto);
      await cargarNube();
    } catch (error) {
      setAviso(error instanceof Error ? error.message : 'La operación falló');
    }
  }

  async function cargarProveedores() {
    try {
      const datos = await api<{ proveedores: ProveedorIaVista[] }>('/api/ia/proveedores');
      setProveedores(datos.proveedores);
    } catch {
      setProveedores([]);
    }
  }

  async function guardarProveedor(evento: React.FormEvent<HTMLFormElement>, id: string) {
    evento.preventDefault();
    const datos = new FormData(evento.currentTarget);
    try {
      await fetch('/api/ia/proveedores', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-csrf': csrfToken() },
        body: JSON.stringify({
          accion: 'guardar',
          id,
          url_base: datos.get('url_base'),
          modelo: datos.get('modelo'),
          clave: datos.get('clave'),
          limite: datos.get('limite'),
          autorizado_para_documentos: datos.get('autorizado') === 'on',
        }),
      });
      setAviso('Proveedor guardado.');
      await cargarProveedores();
    } catch (error) {
      setAviso(error instanceof Error ? error.message : 'No se pudo guardar');
    }
  }

  async function probarProveedor(id: string) {
    setPruebas((prev) => ({ ...prev, [id]: { ok: false, texto: 'Probando…' } }));
    try {
      const respuesta = await fetch('/api/ia/proveedores', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-csrf': csrfToken() },
        body: JSON.stringify({ accion: 'probar', id }),
      });
      const cuerpo = await respuesta.json();
      setPruebas((prev) => ({
        ...prev,
        [id]: cuerpo.ok
          ? { ok: true, texto: 'Respondió: ' + String(cuerpo.respuesta).slice(0, 60) }
          : { ok: false, texto: String(cuerpo.detail ?? 'Falló') },
      }));
    } catch (error) {
      setPruebas((prev) => ({ ...prev, [id]: { ok: false, texto: error instanceof Error ? error.message : 'Falló' } }));
    }
  }

  async function cargarConexiones() {
    try {
      const datos = await api<{ conexiones: ConexionGit[] }>('/api/ajustes/git');
      setConexiones(datos.conexiones);
    } catch {
      setConexiones([]);
    }
  }

  async function conectarGit(evento: React.FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const datos = new FormData(evento.currentTarget);
    setAviso(null);
    try {
      await fetch('/api/ajustes/git', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-csrf': csrfToken() },
        body: JSON.stringify({
          proveedor: datos.get('proveedor'),
          nombre: datos.get('nombre'),
          url_base: datos.get('url_base'),
          usuario: datos.get('usuario'),
          token: datos.get('token'),
        }),
      });
      setAviso('Conexión Git guardada: el token quedó cifrado en la base.');
      (evento.target as HTMLFormElement).reset();
      await cargarConexiones();
    } catch (error) {
      setAviso(error instanceof Error ? error.message : 'No se pudo guardar la conexión');
    }
  }

  async function cerrarTodo() {
    try {
      await api('/api/auth/logout-all', { method: 'POST', body: '{}' });
      window.location.href = '/login';
    } catch (error) {
      setAviso(error instanceof Error ? error.message : 'No se pudo cerrar');
    }
  }

  async function crearInvitacion() {
    try {
      const respuesta = await fetch('/api/invitaciones', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-csrf': csrfToken() },
        body: '{}',
      });
      const cuerpo = await respuesta.json();
      if (!respuesta.ok) throw new Error(cuerpo.detail);
      setInvitacion(cuerpo.codigo);
    } catch (error) {
      setAviso(error instanceof Error ? error.message : 'No se pudo crear la invitación');
    }
  }

  const seccion = (titulo: string, etapa: number, contenido: React.ReactNode) => (
    <div className="rounded-2xl bg-white p-5 shadow-xl shadow-shadow-500 dark:!bg-navy-700 dark:shadow-none">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-lg font-bold text-navy-700 dark:text-white">{titulo}</h3>
        {etapa > 1 ? (
          <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-600 dark:bg-white/10 dark:text-white/70">
            llega con la Etapa {etapa}
          </span>
        ) : null}
      </div>
      {contenido}
    </div>
  );

  return (
    <div className="mt-3">
      <h1 className="mb-5 text-3xl font-bold text-navy-700 dark:text-white">Ajustes</h1>
      {aviso ? <p className="mb-4 rounded-lg bg-red-100 px-4 py-3 text-sm text-red-700">{aviso}</p> : null}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {seccion(
          'Cuenta',
          1,
          sesion ? (
            <div className="space-y-3">
              <p className="text-sm text-navy-700 dark:text-white">
                <b>{sesion.nombre || 'Sin nombre'}</b> · {sesion.correo} ·{' '}
                {sesion.rol === 'dueno' ? 'dueño de la instalación' : 'miembro'}
              </p>
              <div className="flex flex-wrap gap-2">
                <button onClick={crearInvitacion} className="rounded-xl bg-brand-500 px-4 py-2 text-sm font-medium text-white hover:bg-brand-600">
                  Crear código de invitación
                </button>
                <button onClick={cerrarTodo} className="rounded-xl border border-gray-300 px-4 py-2 text-sm text-navy-700 hover:bg-gray-100 dark:border-white/20 dark:text-white dark:hover:bg-white/10">
                  Cerrar sesión en todos los equipos
                </button>
              </div>
              {invitacion ? (
                <div className="rounded-xl border border-brand-200 bg-brand-50 p-3">
                  <p className="mb-1 text-xs font-semibold text-navy-700 dark:text-white">Código de invitación (una sola vez, 7 días):</p>
                  <code className="select-all font-mono text-lg text-brand-600">{invitacion}</code>
                </div>
              ) : null}
            </div>
          ) : (
            <p className="text-sm text-gray-500">Cargando…</p>
          )
        )}

        {seccion(
          'Git: GitHub o Gitea',
          1,
          <div className="space-y-4">
            <ul className="space-y-1 text-sm">
              {conexiones.map((c) => (
                <li key={c.id} className="flex items-center gap-2 text-navy-700 dark:text-white">
                  <b>{c.nombre}</b> · {c.proveedor} · {c.usuario || '—'} ·{' '}
                  {c.configurado ? <span className="text-green-600">token configurado ({c.token_ultimos})</span> : <span className="text-gray-500">sin token</span>}
                </li>
              ))}
              {conexiones.length === 0 ? <li className="text-gray-500">Sin conexiones configuradas.</li> : null}
            </ul>
            <form onSubmit={conectarGit} className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <select name="proveedor" className="h-10 rounded-xl border bg-white p-2 text-sm dark:bg-navy-800 dark:text-white">
                <option value="github">GitHub</option>
                <option value="gitea">Gitea</option>
              </select>
              <input name="nombre" placeholder="Nombre (ej. Mi GitHub)" className="h-10 rounded-xl border bg-white/0 p-2 text-sm dark:bg-white/5 dark:text-white" />
              <input name="usuario" placeholder="Usuario del servicio" className="h-10 rounded-xl border bg-white/0 p-2 text-sm dark:bg-white/5 dark:text-white" />
              <input name="url_base" placeholder="URL base (opcional para GitHub)" className="h-10 rounded-xl border bg-white/0 p-2 text-sm dark:bg-white/5 dark:text-white" />
              <input
                name="token"
                type="password"
                required
                placeholder="Token de acceso (se guarda cifrado)"
                className="h-10 rounded-xl border bg-white/0 p-2 text-sm sm:col-span-2 dark:bg-white/5 dark:text-white"
              />
              <button className="rounded-xl bg-brand-500 px-4 py-2 text-sm font-medium text-white sm:col-span-2">
                Guardar conexión
              </button>
            </form>
            <p className="text-xs text-gray-500 dark:text-white/60">
              Para GitHub usa un token de grano fino con acceso solo a los repositorios que quieras subir. Los proyectos se conectan al remoto desde su panel Git.
            </p>
          </div>
        )}

        {seccion(
          'Plantillas',
          3,
          <p className="text-sm text-gray-600 dark:text-white/70">
            Biblioteca de plantillas importadas de Overleaf (ZIP) para reutilizar en proyectos nuevos. Etapa 3.
          </p>
        )}

        {seccion(
          'Asistente de IA',
          1,
          <div className="space-y-4">
            <p className="text-xs text-gray-500 dark:text-white/60">
              La clave se guarda cifrada y no vuelve al navegador. Los proveedores locales (Ollama, LM Studio) no
              necesitan clave. «Autorizado para documentos» permite enviar fragmentos del .tex al proveedor, siempre
              con tu consentimiento en cada envío.
            </p>
            <ul className="space-y-3">
              {proveedores.map((p) => (
                <li key={p.id} className="rounded-xl border border-gray-200 p-3 dark:border-white/10">
                  <form
                    onSubmit={(e) => guardarProveedor(e, p.id)}
                    className="grid grid-cols-1 gap-2 sm:grid-cols-3"
                  >
                    <b className="text-sm text-navy-700 dark:text-white">
                      {p.nombre} {p.configurado ? <span className="text-green-600">· clave {p.clave_ultimos}</span> : <span className="text-gray-500">· sin clave</span>}
                    </b>
                    <input name="url_base" defaultValue={p.url_base} placeholder="URL base" className="h-9 rounded-lg border bg-white/0 p-2 text-sm dark:bg-white/5 dark:text-white" />
                    <input name="modelo" defaultValue={p.modelo_predeterminado} placeholder="Modelo" className="h-9 rounded-lg border bg-white/0 p-2 text-sm dark:bg-white/5 dark:text-white" />
                    <input name="clave" type="password" placeholder={p.es_local ? 'Sin clave (local)' : 'Clave de API'} disabled={p.es_local} className="h-9 rounded-lg border bg-white/0 p-2 text-sm disabled:opacity-50 dark:bg-white/5 dark:text-white" />
                    <input name="limite" type="number" min="0" step="1" placeholder="Límite mensual USD" className="h-9 rounded-lg border bg-white/0 p-2 text-sm dark:bg-white/5 dark:text-white" />
                    <label className="flex items-center gap-1 text-xs text-gray-600 dark:text-white/70">
                      <input type="checkbox" name="autorizado" defaultChecked={p.autorizado_para_documentos} />
                      Autorizado para documentos
                    </label>
                    <div className="flex gap-2 sm:col-span-3">
                      <button className="rounded-lg bg-brand-500 px-3 py-1.5 text-xs font-medium text-white">Guardar</button>
                      <button
                        type="button"
                        onClick={() => probarProveedor(p.id)}
                        className="rounded-lg border border-gray-300 px-3 py-1.5 text-xs text-navy-700 dark:border-white/20 dark:text-white"
                      >
                        Probar conexión
                      </button>
                      {pruebas[p.id] ? (
                        <span className={pruebas[p.id].ok ? 'text-xs text-green-600' : 'text-xs text-red-600'}>{pruebas[p.id].texto}</span>
                      ) : null}
                    </div>
                  </form>
                </li>
              ))}
            </ul>
          </div>
        )}

        {seccion(
          'Nube compartida (Neon o Supabase)',
          1,
          <div className="space-y-3">
            {nube && nube.conexion ? (
              <div className="rounded-xl border border-gray-200 p-3 text-sm dark:border-white/10">
                <p className="font-bold text-navy-700 dark:text-white">
                  Conectado a {nube.conexion.proveedor} · sondeo cada {nube.conexion.intervalo_sondeo_seg} s
                </p>
                <p className="text-xs text-gray-500 dark:text-white/60">
                  Último envío: {nube.conexion.ultimo_envio_en ? new Date(nube.conexion.ultimo_envio_en).toLocaleString('es-CL') : '—'} ·
                  Última lectura: {nube.conexion.ultimo_pull_en ? new Date(nube.conexion.ultimo_pull_en).toLocaleString('es-CL') : '—'}
                </p>
                {nube.conexion.ultimo_error ? (
                  <p className="mt-1 text-xs text-red-600">Último error: {nube.conexion.ultimo_error}</p>
                ) : null}
                <p className="mt-1 text-xs text-gray-500 dark:text-white/60">
                  Proyectos compartidos: {nube.proyectos.map((p) => p.nombre).join(', ') || 'ninguno'}
                </p>
                {nube.conflictos.length ? (
                  <p className="mt-1 text-xs text-amber-600">
                    {nube.conflictos.length} conflicto(s) pendiente(s) de revisión.
                  </p>
                ) : null}
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <input
                    type="number"
                    min={3}
                    max={60}
                    value={intervalo}
                    onChange={(e) => setIntervalo(Number(e.target.value))}
                    className="h-9 w-24 rounded-lg border bg-white/0 p-2 text-sm dark:bg-white/5 dark:text-white"
                    title="Intervalo de sondeo en segundos (3–60)"
                  />
                  <button
                    onClick={() => accionNube({ accion: 'intervalo', intervalo }, 'Intervalo actualizado.')}
                    className="rounded-lg border border-gray-300 px-3 py-1.5 text-xs text-navy-700 dark:border-white/20 dark:text-white"
                  >
                    Cambiar intervalo
                  </button>
                  <button
                    onClick={() => accionNube({ accion: 'desconectar' }, 'Nube desconectada. La base local sigue intacta.')}
                    className="rounded-lg bg-red-100 px-3 py-1.5 text-xs text-red-700"
                  >
                    Desconectar nube
                  </button>
                </div>
              </div>
            ) : (
              <form
                onSubmit={(e) => conectarNube(e)}
                className="grid grid-cols-1 gap-2 sm:grid-cols-2"
              >
                <select name="proveedor" className="h-10 rounded-xl border bg-white p-2 text-sm dark:bg-navy-800 dark:text-white">
                  <option value="neon">Neon</option>
                  <option value="supabase">Supabase</option>
                </select>
                <select name="proyecto" className="h-10 rounded-xl border bg-white p-2 text-sm dark:bg-navy-800 dark:text-white">
                  {proyectosNube.map((p) => (
                    <option key={p.nombre} value={p.nombre}>{p.nombre}</option>
                  ))}
                </select>
                <input name="cadena" placeholder="Neon: cadena de conexión completa (postgresql://…)" className="h-10 rounded-xl border bg-white/0 p-2 text-sm sm:col-span-2 dark:bg-white/5 dark:text-white" />
                <input name="host" placeholder="Supabase: host (db.xxx.supabase.co o pooler)" className="h-10 rounded-xl border bg-white/0 p-2 text-sm dark:bg-white/5 dark:text-white" />
                <input name="puerto" placeholder="Puerto (5432)" className="h-10 rounded-xl border bg-white/0 p-2 text-sm dark:bg-white/5 dark:text-white" />
                <input name="base" placeholder="Base de datos (postgres)" className="h-10 rounded-xl border bg-white/0 p-2 text-sm dark:bg-white/5 dark:text-white" />
                <input name="usuario" placeholder="Usuario (postgres)" className="h-10 rounded-xl border bg-white/0 p-2 text-sm dark:bg-white/5 dark:text-white" />
                <input name="contrasena" type="password" placeholder="Supabase: contraseña de la base" className="h-10 rounded-xl border bg-white/0 p-2 text-sm sm:col-span-2 dark:bg-white/5 dark:text-white" />
                <input name="intervalo" type="number" min={3} max={60} defaultValue={5} placeholder="Sondeo (s)" className="h-10 rounded-xl border bg-white/0 p-2 text-sm dark:bg-white/5 dark:text-white" />
                <div className="flex gap-2 sm:col-span-2">
                  <button className="rounded-xl bg-brand-500 px-4 py-2 text-sm font-medium text-white">
                    Conectar y crear el esquema (migraciones automáticas)
                  </button>
                </div>
                <p className="text-xs text-gray-500 dark:text-white/60 sm:col-span-2">
                  Qué credenciales pide cada proveedor: <b>Neon</b>, la cadena de conexión directa de tu proyecto
                  (Neon Console › Connection string). <b>Supabase</b>, host, puerto (5432), base «postgres»,
                  usuario «postgres» y la contraseña de la base (Project Settings › Database). La aplicación crea el
                  esquema, el rol de aplicación y el token de esta instalación; solo el rol dueño y esta app ven las
                  credenciales.
                </p>
              </form>
            )}
            {tokenNube ? (
              <div className="rounded-xl border border-brand-200 bg-brand-50 p-3">
                <p className="mb-1 text-xs font-semibold text-navy-700 dark:text-white">Token de miembro (una sola vez):</p>
                <code className="block select-all rounded-lg bg-white px-3 py-2 font-mono text-sm text-brand-600">{tokenNube}</code>
              </div>
            ) : null}
            {pasosNube ? (
              <ul className="list-disc pl-5 text-xs text-gray-600 dark:text-white/70">
                {pasosNube.map((paso, i) => (
                  <li key={i}>{paso}</li>
                ))}
              </ul>
            ) : null}
          </div>
        )}

        {seccion(
          'Trabajo en equipo',
          7,
          <p className="text-sm text-gray-600 dark:text-white/70">
            Miembros, ramas por integrante, aprobación de cambios y merge. Etapa 7.
          </p>
        )}
      </div>
    </div>
  );
}
