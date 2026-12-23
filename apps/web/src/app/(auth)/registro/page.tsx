'use client';
import { useIdioma } from '@/i18n/Idioma';

import { FormEvent, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import AuthLayout from '@/components/auth/AuthLayout';
import InputField from '@/components/fields/InputField';
import { api } from '@/lib/client/api';

interface RespuestaRegistro {
  dueno: boolean;
  recuperacion: string;
  aviso: string;
}

export default function PaginaRegistro() {
  const { tr } = useIdioma();
  const [error, setError] = useState<string | null>(null);
  const [exito, setExito] = useState<RespuestaRegistro | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const router = useRouter();

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setError(null);
    setOcupado(true);
    const datos = new FormData(evento.currentTarget);
    try {
      const respuesta = await api<RespuestaRegistro>('/api/auth/registro', {
        method: 'POST',
        body: JSON.stringify({
          correo: datos.get('correo'),
          clave: datos.get('clave'),
          nombre: datos.get('nombre'),
          invitacion: datos.get('invitacion'),
        }),
      });
      setExito(respuesta);
    } catch (error_) {
      setError(error_ instanceof Error ? error_.message : tr("No se pudo crear la cuenta"));
    } finally {
      setOcupado(false);
    }
  }

  if (exito) {
    return (
      <AuthLayout titulo={exito.dueno ? tr("Eres el dueño de esta instalación") : tr("Cuenta creada")} subtitulo={exito.aviso}>
        <div className="mb-6 rounded-xl border border-brand-200 bg-brand-50 p-4 dark:border-brand-700 dark:bg-navy-700">
          <p className="mb-2 text-sm font-semibold text-navy-700 dark:text-white">{tr("Clave de recuperación (una sola vez)")}</p>
          <code className="block select-all rounded-lg bg-white px-3 py-3 text-center font-mono text-xl tracking-widest text-navy-700 dark:bg-navy-900 dark:text-brand-100">
            {exito.recuperacion}
          </code>
          <p className="mt-2 text-xs text-gray-600 dark:text-gray-400">
            {tr("Anótala en papel o en tu gestor de contraseñas. Si la pierdes junto con tu clave, la cuenta no se puede recuperar.")}
          </p>
        </div>
        <button
          onClick={() => {
            router.replace('/proyectos');
            router.refresh();
          }}
          className="w-full rounded-xl bg-brand-500 px-5 py-3 text-base font-medium text-white transition hover:bg-brand-600"
        >
          {tr("Ir a mis proyectos")}
        </button>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      titulo={tr("Crea tu cuenta")}
      subtitulo={tr("El primer registro queda como dueño de la instalación; los siguientes necesitan un código de invitación.")}
    >
      <form onSubmit={enviar}>
        <InputField label={tr("Nombre (opcional)")} id="nombre" name="nombre" type="text" placeholder={tr("Tu nombre")} />
        <InputField label={tr("Correo")} id="correo" name="correo" type="email" required placeholder="tu@correo.cl" />
        <InputField label={tr("Clave")} id="clave" name="clave" type="password" required minLength={10} placeholder={tr("Al menos 10 caracteres")} />
        <InputField label={tr("Código de invitación (si ya existe un dueño)")} id="invitacion" name="invitacion" type="text" placeholder={tr("Opcional el primer día")} />
        {error ? (
          <p className="mb-3 rounded-lg bg-error-100 px-3 py-2 text-sm text-error-600" role="alert">{tr(error)}</p>
        ) : null}
        <button
          type="submit"
          disabled={ocupado}
          className="mb-4 w-full rounded-xl bg-brand-500 px-5 py-3 text-base font-medium text-white transition hover:bg-brand-600 disabled:opacity-60"
        >
          {ocupado ? tr("Creando…") : tr("Registrarme")}
        </button>
        <p className="text-center text-sm">
          <Link href="/login" className="font-medium text-gray-600 hover:underline dark:text-gray-400">
            {tr("Ya tengo cuenta: iniciar sesión")}
          </Link>
        </p>
      </form>
    </AuthLayout>
  );
}
