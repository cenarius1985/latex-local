import { descifrar } from '@/lib/crypto';
import { db } from '@/lib/db';
import {
  ErrorCadena,
  ErrorProveedor,
  PRESET_PROVEEDORES,
  conmutar,
  cortadoPorTope,
  depurarMensaje,
  esperaMs,
  mensajeRespuestaVacia,
  mensajeSinProveedor,
  modelosDeCatalogo,
  ordenCandidatos,
  pedidoGemini,
  respuestaGemini,
  rolUsado,
  textoDeContenido,
  topeDeSalida,
  urlDeCatalogo,
  type CandidatoIa,
  type RolProveedorIa,
  type RolUsado,
} from '@/lib/ia-reglas';

/* Asistente de IA. Una sola interfaz para Anthropic, OpenAI y Google Gemini
   (nativos) y para cualquier servidor compatible con OpenAI: DeepSeek,
   Moonshot (Kimi), Z.AI (GLM), OpenRouter, Ollama y LM Studio (locales, sin
   credencial). Las claves viven cifradas en proveedores_ia y solo este módulo
   las descifra; nunca salen del servidor ni llegan al navegador.
   asistir() es el único punto de entrada de las funciones con IA: resuelve la
   cadena proveedor principal → respaldo, respeta el tope mensual de cada uno
   y registra el gasto en el que contesta. Las reglas puras (orden de la
   cadena, catálogos, direcciones) viven en ia-reglas, probadas aparte.
   Nota: se implementa con fetch directo en lugar del AI SDK (misma interfaz,
   menos dependencias en la imagen; la decisión queda registrada en el vault). */

export interface ProveedorIa {
  id: string;
  nombre: string;
  tipo: 'anthropic' | 'openai' | 'openai_compatible' | 'google';
  url_base: string;
  es_local: boolean;
  credencial_cifrado: string | null;
  modelo_predeterminado: string;
  limite_mensual_usd: string | null;
  autorizado_para_documentos: boolean;
  /** true si viene de la lista preconfigurada: no se puede eliminar. */
  es_preset?: boolean;
  /** Proveedor principal, de respaldo o sin rol (instalaciones sin roles). */
  rol?: RolProveedorIa;
}

export interface MensajeChat {
  rol: 'usuario' | 'asistente' | 'sistema';
  contenido: string;
}

export interface RespuestaIa {
  contenido: string;
  tokens_entrada: number;
  tokens_salida: number;
  costo_estimado_usd: number;
}

/* Proveedores preconfigurados: la lista y sus valores viven en ia-reglas
   (puras, probadas aparte). Se siembran una sola vez por versión: la marca
   ia_presets_version de ajustes_generales evita repetir la consulta en cada
   listado, y la clave única del preset evita duplicados. Para agregar un
   preset se suma 1 a la versión. */
const VERSION_PRESETS = 2;

export async function sembrarProveedores(): Promise<void> {
  const marca = await db<{ valor: unknown }[]>`SELECT valor FROM ajustes_generales WHERE clave = 'ia_presets_version'`;
  if (Number(marca[0]?.valor) >= VERSION_PRESETS) return;
  await db.begin(async (tx) => {
    for (const p of PRESET_PROVEEDORES) {
      await tx`
        INSERT INTO proveedores_ia (nombre, tipo, url_base, es_local, modelo_predeterminado, preset_clave)
        VALUES (${p.nombre}, ${p.tipo}, ${p.url_base}, ${p.es_local}, ${p.modelo}, ${p.clave})
        ON CONFLICT (preset_clave) DO NOTHING
      `;
    }
    await tx`
      INSERT INTO ajustes_generales (clave, valor) VALUES ('ia_presets_version', to_jsonb(${VERSION_PRESETS}::integer))
      ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor, actualizado_en = now()
    `;
  });
}

interface FilaIa {
  id: string;
  nombre: string;
  tipo: ProveedorIa['tipo'];
  url_base: string;
  es_local: boolean;
  credencial_cifrado: string | null;
  modelo_predeterminado: string;
  limite_mensual_usd: string | null;
  autorizado_para_documentos: boolean;
  rol: RolProveedorIa;
  preset_clave: string | null;
}

