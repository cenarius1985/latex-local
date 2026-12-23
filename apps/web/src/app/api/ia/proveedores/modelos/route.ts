import { conIdioma } from '@/i18n/respuestas';
import { NextResponse } from 'next/server';
import { exigirSesion } from '@/lib/auth/session';
import { listarModelos, proveedorPorId } from '@/lib/ia';
import { errorEngine } from '@/lib/engine';

/* Catálogo vigente de un proveedor («Ver modelos vigentes»). No gasta tokens:
   solo lee la lista de modelos con la llave guardada en el servidor. Solo el
   dueño de la instalación puede consultarlo. */
async function getRoute(request: Request) {
  try {
    const sesion = await exigirSesion();
    if (sesion.rol_instalacion !== 'dueno') {
      return NextResponse.json({ detail: 'Solo el dueño de la instalación puede consultar los modelos.' }, { status: 403 });
    }
    const id = new URL(request.url).searchParams.get('id') ?? '';
    const proveedor = await proveedorPorId(id);
    if (!proveedor) return NextResponse.json({ detail: 'Proveedor no encontrado.' }, { status: 404 });
    try {
      const modelos = await listarModelos(proveedor);
      return NextResponse.json({ modelos });
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'No se pudo consultar el catálogo.';
      return NextResponse.json({ detail }, { status: 502 });
    }
  } catch (error) {
    return errorEngine(error);
  }
}

export const GET = conIdioma(getRoute);
