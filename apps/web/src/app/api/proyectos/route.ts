import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { csrfValido, exigirSesion } from '@/lib/auth/session';
import { engine, errorEngine } from '@/lib/engine';

interface ProyectoMotor {
  name: string;
  linked: boolean;
  linked_path: string;
  available: boolean;
  config: { engine: string; mode: string; main_file: string };
  pdf?: number | null;
}

export async function GET() {
  try {
    await exigirSesion();
    const proyectos = await engine.listarProyectos();
    const registrados = await db`
      SELECT carpeta, auto_commit, archivado_en FROM proyectos
    `;
    const tabla = new Map(registrados.map((r) => [r.carpeta, r]));
    return NextResponse.json({
      proyectos: proyectos.map((p: ProyectoMotor) => ({
        nombre: p.name,
        enlazada: p.linked,
        disponible: p.available,
        carpeta: p.linked_path,
        archivo_principal: p.config.main_file,
        motor: p.config.engine,
        auto_commit: (tabla.get(p.name)?.auto_commit as string) ?? 'apagado',
        // Fecha del PDF compilado: la vista de proyectos la usa para pedir la miniatura.
        pdf: p.pdf ?? null,
      })),
    });
  } catch (error) {
    return errorEngine(error);
  }
}

export async function POST(request: Request) {
  if (!(await csrfValido(request))) {
    return NextResponse.json({ detail: 'Solicitud no autorizada' }, { status: 403 });
  }
  try {
    const sesion = await exigirSesion();
    const cuerpo = await request.json();
    const accion = String(cuerpo.accion ?? 'crear');
    let resultado: { nombre: string };
    if (accion === 'crear') {
      const creado = await engine.crearProyecto(String(cuerpo.nombre ?? ''), String(cuerpo.plantilla ?? 'basic'));
      resultado = { nombre: creado.name };
    } else if (accion === 'vincular') {
      const vinculado = await engine.vincularCarpeta(String(cuerpo.carpeta ?? ''));
      resultado = { nombre: vinculado.name };
    } else if (accion === 'registrar') {
      // Un proyecto creado por importación ZIP directa al motor.
      resultado = { nombre: String(cuerpo.nombre ?? '') };
    } else {
      return NextResponse.json({ detail: 'Acción desconocida' }, { status: 400 });
    }
    // El disparador proyecto_miembros_lider lee app.usuario_id.
    await db.begin(async (tx) => {
      await tx`select set_config('app.usuario_id', ${sesion.usuario_id}, true)`;
      await tx`
        INSERT INTO proyectos (nombre, carpeta, enlazada, archivo_principal, motor)
        VALUES (${resultado.nombre}, ${resultado.nombre}, ${accion === 'vincular'}, 'main.tex', 'pdflatex')
        ON CONFLICT (carpeta) DO UPDATE SET actualizado_en = now()
      `;
    });
    return NextResponse.json({ ok: true, nombre: resultado.nombre });
  } catch (error) {
    return errorEngine(error);
  }
}
