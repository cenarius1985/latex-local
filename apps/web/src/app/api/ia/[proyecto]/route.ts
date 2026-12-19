import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { csrfValido, exigirSesion } from '@/lib/auth/session';
import { consumir, registrarUso, verificarLimite, type MensajeChat } from '@/lib/ia';
import { errorEngine } from '@/lib/engine';

/* Conversaciones del asistente por proyecto. El contexto dice qué archivos
   se envían (consentimiento explícito en cada envío: envio_autorizado). */
type Contexto = { params: Promise<{ proyecto: string }> };

async function proyectoId(nombre: string): Promise<string> {
  const filas = await db<{ id: string }[]>`SELECT id FROM proyectos WHERE carpeta = ${nombre} LIMIT 1`;
  if (!filas.length) throw new Error('Proyecto no encontrado');
  return filas[0].id;
}

export async function GET(_request: Request, contexto: Contexto) {
  try {
    await exigirSesion();
    const { proyecto: nombre } = await contexto.params;
    const id = await proyectoId(decodeURIComponent(nombre));
    const conversaciones = await db`
      SELECT c.id, c.titulo, c.modelo, p.nombre AS proveedor, c.actualizado_en
      FROM conversaciones_ia c LEFT JOIN proveedores_ia p ON p.id = c.proveedor_id
      WHERE c.proyecto_id = ${id}::uuid ORDER BY c.actualizado_en DESC LIMIT 30
    `;
    const activa = conversaciones[0]?.id;
    const mensajes = activa
      ? await db`SELECT rol, contenido, creado_en FROM mensajes_ia WHERE conversacion_id = ${String(activa)}::uuid ORDER BY creado_en`
      : [];
    return NextResponse.json({ conversaciones, activa: activa ?? null, mensajes });
  } catch (error) {
    return errorEngine(error);
  }
}

export async function POST(request: Request, contexto: Contexto) {
  if (!(await csrfValido(request))) {
    return NextResponse.json({ detail: 'Solicitud no autorizada' }, { status: 403 });
  }
  try {
    await exigirSesion();
    const { proyecto: nombre } = await contexto.params;
    const id = await proyectoId(decodeURIComponent(nombre));
    const cuerpo = await request.json();
    const accion = String(cuerpo.accion ?? 'enviar');

    if (accion === 'nueva') {
      const [fila] = await db`
        INSERT INTO conversaciones_ia (proyecto_id, titulo, proveedor_id, modelo)
        VALUES (${id}::uuid, ${String(cuerpo.titulo ?? 'Nueva conversación')},
                ${cuerpo.proveedor_id ? String(cuerpo.proveedor_id) : null}, ${String(cuerpo.modelo ?? '')})
        RETURNING id
      `;
      return NextResponse.json({ ok: true, id: String(fila.id) });
    }

    if (accion === 'enviar') {
      const conversacionId = String(cuerpo.conversacion_id ?? '');
      const texto = String(cuerpo.texto ?? '').trim();
      if (!texto) return NextResponse.json({ detail: 'Escribe tu consulta' }, { status: 400 });
      const [conversacion] = await db`
        SELECT id, proveedor_id, modelo FROM conversaciones_ia
        WHERE id = ${conversacionId}::uuid AND proyecto_id = ${id}::uuid
      `;
      if (!conversacion?.proveedor_id) {
        return NextResponse.json({ detail: 'La conversación no tiene proveedor configurado' }, { status: 400 });
      }
      const [proveedor] = await db`
        SELECT id, nombre, tipo, url_base, es_local, credencial_cifrado, modelo_predeterminado,
               limite_mensual_usd, autorizado_para_documentos
        FROM proveedores_ia WHERE id = ${String(conversacion.proveedor_id)}::uuid
      `;
      if (!proveedor) return NextResponse.json({ detail: 'El proveedor ya no existe' }, { status: 400 });

      const autorizado = Boolean(cuerpo.enviar_documento) && Boolean(proveedor.autorizado_para_documentos);
      let contextoDocumento = '';
      if (cuerpo.contexto) {
        if (!autorizado) {
          return NextResponse.json(
            { detail: 'Para enviar fragmentos del documento, autoriza primero a este proveedor en Ajustes › Asistente de IA.' },
            { status: 403 }
          );
        }
        contextoDocumento = String(cuerpo.contexto).slice(0, 12000);
      }

      if (!(await verificarLimite(String(proveedor.id), proveedor.limite_mensual_usd ? String(proveedor.limite_mensual_usd) : null))) {
        return NextResponse.json(
          { detail: 'Se alcanzó el límite de gasto mensual de este proveedor. Súbelo en Ajustes o espera el próximo mes.' },
          { status: 429 }
        );
      }

      const historial = await db`
        SELECT rol, contenido FROM mensajes_ia WHERE conversacion_id = ${conversacionId}::uuid
        ORDER BY creado_en DESC LIMIT 20
      `;
      const mensajes: MensajeChat[] = [
        {
          rol: 'sistema',
          contenido:
            'Eres un asistente de escritura académica dentro de LaTeX Local. Ayudas con LaTeX, redacción, estructura y bibliografía. Respondes en español, con precisión y sin inventar referencias.',
        },
        ...historial.reverse().map((m) => ({ rol: m.rol as MensajeChat['rol'], contenido: m.contenido })),
        {
          rol: 'usuario',
          contenido: contextoDocumento ? `[Fragmento del documento]\n${contextoDocumento}\n\n[Consulta]\n${texto}` : texto,
        },
      ];

      await db`INSERT INTO mensajes_ia (conversacion_id, rol, contenido, envio_autorizado)
               VALUES (${conversacionId}::uuid, 'usuario', ${texto}, ${autorizado})`;
      await db`UPDATE conversaciones_ia SET actualizado_en = now() WHERE id = ${conversacionId}::uuid`;

      const { consumir } = await import('@/lib/ia');
      const respuesta = await consumir(
        {
          id: String(proveedor.id),
          nombre: proveedor.nombre,
          tipo: proveedor.tipo,
          url_base: proveedor.url_base,
          es_local: proveedor.es_local,
          credencial_cifrado: proveedor.credencial_cifrado ? String(proveedor.credencial_cifrado) : null,
          modelo_predeterminado: proveedor.modelo_predeterminado,
          limite_mensual_usd: proveedor.limite_mensual_usd ? String(proveedor.limite_mensual_usd) : null,
          autorizado_para_documentos: Boolean(proveedor.autorizado_para_documentos),
        },
        mensajes,
        conversacion.modelo || undefined
      );
      await registrarUso(String(proveedor.id), respuesta);
      await db`
        INSERT INTO mensajes_ia (conversacion_id, rol, contenido, tokens_entrada, tokens_salida, costo_estimado_usd)
        VALUES (${conversacionId}::uuid, 'asistente', ${respuesta.contenido}, ${respuesta.tokens_entrada},
                ${respuesta.tokens_salida}, ${respuesta.costo_estimado_usd})
      `;
      const mensajesFinales = await db`
        SELECT rol, contenido, envio_autorizado, creado_en FROM mensajes_ia
        WHERE conversacion_id = ${conversacionId}::uuid ORDER BY creado_en
      `;
      return NextResponse.json({ ok: true, mensajes: mensajesFinales, tokens: { entrada: respuesta.tokens_entrada, salida: respuesta.tokens_salida } });
    }

    return NextResponse.json({ detail: 'Acción desconocida' }, { status: 400 });
  } catch (error) {
    return errorEngine(error);
  }
}
