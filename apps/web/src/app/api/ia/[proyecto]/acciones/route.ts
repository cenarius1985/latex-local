import { conIdioma } from '@/i18n/respuestas';
import { NextResponse } from 'next/server';
import { csrfValido, exigirSesion } from '@/lib/auth/session';
import { asistir, esErrorAsistente, type MensajeChat } from '@/lib/ia';
import { errorEngine } from '@/lib/engine';

/* Acciones de IA dentro del editor (PRD Asistente editorial):
   - resolver_error: recibe el diagnóstico y el fragmento del archivo
     alrededor de la línea del error; el modelo devuelve SOLO el fragmento
     corregido completo, o NO_PUDE. Nunca se aplica sin confirmación.
   - redactar: mejorar/gramática/ampliar/resumir/ingles/continuar sobre la
     selección o el final del párrafo, con contexto circundante.

   Ambas exigen proveedor autorizado para documentos (consentimiento) y
   registran el uso para el límite mensual. Las credenciales nunca salen
   del servidor.

   Van por asistir() (lib/ia.ts): cadena principal → respaldo, tope mensual
   de cada proveedor y gasto registrado en quien contesta. */
type Contexto = { params: Promise<{ proyecto: string }> };

/** Un identificador de proveedor solo se acepta si es un UUID válido. */
function uuid(valor: unknown): string | null {
  return typeof valor === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(valor)
    ? valor.toLowerCase()
    : null;
}

const SISTEMA_RESOLVER =
  'Eres un experto en LaTeX y en diagnóstico de errores de compilación. ' +
  'Recibes un mensaje de error y las líneas del archivo alrededor de donde ocurrió. ' +
  'Responde EXCLUSIVAMENTE con el fragmento corregido COMPLETO (las mismas líneas, corregidas), ' +
  'sin explicaciones, sin cercos de código markdown. Conserva el resto del texto tal cual. ' +
  'Si el error no está en el fragmento o no puedes corregirlo con certeza, ' +
  'responde exactamente NO_PUDE. Nunca inventas contenido que no esté en el fragmento.';

function promptRedaccion(accion: string, seleccion: string, contexto: string, continua: boolean, instruccionPersonal: string): string {
  const con = contexto ? `Contexto circundante (NO lo incluyas en tu respuesta):\n${contexto}\n\n` : '';
  if (continua) {
    return (
      con +
      `Texto escrito hasta ahora (termina donde está el cursor):\n"""${seleccion}"""\n\n` +
      'Continúa la redacción con la siguiente idea: entre 1 y 3 frases en el mismo estilo e idioma del texto original, ' +
      'sin repetir lo dicho, sin encabezados y sin comentarios sobre la tarea. ' +
      'Responde EXCLUSIVAMENTE con la continuación (sin repetir el texto original).'
    );
  }
  const instrucciones: Record<string, string> = {
    mejorar:
      'Mejora la redacción del fragmento: claridad, precisión académica y fluidez, conservando el sentido y el idioma original. No agregues contenido nuevo.',
    gramatica:
      'Corrige ortografía, gramática y puntuación del fragmento. No cambies el estilo ni el contenido.',
    ampliar:
      'Amplía el fragmento desarrollando las ideas presentes con mayor detalle académico, sin inventar datos, citas ni referencias.',
    resumir:
      'Resume el fragmento conservando sus ideas principales, en el mismo estilo académico e idioma del original.',
    ingles:
      'Traduce el fragmento al inglés académico formal, como sección de un artículo científico. Conserva los comandos LaTeX intactos.',
  };
  return (
    con +
    `Fragmento seleccionado (en LaTeX):\n"""${seleccion}"""\n\n` +
    `Tarea: ${instruccionPersonal || instrucciones[accion] || instrucciones.mejorar}\n` +
    'Responde EXCLUSIVAMENTE con el fragmento resultante, sin explicaciones y sin cercos de código. ' +
    'El fragmento puede empezar o terminar en medio de una línea, un comando o un entorno. ' +
    'Respeta exactamente esos límites: no completes comandos cortados ni añadas cierres de llaves, entornos o documentos que estén fuera de la selección. ' +
    'Conserva nombres propios, autores, cifras, identificadores, referencias y comandos LaTeX salvo que la tarea pida modificarlos expresamente. ' +
    'Conserva el idioma original salvo que la tarea pida traducir. Si no puedes modificar el fragmento sin romper su estructura, devuélvelo intacto.'
  );
}

async function postRoute(request: Request, contexto: Contexto) {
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

    // Un proveedor elegido a mano se respeta: si el identificador no es válido
    // se rechaza la petición en vez de enviar el fragmento a otro proveedor.
    const proveedorId = uuid(cuerpo.proveedor_id);
    if (cuerpo.proveedor_id && !proveedorId) {
      return NextResponse.json({ detail: 'Proveedor de IA no válido' }, { status: 400 });
    }
    const modelo = cuerpo.modelo ? String(cuerpo.modelo) : undefined;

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
        Boolean(cuerpo.continua),
        String(cuerpo.prompt ?? '').trim()
      );
    }

    const mensajes: MensajeChat[] = [
      { rol: 'sistema' as const, contenido: accion === 'resolver_error' ? SISTEMA_RESOLVER : '' },
      { rol: 'usuario' as const, contenido: user },
    ].filter((m) => m.contenido);

    // El tope solo llega a los proveedores de nube (ver topeDeSalida): un modelo
    // local que razona piensa antes de escribir, una cantidad que cambia en cada
    // llamada, y cortado devolvía la propuesta vacía. Si el principal falla,
    // contesta el respaldo autorizado y la respuesta lo dice.
    const resultado = await asistir({
      proveedorId: proveedorId ?? undefined,
      conDocumento: true,
      mensajes,
      modelo,
      max_tokens: maxTokens,
    });
    const respuesta = resultado.respuesta;
    const proveedor = resultado.proveedor;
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
      proveedor_usado: proveedor.nombre,
      rol_usado: resultado.rol_usado,
      por_respaldo: resultado.por_respaldo,
    });
  } catch (error) {
    if (esErrorAsistente(error)) {
      return NextResponse.json({ detail: error.message }, { status: error.estado });
    }
    return errorEngine(error);
  }
}

export const POST = conIdioma(postRoute);
