/* Reglas puras del asistente de IA: no tocan la base de datos ni el cifrado,
   así se prueban aparte (tests/ia-reglas.test.ts) y el navegador puede
   importarlas para el formulario de proveedores. lib/ia.ts las usa.

   Origen de la lectura de catálogos y de la forma de pedir a Gemini:
   Datacef/agenda-ia@bfead3c (apps/web/src/app/api/v1/plataforma/modelos/
   catalogo/route.ts y apps/web/src/trabajador/agente/modelo.ts). Ajustes: la
   conmutación al respaldo se implementa de verdad (allí quedó en un
   comentario), el respaldo respeta la autorización por proveedor para
   documentos y los proveedores locales pueden llamarse sin llave. */

export type TipoProveedorIa = 'anthropic' | 'openai' | 'openai_compatible' | 'google';
export type RolProveedorIa = 'ninguno' | 'principal' | 'respaldo';
export type RolUsado = 'principal' | 'respaldo' | 'elegido' | 'automatico';
export type CausaFallo = 'http' | 'red' | 'tiempo' | 'vacio' | 'sin_clave' | 'limite';

export interface MensajeChat {
  rol: 'usuario' | 'asistente' | 'sistema';
  contenido: string;
}

/* Proveedores que conoce la aplicación. Los de `clave` son los que se
   siembran al instalar; el resto solo aparece en «Agregar proveedor». Las
   URL y los modelos son valores iniciales editables: el catálogo vigente se
   consulta con «Ver modelos vigentes». */
export interface FichaProveedor {
  clave: string | null;
  nombre: string;
  tipo: TipoProveedorIa;
  url_base: string;
  es_local: boolean;
  modelo: string;
}

export const PROVEEDORES_CONOCIDOS: ReadonlyArray<FichaProveedor> = [
  { clave: 'anthropic', nombre: 'Anthropic (Claude)', tipo: 'anthropic', url_base: 'https://api.anthropic.com', es_local: false, modelo: 'claude-sonnet-4-5' },
  { clave: 'openai', nombre: 'OpenAI (GPT)', tipo: 'openai', url_base: 'https://api.openai.com/v1', es_local: false, modelo: 'gpt-4.1' },
  { clave: 'google', nombre: 'Google (Gemini)', tipo: 'google', url_base: 'https://generativelanguage.googleapis.com/v1beta', es_local: false, modelo: 'gemini-2.5-flash' },
  { clave: 'openrouter', nombre: 'OpenRouter', tipo: 'openai_compatible', url_base: 'https://openrouter.ai/api/v1', es_local: false, modelo: 'openai/gpt-4.1-mini' },
  { clave: 'deepseek', nombre: 'DeepSeek', tipo: 'openai_compatible', url_base: 'https://api.deepseek.com/v1', es_local: false, modelo: 'deepseek-chat' },
  { clave: 'moonshot', nombre: 'Moonshot (Kimi)', tipo: 'openai_compatible', url_base: 'https://api.moonshot.ai/v1', es_local: false, modelo: 'kimi-k2' },
  { clave: 'zai', nombre: 'Z.AI (GLM)', tipo: 'openai_compatible', url_base: 'https://api.z.ai/api/paas/v4', es_local: false, modelo: 'glm-4.6' },
  { clave: 'ollama', nombre: 'Ollama (local)', tipo: 'openai_compatible', url_base: 'http://host.docker.internal:11434/v1', es_local: true, modelo: 'llama3.1' },
  { clave: 'lmstudio', nombre: 'LM Studio (local)', tipo: 'openai_compatible', url_base: 'http://host.docker.internal:1234/v1', es_local: true, modelo: 'local-model' },
  { clave: null, nombre: 'Servidor local compatible con OpenAI', tipo: 'openai_compatible', url_base: 'http://host.docker.internal:8080/v1', es_local: true, modelo: 'local-model' },
  { clave: null, nombre: 'Otro compatible con OpenAI', tipo: 'openai_compatible', url_base: '', es_local: false, modelo: '' },
  { clave: null, nombre: 'Otro compatible con Anthropic', tipo: 'anthropic', url_base: '', es_local: false, modelo: '' },
];

export const PRESET_PROVEEDORES: ReadonlyArray<FichaProveedor> = PROVEEDORES_CONOCIDOS.filter((p) => p.clave !== null);

/** Un proveedor con lo mínimo para decidir el orden de intento. */
export interface CandidatoIa {
  id: string;
  nombre: string;
  rol: RolProveedorIa;
  es_local: boolean;
  tiene_clave: boolean;
  autorizado_para_documentos: boolean;
}

