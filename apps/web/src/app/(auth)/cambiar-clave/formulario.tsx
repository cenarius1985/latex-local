'use client';
import { useIdioma } from '@/i18n/Idioma';

import { FormEvent, useState } from 'react';
import { useRouter } from 'next/navigation';
import AuthLayout from '@/components/auth/AuthLayout';
import InputField from '@/components/fields/InputField';
import { api } from '@/lib/client/api';
import Swal from 'sweetalert2';
import { avisoExito } from '@/lib/client/avisos';

/* Con `obligatorio` (la clave inicial no se ha cambiado) el aviso explica por
   qué no se puede hacer nada más; si no, es un cambio voluntario. */
export default function FormularioCambioDeClave({ obligatorio, correo }: { obligatorio: boolean; correo: string }) {
  const { tr } = useIdioma();
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const router = useRouter();

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setError(null);
    const datos = new FormData(evento.currentTarget);
    setOcupado(true);
    try {
      const resultado = await api<{ salir: boolean }>('/api/auth/cambiar-clave', {
        method: 'POST',
        body: JSON.stringify({
          actual: datos.get('actual'),
          nueva: datos.get('nueva'),
          confirmacion: datos.get('confirmacion'),
        }),
      });
      if (resultado.salir) {
        let intervalo: ReturnType<typeof setInterval> | undefined;
        await Swal.fire({
          icon: 'success', title: tr("Clave actualizada"),
          html: tr("Vuelve a ingresar con tu nueva clave en <b>3</b> segundos."),
          timer: 3000, timerProgressBar: true, showConfirmButton: false,
          allowOutsideClick: false, allowEscapeKey: false,
          didOpen: () => {
            const cuenta = Swal.getHtmlContainer()?.querySelector('b');
            intervalo = setInterval(() => {
              if (cuenta) cuenta.textContent = String(Math.max(1, Math.ceil((Swal.getTimerLeft() ?? 0) / 1000)));
            }, 100);
          },
          willClose: () => clearInterval(intervalo),
        });
        const volver = new URLSearchParams(window.location.search).get('siguiente') ?? '';
        window.location.replace(/^\/reuniones\?id=[0-9a-f-]{36}$/i.test(volver)
          ? '/login?siguiente=' + encodeURIComponent(volver) : '/login');
        return;
      }
      avisoExito(tr("Clave cambiada"), tr("Las demás sesiones de esta cuenta quedaron cerradas."));
      router.replace('/proyectos');
      router.refresh();
    } catch (error_) {
      setError(error_ instanceof Error ? error_.message : tr("No se pudo cambiar la clave"));
      setOcupado(false);
    }
  }

  async function salir() {
    await api('/api/auth/logout', { method: 'POST', body: '{}' }).catch(() => undefined);
    router.replace('/login');
    router.refresh();
  }

  return (
    <AuthLayout
      titulo={obligatorio ? tr("Cambia tu clave inicial") : tr("Cambiar clave")}
      subtitulo={
        obligatorio
          ? tr("Ingresa la clave provisional de {0} y elige una clave propia para continuar.", correo)
          : tr("Elige una clave nueva para {0}. Al cambiarla, las demás sesiones de esta cuenta se cierran.", correo)
      }
    >
      <form onSubmit={enviar}>
        <InputField label={tr("Clave actual")} id="actual" name="actual" type="password" required autoComplete="current-password" />
        <InputField
          label={tr("Clave nueva")}
          id="nueva"
          name="nueva"
          type="password"
          required
          minLength={10}
          autoComplete="new-password"
          extra="mb-1"
        />
        <p className="mb-3 ml-1 text-sm text-gray-500 dark:text-white/60">{tr("Al menos 10 caracteres; mejor con letras, números y símbolos.")}</p>
        <InputField label={tr("Repite la clave nueva")} id="confirmacion" name="confirmacion" type="password" required autoComplete="new-password" />
        {error ? (
          <p className="mb-3 rounded-lg bg-error-100 px-3 py-2 text-sm text-error-600" role="alert">{tr(error)}</p>
        ) : null}
        <button
          type="submit"
          disabled={ocupado}
          className="mb-4 w-full rounded-xl bg-brand-500 px-5 py-3 text-base font-medium text-white transition hover:bg-brand-600 disabled:opacity-60"
        >
          {ocupado ? tr("Cambiando…") : tr("Cambiar clave")}
        </button>
        <div className="flex justify-end text-sm">
          <button type="button" onClick={salir} className="font-medium text-gray-600 hover:underline dark:text-gray-400">
            {tr("Cerrar sesión")}
          </button>
        </div>
      </form>
    </AuthLayout>
  );
}
