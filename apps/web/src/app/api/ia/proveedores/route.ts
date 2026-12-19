import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { csrfValido, exigirSesion } from '@/lib/auth/session';
import { cifrar, descifrar } from '@/lib/crypto';
import { sembrarProveedores, validarUrlProveedor } from '@/lib/ia';
import { errorEngine } from '@/lib/engine';

/* Proveedores del asistente (Ajustes › Asistente de IA). Al navegador solo
   llegan la URL, el modelo y "configurado (…últimos4)": nunca la clave. */
export async function GET() {
  try {
    await exigirSesion();
    await sembrarProveedores();
    const filas = await db`
      SELECT id, nombre, tipo, url_base, es_local, credencial_cifrado, modelo_predeterminado,
             limite_mensual_usd, autorizado_para_documentos
      FROM proveedores_ia ORDER BY creado_en
    `;
    return NextResponse.json({
      proveedores: filas.map((f) => {
        let ultimos: string | null = null;
        if (f.credencial_cifrado) {
          try {
            const clave = descifrar(String(f.credencial_cifrado), {
              tabla: 'proveedores_ia',
              columna: 'credencial_cifrado',
              id: String(f.id),
            });
            ultimos = '…' + clave.slice(-4);
          } catch {
            ultimos = null;
          }
        }
        return {
          id: String(f.id),
          nombre: f.nombre,
          tipo: f.tipo,
          url_base: f.url_base,
          es_local: f.es_local,
          modelo_predeterminado: f.modelo_predeterminado,
          limite_mensual_usd: f.limite_mensual_usd ? Number(f.limite_mensual_usd) : null,
          autorizado_para_documentos: f.autorizado_para_documentos,
          configurado: Boolean(f.credencial_cifrado) || f.es_local,
          clave_ultimos: ultimos,
        };
      }),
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
    await exigirSesion();
    const cuerpo = await request.json();
    const accion = String(cuerpo.accion ?? 'guardar');

    if (accion === 'guardar') {
      const filas = await db<{ es_local: boolean }[]>`SELECT es_local FROM proveedores_ia WHERE id = ${String(cuerpo.id)}::uuid`;
      if (!filas.length) return NextResponse.json({ detail: 'Proveedor no encontrado' }, { status: 404 });
      const errorUrl = validarUrlProveedor(String(cuerpo.url_base ?? ''), Boolean(filas[0].es_local));
      if (errorUrl) return NextResponse.json({ detail: errorUrl }, { status: 400 });
      await db`
        UPDATE proveedores_ia SET
          url_base = ${String(cuerpo.url_base)},
          modelo_predeterminado = ${String(cuerpo.modelo ?? '')},
          limite_mensual_usd = ${cuerpo.limite ? Number(cuerpo.limite) : null},
          autorizado_para_documentos = ${Boolean(cuerpo.autorizado_para_documentos)}
        WHERE id = ${String(cuerpo.id)}::uuid
      `;
      const clave = String(cuerpo.clave ?? '');
      if (clave) {
        await db`
          UPDATE proveedores_ia SET credencial_cifrado = ${cifrar(clave, {
            tabla: 'proveedores_ia',
            columna: 'credencial_cifrado',
            id: String(cuerpo.id),
          })}
          WHERE id = ${String(cuerpo.id)}::uuid
        `;
      }
      return NextResponse.json({ ok: true });
    }

    if (accion === 'probar') {
      // Prueba real de conexión ejecutada en el servidor, con mensaje depurado.
      const filas = await db`
        SELECT id, nombre, tipo, url_base, es_local, credencial_cifrado, modelo_predeterminado
        FROM proveedores_ia WHERE id = ${String(cuerpo.id)}::uuid
      `;
      if (!filas.length) return NextResponse.json({ detail: 'Proveedor no encontrado' }, { status: 404 });
      const f = filas[0];
      const { consumir } = await import('@/lib/ia');
      try {
        const respuesta = await consumir(
          {
            id: String(f.id),
            nombre: f.nombre,
            tipo: f.tipo,
            url_base: f.url_base,
            es_local: f.es_local,
            credencial_cifrado: f.credencial_cifrado ? String(f.credencial_cifrado) : null,
            modelo_predeterminado: f.modelo_predeterminado,
            limite_mensual_usd: null,
            autorizado_para_documentos: false,
          },
          [{ rol: 'usuario', contenido: 'Responde solo con la palabra: listo' }]
        );
        return NextResponse.json({ ok: true, respuesta: respuesta.contenido.slice(0, 120) });
      } catch (error) {
        const mensaje = error instanceof Error ? error.message : 'No se pudo conectar';
        return NextResponse.json({ ok: false, detail: mensaje.replace(/sk-[A-Za-z0-9-]+/g, 'sk-…') }, { status: 400 });
      }
    }

    return NextResponse.json({ detail: 'Acción desconocida' }, { status: 400 });
  } catch (error) {
    return errorEngine(error);
  }
}