function aProveedor(f: FilaIa): ProveedorIa {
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
    es_preset: Boolean(f.preset_clave),
    rol: f.rol ?? 'ninguno',
  };
}

/** Un proveedor por id, o null si no existe. */
export async function proveedorPorId(id: string): Promise<ProveedorIa | null> {
  const filas = await db<FilaIa[]>`
    SELECT id, nombre, tipo, url_base, es_local, credencial_cifrado, modelo_predeterminado,
           limite_mensual_usd, autorizado_para_documentos, rol, preset_clave
    FROM proveedores_ia WHERE id = ${id}::uuid LIMIT 1
  `;
  return filas[0] ? aProveedor(filas[0]) : null;
}

/* Los fragmentos de documentos (consentimiento explícito del usuario en
   Ajustes) solo salen por asistir() con conDocumento: true, que admite
   únicamente proveedores autorizados. Lo exigen el árbitro del validador,
   el resolvedor de errores y la asistencia de redacción. */

/** Catálogo vigente del proveedor (GET /models). No gasta tokens de chat. */
export async function listarModelos(proveedor: ProveedorIa): Promise<string[]> {
  const credencial = await credencialDe(proveedor);
  if (!proveedor.es_local && !credencial) {
    throw new ErrorProveedor(`Guarda la llave de ${proveedor.nombre} para consultar sus modelos.`, 'sin_clave', 400);
  }
  const respuesta = await pedir(proveedor, urlDeCatalogo(proveedor.tipo, proveedor.url_base), {
    headers: cabecerasDe(proveedor, credencial),
    signal: AbortSignal.timeout(esperaMs(proveedor.es_local) / 4),
  });
  if (!respuesta.ok) throw await errorDeRespuesta(proveedor, respuesta, credencial);
  const modelos = modelosDeCatalogo(await respuesta.json().catch(() => ({})));
  if (!modelos.length) {
    throw new ErrorProveedor(`El catálogo de ${proveedor.nombre} no devolvió modelos.`, 'vacio', respuesta.status);
  }
  return modelos;
}

/* La validación de URL (política SSRF) vive en ia-reglas; se reexporta para
   los módulos que ya la importaban de aquí. */
export { validarUrlProveedor } from '@/lib/ia-reglas';

async function credencialDe(proveedor: ProveedorIa): Promise<string | null> {
  if (!proveedor.credencial_cifrado) return null;
  return descifrar(proveedor.credencial_cifrado, {
    tabla: 'proveedores_ia',
    columna: 'credencial_cifrado',
    id: proveedor.id,
  });
}

/* Petición al proveedor. Un fallo de red o de tiempo de espera se informa
   como ErrorProveedor para que la cadena pueda pasar al respaldo. El aviso
   nombra al proveedor: con uno solo en la cadena (o elegido a mano) no hay
   otro texto que diga cuál falló. */
async function pedir(proveedor: ProveedorIa, url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch (error) {
    const tiempo = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
    throw new ErrorProveedor(
      tiempo ? `${proveedor.nombre} no respondió a tiempo.` : `No se pudo conectar con ${proveedor.nombre}.`,
      tiempo ? 'tiempo' : 'red'
    );
  }
}

/* Cabeceras de autenticación de cada API. Sin llave no se envía ninguna:
   así trabajan los servidores locales. */
function cabecerasDe(proveedor: ProveedorIa, credencial: string | null): Record<string, string> {
  if (!credencial) return {};
  if (proveedor.tipo === 'anthropic') return { 'x-api-key': credencial, 'anthropic-version': '2023-06-01' };
  if (proveedor.tipo === 'google') return { 'x-goog-api-key': credencial };
  return { Authorization: 'Bearer ' + credencial };
}

/* Error HTTP del proveedor con un mensaje útil (una llave rechazada lo dice)
   y sin la llave: el texto se guarda como último error y se muestra. */
