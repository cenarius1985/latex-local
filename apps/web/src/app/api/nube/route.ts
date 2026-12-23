import { conIdioma } from '@/i18n/respuestas';
import { NextResponse } from 'next/server';
import postgres from 'postgres';
import { db } from '@/lib/db';
import { csrfValido, exigirSesion } from '@/lib/auth/session';
import { cifrar, descifrar, tokenAleatorio } from '@/lib/crypto';
import { normalizarCadena, cadenaSupabase, probar, migrar, verificarApp } from '@latex-local/sync';
import { errorEngine } from '@/lib/engine';

/* Conexión con la nube compartida: Neon o Supabase. El usuario pega sus
   credenciales; la aplicación prueba la conexión, aplica las migraciones
   automáticas (esquema, rol de aplicación, miembro y token) y deja todo
   funcionando. El token del miembro se muestra UNA sola vez. */
async function getRoute(_request: Request) {
  try {
    await exigirSesion();
    const filas = await db`
      SELECT id, proveedor, nombre, token_cifrado, miembro_id, intervalo_sondeo_seg,
             ultimo_envio_en, ultimo_pull_en, ultimo_error, ultimo_error_en, creado_en
      FROM conexiones_nube ORDER BY creado_en DESC LIMIT 1
    `;
    const conexion = filas[0];
    if (!conexion) return NextResponse.json({ conexion: null, conflictos: [] });
    const conflictos = await db`
      SELECT id, tabla, registro_id, resuelto, creado_en FROM sync_conflictos
      WHERE resuelto = 'pendiente' ORDER BY creado_en DESC LIMIT 50
    `;
    const proyectos = await db`SELECT nombre, nube_id FROM proyectos WHERE nube_id IS NOT NULL AND archivado_en IS NULL`;
    return NextResponse.json({
      conexion: {
        id: String(conexion.id),
        proveedor: conexion.proveedor,
        nombre: conexion.nombre,
        configurado_token: Boolean(conexion.token_cifrado),
        intervalo_sondeo_seg: Number(conexion.intervalo_sondeo_seg),
        ultimo_envio_en: conexion.ultimo_envio_en,
        ultimo_pull_en: conexion.ultimo_pull_en,
        ultimo_error: conexion.ultimo_error,
        ultimo_error_en: conexion.ultimo_error_en,
      },
      proyectos,
      conflictos,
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
    const accion = String(cuerpo.accion ?? '');

    if (accion === 'probar') {
      const cadena = String(cuerpo.proveedor) === 'supabase'
        ? cadenaSupabase({
            host: String(cuerpo.host),
            puerto: Number(cuerpo.puerto || 5432),
            base: String(cuerpo.base || 'postgres'),
            usuario: String(cuerpo.usuario || 'postgres'),
            contrasena: String(cuerpo.contrasena ?? ''),
          })
        : String(cuerpo.cadena ?? '');
      const { url, error } = normalizarCadena(cadena);
      if (error) return NextResponse.json({ ok: false, detail: error }, { status: 400 });
      const resultado = await probar(url.toString());
      return NextResponse.json(resultado, { status: resultado.ok ? 200 : 400 });
    }

    if (accion === 'conectar') {
      const proveedor = String(cuerpo.proveedor ?? 'neon');
      if (!['neon', 'supabase'].includes(proveedor)) {
        return NextResponse.json({ detail: 'Proveedor no soportado' }, { status: 400 });
      }
      const cadenaDueno = proveedor === 'supabase'
        ? cadenaSupabase({
            host: String(cuerpo.host ?? ''),
            puerto: Number(cuerpo.puerto || 5432),
            base: String(cuerpo.base || 'postgres'),
            usuario: String(cuerpo.usuario || 'postgres'),
            contrasena: String(cuerpo.contrasena ?? ''),
          })
        : String(cuerpo.cadena ?? '');
      const { url, error } = normalizarCadena(cadenaDueno);
      if (error) return NextResponse.json({ ok: false, detail: error }, { status: 400 });

      const nombreProyecto = String(cuerpo.proyecto ?? '');
      if (!nombreProyecto) return NextResponse.json({ ok: false, detail: 'Elige qué proyecto se comparte.' }, { status: 400 });
      const [proyecto] = await db`SELECT id, nombre FROM proyectos WHERE carpeta = ${nombreProyecto} AND archivado_en IS NULL`;
      if (!proyecto) return NextResponse.json({ ok: false, detail: 'Proyecto no encontrado' }, { status: 404 });

      const resultado = await migrar({
        cadenaDueno: url.toString(),
        nombreMiembro: sesion.nombre || sesion.correo,
        correoMiembro: sesion.correo,
        nombreProyecto: proyecto.nombre,
        esLider: true,
      });

      const verificacion = await verificarApp(resultado.cadenaApp, resultado.miembroId, resultado.proyectoNubeId!);
      if (!verificacion.ok) {
        return NextResponse.json({ ok: false, detail: 'El esquema se creó pero la conexión de aplicación falló: ' + verificacion.detalle }, { status: 400 });
      }

      const id = tokenAleatorio(12);
      await db`
        INSERT INTO conexiones_nube (id, proveedor, nombre, cadena_cifrada, token_cifrado, miembro_id, intervalo_sondeo_seg)
        VALUES (${id}::uuid, ${proveedor}, ${proveedor === 'neon' ? 'Neon' : 'Supabase'},
                ${cifrar(resultado.cadenaApp, { tabla: 'conexiones_nube', columna: 'cadena_cifrada', id })},
                ${cifrar(resultado.token, { tabla: 'conexiones_nube', columna: 'token_cifrado', id })},
                ${resultado.miembroId}::uuid, ${Math.max(3, Math.min(60, Number(cuerpo.intervalo ?? 5)))})
      `;
      await db`
        UPDATE proyectos SET nube_id = ${resultado.proyectoNubeId}::uuid, actualizado_en = now() WHERE id = ${String(proyecto.id)}::uuid
      `;
      await db`
        INSERT INTO sync_estado (proyecto_id, ultimo_seq) VALUES (${String(proyecto.id)}::uuid, 0)
        ON CONFLICT (proyecto_id) DO NOTHING
      `;
      await db`
        INSERT INTO ajustes_generales (clave, valor)
        VALUES ('dispositivo_id', ${JSON.stringify(tokenAleatorio(8))}::jsonb)
        ON CONFLICT (clave) DO NOTHING
      `;
      return NextResponse.json({
        ok: true,
        pasos: resultado.pasos,
        token: resultado.token,
        aviso: 'Guarda el token de miembro: se muestra una sola vez y es la identidad de esta instalación en la nube.',
      });
    }

    if (accion === 'desconectar') {
      const filas = await db`SELECT id FROM conexiones_nube LIMIT 1`;
      if (filas.length) {
        await db`DELETE FROM conexiones_nube WHERE id = ${String(filas[0].id)}::uuid`;
        await db`UPDATE proyectos SET nube_id = NULL WHERE nube_id IS NOT NULL`;
      }
      return NextResponse.json({ ok: true });
    }

    if (accion === 'intervalo') {
      await db`UPDATE conexiones_nube SET intervalo_sondeo_seg = ${Math.max(3, Math.min(60, Number(cuerpo.intervalo ?? 5)))}`;
      return NextResponse.json({ ok: true });
    }

    if (accion === 'vincular') {
      // Compartir otro proyecto local con la nube ya conectada.
      const filas = await db`SELECT id, cadena_cifrada, miembro_id FROM conexiones_nube ORDER BY creado_en DESC LIMIT 1`;
      if (!filas.length) return NextResponse.json({ detail: 'Conecta la nube primero' }, { status: 400 });
      const cadenaDueno = descifrar(String(filas[0].cadena_cifrada), {
        tabla: 'conexiones_nube',
        columna: 'cadena_cifrada',
        id: String(filas[0].id),
      });
      void cadenaDueno;
      // La pertenencia del proyecto nuevo requiere el dueño; para la v1 se
      // comparte con las credenciales de aplicación ya guardadas.
      const nombreProyecto = String(cuerpo.proyecto ?? '');
      const [proyecto] = await db`SELECT id, nombre FROM proyectos WHERE carpeta = ${nombreProyecto} AND archivado_en IS NULL`;
      if (!proyecto) return NextResponse.json({ detail: 'Proyecto no encontrado' }, { status: 404 });
      const nube = postgres(cadenaDueno, { max: 1, connect_timeout: 10 });
      try {
        const existente = await nube`select id from sync_proyectos where nombre = ${proyecto.nombre} limit 1`;
        let nubeId: string;
        if (existente.length) {
          nubeId = String(existente[0].id);
        } else {
          const [fila] = await nube`insert into sync_proyectos (nombre) values (${proyecto.nombre}) returning id`;
          nubeId = String(fila.id);
        }
        await nube`
          insert into sync_miembros_proyectos (miembro_id, proyecto_id)
          values (${String(filas[0].miembro_id)}::uuid, ${nubeId}::uuid) on conflict do nothing
        `;
        await db`UPDATE proyectos SET nube_id = ${nubeId}::uuid WHERE id = ${String(proyecto.id)}::uuid`;
        await db`INSERT INTO sync_estado (proyecto_id, ultimo_seq) VALUES (${String(proyecto.id)}::uuid, 0) ON CONFLICT (proyecto_id) DO NOTHING`;
      } finally {
        await nube.end();
      }
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ detail: 'Acción desconocida' }, { status: 400 });
  } catch (error) {
    const mensaje = error instanceof Error ? error.message : 'Error inesperado';
    const depurado = mensaje.replace(/(postgres(?:ql)?:\/\/[^@]+@)/g, 'postgresql://…@');
    return NextResponse.json({ detail: depurado }, { status: 500 });
  }
}

export const GET = conIdioma(getRoute);
export const POST = conIdioma(postRoute);
