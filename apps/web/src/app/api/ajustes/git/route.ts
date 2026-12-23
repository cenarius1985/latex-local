import { conIdioma } from '@/i18n/respuestas';
import { NextResponse } from 'next/server';
import { csrfValido, exigirSesion } from '@/lib/auth/session';
import { errorDeSesion } from '@/lib/auth/cambiar-clave';
import { conexiones, guardarConexion } from '@/lib/git';
import { descifrar } from '@/lib/crypto';
import { db } from '@/lib/db';

/* Conexiones Git de la instalación: GitHub o Gitea con token. El token se
   guarda cifrado y al navegador solo le llegan los últimos cuatro caracteres. */
async function getRoute(_request: Request) {
  try {
    await exigirSesion();
    const filas = await db`
      SELECT id, proveedor, nombre, url_base, usuario, token_cifrado FROM conexiones_git ORDER BY creado_en
    `;
    return NextResponse.json({
      conexiones: filas.map((f) => {
        let ultimos: string | null = null;
        if (f.token_cifrado) {
          try {
            const token = descifrar(String(f.token_cifrado), {
              tabla: 'conexiones_git',
              columna: 'token_cifrado',
              id: String(f.id),
            });
            ultimos = '…' + token.slice(-4);
          } catch {
            ultimos = null;
          }
        }
        return {
          id: String(f.id),
          proveedor: f.proveedor,
          nombre: f.nombre,
          url_base: f.url_base,
          usuario: f.usuario,
          token_ultimos: ultimos,
          configurado: Boolean(f.token_cifrado),
        };
      }),
    });
  } catch (error) {
    const sesion = errorDeSesion(error);
    if (sesion) return NextResponse.json({ detail: sesion.mensaje }, { status: sesion.estado });
    return NextResponse.json({ detail: 'Error inesperado' }, { status: 500 });
  }
}

async function postRoute(request: Request) {
  if (!(await csrfValido(request))) {
    return NextResponse.json({ detail: 'Solicitud no autorizada' }, { status: 403 });
  }
  try {
    await exigirSesion();
    const cuerpo = await request.json();
    const proveedor = String(cuerpo.proveedor ?? 'github');
    if (!['github', 'gitea'].includes(proveedor)) {
      return NextResponse.json({ detail: 'Proveedor no soportado' }, { status: 400 });
    }
    const id = await guardarConexion(
      proveedor,
      String(cuerpo.nombre ?? (proveedor === 'github' ? 'GitHub' : 'Gitea')),
      String(cuerpo.url_base ?? ''),
      String(cuerpo.usuario ?? ''),
      String(cuerpo.token ?? ''),
      cuerpo.id ? String(cuerpo.id) : undefined
    );
    return NextResponse.json({ ok: true, id });
  } catch (error) {
    const sesion = errorDeSesion(error);
    if (sesion) return NextResponse.json({ detail: sesion.mensaje }, { status: sesion.estado });
    const mensaje = error instanceof Error ? error.message : 'Error inesperado';
    return NextResponse.json({ detail: mensaje }, { status: 500 });
  }
}

export const GET = conIdioma(getRoute);
export const POST = conIdioma(postRoute);