async function errorDeRespuesta(proveedor: ProveedorIa, respuesta: Response, credencial: string | null): Promise<ErrorProveedor> {
  let mensaje = '';
  try {
    const cuerpo = JSON.parse(await respuesta.text()) as {
      error?: { message?: unknown } | string;
      message?: unknown;
      detail?: unknown;
    };
    const detalle = typeof cuerpo.error === 'string' ? cuerpo.error : (cuerpo.error?.message ?? cuerpo.message ?? cuerpo.detail);
    if (typeof detalle === 'string') mensaje = detalle;
  } catch {
    /* respuesta sin JSON */
  }
  if (respuesta.status === 401 || respuesta.status === 403) mensaje = `Llave rechazada por ${proveedor.nombre}${mensaje ? `: ${mensaje}` : '.'}`;
  else mensaje = mensaje ? `${mensaje} (HTTP ${respuesta.status})` : `El proveedor respondió ${respuesta.status}.`;
  return new ErrorProveedor(depurarMensaje(mensaje, credencial), 'http', respuesta.status);
}

export async function consumir(
  proveedor: ProveedorIa,
  mensajes: MensajeChat[],
  modelo?: string,
  opciones?: { max_tokens?: number }
): Promise<RespuestaIa> {
  const credencial = await credencialDe(proveedor);
  if (!proveedor.es_local && !credencial) {
    throw new ErrorProveedor(`Guarda la llave de ${proveedor.nombre} en Ajustes › Asistente de IA.`, 'sin_clave', 400);
  }
  const modeloElegido = modelo || proveedor.modelo_predeterminado;
  const limiteMs = esperaMs(proveedor.es_local);
  // El tope que se envía es el que pide quien llama (la cadena ya decidió si
  // aplica al proveedor); Anthropic no admite una llamada sin tope.
  const tope = opciones?.max_tokens ?? (proveedor.tipo === 'anthropic' ? 4096 : undefined);

  let contenido = '';
  let entrada = 0;
  let salida = 0;
  let cortado = false;

  if (proveedor.tipo === 'anthropic') {
    const sistema = mensajes.filter((m) => m.rol === 'sistema').map((m) => m.contenido).join('\n');
    const conversacion = mensajes.filter((m) => m.rol !== 'sistema');
    const respuesta = await pedir(proveedor, proveedor.url_base.replace(/\/$/, '') + '/v1/messages', {
      method: 'POST',
      signal: AbortSignal.timeout(limiteMs),
      headers: { 'Content-Type': 'application/json', ...cabecerasDe(proveedor, credencial) },
      body: JSON.stringify({
        model: modeloElegido,
        max_tokens: tope,
        ...(sistema ? { system: sistema } : {}),
        messages: conversacion.map((m) => ({ role: m.rol === 'asistente' ? 'assistant' : 'user', content: m.contenido })),
      }),
    });
    if (!respuesta.ok) throw await errorDeRespuesta(proveedor, respuesta, credencial);
    const cuerpo = await respuesta.json().catch(() => ({}));
    cortado = cortadoPorTope(proveedor.tipo, cuerpo);
    contenido = Array.isArray(cuerpo.content)
      ? cuerpo.content.filter((b: { type: string }) => b.type === 'text').map((b: { text: string }) => b.text).join('')
      : '';
    entrada = cuerpo.usage?.input_tokens ?? 0;
    salida = cuerpo.usage?.output_tokens ?? 0;
  } else if (proveedor.tipo === 'google') {
    // Gemini (generativelanguage): el cuerpo es contents; el tope de tokens
    // va en generationConfig.
    const respuesta = await pedir(
      proveedor,
      `${proveedor.url_base.replace(/\/$/, '')}/models/${encodeURIComponent(modeloElegido)}:generateContent`,
      {
        method: 'POST',
        signal: AbortSignal.timeout(limiteMs),
        // La llave va en la cabecera, no en la URL: así no queda en registros.
        headers: { 'Content-Type': 'application/json', ...cabecerasDe(proveedor, credencial) },
        body: JSON.stringify({
          ...pedidoGemini(mensajes),
          ...(tope ? { generationConfig: { maxOutputTokens: tope } } : {}),
        }),
      }
    );
    if (!respuesta.ok) throw await errorDeRespuesta(proveedor, respuesta, credencial);
    const cuerpo = await respuesta.json().catch(() => ({}));
    cortado = cortadoPorTope(proveedor.tipo, cuerpo);
    const gemini = respuestaGemini(cuerpo);
    contenido = gemini.contenido;
    entrada = gemini.tokens_entrada;
    salida = gemini.tokens_salida;
  } else {
    // openai y openai_compatible comparten la forma de /chat/completions.
    // Los roles internos van en español; la API espera system/user/assistant
    // (plantillas como la de Bonsai fallan si no encuentran un user real).
    const rolApi = { sistema: 'system', usuario: 'user', asistente: 'assistant' } as const;
    const respuesta = await pedir(proveedor, proveedor.url_base.replace(/\/$/, '') + '/chat/completions', {
      method: 'POST',
      signal: AbortSignal.timeout(limiteMs),
      headers: { 'Content-Type': 'application/json', ...cabecerasDe(proveedor, credencial) },
      body: JSON.stringify({
        model: modeloElegido,
        ...(tope ? { max_tokens: tope } : {}),
        messages: mensajes.map((m) => ({ role: rolApi[m.rol], content: m.contenido })),
      }),
    });
    if (!respuesta.ok) throw await errorDeRespuesta(proveedor, respuesta, credencial);
    const cuerpo = await respuesta.json().catch(() => ({}));
    cortado = cortadoPorTope(proveedor.tipo, cuerpo);
    contenido = textoDeContenido(cuerpo.choices?.[0]?.message?.content);
    entrada = cuerpo.usage?.prompt_tokens ?? 0;
    salida = cuerpo.usage?.completion_tokens ?? 0;
  }

  // Una respuesta sin texto aprovechable no sirve: se trata como fallo del
  // proveedor (y da paso al respaldo), no como una respuesta vacía.
  if (!contenido.trim()) {
    throw new ErrorProveedor(mensajeRespuestaVacia(proveedor.nombre, cortado, tope), 'vacio');
  }

  // Costo estimado a tarifa pública de referencia (se ajusta por proveedor en
  // el vault; sirve para el límite mensual, no es la facturación real).
  const tarifaEntrada = proveedor.es_local ? 0 : 3; // USD por millón, estimada
  const tarifaSalida = proveedor.es_local ? 0 : 15;
  const costo = (entrada / 1_000_000) * tarifaEntrada + (salida / 1_000_000) * tarifaSalida;
  return { contenido, tokens_entrada: entrada, tokens_salida: salida, costo_estimado_usd: costo };
}

