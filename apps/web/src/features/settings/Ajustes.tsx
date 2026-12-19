'use client';

import { useEffect, useState } from 'react';
import { api, csrfToken } from '@/lib/client/api';

interface SesionInfo {
  sesion: { correo: string; nombre: string; rol: string } | null;
}

interface InvitacionInfo {
  expira_en: string | null;
  usado_en: string | null;
}

/* Ajustes de la instalación. La sección de cuenta funciona desde la Etapa 1;
   Git, IA, Nube y Equipo se habilitan con sus etapas (2, 5, 6 y 7). */
export default function Ajustes() {
  const [sesion, setSesion] = useState<SesionInfo['sesion']>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [nuevaClave, setNuevaClave] = useState('');
  const [invitacion, setInvitacion] = useState<string | null>(null);

  useEffect(() => {
    api<SesionInfo>('/api/sesion').then((d) => setSesion(d.sesion)).catch(() => undefined);
  }, []);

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
          'Git y respaldo en la nube',
          2,
          <p className="text-sm text-gray-600 dark:text-white/70">
            Conexión con GitHub o Gitea, commits automáticos y ramas por hito. Se habilita en la Etapa 2.
          </p>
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
          5,
          <p className="text-sm text-gray-600 dark:text-white/70">
            Proveedores Claude, GPT, DeepSeek, Kimi, GLM (Z.ai) y modelos locales (Ollama, LM Studio), con URL y
            credenciales editables. Etapa 5.
          </p>
        )}

        {seccion(
          'Nube compartida (Neon o Supabase)',
          6,
          <p className="text-sm text-gray-600 dark:text-white/70">
            Sincronización del tablero entre instalaciones con Neon o Supabase: pegas las credenciales y el esquema
            se crea y se actualiza solo. Etapa 6.
          </p>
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