/** Listo = tiene llave o funciona sin ella (los locales pueden ir sin llave). */
export function estaListo(p: Pick<CandidatoIa, 'es_local' | 'tiene_clave'>): boolean {
  return p.es_local || p.tiene_clave;
}

export class ErrorProveedor extends Error {
  readonly causa: CausaFallo;
  /** Estado HTTP del proveedor; undefined cuando no hubo respuesta. */
  readonly estado?: number;

  constructor(mensaje: string, causa: CausaFallo, estado?: number) {
    super(mensaje);
    this.name = 'ErrorProveedor';
    this.causa = causa;
    this.estado = estado;
  }
}

const CONMUTA_HTTP = new Set([401, 403, 408, 409, 425, 429]);

/** Cuándo se pasa al respaldo: el proveedor falló antes de dar una respuesta
    útil. Los errores 400, 404 y 422 son de la petición y se corrigen en
    Ajustes, así que no conmutan. */
export function debeConmutar(error: unknown): boolean {
  if (!(error instanceof ErrorProveedor)) return false;
  if (error.causa !== 'http') return true;
  return CONMUTA_HTTP.has(error.estado ?? 0) || (error.estado ?? 0) >= 500;
}

export interface PeticionCadena<T extends CandidatoIa = CandidatoIa> {
  /** Los candidatos entran tal cual y salen en orden: quien llama puede
      adjuntar a cada uno lo que necesite (el proveedor completo, su tope). */
  proveedores: T[];
  /** Proveedor elegido a mano en un panel; vacío o ausente = automático. */
  elegido?: string;
  /** La petición lleva fragmentos del documento: solo proveedores autorizados. */
  conDocumento: boolean;
}

/** Candidatos en orden de intento. Con proveedor elegido a mano se usa solo
    ese, salvo que sea el principal (conserva su respaldo). En automático:
    principal y respaldo; si solo hay respaldo, ese; sin roles, el primer
    proveedor listo, como antes de existir los roles. */
export function ordenCandidatos<T extends CandidatoIa>(p: PeticionCadena<T>): T[] {
  const aptos = p.proveedores.filter(
    (c) => estaListo(c) && (!p.conDocumento || c.autorizado_para_documentos)
  );
  if (p.elegido) {
    const fijo = aptos.find((c) => c.id === p.elegido);
    return fijo ? (fijo.rol === 'principal' ? conRespaldo(fijo, aptos) : [fijo]) : [];
  }
  const principal = aptos.find((c) => c.rol === 'principal');
  if (principal) return conRespaldo(principal, aptos);
  const respaldo = aptos.find((c) => c.rol === 'respaldo');
  if (respaldo) return [respaldo];
  return aptos.slice(0, 1);
}

function conRespaldo<T extends CandidatoIa>(principal: T, aptos: T[]): T[] {
  const respaldo = aptos.find((c) => c.rol === 'respaldo');
  return respaldo ? [principal, respaldo] : [principal];
}

export interface FalloProveedor {
  proveedor: CandidatoIa;
  error: unknown;
}

function textoDe(error: unknown): string {
  return error instanceof Error ? error.message : 'Error inesperado';
}

/** Cierra un motivo con punto cuando el suyo no lo trae. */
function cerrarMotivo(texto: string): string {
  return /[.!?]$/.test(texto) ? texto : `${texto}.`;
}

export function mensajeDeFallos(fallos: FalloProveedor[]): string {
  if (fallos.length === 0) return 'No hay proveedor de IA disponible.';
  if (fallos.length < 2) return textoDe(fallos[0].error);
  const [primero, segundo] = fallos;
  return (
    `El proveedor principal (${primero.proveedor.nombre}) falló: ${cerrarMotivo(textoDe(primero.error))} ` +
    `El respaldo (${segundo.proveedor.nombre}) también falló: ${cerrarMotivo(textoDe(segundo.error))}`
  );
}

/** Ningún candidato de la cadena dio respuesta útil. */
export class ErrorCadena extends Error {
  readonly fallos: FalloProveedor[];

  constructor(fallos: FalloProveedor[]) {
    super(mensajeDeFallos(fallos));
    this.name = 'ErrorCadena';
    this.fallos = fallos;
  }

  /** Estado HTTP con que se responde al navegador. */
  get estado(): number {
    const causas = this.fallos.map((f) => (f.error instanceof ErrorProveedor ? f.error.causa : undefined));
    if (causas.includes('limite')) return 429;
    if (causas.includes('sin_clave')) return 400;
    return 502;
  }
}

