import { conIdioma } from '@/i18n/respuestas';
import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { csrfValido, exigirSesion } from '@/lib/auth/session';
import { engineFetch, errorEngine } from '@/lib/engine';

/* Biblioteca de plantillas. Los archivos los guarda el motor en el volumen
   de datos; aquí los metadatos y las operaciones sobre proyectos. */
interface Plantilla {
  id: string;
  nombre: string;
  descripcion: string;
  etiquetas: string[];
  licencia: string;
  origen: string;
  archivo_principal: string;
  motor: string;
  veces_usada: number;
  archivos: number;
  vista_previa: boolean;
}

async function reflejar(meta: Record<string, unknown>) {
  await db`
    INSERT INTO plantillas (id, nombre, descripcion, origen, licencia, etiquetas, archivo_principal, motor)
    VALUES (${String(meta.id)}, ${String(meta.nombre)}, ${String(meta.descripcion ?? '')}, ${String(meta.origen)},
            ${String(meta.licencia ?? '')}, ${(meta.etiquetas as string[]) ?? []}, ${String(meta.archivo_principal)}, ${String(meta.motor)})
    ON CONFLICT (id) DO UPDATE SET nombre = EXCLUDED.nombre, descripcion = EXCLUDED.descripcion,
      etiquetas = EXCLUDED.etiquetas, archivo_principal = EXCLUDED.archivo_principal, motor = EXCLUDED.motor
  `;
}

async function getRoute(_request: Request) {
  try {
    await exigirSesion();
    // Primera visita: siembra las plantillas de demostración del proyecto.
    const lista = await (await engineFetch('/api/plantillas')).json();
    if (Array.isArray(lista) && lista.length === 0) {
      await engineFetch('/api/plantillas/demostraciones', { method: 'POST', body: '{}' });
      const sembradas = await (await engineFetch('/api/plantillas')).json();
      for (const meta of sembradas as Record<string, unknown>[]) await reflejar(meta);
      return NextResponse.json({ plantillas: sembradas });
    }
    for (const meta of lista as Record<string, unknown>[]) await reflejar(meta);
    return NextResponse.json({ plantillas: lista });
  } catch (error) {
    return errorEngine(error);
  }
}

async function postRoute(request: Request) {
  if (!(await csrfValido(request))) {
    return NextResponse.json({ detail: 'Solicitud no autorizada' }, { status: 403 });
  }
  try {
    const sesion = await exigirSesion();
    const tipo = request.headers.get('content-type') ?? '';
    if (tipo.includes('multipart/form-data')) {
      // Importar ZIP: el motor valida y guarda; la web refleja los metadatos.
      const formulario = await request.formData();
      const archivo = formulario.get('file');
      if (!(archivo instanceof File)) return NextResponse.json({ detail: 'Adjunta el ZIP de la plantilla' }, { status: 400 });
      const salida = new FormData();
      salida.append('file', archivo, archivo.name);
      salida.append('nombre', String(formulario.get('nombre') ?? archivo.name.replace(/\.zip$/i, '')));
      salida.append('descripcion', String(formulario.get('descripcion') ?? ''));
      salida.append('etiquetas', String(formulario.get('etiquetas') ?? ''));
      const respuesta = await engineFetch('/api/plantillas/importar', { method: 'POST', body: salida });
      const meta = await respuesta.json();
      if (!respuesta.ok) return NextResponse.json(meta, { status: respuesta.status });
      await reflejar(meta);
      return NextResponse.json(meta);
    }
    const cuerpo = await request.json();
    const accion = String(cuerpo.accion ?? '');
    if (accion === 'usar') {
      const respuesta = await engineFetch('/api/plantillas/usar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plantilla: cuerpo.plantilla, proyecto: cuerpo.proyecto }),
      });
      const meta = await respuesta.json();
      if (!respuesta.ok) return NextResponse.json(meta, { status: respuesta.status });
      await db.begin(async (tx) => {
        await tx`select set_config('app.usuario_id', ${sesion.usuario_id}, true)`;
        await tx`
          INSERT INTO proyectos (nombre, carpeta, enlazada, archivo_principal, motor)
          VALUES (${String(cuerpo.proyecto)}, ${String(cuerpo.proyecto)}, false, ${String(meta.main_file)}, ${String(meta.motor)})
          ON CONFLICT (carpeta) DO UPDATE SET actualizado_en = now()
        `;
      });
      await db`UPDATE plantillas SET veces_usada = veces_usada + 1 WHERE id = ${String(cuerpo.plantilla)}`;
      return NextResponse.json(meta);
    }
    if (accion === 'anadir') {
      const respuesta = await engineFetch(`/api/plantillas/anadir?name=${encodeURIComponent(String(cuerpo.proyecto))}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plantilla: cuerpo.plantilla, subcarpeta: cuerpo.subcarpeta ?? 'plantilla' }),
      });
      const meta = await respuesta.json();
      if (!respuesta.ok) return NextResponse.json(meta, { status: respuesta.status });
      return NextResponse.json(meta);
    }
    if (accion === 'desde-proyecto') {
      const respuesta = await engineFetch(`/api/plantillas/desde-proyecto?name=${encodeURIComponent(String(cuerpo.proyecto))}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nombre: cuerpo.nombre, descripcion: cuerpo.descripcion ?? '', etiquetas: cuerpo.etiquetas ?? '' }),
      });
      const meta = await respuesta.json();
      if (!respuesta.ok) return NextResponse.json(meta, { status: respuesta.status });
      await reflejar(meta);
      return NextResponse.json(meta);
    }
    if (accion === 'actualizar') {
      const respuesta = await engineFetch(`/api/plantillas/${String(cuerpo.plantilla)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nombre: cuerpo.nombre,
          descripcion: cuerpo.descripcion,
          etiquetas: cuerpo.etiquetas,
          licencia: cuerpo.licencia,
          archivo_principal: cuerpo.archivo_principal,
        }),
      });
      const meta = await respuesta.json();
      if (!respuesta.ok) return NextResponse.json(meta, { status: respuesta.status });
      await reflejar(meta);
      return NextResponse.json(meta);
    }
    if (accion === 'eliminar') {
      const respuesta = await engineFetch(`/api/plantillas/${String(cuerpo.plantilla)}`, { method: 'DELETE' });
      if (!respuesta.ok) return NextResponse.json(await respuesta.json(), { status: respuesta.status });
      await db`UPDATE plantillas SET eliminado_en = now() WHERE id = ${String(cuerpo.plantilla)}`;
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ detail: 'Acción desconocida' }, { status: 400 });
  } catch (error) {
    return errorEngine(error);
  }
}

export const GET = conIdioma(getRoute);
export const POST = conIdioma(postRoute);
