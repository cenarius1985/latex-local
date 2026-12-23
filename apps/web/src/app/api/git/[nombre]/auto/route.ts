import { conIdioma } from '@/i18n/respuestas';
import { NextResponse } from 'next/server';
import { exigirSesion } from '@/lib/auth/session';
import { guardarHito } from '@/lib/git';
import { errorEngine } from '@/lib/engine';

/* Recibe el sendBeacon del editor al cerrar la vista (política al_cerrar).
   Solo crea un commit de respaldo: no cambia archivos, así que no exige el
   token CSRF del doble envío; la sesión en cookie autoriza. */
async function postRoute(request: Request, contexto: { params: Promise<{ nombre: string }> }) {
  try {
    const sesion = await exigirSesion();
    const { nombre } = await contexto.params;
    const proyecto = decodeURIComponent(nombre);
    await guardarHito(
      proyecto,
      'cambios al cerrar el proyecto',
      { nombre: sesion.nombre, correo: sesion.correo },
      true
    );
    return NextResponse.json({ ok: true });
  } catch {
    // Sin Git activo o sin sesión, el cierre no debe mostrar errores.
    return new NextResponse(null, { status: 204 });
  }
}

export const POST = conIdioma(postRoute);
