'use client';
import { useIdioma } from '@/i18n/Idioma';

import { FormEvent, Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import AuthLayout from '@/components/auth/AuthLayout';
import InputField from '@/components/fields/InputField';
import { api } from '@/lib/client/api';

function Formulario() {
  const { tr } = useIdioma();
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const parametros = useSearchParams();

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setError(null);
    setOcupado(true);
    const datos = new FormData(evento.currentTarget);
    try {
      const respuesta = await api<{ cambia_clave?: boolean }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ correo: datos.get('correo'), clave: datos.get('clave') }),
      });
      // Con la clave inicial sin cambiar no hay nada que hacer hasta cambiarla (RF-E1-47).
      const siguiente = parametros.get('siguiente') ?? '/proyectos';
      const volver = /^\/reuniones\?id=[0-9a-f-]{36}$/i.test(siguiente) ? '?siguiente=' + encodeURIComponent(siguiente) : '';
      const destino = respuesta.cambia_clave ? '/cambiar-clave' + volver : siguiente;
      window.location.replace(/^\/(?!\/)/.test(destino) && !destino.includes('\\') ? destino : '/proyectos');
    } catch (error_) {
      setError(error_ instanceof Error ? error_.message : tr("No se pudo iniciar sesión"));
      setOcupado(false);
    }
  }

  return (
    <AuthLayout titulo={tr("Inicia sesión")} subtitulo={tr("Entra con tu correo y tu clave de esta instalación.")}>
      <form onSubmit={enviar}>
        <InputField label={tr("Correo")} id="correo" name="correo" type="email" required placeholder="tu@correo.cl" />
        <InputField label={tr("Clave")} id="clave" name="clave" type="password" required placeholder={tr("Tu clave")} />
        {error ? (
          <p className="mb-3 rounded-lg bg-error-100 px-3 py-2 text-sm text-error-600" role="alert">{tr(error)}</p>
        ) : null}
        <button
          type="submit"
          disabled={ocupado}
          className="mb-4 w-full rounded-xl bg-brand-500 px-5 py-3 text-base font-medium text-white transition hover:bg-brand-600 disabled:opacity-60"
        >
          {ocupado ? tr("Entrando…") : tr("Entrar")}
        </button>
        <div className="flex items-center justify-between text-sm">
          <Link href="/recuperar" className="font-medium text-brand-500 hover:underline">{tr("Olvidé mi clave")}</Link>
          <Link href="/registro" className="font-medium text-gray-600 hover:underline dark:text-gray-400">{tr("Crear cuenta")}</Link>
        </div>
      </form>
    </AuthLayout>
  );
}

export default function PaginaLogin() {
  return (
    <Suspense fallback={null}>
      <Formulario />
    </Suspense>
  );
}