export async function verificarLimite(proveedorId: string, limite: string | null): Promise<boolean> {
  if (!limite) return true;
  const periodo = new Date().toISOString().slice(0, 7);
  const filas = await db<{ costo: string }[]>`
    SELECT costo_estimado_usd::text AS costo FROM uso_ia
    WHERE proveedor_id = ${proveedorId}::uuid AND periodo = ${periodo}
  `;
  return !filas.length || Number(filas[0].costo) < Number(limite);
}

export async function registrarUso(proveedorId: string, respuesta: RespuestaIa): Promise<void> {
  const periodo = new Date().toISOString().slice(0, 7);
  await db`
    INSERT INTO uso_ia (proveedor_id, periodo, tokens_entrada, tokens_salida, costo_estimado_usd, envios)
    VALUES (${proveedorId}::uuid, ${periodo}, ${respuesta.tokens_entrada}, ${respuesta.tokens_salida},
            ${respuesta.costo_estimado_usd}, 1)
    ON CONFLICT (proveedor_id, periodo) DO UPDATE SET
      tokens_entrada = uso_ia.tokens_entrada + ${respuesta.tokens_entrada},
      tokens_salida = uso_ia.tokens_salida + ${respuesta.tokens_salida},
      costo_estimado_usd = uso_ia.costo_estimado_usd + ${respuesta.costo_estimado_usd},
      envios = uso_ia.envios + 1
  `;
}

/** Fallo del asistente que se devuelve al navegador con su estado HTTP:
    400 sin proveedor disponible o sin llave, 403 falta de autorización para
    documentos, 429 tope de gasto alcanzado, 502 proveedor caído. */
export class ErrorAsistente extends Error {
  readonly estado: number;

