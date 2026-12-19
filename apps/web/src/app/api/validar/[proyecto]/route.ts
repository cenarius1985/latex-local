import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { csrfValido, exigirSesion } from '@/lib/auth/session';
import { type MensajeChat } from '@/lib/ia';
import { engineFetch, errorEngine } from '@/lib/engine';

/* Validación DOI→BibTeX (incorpora validacion-doi2bib). La comparación y
   la consulta a las autoridades viven en el motor; el árbitro de los casos
   de borde es el modelo que el usuario tenga configurado en Ajustes ›
   Asistente de IA (local u oficial, cualquiera vía API). El árbitro SOLO
   clasifica: nunca genera datos (política anti-invención). */
type Contexto = { params: Promise<{ proyecto: string }> };

const SISTEMA_ARBITRO =
  'Eres un asistente bibliográfico. Respondes EXCLUSIVAMENTE con un objeto JSON válido, sin texto adicional. ' +
  'Nunca inventas datos: si no puedes decidir con la información dada, respondes {"decision": "indeciso"}. ' +
  'La pregunta es si dos registros bibliográficos refieren al MISMO trabajo publicado. ' +
  'Responde {"decision": "aceptar" | "rechazar" | "indeciso", "motivo": "<explicación breve en español>"}.';

async function proveedorActivo(proveedorId?: string) {
  const condicion = proveedorId
    ? db`WHERE id = ${proveedorId}::uuid`
    : db`WHERE credencial_cifrado IS NOT NULL OR es_local = true`;
  const filas = await db`
    SELECT id, nombre, tipo, url_base, es_local, credencial_cifrado, modelo_predeterminado,
           limite_mensual_usd, autorizado_para_documentos
    FROM proveedores_ia ${condicion} ORDER BY creado_en LIMIT 1
  `;
  const f = filas[0];
  if (!f) throw new Error('Configura un proveedor en Ajustes › Asistente de IA para usar el árbitro.');
  return {
    id: String(f.id),
    nombre: f.nombre,
    tipo: f.tipo,
    url_base: f.url_base,
    es_local: Boolean(f.es_local),
    credencial_cifrado: f.credencial_cifrado ? String(f.credencial_cifrado) : null,
    modelo_predeterminado: f.modelo_predeterminado,
    limite_mensual_usd: f.limite_mensual_usd ? String(f.limite_mensual_usd) : null,
    autorizado_para_documentos: Boolean(f.autorizado_para_documentos),
  };
}

export async function POST(request: Request, contexto: Contexto) {
  if (!(await csrfValido(request))) {
    return NextResponse.json({ detail: 'Solicitud no autorizada' }, { status: 403 });
  }
  try {
    await exigirSesion();
    const { proyecto: nombre } = await contexto.params;
    const proyecto = decodeURIComponent(nombre);
    const cuerpo = await request.json();
    const accion = String(cuerpo.accion ?? 'validar');

    if (accion === 'validar') {
      const respuesta = await engineFetch(`/api/projects/${encodeURIComponent(proyecto)}/validar/doi`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ limite: cuerpo.limite, decisiones: cuerpo.decisiones ?? {} }),
      });
      const datos = await respuesta.json();
      if (!respuesta.ok) return NextResponse.json(datos, { status: respuesta.status });
      return NextResponse.json(datos);
    }

    if (accion === 'arbitro') {
      // Casos de borde: el modelo configurado clasifica si es el mismo trabajo.
      const proveedor = await proveedorActivo(cuerpo.proveedor_id ? String(cuerpo.proveedor_id) : undefined);
      const casos = Array.isArray(cuerpo.casos) ? cuerpo.casos : [];
      const decisiones: Record<string, string> = {};
      const motivos: Record<string, string> = {};
      let registrado = 0;
      for (const caso of casos) {
        const user =
          `Registro LOCAL:\ntítulo: ${caso.titulo_local ?? ''}\nautores: ${caso.autores_local ?? ''}\naño: ${caso.anio_local ?? ''}\n\n` +
          `Registro AUTORIDAD (DOI ${caso.doi ?? ''} ya verificado en Crossref/DataCite):\ntítulo: ${caso.titulo_autoridad ?? ''}\nautores: ${caso.autores_autoridad ?? ''}\naño: ${caso.anio_autoridad ?? ''}\n\n` +
          `Datos previos: similitud de títulos ${caso.similitud ?? '?'}. Diferencias detectadas: ${(caso.detalles ?? []).join('; ') || 'ninguna'}.\n\n` +
          '¿Son el mismo trabajo? Responde solo el JSON.';
        const mensajes: MensajeChat[] = [
          { rol: 'sistema', contenido: SISTEMA_ARBITRO },
          { rol: 'usuario', contenido: user },
        ];
        try {
          const { consumir } = await import('@/lib/ia');
          const respuesta = await consumir(proveedor, mensajes, cuerpo.modelo || undefined);
          registrado += 1;
          const texto = respuesta.contenido;
          const match = texto.match(/\{[\s\S]*\}/);
          let decision = 'indeciso';
          let motivo = texto.slice(0, 200);
          if (match) {
            try {
              const veredicto = JSON.parse(match[0]);
              decision = String(veredicto.decision ?? 'indeciso');
              motivo = String(veredicto.motivo ?? motivo);
            } catch {
              /* respuesta sin JSON válido: indeciso */
            }
          }
          if (decision === 'aceptar') decisiones[caso.clave] = 'aceptar';
          else if (decision === 'rechazar') decisiones[caso.clave] = 'rechazar';
          motivos[caso.clave] = motivo;
        } catch (error) {
          motivos[caso.clave] = error instanceof Error ? error.message : 'fallo del árbitro';
        }
      }
      return NextResponse.json({ ok: true, decisiones, motivos, modelo: `${proveedor.nombre}` , consultas: registrado });
    }

    if (accion === 'corregido') {
      const respuesta = await engineFetch(`/api/projects/${encodeURIComponent(proyecto)}/validar/corregido`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ corregido_bib: String(cuerpo.corregido_bib ?? '') }),
      });
      const datos = await respuesta.json();
      if (!respuesta.ok) return NextResponse.json(datos, { status: respuesta.status });
      return NextResponse.json(datos);
    }

    return NextResponse.json({ detail: 'Acción desconocida' }, { status: 400 });
  } catch (error) {
    return errorEngine(error);
  }
}
