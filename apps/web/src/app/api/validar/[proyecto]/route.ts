import { conIdioma } from '@/i18n/respuestas';
import { NextResponse } from 'next/server';
import { cabecerasBorrador } from '@/lib/auth/revision';
import { db } from '@/lib/db';
import { csrfValido, exigirSesion } from '@/lib/auth/session';
import { asistir, esErrorAsistente, type MensajeChat } from '@/lib/ia';
import { engineFetch, errorEngine } from '@/lib/engine';

/* Validación DOI→BibTeX (incorpora validacion-doi2bib). La comparación y
   la consulta a las autoridades viven en el motor; el árbitro de los casos
   de borde es el modelo que el usuario tenga configurado en Ajustes ›
   Asistente de IA (local u oficial, cualquiera vía API): el elegido a mano o,
   en automático, la cadena proveedor principal → respaldo. El árbitro SOLO
   clasifica: nunca genera datos (política anti-invención). */
type Contexto = { params: Promise<{ proyecto: string }> };

const SISTEMA_ARBITRO =
  'Eres un asistente bibliográfico. Respondes EXCLUSIVAMENTE con un objeto JSON válido, sin texto adicional. ' +
  'Nunca inventas datos: si no puedes decidir con la información dada, respondes {"decision": "indeciso"}. ' +
  'La pregunta es si dos registros bibliográficos refieren al MISMO trabajo publicado. ' +
  'Responde {"decision": "aceptar" | "rechazar" | "indeciso", "motivo": "<explicación breve en español>"}.'

/** El identificador si es un UUID válido; si no, null (nunca llega a la base). */
function uuid(valor: unknown): string | null {
  return typeof valor === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(valor)
    ? valor
    : null;
}

async function getRoute(request: Request, contexto: Contexto) {
  // El último informe guardado en el proyecto: la página lo muestra al abrir y
  // la siguiente corrida reanuda desde ahí (PRD 00-24, R-19).
  try {
    const { proyecto } = await contexto.params;
    const sesion = await exigirSesion({ proyecto });
    const respuesta = await engineFetch(`/api/projects/${encodeURIComponent(proyecto)}/validar/doi`, { headers: await cabecerasBorrador(sesion, proyecto, 'GET') });
    const datos = await respuesta.json();
    if (!respuesta.ok) return NextResponse.json(datos, { status: respuesta.status });
    return NextResponse.json(datos);
  } catch (error) {
    return errorEngine(error);
  }
}

async function postRoute(request: Request, contexto: Contexto) {
  if (!(await csrfValido(request))) {
    return NextResponse.json({ detail: 'Solicitud no autorizada' }, { status: 403 });
  }
  try {
    const { proyecto } = await contexto.params;
    const sesion = await exigirSesion({ proyecto });
    const cuerpo = await request.json();
    const accion = String(cuerpo.accion ?? 'validar');

    if (sesion.limitado && (accion === 'arbitro' || Object.keys(cuerpo.decisiones ?? {}).length)) {
      return NextResponse.json({ detail: 'La adjudicación requiere permisos del propietario.' }, { status: 403 });
    }
    if (accion === 'validar') {
      const respuesta = await engineFetch(`/api/projects/${encodeURIComponent(proyecto)}/validar/doi`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...await cabecerasBorrador(sesion, proyecto, 'POST') },
        body: JSON.stringify({ limite: cuerpo.limite, decisiones: cuerpo.decisiones ?? {} }),
      });
      const datos = await respuesta.json();
      if (!respuesta.ok) return NextResponse.json(datos, { status: respuesta.status });
      return NextResponse.json(datos);
    }

    if (accion === 'arbitro') {
      // Casos de borde: el modelo configurado clasifica si es el mismo trabajo.
      // La consulta solo lleva datos bibliográficos, no fragmentos del documento.
      const casos = Array.isArray(cuerpo.casos) ? cuerpo.casos : [];
      const decisiones: Record<string, string> = {};
      const motivos: Record<string, string> = {};
      let consultas = 0;
      let modelo = '';
      let rolUsado: string | null = null;
      let primero = true;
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
          const resultado = await asistir({
            proveedorId: uuid(cuerpo.proveedor_id) ?? undefined,
            conDocumento: false,
            mensajes,
            modelo: typeof cuerpo.modelo === 'string' && cuerpo.modelo.trim() ? cuerpo.modelo.trim() : undefined,
          });
          consultas += 1;
          modelo = resultado.proveedor.nombre;
          rolUsado = resultado.rol_usado;
          const texto = resultado.respuesta.contenido;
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
          // Si ya falla el primer caso (no hay proveedor, todos caídos), falla
          // para todos: se responde con el estado y el motivo, no caso por caso.
          if (primero) throw error;
          motivos[caso.clave] = error instanceof Error ? error.message : 'fallo del árbitro';
        } finally {
          primero = false;
        }
      }
      return NextResponse.json({ ok: true, decisiones, motivos, modelo, rol_usado: rolUsado, consultas });
    }

    if (accion === 'corregido') {
      const respuesta = await engineFetch(`/api/projects/${encodeURIComponent(proyecto)}/validar/corregido`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...await cabecerasBorrador(sesion, proyecto, 'POST') },
        body: JSON.stringify({ corregido_bib: String(cuerpo.corregido_bib ?? '') }),
      });
      const datos = await respuesta.json();
      if (!respuesta.ok) return NextResponse.json(datos, { status: respuesta.status });
      return NextResponse.json(datos);
    }

    return NextResponse.json({ detail: 'Acción desconocida' }, { status: 400 });
  } catch (error) {
    if (esErrorAsistente(error)) {
      return NextResponse.json({ detail: error.message }, { status: error.estado });
    }
    return errorEngine(error);
  }
}

export const GET = conIdioma(getRoute);
export const POST = conIdioma(postRoute);
