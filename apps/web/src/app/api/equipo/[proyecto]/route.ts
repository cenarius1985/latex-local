import { conIdioma } from '@/i18n/respuestas';
import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { csrfValido, exigirSesion } from '@/lib/auth/session';
import { engineFetch } from '@/lib/engine';
import { errorEngine } from '@/lib/engine';
import { gitDe, registrar } from '@/lib/git';

/* Trabajo en equipo (Etapa 7): miembros del proyecto para la instalación
   compartida y flujo de ramas con aprobación y fusión para el distribuido. */
type Contexto = { params: Promise<{ proyecto: string }> };

async function proyectoId(nombre: string): Promise<string> {
  const filas = await db<{ id: string }[]>`SELECT id FROM proyectos WHERE carpeta = ${nombre} LIMIT 1`;
  if (!filas.length) throw new Error('Proyecto no encontrado');
  return filas[0].id;
}

async function rolDe(proyectoId_: string, usuarioId: string): Promise<'lider' | 'miembro' | null> {
  const filas = await db<{ rol: string }[]>`
    SELECT rol FROM proyecto_miembros WHERE proyecto_id = ${proyectoId_}::uuid AND usuario_id = ${usuarioId}::uuid
  `;
  return (filas[0]?.rol as 'lider' | 'miembro') ?? null;
}

async function getRoute(_request: Request, contexto: Contexto) {
  try {
    const sesion = await exigirSesion();
    const { proyecto: nombre } = await contexto.params;
    const id = await proyectoId(decodeURIComponent(nombre));
    const miembros = await db`
      SELECT u.correo, u.nombre, m.rol, m.creado_en FROM proyecto_miembros m
      JOIN usuarios u ON u.id = m.usuario_id WHERE m.proyecto_id = ${id}::uuid ORDER BY m.creado_en
    `;
    const miRol = await rolDe(id, sesion.usuario_id);
    return NextResponse.json({ miembros, mi_rol: miRol });
  } catch (error) {
    return errorEngine(error);
  }
}

async function postRoute(request: Request, contexto: Contexto) {
  if (!(await csrfValido(request))) {
    return NextResponse.json({ detail: 'Solicitud no autorizada' }, { status: 403 });
  }
  try {
    const sesion = await exigirSesion();
    const { proyecto: nombre } = await contexto.params;
    const proyecto = decodeURIComponent(nombre);
    const id = await proyectoId(proyecto);
    const cuerpo = await request.json();
    const accion = String(cuerpo.accion ?? '');
    const miRol = await rolDe(id, sesion.usuario_id);

    if (accion === 'agregar') {
      if (miRol !== 'lider') return NextResponse.json({ detail: 'Solo el líder agrega miembros.' }, { status: 403 });
      const [usuario] = await db`SELECT id FROM usuarios WHERE correo = ${String(cuerpo.correo ?? '').toLowerCase()} LIMIT 1`;
      if (!usuario) return NextResponse.json({ detail: 'No hay una cuenta con ese correo en esta instalación.' }, { status: 404 });
      await db`
        INSERT INTO proyecto_miembros (proyecto_id, usuario_id, rol)
        VALUES (${id}::uuid, ${String(usuario.id)}::uuid, ${cuerpo.rol === 'lider' ? 'lider' : 'miembro'})
        ON CONFLICT (proyecto_id, usuario_id) DO UPDATE SET rol = EXCLUDED.rol
      `;
      return NextResponse.json({ ok: true });
    }

    if (accion === 'quitar') {
      if (miRol !== 'lider') return NextResponse.json({ detail: 'Solo el líder quita miembros.' }, { status: 403 });
      await db`DELETE FROM proyecto_miembros WHERE proyecto_id = ${id}::uuid AND usuario_id = (SELECT id FROM usuarios WHERE correo = ${String(cuerpo.correo ?? '').toLowerCase()})`;
      return NextResponse.json({ ok: true });
    }

    if (accion === 'mi_rama') {
      // Rama propia del integrante: equipo/<correo sin @>. Solo crea la referencia.
      const nombreRama = 'equipo/' + sesion.correo.split('@')[0].replace(/[^a-z0-9-]/gi, '-');
      await gitDe(proyecto).branch([nombreRama]);
      await registrar(proyecto, { nombre: sesion.nombre, correo: sesion.correo }, 'rama', nombreRama, `rama de ${sesion.correo}`, 'ok', {});
      return NextResponse.json({ ok: true, rama: nombreRama });
    }

    if (accion === 'fusionar') {
      if (miRol && miRol !== 'lider') {
        return NextResponse.json({ detail: 'Solo el líder del proyecto fusiona ramas.' }, { status: 403 });
      }
      const rama = String(cuerpo.rama ?? '');
      const mensaje = String(cuerpo.mensaje ?? `Fusión aprobada de ${rama}`);
      const respuesta = await engineFetch(`/api/projects/${encodeURIComponent(proyecto)}/git/fusionar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rama, mensaje }),
      });
      const cuerpoRespuesta = await respuesta.json();
      if (!respuesta.ok) {
        return NextResponse.json(
          { detail: String(cuerpoRespuesta.detail ?? 'La fusión tiene conflictos: revísalos con Git antes de volver a intentar.') },
          { status: respuesta.status }
        );
      }
      await registrar(proyecto, { nombre: sesion.nombre, correo: sesion.correo }, 'merge', rama, mensaje, 'ok', {
        instantanea_antes: cuerpoRespuesta.instantanea_antes,
        instantanea_despues: cuerpoRespuesta.instantanea_despues,
      });
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ detail: 'Acción desconocida' }, { status: 400 });
  } catch (error) {
    return errorEngine(error);
  }
}

export const GET = conIdioma(getRoute);
export const POST = conIdioma(postRoute);
