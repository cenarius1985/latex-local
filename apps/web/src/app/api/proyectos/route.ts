import { conIdioma } from '@/i18n/respuestas';
import { correoActivo } from '../../../../../../packages/correo/smtp';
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

async function getRoute(_request: Request) {
  try {
    const s = await exigirSesion('lista');
    const proyectos = await engine.listarProyectos();
    const registrados = await db`
      SELECT carpeta, auto_commit FROM proyectos p WHERE NOT ${s.limitado}
        OR (archivado_en IS NULL AND EXISTS (SELECT 1 FROM proyecto_miembros m
          WHERE m.proyecto_id = p.id AND m.usuario_id = ${s.usuario_id}))
    `;
    const tabla = new Map(registrados.map((r) => [r.carpeta, r]));
    return NextResponse.json({
      gestionar: !s.limitado,
      smtp: correoActivo(),
      invitar: s.rol_instalacion === 'dueno',
      proyectos: proyectos.filter((p: ProyectoMotor) => !s.limitado || tabla.has(p.name)).map((p: ProyectoMotor) => ({
        registrado: tabla.has(p.name),
        nombre: p.name,
        enlazada: p.linked,
        disponible: p.available,
        carpeta: s.limitado ? '' : p.linked_path,
        archivo_principal: p.config.main_file,
        motor: p.config.engine,
        auto_commit: s.limitado ? 'apagado' : (tabla.get(p.name)?.auto_commit as string) ?? 'apagado',
        // Fecha del PDF compilado: la vista de proyectos la usa para pedir la miniatura.
        pdf: p.pdf ?? null,
      })),
    });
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
    const cuerpo = await request.json();
    const accion = String(cuerpo.accion ?? 'crear');
    let resultado: { nombre: string };
    // El informe de la carga (informe + compilación) viaja al diálogo para que el
    // usuario vea el resultado antes de entrar al editor (RF-E8-06).
    let informeDeAccion: Record<string, unknown> | null = null;
    // El principal y el motor reales (los del motor, no valores de relleno) son
    // los que quedan en el registro de la base.
    let principal = 'main.tex';
    let motorRegistro = 'pdflatex';
    if (accion === 'registrar') {
      if (sesion.rol_instalacion !== 'dueno') return NextResponse.json({detail:'Solo el dueño puede registrar carpetas.'},{status:403});
      const carpeta = (await engine.listarProyectos()).find(p => p.name === cuerpo.nombre && p.available);
      if (!carpeta) return NextResponse.json({detail:'La carpeta no está disponible.'},{status:404});
      await db.begin(async tx => {
        await tx`select set_config('app.usuario_id', ${sesion.usuario_id}, true)`;
        await tx`INSERT INTO proyectos (nombre,carpeta,enlazada,archivo_principal,motor)
          VALUES(${carpeta.name},${carpeta.name},${carpeta.linked},${carpeta.config.main_file},${carpeta.config.engine})
          ON CONFLICT(carpeta) DO NOTHING`;
      });
      return NextResponse.json({ok:true});
    }
    if (accion === 'crear') {
      const creado = await engine.crearProyecto(String(cuerpo.nombre ?? ''), String(cuerpo.plantilla ?? 'basic'));
      resultado = { nombre: creado.name };
      const config = creado.config as { main_file?: string; engine?: string };
      principal = String(config.main_file ?? principal);
      motorRegistro = String(config.engine ?? motorRegistro);
    } else if (accion === 'vincular') {
      const vinculado = await engine.vincularCarpeta(
        String(cuerpo.carpeta ?? ''),
        String(cuerpo.main_file ?? ''),
        String(cuerpo.motor ?? '')
      );
      resultado = { nombre: vinculado.name };
      const config = vinculado.config as { main_file?: string; engine?: string };
      principal = String(config.main_file ?? principal);
      motorRegistro = String(config.engine ?? motorRegistro);
    } else if (accion === 'cargar') {
      // Cargar un proyecto existente (PRD 24): los archivos ya están en la zona
      // de espera del motor; aquí se confirma y se compila una vez.
      const carga = await engine.confirmarCarga(
        String(cuerpo.nombre ?? ''),
        String(cuerpo.token ?? ''),
        String(cuerpo.main_file ?? ''),
        String(cuerpo.motor ?? 'pdflatex'),
        Array.isArray(cuerpo.rutas) ? (cuerpo.rutas as string[]) : []
      );
      resultado = { nombre: carga.name };
      const informe = carga.informe as { archivo_principal?: string; motor?: string };
      principal = String(informe.archivo_principal ?? principal);
      motorRegistro = String(informe.motor ?? motorRegistro);
      informeDeAccion = { informe: carga.informe };
    } else if (accion === 'copiar') {
      const copia = await engine.copiarCarpeta(
        String(cuerpo.carpeta ?? ''),
        String(cuerpo.nombre ?? ''),
        String(cuerpo.main_file ?? ''),
        String(cuerpo.motor ?? '')
      );
      resultado = { nombre: copia.name };
      const config = copia.config as { main_file?: string; engine?: string };
      principal = String(config.main_file ?? principal);
      motorRegistro = String(config.engine ?? motorRegistro);
      if (copia.informe) informeDeAccion = { informe: copia.informe };
    } else if (accion === 'registrar') {
      // Un proyecto creado por importación ZIP directa al motor o por una
      // migración hecha vía el motor: se registra con su principal y motor.
      resultado = { nombre: String(cuerpo.nombre ?? '') };
      if (cuerpo.archivo_principal) principal = String(cuerpo.archivo_principal);
      if (cuerpo.motor) motorRegistro = String(cuerpo.motor);;
    } else {
      return NextResponse.json({ detail: 'Acción desconocida' }, { status: 400 });
    }
    // El disparador proyecto_miembros_lider lee app.usuario_id.
    await db.begin(async (tx) => {
      await tx`select set_config('app.usuario_id', ${sesion.usuario_id}, true)`;
      await tx`
        INSERT INTO proyectos (nombre, carpeta, enlazada, archivo_principal, motor)
        VALUES (${resultado.nombre}, ${resultado.nombre}, ${accion === 'vincular'}, ${principal}, ${motorRegistro})
        ON CONFLICT (carpeta) DO UPDATE SET actualizado_en = now()
      `;
    });
    return NextResponse.json({ ok: true, nombre: resultado.nombre, ...(informeDeAccion ?? {}) });
  } catch (error) {
    return errorEngine(error);
  }
}

export const GET = conIdioma(getRoute);
export const POST = conIdioma(postRoute);
