'use client';
import { useIdioma } from '@/i18n/Idioma';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/client/api';
import { fuentesContexto, LIMITE_CONTEXTO, type FuenteContexto } from '@/lib/ia-contexto';

interface Conversacion {
  id: string;
  titulo: string;
  proveedor: string | null;
  modelo: string;
}

interface Mensaje {
  rol: string;
  contenido: string;
  envio_autorizado?: boolean;
  proveedor?: string | null;
  rol_usado?: string | null;
  creado_en: string;
}

interface ProveedorVista {
  id: string;
  nombre: string;
  configurado: boolean;
  autorizado_para_documentos: boolean;
}

/* El usuario elige las fuentes y confirma su envío con el botón de consulta.
   El servidor lee las versiones vigentes y exige un proveedor autorizado. */
export default function AsistenteIa(props: { nombre: string }) {
  const { tr } = useIdioma();
  const { nombre } = props;
  const proyectoCod = encodeURIComponent(nombre);
  const [conversaciones, setConversaciones] = useState<Conversacion[]>([]);
  const [activa, setActiva] = useState<string | null>(null);
  const [mensajes, setMensajes] = useState<Mensaje[]>([]);
  const [texto, setTexto] = useState('');
  const [fuentes, setFuentes] = useState<FuenteContexto[]>([]);
  const [seleccionContexto, setSeleccionContexto] = useState('');
  const [errorFuentes, setErrorFuentes] = useState<string | null>(null);
  const [proveedores, setProveedores] = useState<ProveedorVista[]>([]);
  /** Vacío = automático: proveedor principal y, si falla, el de respaldo. */
  const [proveedorElegido, setProveedorElegido] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const finRef = useRef<HTMLDivElement>(null);
  const seleccionadas = seleccionContexto === 'proyecto'
    ? fuentes.filter((fuente) => /\.tex$/i.test(fuente.path))
    : fuentes.filter((fuente) => fuente.path === seleccionContexto);
  const bytes = seleccionadas.reduce((total, archivo) => total + archivo.size, 0);
  const conDocumento = seleccionadas.length > 0;
  const porBloques = bytes > LIMITE_CONTEXTO;
  const autorizados = proveedores.filter((p) => p.autorizado_para_documentos);
  const proveedorAutorizado = proveedorElegido
    ? autorizados.some((p) => p.id === proveedorElegido)
    : autorizados.length > 0;

  async function cargar(id?: string | null) {
    try {
      const datos = await api<{ conversaciones: Conversacion[]; activa: string | null; mensajes: Mensaje[] }>(
        `/api/ia/${proyectoCod}${id ? `?conversacion=${encodeURIComponent(id)}` : ''}`
      );
      setConversaciones(datos.conversaciones);
      setActiva(datos.activa);
      setMensajes(datos.mensajes);
      const ps = await api<{ proveedores: ProveedorVista[] }>('/api/ia/proveedores');
      setProveedores(ps.proveedores.filter((p) => p.configurado));
    } catch (error_) {
      setError(error_ instanceof Error ? error_.message : tr("No se pudo cargar el asistente"));
    }
  }

  useEffect(() => {
    cargar();
    setSeleccionContexto('');
    setFuentes([]);
    setErrorFuentes(null);
    Promise.all([
      api<{ main_file: string }>(`/api/motor/projects/${proyectoCod}/config`),
      api<FuenteContexto[]>(`/api/motor/projects/${proyectoCod}/files`),
    ]).then(([config, archivos]) => setFuentes(fuentesContexto(archivos, config.main_file)))
      .catch((error_: unknown) => setErrorFuentes(error_ instanceof Error ? error_.message : tr("No se pudieron listar las fuentes.")));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nombre]);

  useEffect(() => {
    finRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [mensajes]);

  async function enviar() {
    if (!texto.trim() || ocupado || (conDocumento && !proveedorAutorizado)) return;
    setOcupado(true);
    setError(null);
    let conversacion = activa;
    try {
      if (!conversacion) {
        const nueva = await api<{ id: string }>(`/api/ia/${proyectoCod}`, {
          method: 'POST',
          body: JSON.stringify({ accion: 'nueva', titulo: texto.slice(0, 60) }),
        });
        conversacion = nueva.id;
        setActiva(nueva.id);
        await cargar(nueva.id);
      }
      const respuesta = await api<{ mensajes: Mensaje[] }>(`/api/ia/${proyectoCod}`, {
        method: 'POST',
        body: JSON.stringify({
          accion: 'enviar',
          conversacion_id: conversacion,
          proveedor_id: proveedorElegido || undefined,
          texto,
          enviar_documento: conDocumento,
          archivos_contexto: conDocumento ? seleccionadas.map((archivo) => archivo.path) : undefined,
        }),
      });
      setMensajes(respuesta.mensajes);
      setTexto('');
    } catch (error_) {
      setError(error_ instanceof Error ? error_.message : tr("La consulta falló"));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div className="mt-3">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold text-navy-700 dark:text-white">{tr("Asistente IA ·")} {nombre}</h1>
          <p className="text-sm text-gray-600 dark:text-gray-400">
            {tr("Selecciona las fuentes del proyecto para revisar su contenido y pedir modificaciones.")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/proyectos/${proyectoCod}/editor`} className="rounded-xl border border-gray-300 px-4 py-2 text-sm text-navy-700 dark:border-white/20 dark:text-white">
            {tr("← Editor")}
          </Link>
          <button
            disabled={ocupado}
            onClick={async () => {
              const nueva = await api<{ id: string }>(`/api/ia/${proyectoCod}`, {
                method: 'POST',
                body: JSON.stringify({ accion: 'nueva', titulo: tr("Nueva conversación") }),
              });
              await cargar(nueva.id);
              setMensajes([]);
            }}
            className="rounded-xl bg-brand-500 px-4 py-2 text-sm font-medium text-white"
          >
            {tr("Nueva conversación")}
          </button>
        </div>
      </div>

      <div className="mb-3 flex flex-wrap gap-2">
        <select
          value={activa ?? ''}
          disabled={ocupado}
          onChange={(e) => cargar(e.target.value)}
          className="h-10 rounded-xl border bg-white p-2 text-sm dark:bg-navy-800 dark:text-white"
        >
          {conversaciones.length === 0 ? <option value="">{tr("Sin conversaciones")}</option> : null}
          {conversaciones.map((c) => (
            <option key={c.id} value={c.id}>{c.titulo} · {c.proveedor ?? tr("automático")}</option>
          ))}
        </select>
        <select
          value={proveedorElegido}
          disabled={ocupado}
          onChange={(e) => setProveedorElegido(e.target.value)}
          className="h-10 rounded-xl border bg-white p-2 text-sm dark:bg-navy-800 dark:text-white"
          title={tr("Automático usa el proveedor principal y, si falla, el de respaldo (se configuran en Ajustes)")}
        >
          <option value="">{tr("Automático: principal → respaldo")}</option>
          {proveedores.map((p) => (
            <option key={p.id} value={p.id}>{p.nombre}</option>
          ))}
        </select>
      </div>

      <div className="rounded-2xl bg-white p-4 shadow-xl shadow-shadow-500 dark:!bg-navy-700 dark:shadow-none">
        <div className="max-h-[50vh] space-y-3 overflow-y-auto">
          {mensajes.length === 0 ? (
            <p className="text-sm text-gray-500 dark:text-white/60">
              {tr("Pregunta por LaTeX, redacción, estructura o bibliografía. Ejemplos: «revisa la coherencia de esta sección», «genera el esqueleto de un capítulo de metodología», «explica este error de compilación».")}
            </p>
          ) : null}
          {mensajes.map((m, i) => (
            <div
              key={i}
              className={`rounded-xl p-3 text-sm ${
                m.rol === 'usuario'
                  ? 'ml-auto max-w-[80%] bg-brand-50 text-navy-700 dark:bg-navy-800 dark:text-white'
                  : 'max-w-[90%] bg-gray-100 text-navy-700 dark:bg-white/5 dark:text-white/90'
              }`}
            >
              <pre className="whitespace-pre-wrap font-sans">{m.contenido}</pre>
              {m.rol === 'asistente' && m.proveedor ? (
                <p className="mt-1 text-xs text-gray-500 dark:text-white/60">
                  {tr("Respuesta de")} {m.proveedor}
                  {m.rol_usado === 'respaldo' ? tr(" (proveedor de respaldo)") : ''}
                </p>
              ) : null}
              {m.rol === 'usuario' && m.envio_autorizado ? (
                <p className="mt-1 text-xs text-gray-500 dark:text-white/60">{tr("Consulta con fuentes del proyecto")}</p>
              ) : null}
            </div>
          ))}
          {ocupado ? <p role="status" className="text-sm text-gray-500">{conDocumento && porBloques ? tr("Analizando los párrafos por bloques y sintetizando el contexto. Puede tardar varios minutos…") : tr("Pensando…")}</p> : null}
          <div ref={finRef} />
        </div>

        {error ? <p className="mt-3 rounded-lg bg-red-100 px-3 py-2 text-sm text-red-700">{error}</p> : null}

        <div className="mt-4">
          <textarea
            value={texto}
            disabled={ocupado}
            onChange={(e) => setTexto(e.target.value)}
            placeholder={tr("Escribe tu consulta…")}
            className="h-24 w-full rounded-xl border bg-white/0 p-3 text-sm text-navy-700 outline-none dark:bg-white/5 dark:text-white"
          />
          <div className="mt-2 rounded-xl border border-gray-200 p-3 dark:border-white/10">
            <label className="text-sm font-medium text-navy-700 dark:text-white" htmlFor="contexto-proyecto">{tr("Contexto del proyecto")}</label>
            <select id="contexto-proyecto" value={seleccionContexto} disabled={ocupado} onChange={(e) => setSeleccionContexto(e.target.value)}
              className="mt-1 block w-full rounded-lg border bg-white p-2 text-sm dark:bg-navy-800 dark:text-white">
              <option value="">{tr("Sin fuentes del proyecto")}</option>
              {fuentes.some((archivo) => /\.tex$/i.test(archivo.path)) ? <option value="proyecto">{tr("Todo el documento (.tex)")}</option> : null}
              {fuentes.map((archivo) => <option key={archivo.path} value={archivo.path}>{archivo.path}</option>)}
            </select>
            {errorFuentes ? <p className="mt-1 text-xs text-red-600">{errorFuentes}</p> : null}
            <p className="mt-2 text-xs text-gray-600 dark:text-white/70">
              {conDocumento
                ? `Se adjuntarán ${seleccionadas.length} archivos (${(bytes / 1000).toFixed(1)} KB) al proveedor ${proveedorElegido ? proveedores.find((p) => p.id === proveedorElegido)?.nombre ?? 'elegido' : tr("principal o respaldo autorizado")}.`
                : tr("Elige todo el documento o un archivo concreto para que el asistente pueda leerlo.")}
            </p>
            {conDocumento && porBloques ? <p className="mt-1 text-xs text-gray-600 dark:text-white/70">{tr("Se recorrerán las fuentes por bloques de párrafos y se destilarán las notas antes de responder.")}</p> : null}
            {conDocumento && !proveedorAutorizado ? <p className="mt-1 text-xs text-red-600">{tr("Autoriza al proveedor para documentos en Ajustes › Asistente de IA.")}</p> : null}
          </div>
          <div className="mt-2 flex justify-end">
            <button
              onClick={enviar}
              disabled={ocupado || !texto.trim() || (conDocumento && !proveedorAutorizado)}
              className="ml-auto rounded-xl bg-brand-500 px-5 py-2 text-sm font-medium text-white disabled:opacity-60"
            >
              {ocupado ? tr("Enviando…") : conDocumento ? tr("Enviar con fuentes") : tr("Enviar")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
