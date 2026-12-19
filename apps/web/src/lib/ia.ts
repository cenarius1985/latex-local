import { descifrar } from '@/lib/crypto';
import { db } from '@/lib/db';

/* Asistente de IA. Una sola interfaz para Anthropic y OpenAI (nativos) y
   para cualquier servidor compatible con OpenAI: DeepSeek, Moonshot (Kimi),
   Z.AI (GLM), Ollama y LM Studio (locales, sin credencial). Las claves viven
   cifradas en proveedores_ia y solo este módulo las descifra; nunca salen
   del servidor ni llegan al navegador.
   Nota: se implementa con fetch directo en lugar del AI SDK (misma interfaz,
   menos dependencias en la imagen; la decisión queda registrada en el vault). */

export interface ProveedorIa {
  id: string;
  nombre: string;
  tipo: 'anthropic' | 'openai' | 'openai_compatible';
  url_base: string;
  es_local: boolean;
  credencial_cifrado: string | null;
  modelo_predeterminado: string;
  limite_mensual_usd: string | null;
  autorizado_para_documentos: boolean;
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

export const PRESET_PROVEEDORES: Array<{
  nombre: string;
  tipo: ProveedorIa['tipo'];
  url_base: string;
  es_local: boolean;
  modelo: string;
}> = [
  { nombre: 'Anthropic (Claude)', tipo: 'anthropic', url_base: 'https://api.anthropic.com', es_local: false, modelo: 'claude-sonnet-4-5' },
  { nombre: 'OpenAI (GPT)', tipo: 'openai', url_base: 'https://api.openai.com/v1', es_local: false, modelo: 'gpt-4.1' },
  { nombre: 'DeepSeek', tipo: 'openai_compatible', url_base: 'https://api.deepseek.com/v1', es_local: false, modelo: 'deepseek-chat' },
  { nombre: 'Moonshot (Kimi)', tipo: 'openai_compatible', url_base: 'https://api.moonshot.ai/v1', es_local: false, modelo: 'kimi-k2' },
  { nombre: 'Z.AI (GLM)', tipo: 'openai_compatible', url_base: 'https://api.z.ai/api/paas/v4', es_local: false, modelo: 'glm-4.6' },
  { nombre: 'Ollama (local)', tipo: 'openai_compatible', url_base: 'http://host.docker.internal:11434/v1', es_local: true, modelo: 'llama3.1' },
  { nombre: 'LM Studio (local)', tipo: 'openai_compatible', url_base: 'http://host.docker.internal:1234/v1', es_local: true, modelo: 'local-model' },
];

export async function sembrarProveedores(): Promise<void> {
  const total = await db`SELECT count(*)::int AS n FROM proveedores_ia`;
  if (total[0].n > 0) return;
  for (const p of PRESET_PROVEEDORES) {
    await db`
      INSERT INTO proveedores_ia (nombre, tipo, url_base, es_local, modelo_predeterminado)
      VALUES (${p.nombre}, ${p.tipo}, ${p.url_base}, ${p.es_local}, ${p.modelo})
    `;
  }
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

async function credencialDe(proveedor: ProveedorIa): Promise<string | null> {
  if (!proveedor.credencial_cifrado) return null;
  return descifrar(proveedor.credencial_cifrado, {
    tabla: 'proveedores_ia',
    columna: 'credencial_cifrado',
    id: proveedor.id,
  });
}

export async function consumir(proveedor: ProveedorIa, mensajes: MensajeChat[], modelo?: string): Promise<RespuestaIa> {
  const credencial = await credencialDe(proveedor);
  if (!proveedor.es_local && !credencial) {
    throw new Error(`Configura la clave de ${proveedor.nombre} en Ajustes › Asistente de IA.`);
  }
  const modeloElegido = modelo || proveedor.modelo_predeterminado;
  const limiteMs = 120_000;

  let contenido = '';
  let entrada = 0;
  let salida = 0;

  if (proveedor.tipo === 'anthropic') {
    const sistema = mensajes.filter((m) => m.rol === 'sistema').map((m) => m.contenido).join('\n');
    const conversacion = mensajes.filter((m) => m.rol !== 'sistema');
    const respuesta = await fetch(proveedor.url_base.replace(/\/$/, '') + '/v1/messages', {
      method: 'POST',
      signal: AbortSignal.timeout(limiteMs),
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': credencial ?? '',
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: modeloElegido,
        max_tokens: 4096,
        ...(sistema ? { system: sistema } : {}),
        messages: conversacion.map((m) => ({ role: m.rol === 'asistente' ? 'assistant' : 'user', content: m.contenido })),
      }),
    });
    const cuerpo = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) throw new Error(String(cuerpo?.error?.message ?? `El proveedor respondió ${respuesta.status}`));
    contenido = Array.isArray(cuerpo.content)
      ? cuerpo.content.filter((b: { type: string }) => b.type === 'text').map((b: { text: string }) => b.text).join('')
      : '';
    entrada = cuerpo.usage?.input_tokens ?? 0;
    salida = cuerpo.usage?.output_tokens ?? 0;
  } else {
    // openai y openai_compatible comparten la forma de /chat/completions.
    const respuesta = await fetch(proveedor.url_base.replace(/\/$/, '') + '/chat/completions', {
      method: 'POST',
      signal: AbortSignal.timeout(limiteMs),
      headers: {
        'Content-Type': 'application/json',
        ...(credencial ? { Authorization: 'Bearer ' + credencial } : {}),
      },
      body: JSON.stringify({
        model: modeloElegido,
        messages: mensajes.map((m) => ({ role: m.rol, content: m.contenido })),
      }),
    });
    const cuerpo = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) throw new Error(String(cuerpo?.error?.message ?? `El proveedor respondió ${respuesta.status}`));
    contenido = cuerpo.choices?.[0]?.message?.content ?? '';
    entrada = cuerpo.usage?.prompt_tokens ?? 0;
    salida = cuerpo.usage?.completion_tokens ?? 0;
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
