'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/client/api';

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
}

/* Conversación con el asistente dentro del proyecto. El envío del fragmento
   del documento es opt-in por mensaje y exige que el proveedor esté
   autorizado en Ajustes (consentimiento explícito, RF-E5). */
export default function AsistenteIa(props: { nombre: string }) {
  const { nombre } = props;
  const proyectoCod = encodeURIComponent(nombre);
  const [conversaciones, setConversaciones] = useState<Conversacion[]>([]);
  const [activa, setActiva] = useState<string | null>(null);
  const [mensajes, setMensajes] = useState<Mensaje[]>([]);
  const [texto, setTexto] = useState('');
  const [enviarDocumento, setEnviarDocumento] = useState(false);
  const [proveedores, setProveedores] = useState<ProveedorVista[]>([]);
  /** Vacío = automático: proveedor principal y, si falla, el de respaldo. */
  const [proveedorElegido, setProveedorElegido] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const finRef = useRef<HTMLDivElement>(null);

  async function cargar(id?: string | null) {
    try {
      const datos = await api<{ conversaciones: Conversacion[]; activa: string | null; mensajes: Mensaje[] }>(
        `/api/ia/${proyectoCod}`
      );
      setConversaciones(datos.conversaciones);
      const elegida = id ?? datos.activa;
      setActiva(elegida);
      setMensajes(elegida === datos.activa ? datos.mensajes : []);
      const ps = await api<{ proveedores: ProveedorVista[] }>('/api/ia/proveedores');
      setProveedores(ps.proveedores.filter((p) => p.configurado));
    } catch (error_) {
      setError(error_ instanceof Error ? error_.message : 'No se pudo cargar el asistente');
    }
  }

  useEffect(() => {
    cargar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nombre]);

  useEffect(() => {
    finRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [mensajes]);

  async function enviar() {
    if (!texto.trim() || ocupado) return;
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
      }
      let contexto: string | undefined;
      if (enviarDocumento) {
        const fuente = await api<{ content: string }>(
          `/api/motor/projects/${proyectoCod}/files/main.tex`
        );
        contexto = fuente.content.slice(0, 12000);
      }
      const respuesta = await api<{ mensajes: Mensaje[] }>(`/api/ia/${proyectoCod}`, {
        method: 'POST',
        body: JSON.stringify({
          accion: 'enviar',
          conversacion_id: conversacion,
          proveedor_id: proveedorElegido || undefined,
          texto,
          enviar_documento: enviarDocumento,
          contexto,
        }),
      });
      setMensajes(respuesta.mensajes);
      setTexto('');
      setEnviarDocumento(false);
    } catch (error_) {
      setError(error_ instanceof Error ? error_.message : 'La consulta falló');
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div className="mt-3">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold text-navy-700 dark:text-white">Asistente IA · {nombre}</h1>
          <p className="text-sm text-gray-600 dark:text-gray-400">
            La conversación queda guardada en tu base local. Los proveedores se configuran en Ajustes.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/proyectos/${proyectoCod}/editor`} className="rounded-xl border border-gray-300 px-4 py-2 text-sm text-navy-700 dark:border-white/20 dark:text-white">
            ← Editor
          </Link>
          <button
            onClick={async () => {
              const nueva = await api<{ id: string }>(`/api/ia/${proyectoCod}`, {
                method: 'POST',
                body: JSON.stringify({ accion: 'nueva', titulo: 'Nueva conversación' }),
              });
              await cargar(nueva.id);
              setMensajes([]);
            }}
            className="rounded-xl bg-brand-500 px-4 py-2 text-sm font-medium text-white"
          >
            Nueva conversación
          </button>
        </div>
      </div>

      <div className="mb-3 flex flex-wrap gap-2">
        <select
          value={activa ?? ''}
          onChange={(e) => cargar(e.target.value)}
          className="h-10 rounded-xl border bg-white p-2 text-sm dark:bg-navy-800 dark:text-white"
        >
          {conversaciones.length === 0 ? <option value="">Sin conversaciones</option> : null}
          {conversaciones.map((c) => (
            <option key={c.id} value={c.id}>{c.titulo} · {c.proveedor ?? 'automático'}</option>
          ))}
        </select>
        <select
          value={proveedorElegido}
          onChange={(e) => setProveedorElegido(e.target.value)}
          className="h-10 rounded-xl border bg-white p-2 text-sm dark:bg-navy-800 dark:text-white"
          title="Automático usa el proveedor principal y, si falla, el de respaldo (se configuran en Ajustes)"
        >
          <option value="">Automático: principal → respaldo</option>
          {proveedores.map((p) => (
            <option key={p.id} value={p.id}>{p.nombre}</option>
          ))}
        </select>
      </div>

      <div className="rounded-2xl bg-white p-4 shadow-xl shadow-shadow-500 dark:!bg-navy-700 dark:shadow-none">
        <div className="max-h-[50vh] space-y-3 overflow-y-auto">
          {mensajes.length === 0 ? (
            <p className="text-sm text-gray-500 dark:text-white/60">
              Pregunta por LaTeX, redacción, estructura o bibliografía. Ejemplos: «revisa la coherencia de esta
              sección», «genera el esqueleto de un capítulo de metodología», «explica este error de compilación».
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
                  Respuesta de {m.proveedor}
                  {m.rol_usado === 'respaldo' ? ' (proveedor de respaldo)' : ''}
                </p>
              ) : null}
            </div>
          ))}
          {ocupado ? <p className="text-sm text-gray-400">Pensando…</p> : null}
          <div ref={finRef} />
        </div>

        {error ? <p className="mt-3 rounded-lg bg-red-100 px-3 py-2 text-sm text-red-700">{error}</p> : null}

        <div className="mt-4">
          <textarea
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            placeholder="Escribe tu consulta…"
            className="h-24 w-full rounded-xl border bg-white/0 p-3 text-sm text-navy-700 outline-none dark:bg-white/5 dark:text-white"
          />
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-1 text-xs text-gray-600 dark:text-white/70" title="Envía el inicio de main.tex al proveedor (requiere autorización en Ajustes)">
              <input type="checkbox" checked={enviarDocumento} onChange={(e) => setEnviarDocumento(e.target.checked)} />
              Adjuntar fragmento del documento
            </label>
            <button
              onClick={enviar}
              disabled={ocupado || !texto.trim()}
              className="ml-auto rounded-xl bg-brand-500 px-5 py-2 text-sm font-medium text-white disabled:opacity-60"
            >
              {ocupado ? 'Enviando…' : 'Enviar'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