export interface ResultadoConmutacion<T, C extends CandidatoIa = CandidatoIa> {
  respuesta: T;
  proveedor: C;
  /** true si contestó el segundo candidato de la cadena. */
  por_respaldo: boolean;
  fallos: FalloProveedor[];
}

/** Recorre los candidatos en orden: si uno falla y procede, prueba con el
    siguiente; si no procede, o era el último, levanta ErrorCadena con todos
    los fallos. Nunca devuelve texto parcial. */
export async function conmutar<T, C extends CandidatoIa>(
  candidatos: C[],
  llamar: (candidato: C) => Promise<T>
): Promise<ResultadoConmutacion<T, C>> {
  const fallos: FalloProveedor[] = [];
  for (let i = 0; i < candidatos.length; i += 1) {
    const candidato = candidatos[i];
    try {
      const respuesta = await llamar(candidato);
      return { respuesta, proveedor: candidato, por_respaldo: i > 0, fallos };
    } catch (error) {
      fallos.push({ proveedor: candidato, error });
      if (!debeConmutar(error)) break;
    }
  }
  throw new ErrorCadena(fallos);
}

/** Con qué carácter contestó el proveedor que dio la respuesta. */
export function rolUsado(resultado: ResultadoConmutacion<unknown>, elegido: boolean): RolUsado {
  if (resultado.por_respaldo) return 'respaldo';
  if (resultado.proveedor.rol === 'principal') return 'principal';
  return elegido ? 'elegido' : 'automatico';
}

export function mensajeSinProveedor(opciones: { conDocumento: boolean; elegido: boolean }): string {
  if (opciones.elegido) {
    return opciones.conDocumento
      ? 'Para enviar fragmentos del documento, autoriza primero a este proveedor en Ajustes › Asistente de IA.'
      : 'El proveedor elegido no está disponible. Revisa su llave en Ajustes › Asistente de IA.';
  }
  if (opciones.conDocumento) {
    return 'No hay proveedor autorizado para documentos. Márcalo en Ajustes › Asistente de IA.';
  }
  return 'No hay ningún proveedor de IA disponible. Guarda una llave o agrega un servidor local en Ajustes › Asistente de IA.';
}

