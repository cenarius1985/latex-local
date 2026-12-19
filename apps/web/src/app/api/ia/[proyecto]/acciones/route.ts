import { NextResponse } from 'next/server';
import { csrfValido, exigirSesion } from '@/lib/auth/session';
import { consumir, proveedorAutorizado, registrarUso, verificarLimite, type MensajeChat } from '@/lib/ia';
import { errorEngine } from '@/lib/engine';

/* Acciones de IA dentro del editor (PRD Asistente editorial):
   - resolver_error: recibe el diagnóstico y el fragmento del archivo
     alrededor de la línea del error; el modelo devuelve SOLO el fragmento
     corregido completo, o NO_PUDE. Nunca se aplica sin confirmación.
   - redactar: mejorar/gramática/ampliar/resumir/ingles/continuar sobre la
     selección o el final del párrafo, con contexto circundante.

   Ambas exigen proveedor autorizado para documentos (consentimiento) y
   registran el uso para el límite mensual. Las credenciales nunca salen
   del servidor. */
type Contexto = { params: Promise<{ proyecto: string }> };

const SISTEMA_RESOLVER =
  'Eres un experto en LaTeX y en diagnóstico de errores de compilación. ' +
  'Recibes un mensaje de error y las líneas del archivo alrededor de donde ocurrió. ' +
  'Responde EXCLUSIVAMENTE con el fragmento corregido COMPLETO (las mismas líneas, corregidas), ' +
  'sin explicaciones, sin cercos de código markdown. Conserva el resto del texto tal cual. ' +
  'Si el error no está en el fragmento o no puedes corregirlo con certeza, ' +
  'responde exactamente NO_PUDE. Nunca inventas contenido que no esté en el fragmento.';

function promptRedaccion(accion: string, seleccion: string, contexto: string, continua: boolean): string {
  const con = contexto ? `Contexto circundante (NO lo incluyas en tu respuesta):\n${contexto}\n\n` : '';
  if (continua) {
    return (
      con +
      `Texto escrito hasta ahora (termina donde está el cursor):\n"""${seleccion}"""\n\n` +
      'Continúa la redacción con la siguiente idea: entre 1 y 3 frases en el mismo estilo y español, ' +
      'sin repetir lo dicho, sin encabezados y sin comentarios sobre la tarea. ' +
      'Responde EXCLUSIVAMENTE con la continuación (sin repetir el texto original).'
    );
  }
  const instrucciones: Record<string, string> = {
    mejorar:
      'Mejora la redacción del fragmento: claridad, precisión académica y fluidez, conservando el sentido y el español. No agregues contenido nuevo.',
    gramatica:
      'Corrige ortografía, gramática y puntuación del fragmento. No cambies el estilo ni el contenido.',
    ampliar:
      'Amplía el fragmento desarrollando las ideas presentes con mayor detalle académico, sin inventar datos, citas ni referencias.',
    resumir:
      'Resume el fragmento conservando sus ideas principales, en el mismo estilo académico y en español.',
    ingles:
      'Traduce el fragmento al inglés académico formal, como sección de un artículo científico. Conserva los comandos LaTeX intactos.',
  };
  return (
    con +
    `Fragmento seleccionado (en LaTeX):\n"""${seleccion}"""\n\n` +
    `Tarea: ${instrucciones[accion] ?? instrucciones.mejorar}\n` +
    'Responde EXCLUSIVAMENTE con el fragmento resultante, sin explicaciones y sin cercos de código. ' +
    'Si el fragmento contiene comandos LaTeX, consérvalos funcionando.'
  );
}

export async function POST(request: Request, contexto: Contexto) {
  if (!(await csrfValido(request))) {
    return NextResponse.json({ detail: 'Solicitud no autorizada' }, { status: 403 });
  }
  try {
    await exigirSesion();
    await contexto.params; // el proyecto identifica la conversación futura; la acción no lee archivos
    const cuerpo = await request.json();
    const accion = String(cuerpo.accion ?? '');

    if (accion !== 'resolver_error' && accion !== 'redactar') {
      return NextResponse.json({ detail: 'Acción desconocida' }, { status: 400 });
    }

    const proveedor = await proveedorAutorizado(cuerpo.proveedor_id ? String(cuerpo.proveedor_id) : undefined);
    const modelo = cuerpo.modelo ? String(cuerpo.modelo) : undefined;
    if (!(await verificarLimite(proveedor.id, proveedor.limite_mensual_usd))) {
      return NextResponse.json(
        { detail: 'Se alcanzó el límite de gasto mensual de este proveedor. Súbelo en Ajustes o espera el próximo mes.' },
        { status: 429 }
      );
    }

    let user: string;
    let maxTokens = 2500;
    if (accion === 'resolver_error') {
      const fragmento = String(cuerpo.fragmento ?? '');
      if (!fragmento.trim()) {
        return NextResponse.json({ detail: 'Sin fragmento del archivo para analizar' }, { status: 400 });
      }
      user =
        `Error de compilación:\n${String(cuerpo.message ?? '')}\n\n` +
        `Archivo: ${String(cuerpo.file ?? '')}, línea ${Number(cuerpo.line ?? 0)}.\n\n` +
        `Log cercano:\n${String(cuerpo.log_cercano ?? '').slice(-800)}\n\n` +
        `Fragmento del archivo (líneas ${Number(cuerpo.desde ?? 1)} a ${Number(cuerpo.hasta ?? 1)}):\n"""${fragmento}"""\n\n` +
        'Responde solo el fragmento corregido completo, o NO_PUDE.';
      maxTokens = 3000;
    } else {
      const seleccion = String(cuerpo.seleccion ?? '');
      if (!seleccion.trim()) {
        return NextResponse.json({ detail: 'No hay texto seleccionado ni párrafo para asistir' }, { status: 400 });
      }
      user = promptRedaccion(
        String(cuerpo.instruccion ?? 'mejorar'),
        seleccion,
        String(cuerpo.contexto ?? ''),
        Boolean(cuerpo.continua)
      );
    }

    const mensajes: MensajeChat[] = [
      { rol: 'sistema' as const, contenido: accion === 'resolver_error' ? SISTEMA_RESOLVER : '' },
      { rol: 'usuario' as const, contenido: user },
    ].filter((m) => m.contenido);

    // Modelos con razonamiento (DeepSeek-R1 y similares) piensan antes de
    // responder: el tope cubre pensamiento más propuesta.
    const respuesta = await consumir(proveedor, mensajes, modelo, { max_tokens: maxTokens });
    await registrarUso(proveedor.id, respuesta);
    let propuesta = respuesta.contenido.trim();
    if (accion === 'resolver_error' && /^NO_PUDE\b/.test(propuesta)) {
      return NextResponse.json(
        { ok: false, detail: 'El modelo no pudo corregir este error con certeza. Revísalo a mano.' },
        { status: 422 }
      );
    }
    // Limpia cercos ``` si el modelo los agregó pese a la instrucción.
    propuesta = propuesta.replace(/^```(?:latex|tex)?\s*\n?/, '').replace(/\n?```\s*$/, '');
    return NextResponse.json({
      ok: true,
      propuesta,
      tokens: { entrada: respuesta.tokens_entrada, salida: respuesta.tokens_salida },
      modelo: proveedor.nombre,
    });
  } catch (error) {
    return errorEngine(error);
  }
}
