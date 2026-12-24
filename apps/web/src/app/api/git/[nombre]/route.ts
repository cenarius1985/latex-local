import { conIdioma } from '@/i18n/respuestas';
import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { csrfValido, exigirSesion } from '@/lib/auth/session';
import { errorEngine } from '@/lib/engine';
import { engineFetch } from '@/lib/engine';
import {
  agregarRemoto,
  compararRama,
  conexiones,
  crearEtiqueta,
  crearRama,
  deshacerUltimo,
  descargar,
  estado as estadoGit,
  guardarConexion,
  guardarHito,
  historial,
  registrar,
  subir,
  ramas as listarRamas,
} from '@/lib/git';

/* Panel Git del proyecto. Local y GitHub/Gitea desde aquí; las operaciones
   que reescriben archivos van al motor por el proxy (rama, restaurar, pull). */
type Contexto = { params: Promise<{ nombre: string }> };

async function autorDe() {
  const sesion = await exigirSesion();
  return { nombre: sesion.nombre, correo: sesion.correo };
}

async function getRoute(_request: Request, contexto: Contexto) {
  try {
    await exigirSesion();
    const { nombre } = await contexto.params;
    const proyecto = decodeURIComponent(nombre);
    const [estado, log, rams, bitacora] = await Promise.all([
      estadoGit(proyecto),
      historial(proyecto).catch(() => []),
      listarRamas(proyecto).catch(() => [] as string[]),
      db`
        SELECT tipo, referencia, mensaje, estado, detalle, creado_en FROM git_operaciones
        ORDER BY creado_en DESC LIMIT 20
      `,
    ]);
    return NextResponse.json({ estado, log, ramas: rams, bitacora, conexiones: await conexiones() });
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
    const autor = await autorDe();
    const { nombre } = await contexto.params;
    const proyecto = decodeURIComponent(nombre);
    const cuerpo = await request.json();
    const accion = String(cuerpo.accion ?? '');
    switch (accion) {
      case 'activar': {
        const respuesta = await engineFetch(`/api/projects/${encodeURIComponent(proyecto)}/git/activar`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ nombre: autor.nombre, correo: autor.correo }),
        });
        if (!respuesta.ok) throw new Error((await respuesta.json()).detail ?? 'El motor no pudo activar Git');
        await registrar(proyecto, autor, 'activar', 'main', 'repositorio Git activado', 'ok', {});
        return NextResponse.json({ ok: true });
      }
      case 'commit': {
        const mensaje = String(cuerpo.mensaje ?? '').trim();
        if (!mensaje) return NextResponse.json({ detail: 'Escribe un mensaje para el hito.' }, { status: 400 });
        return NextResponse.json(await guardarHito(proyecto, mensaje, autor, Boolean(cuerpo.automatico)));
      }
      case 'rama': {
        // Reescribe archivos de trabajo: pasa por el motor con instantáneas.
        const respuesta = await engineFetch(`/api/projects/${encodeURIComponent(proyecto)}/git/rama`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ rama: cuerpo.rama, crear: Boolean(cuerpo.crear) }),
        });
        if (!respuesta.ok) throw new Error((await respuesta.json()).detail ?? 'El motor rechazó el cambio de rama');
        await registrar(proyecto, autor, 'rama', String(cuerpo.rama), `cambio a ${cuerpo.rama}`, 'ok', {});
        return NextResponse.json({ ok: true });
      }
      case 'crear-rama':
        return NextResponse.json(await crearRama(proyecto, String(cuerpo.rama), autor));
      case 'etiqueta': {
        const nombre2 = String(cuerpo.nombre ?? '').trim();
        if (!nombre2) return NextResponse.json({ detail: 'Nombre de etiqueta requerido' }, { status: 400 });
        return NextResponse.json(await crearEtiqueta(proyecto, nombre2, String(cuerpo.mensaje ?? ''), autor));
      }
      case 'restaurar': {
        const respuesta = await engineFetch(`/api/projects/${encodeURIComponent(proyecto)}/git/restaurar`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ commit: cuerpo.commit, archivo: cuerpo.archivo ?? null }),
        });
        if (!respuesta.ok) throw new Error((await respuesta.json()).detail ?? 'El motor rechazó la restauración');
        const mensaje = cuerpo.archivo
          ? `archivo ${cuerpo.archivo} restaurado desde ${String(cuerpo.commit).slice(0, 10)}`
          : `proyecto restaurado al commit ${String(cuerpo.commit).slice(0, 10)}`;
        await guardarHito(proyecto, mensaje, autor, true);
        await registrar(proyecto, autor, 'restaurar', String(cuerpo.commit), mensaje, 'ok', { archivo: cuerpo.archivo ?? null });
        return NextResponse.json({ ok: true });
      }
      case 'deshacer':
        return NextResponse.json(await deshacerUltimo(proyecto, autor));
      case 'comparar':
        return NextResponse.json(await compararRama(proyecto, String(cuerpo.rama)));
      case 'pull': {
        const destino = await descargar(proyecto);
        const respuesta = await engineFetch(`/api/projects/${encodeURIComponent(proyecto)}/git/pull`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(destino),
        });
        if (!respuesta.ok) {
          const error = await respuesta.json().catch(() => null);
          return NextResponse.json({ detail: error?.detail ?? 'El motor no pudo aplicar los cambios.' }, { status: respuesta.status });
        }
        await registrar(proyecto, autor, 'pull', destino.rama, 'cambios traídos del remoto', 'ok', destino);
        return NextResponse.json({ ok: true });
      }
      case 'push':
        return NextResponse.json(await subir(proyecto, autor));
      case 'fusionar_rama': {
        // Fusión de equipo: reescribe archivos, pasa por el motor.
        const respuesta = await engineFetch(`/api/projects/${encodeURIComponent(proyecto)}/git/fusionar`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ rama: cuerpo.rama, mensaje: cuerpo.mensaje ?? `Fusión aprobada de ${cuerpo.rama}` }),
        });
        if (!respuesta.ok) throw new Error((await respuesta.json()).detail ?? 'La fusión falló');
        await registrar(proyecto, autor, 'merge', String(cuerpo.rama), `fusión aprobada de ${cuerpo.rama}`, 'ok', {});
        return NextResponse.json({ ok: true });
      }
      case 'remoto':
        return NextResponse.json(await agregarRemoto(proyecto, String(cuerpo.url)));
      case 'clonar': {
        const respuesta = await engineFetch('/api/projects/clonar', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: cuerpo.url, nombre: cuerpo.nombre }),
        });
        if (!respuesta.ok) throw new Error((await respuesta.json()).detail ?? 'El clonado falló');
        await db.begin(async (tx) => {
          await tx`select set_config('app.usuario_id', ${sesion.usuario_id}, true)`;
          await tx`
            INSERT INTO proyectos (nombre, carpeta, enlazada, archivo_principal, motor)
            VALUES (${String(cuerpo.nombre)}, ${String(cuerpo.nombre)}, false, 'main.tex', 'pdflatex')
            ON CONFLICT (carpeta) DO UPDATE SET actualizado_en = now()
          `;
        });
        await registrar(String(cuerpo.nombre), autor, 'clonar', '', `clonado desde ${cuerpo.url}`, 'ok', {});
        return NextResponse.json({ ok: true, nombre: cuerpo.nombre });
      }
      case 'politica': {
        const politica = String(cuerpo.auto_commit ?? 'apagado');
        if (!['apagado', 'por_cambios', 'por_minutos', 'al_cerrar'].includes(politica)) {
          return NextResponse.json({ detail: 'Política inválida' }, { status: 400 });
        }
        await db`UPDATE proyectos SET auto_commit = ${politica}, actualizado_en = now() WHERE carpeta = ${proyecto}`;
        return NextResponse.json({ ok: true, auto_commit: politica });
      }
      case 'conectar': {
        const id = await guardarConexion(
          String(cuerpo.proveedor ?? 'github'),
          String(cuerpo.nombre ?? 'GitHub'),
          String(cuerpo.url_base ?? ''),
          String(cuerpo.usuario ?? ''),
          String(cuerpo.token ?? ''),
          cuerpo.id ? String(cuerpo.id) : undefined
        );
        return NextResponse.json({ ok: true, id });
      }
      default:
        return NextResponse.json({ detail: 'Acción desconocida' }, { status: 400 });
    }
  } catch (error) {
    return errorEngine(error);
  }
}

export const GET = conIdioma(getRoute);
export const POST = conIdioma(postRoute);