export function normalizarUrlBase(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

/** Dirección del catálogo según el tipo de API. */
export function urlDeCatalogo(tipo: TipoProveedorIa, urlBase: string): string {
  const base = normalizarUrlBase(urlBase);
  if (tipo === 'anthropic') return `${base}/v1/models?limit=1000`;
  if (tipo === 'google') return `${base}/models?pageSize=1000`;
  return `${base}/models`;
}

/** Modelos del cuerpo de respuesta del catálogo (OpenAI y compatibles,
    Anthropic y Gemini), sin repeticiones y ordenados. En Gemini se omiten
    los modelos que no generan texto (embeddings, audio, imágenes). */
export function modelosDeCatalogo(cuerpo: unknown): string[] {
  const datos = (cuerpo ?? {}) as { data?: unknown; models?: unknown };
  const filas = Array.isArray(datos.data) ? datos.data : Array.isArray(datos.models) ? datos.models : [];
  const nombres = filas.map((fila) => {
    const f = (fila ?? {}) as { id?: unknown; name?: unknown; supportedGenerationMethods?: unknown };
    if (Array.isArray(f.supportedGenerationMethods) && !f.supportedGenerationMethods.includes('generateContent')) {
      return '';
    }
    return String(f.id ?? f.name ?? '').replace(/^models\//, '');
  });
  return [...new Set(nombres.filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

/** Espera máxima por respuesta: los modelos locales son más lentos. */
export function esperaMs(esLocal: boolean): number {
  return esLocal ? 300_000 : 120_000;
}

/** Tope de tokens de salida que envía la cadena (chat, validador y acciones del
    editor). Un modelo que razona piensa antes de escribir, y una cantidad que
    cambia en cada llamada: cortado por el tope, devuelve el texto vacío. Los
    proveedores locales no cuestan dinero, así que no se les envía tope; el de
    nube conserva el que pide la función. */
export function topeDeSalida(esLocal: boolean, maxTokens?: number): number | undefined {
  return esLocal ? undefined : maxTokens;
}

/** true si el proveedor dejó de generar por alcanzar el tope de tokens de
    salida (cada formato de API lo dice a su manera). */
export function cortadoPorTope(tipo: TipoProveedorIa, cuerpo: unknown): boolean {
  const datos = (cuerpo ?? {}) as {
    choices?: Array<{ finish_reason?: unknown }>;
    stop_reason?: unknown;
    candidates?: Array<{ finishReason?: unknown }>;
  };
  if (tipo === 'anthropic') return datos.stop_reason === 'max_tokens';
  if (tipo === 'google') return datos.candidates?.[0]?.finishReason === 'MAX_TOKENS';
  return datos.choices?.[0]?.finish_reason === 'length';
}

/** Aviso cuando el proveedor contestó sin texto aprovechable. Si dejó de
    generar por el tope, lo dice: se corrige con otro proveedor o con un tope
    mayor, no revisando la red. */
export function mensajeRespuestaVacia(nombre: string, cortado: boolean, tope?: number): string {
  if (!cortado) return `${nombre} devolvió una respuesta vacía.`;
  return tope
    ? `${nombre} llegó al tope de ${tope} tokens antes de escribir la respuesta.`
    : `${nombre} terminó por el tope de tokens del servidor antes de escribir la respuesta.`;
}

export function pedidoGemini(mensajes: MensajeChat[]) {
  const sistema = mensajes.filter((m) => m.rol === 'sistema').map((m) => m.contenido).join('\n\n');
  return {
    ...(sistema ? { systemInstruction: { parts: [{ text: sistema }] } } : {}),
    contents: mensajes
      .filter((m) => m.rol !== 'sistema')
      .map((m) => ({ role: m.rol === 'asistente' ? 'model' : 'user', parts: [{ text: m.contenido }] })),
  };
}

export function respuestaGemini(cuerpo: unknown): { contenido: string; tokens_entrada: number; tokens_salida: number } {
  const datos = (cuerpo ?? {}) as {
    candidates?: Array<{ content?: { parts?: unknown } }>;
    usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
  };
  const partes = (datos.candidates?.[0]?.content?.parts ?? []) as Array<{ text?: string }>;
  return {
    contenido: partes.map((p) => p.text ?? '').join(''),
    tokens_entrada: datos.usageMetadata?.promptTokenCount ?? 0,
    tokens_salida: datos.usageMetadata?.candidatesTokenCount ?? 0,
  };
}

/** Contenido de chat del formato OpenAI: texto o lista de partes, como
    devuelven algunos servidores locales. */
export function textoDeContenido(contenido: unknown): string {
  if (typeof contenido === 'string') return contenido;
  if (Array.isArray(contenido)) {
    return contenido
      .map((p) => (typeof p === 'string' ? p : String((p as { text?: unknown } | null)?.text ?? '')))
      .join('');
  }
  return '';
}

/** Últimos cuatro caracteres de una llave, para mostrar que hay una guardada. */
export function enmascararClave(clave: string): string {
  return clave.length <= 4 ? '…' : '…' + clave.slice(-4);
}

/** Quita de un mensaje de error cualquier cosa que parezca una llave y lo
    recorta: el texto se guarda como último error y se muestra en Ajustes. */
export function depurarMensaje(texto: string, secreto?: string | null): string {
  let mensaje = texto;
  if (secreto && secreto.length >= 4) mensaje = mensaje.split(secreto).join('[llave]');
  return mensaje
    .replace(/sk-[A-Za-z0-9_-]{8,}/g, 'sk-…')
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, 'AIza…')
    .replace(/Bearer\s+\S+/gi, 'Bearer …')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 300);
}

/* Validación de URL (política SSRF del documento de seguridad): los
   proveedores de nube exigen https y dominio público; los locales admiten
   host.docker.internal y direcciones privadas. Siempre se bloquean los
   metadatos de la nube y los nombres internos de la instalación. */
export function validarUrlProveedor(url: string, esLocal: boolean): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return 'La URL no es válida.';
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return 'La URL debe usar http o https.';
  if (parsed.username || parsed.password) return 'La URL no debe incluir usuario ni clave: van en campos aparte.';
  const host = parsed.hostname.toLowerCase();
  if (host === 'db' || host === 'latex-engine' || host === 'web' || host === 'worker') {
    return 'Esa dirección apunta a un servicio interno de la instalación.';
  }
  if (host.startsWith('169.254.') || host === 'metadata.google.internal') {
    return 'Esa dirección está bloqueada (metadatos de la nube).';
  }
  if (!esLocal && parsed.protocol !== 'https:') return 'Los proveedores de nube exigen https.';
  if (!esLocal && !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(host)) return 'Los proveedores de nube exigen un dominio público.';
  return null;
}