  constructor(mensaje: string, estado: number) {
    super(mensaje);
    this.name = 'ErrorAsistente';
    this.estado = estado;
  }
}

/** true si el error viene del asistente y lleva estado HTTP propio. Las rutas
    lo comprueban antes de errorEngine, que solo conoce 401 y 500. */
export function esErrorAsistente(error: unknown): error is ErrorAsistente {
  return error instanceof Error && error.name === 'ErrorAsistente';
}

export interface PeticionAsistir {
  /** Proveedor elegido a mano; vacío o ausente = automático (principal → respaldo). */
  proveedorId?: string;
  /** La petición lleva fragmentos del documento: solo proveedores autorizados. */
  conDocumento: boolean;
  mensajes: MensajeChat[];
  /** Modelo pedido a mano. Solo se usa con el primer proveedor de la cadena:
      el respaldo tiene su propio modelo vigente y puede no conocerlo. */
  modelo?: string;
  /** Tope de tokens de salida para los proveedores de nube. A los locales no
      se les envía: los modelos que razonan piensan antes de escribir y, con un
      tope, devuelven la respuesta vacía (ver topeDeSalida). */
  max_tokens?: number;
}

export interface ResultadoAsistir {
  respuesta: RespuestaIa;
  proveedor: ProveedorIa;
  rol_usado: RolUsado;
  /** true si contestó el proveedor de respaldo porque el principal falló. */
  por_respaldo: boolean;
}

interface CandidatoCompleto extends CandidatoIa {
  proveedor: ProveedorIa;
  limite_mensual_usd: string | null;
}

async function candidatosIa(): Promise<CandidatoCompleto[]> {
  const filas = await db<FilaIa[]>`
    SELECT id, nombre, tipo, url_base, es_local, credencial_cifrado, modelo_predeterminado,
           limite_mensual_usd, autorizado_para_documentos, rol, preset_clave
    FROM proveedores_ia ORDER BY creado_en
  `;
  return filas.map((f) => {
    const proveedor = aProveedor(f);
    return {
      id: proveedor.id,
      nombre: proveedor.nombre,
      rol: proveedor.rol ?? 'ninguno',
      es_local: proveedor.es_local,
      tiene_clave: Boolean(proveedor.credencial_cifrado),
      autorizado_para_documentos: proveedor.autorizado_para_documentos,
      proveedor,
      limite_mensual_usd: proveedor.limite_mensual_usd,
    };
  });
}

/** Único punto de entrada de las funciones con IA. Elige el proveedor según
    los roles (principal → respaldo), revisa el tope mensual de cada uno,
    llama y registra el gasto en el proveedor que contesta. */
export async function asistir(p: PeticionAsistir): Promise<ResultadoAsistir> {
  const todos = await candidatosIa();
  const orden = ordenCandidatos({ proveedores: todos, elegido: p.proveedorId, conDocumento: p.conDocumento });
  if (!orden.length) {
    throw new ErrorAsistente(
      mensajeSinProveedor({ conDocumento: p.conDocumento, elegido: Boolean(p.proveedorId) }),
      p.conDocumento ? 403 : 400
    );
  }
  try {
    const resultado = await conmutar(orden, async (candidato) => {
      if (!(await verificarLimite(candidato.id, candidato.limite_mensual_usd))) {
        throw new ErrorProveedor(
          `Se alcanzó el tope de gasto mensual de ${candidato.nombre}. Súbelo en Ajustes › Asistente de IA.`,
          'limite',
          429
        );
      }
      return consumir(
        candidato.proveedor,
        p.mensajes,
        candidato === orden[0] ? p.modelo : undefined,
        { max_tokens: topeDeSalida(candidato.proveedor.es_local, p.max_tokens) }
      );
    });
    await registrarUso(resultado.proveedor.id, resultado.respuesta);
    return {
      respuesta: resultado.respuesta,
      proveedor: resultado.proveedor.proveedor,
      rol_usado: rolUsado(resultado, Boolean(p.proveedorId)),
      por_respaldo: resultado.por_respaldo,
    };
  } catch (error) {
    if (error instanceof ErrorCadena) throw new ErrorAsistente(error.message, error.estado);
    throw error;
  }
}
