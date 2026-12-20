import { redirect } from 'next/navigation';
import { sesionActual } from '@/lib/auth/session';
import FormularioCambioDeClave from './formulario';

/* Cambio de clave. Llegan aquí dos casos: la cuenta todavía conserva la clave
   inicial de la instalación (todas las demás páginas la devuelven aquí,
   RF-E1-47) o el usuario quiere cambiarla desde Ajustes › Cuenta. */
export default async function PaginaCambiarClave() {
  const sesion = await sesionActual();
  if (!sesion) redirect('/login?siguiente=/cambiar-clave');
  return <FormularioCambioDeClave obligatorio={sesion.debe_cambiar_clave} correo={sesion.correo} />;
}
