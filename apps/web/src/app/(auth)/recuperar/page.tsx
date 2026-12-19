'use client';

import { FormEvent, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import AuthLayout from '@/components/auth/AuthLayout';
import InputField from '@/components/fields/InputField';
import { api } from '@/lib/client/api';

export default function PaginaRecuperar() {
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const router = useRouter();

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setError(null);
    setOcupado(true);
    const datos = new FormData(evento.currentTarget);
    try {
      await api('/api/auth/recuperar', {
        method: 'POST',
        body: JSON.stringify({
          correo: datos.get('correo'),
          recuperacion: datos.get('recuperacion'),
          clave: datos.get('clave'),
        }),
      });
      router.replace('/proyectos');
      router.refresh();
    } catch (error_) {
      setError(error_ instanceof Error ? error_.message : 'No se pudo recuperar el acceso');
      setOcupado(false);
    }
  }

  return (
    <AuthLayout
      titulo="Recupera el acceso"
      subtitulo="Usa la clave de recuperación que anotaste al registrarte. Se fijará una clave nueva y se cerrarán tus otras sesiones."
    >
      <form onSubmit={enviar}>
        <InputField label="Correo" id="correo" name="correo" type="email" required placeholder="tu@correo.cl" />
        <InputField label="Clave de recuperación" id="recuperacion" name="recuperacion" type="text" required placeholder="XXXX-XXXX-XXXX-XXXX" />
        <InputField label="Clave nueva" id="clave" name="clave" type="password" required minLength={10} placeholder="Al menos 10 caracteres" />
        {error ? (
          <p className="mb-3 rounded-lg bg-error-100 px-3 py-2 text-sm text-error-600" role="alert">{error}</p>
        ) : null}
        <button
          type="submit"
          disabled={ocupado}
          className="mb-4 w-full rounded-xl bg-brand-500 px-5 py-3 text-base font-medium text-white transition hover:bg-brand-600 disabled:opacity-60"
        >
          {ocupado ? 'Verificando…' : 'Fijar clave nueva'}
        </button>
        <p className="text-center text-sm">
          <Link href="/login" className="font-medium text-gray-600 hover:underline dark:text-gray-400">Volver a iniciar sesión</Link>
        </p>
      </form>
    </AuthLayout>
  );
}
