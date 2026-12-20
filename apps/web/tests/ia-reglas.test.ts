import { describe, expect, it, vi } from 'vitest';
import {
  ErrorCadena,
  ErrorProveedor,
  conmutar,
  cortadoPorTope,
  debeConmutar,
  depurarMensaje,
  enmascararClave,
  estaListo,
  esperaMs,
  mensajeDeFallos,
  mensajeRespuestaVacia,
  mensajeSinProveedor,
  modelosDeCatalogo,
  ordenCandidatos,
  pedidoGemini,
  PRESET_PROVEEDORES,
  PROVEEDORES_CONOCIDOS,
  respuestaGemini,
  rolUsado,
  textoDeContenido,
  topeDeSalida,
  urlDeCatalogo,
  validarUrlProveedor,
  type CandidatoIa,
  type CausaFallo,
} from '../src/lib/ia-reglas';

/* Reglas puras del asistente de IA (PRD 00-21): cadena principal → respaldo,
   consentimiento por proveedor, llamada sin llave, catálogo y direcciones. */

function candidato(parcial: Partial<CandidatoIa> & { id: string }): CandidatoIa {
  return {
    nombre: parcial.id,
    rol: 'ninguno',
    es_local: false,
    tiene_clave: true,
    autorizado_para_documentos: true,
    ...parcial,
  };
}

const nube = candidato({ id: 'nube', rol: 'principal', nombre: 'Nube' });
const local = candidato({ id: 'local', rol: 'respaldo', nombre: 'Local', es_local: true, tiene_clave: false });
const otro = candidato({ id: 'otro', nombre: 'Otro' });

const fallo = (causa: CausaFallo, estado?: number) =>
  new ErrorProveedor('fallo', causa, estado);

describe('CP-E5-13 a 19 · cadena principal → respaldo', () => {
  it('13 · el principal responde: no se llama al respaldo', async () => {
    const llamar = vi.fn(async (c: CandidatoIa) => `ok de ${c.id}`);
    const resultado = await conmutar([nube, local], llamar);
    expect(resultado.respuesta).toBe('ok de nube');
    expect(resultado.proveedor.id).toBe('nube');
    expect(resultado.por_respaldo).toBe(false);
    expect(llamar).toHaveBeenCalledTimes(1);
    expect(rolUsado(resultado, false)).toBe('principal');
  });

  it.each([
    ['429', fallo('http', 429)],
    ['5xx', fallo('http', 503)],
    ['red', fallo('red')],
    ['respuesta vacía', fallo('vacio')],
    ['401', fallo('http', 401)],
    ['403', fallo('http', 403)],
  ])('14 · el principal falla (%s): contesta el respaldo', async (_nombre, error) => {
    const llamar = vi.fn(async (c: CandidatoIa) => {
      if (c.id === 'nube') throw error;
      return 'ok del local';
    });
    const resultado = await conmutar([nube, local], llamar);
    expect(resultado.respuesta).toBe('ok del local');
    expect(resultado.proveedor.id).toBe('local');
    expect(resultado.por_respaldo).toBe(true);
    expect(resultado.fallos).toHaveLength(1);
    expect(llamar).toHaveBeenNthCalledWith(2, local);
    expect(rolUsado(resultado, false)).toBe('respaldo');
  });

  it('15 · fallan los dos: error con los dos motivos y sin texto parcial', async () => {
    const llamar = vi.fn(async (c: CandidatoIa) => {
      throw new ErrorProveedor(`${c.id} caído`, 'red');
    });
    const error = await conmutar([nube, local], llamar).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ErrorCadena);
    expect((error as ErrorCadena).message).toBe(
      'El proveedor principal (Nube) falló: nube caído. El respaldo (Local) también falló: local caído.'
    );
    expect((error as ErrorCadena).estado).toBe(502);
    expect(llamar).toHaveBeenCalledTimes(2);
  });

  it('15 · un motivo que ya trae punto no lo repite al unirlo con el del respaldo', () => {
    expect(
      mensajeDeFallos([
        { proveedor: nube, error: new ErrorProveedor('No se pudo conectar con Nube.', 'red') },
        { proveedor: local, error: new ErrorProveedor('Local no respondió a tiempo.', 'tiempo') },
      ])
    ).toBe(
      'El proveedor principal (Nube) falló: No se pudo conectar con Nube. El respaldo (Local) también falló: Local no respondió a tiempo.'
    );
  });

  it('15 · un error de la petición (404) no conmuta', async () => {
    const llamar = vi.fn(async () => {
      throw fallo('http', 404);
    });
    await expect(conmutar([nube, local], llamar)).rejects.toThrow('fallo');
    expect(llamar).toHaveBeenCalledTimes(1);
  });

  it('15 · sin candidatos no se llama a nadie', async () => {
    const llamar = vi.fn();
    await expect(conmutar([], llamar)).rejects.toThrow('No hay proveedor de IA disponible.');
    expect(llamar).not.toHaveBeenCalled();
  });

  it('15 · el tope agotado responde 429 y la falta de llave 400', () => {
    const aLimite = new ErrorCadena([{ proveedor: nube, error: fallo('limite') }]);
    const aSinClave = new ErrorCadena([{ proveedor: nube, error: new ErrorProveedor('sin llave', 'sin_clave') }]);
    expect(aLimite.estado).toBe(429);
    expect(aSinClave.estado).toBe(400);
    expect(mensajeDeFallos([{ proveedor: nube, error: new Error('sin llave') }])).toBe('sin llave');
  });

  it('16 · con documento, el respaldo no autorizado no entra en la cadena', async () => {
    const sinAutorizar = { ...local, autorizado_para_documentos: false };
    expect(ordenCandidatos({ proveedores: [nube, sinAutorizar], conDocumento: true }).map((c) => c.id)).toEqual(['nube']);
    const llamar = vi.fn(async () => {
      throw fallo('http', 503);
    });
    await expect(conmutar([nube], llamar)).rejects.toBeInstanceOf(ErrorCadena);
    expect(llamar).toHaveBeenCalledTimes(1);
  });

  it('16 · sin documento el respaldo no autorizado sí puede contestar', () => {
    const sinAutorizar = { ...local, autorizado_para_documentos: false };
    expect(ordenCandidatos({ proveedores: [nube, sinAutorizar], conDocumento: false }).map((c) => c.id)).toEqual(['nube', 'local']);
  });

  it('16 · sin ningún proveedor autorizado el mensaje explica cómo autorizar', () => {
    const ninguno = [nube, local].map((c) => ({ ...c, autorizado_para_documentos: false }));
    expect(ordenCandidatos({ proveedores: ninguno, conDocumento: true })).toEqual([]);
    expect(mensajeSinProveedor({ conDocumento: true, elegido: false })).toMatch(/autorizado para documentos/);
    expect(mensajeSinProveedor({ conDocumento: false, elegido: false })).toMatch(/servidor local/);
  });

  it('17 · el principal con el tope alcanzado pasa al respaldo; ambos dan 429', async () => {
    const llamar = vi.fn(async (c: CandidatoIa) => {
      if (c.id === 'nube') throw new ErrorProveedor('tope', 'limite', 429);
      return 'ok';
    });
    const resultado = await conmutar([nube, local], llamar);
    expect(resultado.proveedor.id).toBe('local');
    const ambos = vi.fn(async () => {
      throw new ErrorProveedor('tope', 'limite', 429);
    });
    const error = await conmutar([nube, local], ambos).catch((e: unknown) => e);
    expect((error as ErrorCadena).estado).toBe(429);
  });

  it('18 · proveedor elegido a mano que no es el principal: sin respaldo', async () => {
    const cadena = ordenCandidatos({ proveedores: [nube, local, otro], elegido: 'otro', conDocumento: false });
    expect(cadena.map((c) => c.id)).toEqual(['otro']);
    const llamar = vi.fn(async () => {
      throw fallo('http', 503);
    });
    await expect(conmutar(cadena, llamar)).rejects.toBeInstanceOf(ErrorCadena);
    expect(llamar).toHaveBeenCalledTimes(1);
  });

  it('18 · elegir al principal a mano conserva su respaldo', () => {
    const cadena = ordenCandidatos({ proveedores: [nube, local, otro], elegido: 'nube', conDocumento: false });
    expect(cadena.map((c) => c.id)).toEqual(['nube', 'local']);
  });

  it('18 · elegir un proveedor sin llave o sin autorización no lo incluye', () => {
    const sinAutorizar = { ...otro, autorizado_para_documentos: false };
    expect(ordenCandidatos({ proveedores: [nube, sinAutorizar], elegido: 'otro', conDocumento: true })).toEqual([]);
    const sinClave = { ...otro, tiene_clave: false };
    expect(ordenCandidatos({ proveedores: [nube, sinClave], elegido: 'otro', conDocumento: false })).toEqual([]);
    expect(mensajeSinProveedor({ conDocumento: true, elegido: true })).toMatch(/autoriza primero/);
  });

  it('19 · instalación sin roles: el primer proveedor listo, como antes', () => {
    const libreNube = { ...nube, rol: 'ninguno' as const };
    const libreLocal = { ...local, rol: 'ninguno' as const };
    const sinNada = { ...otro, tiene_clave: false };
    expect(ordenCandidatos({ proveedores: [sinNada, libreNube, libreLocal], conDocumento: false }).map((c) => c.id)).toEqual(['nube']);
    expect(ordenCandidatos({ proveedores: [sinNada], conDocumento: false })).toEqual([]);
  });

  it('19 · con solo respaldo asignado se usa el respaldo', () => {
    const sinRol = { ...nube, rol: 'ninguno' as const };
    expect(ordenCandidatos({ proveedores: [sinRol, local], conDocumento: false }).map((c) => c.id)).toEqual(['local']);
  });

  it('19 · el rol usado distingue elegido de automático', () => {
    const base = { respuesta: 'ok', fallos: [], por_respaldo: false };
    expect(rolUsado({ ...base, proveedor: otro }, true)).toBe('elegido');
    expect(rolUsado({ ...base, proveedor: otro }, false)).toBe('automatico');
  });
});

describe('CP-E5-20 a 22 · sin llave y modelos locales', () => {
  it('20 · un proveedor local sin llave está listo', () => {
    expect(estaListo(local)).toBe(true);
    expect(estaListo({ es_local: true, tiene_clave: false })).toBe(true);
  });

  it('22 · un proveedor de nube sin llave no está listo', () => {
    expect(estaListo({ es_local: false, tiene_clave: false })).toBe(false);
    expect(estaListo({ es_local: false, tiene_clave: true })).toBe(true);
  });

  it('20 · los presets incluyen los locales y los servidores conocidos cubren llama.cpp y vLLM', () => {
    const claves = PRESET_PROVEEDORES.map((p) => p.clave);
    expect(claves).toEqual(['anthropic', 'openai', 'google', 'openrouter', 'deepseek', 'moonshot', 'zai', 'ollama', 'lmstudio']);
    const genericos = PROVEEDORES_CONOCIDOS.filter((p) => p.clave === null);
    expect(genericos.map((p) => p.nombre)).toEqual([
      'Servidor local compatible con OpenAI',
      'Otro compatible con OpenAI',
      'Otro compatible con Anthropic',
    ]);
    expect(genericos[0].es_local).toBe(true);
    for (const p of PROVEEDORES_CONOCIDOS) {
      if (p.url_base) expect(validarUrlProveedor(p.url_base, p.es_local)).toBeNull();
    }
  });

  it('20 · la espera de los locales es más larga', () => {
    expect(esperaMs(true)).toBeGreaterThan(esperaMs(false));
    expect(esperaMs(false)).toBe(120_000);
  });

  it('14 · solo los fallos del proveedor hacen pasar al respaldo', () => {
    for (const estado of [400, 404, 422]) expect(debeConmutar(fallo('http', estado))).toBe(false);
    for (const estado of [401, 403, 408, 409, 425, 429, 500, 503]) expect(debeConmutar(fallo('http', estado))).toBe(true);
    for (const causa of ['red', 'tiempo', 'vacio', 'sin_clave', 'limite'] as const) {
      expect(debeConmutar(fallo(causa))).toBe(true);
    }
    expect(debeConmutar(new Error('otro error'))).toBe(false);
    expect(debeConmutar(undefined)).toBe(false);
  });

  it('20 · el catálogo se pide según el tipo de API', () => {
    expect(urlDeCatalogo('openai', 'https://api.openai.com/v1/')).toBe('https://api.openai.com/v1/models');
    expect(urlDeCatalogo('openai_compatible', 'http://host.docker.internal:11434/v1')).toBe('http://host.docker.internal:11434/v1/models');
    expect(urlDeCatalogo('anthropic', 'https://api.anthropic.com')).toBe('https://api.anthropic.com/v1/models?limit=1000');
    expect(urlDeCatalogo('google', 'https://generativelanguage.googleapis.com/v1beta')).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000'
    );
  });
});

describe('CP-E5-31 · tope de tokens de salida de la cadena', () => {
  it('a un proveedor local no se le envía tope: un modelo que razona piensa antes de escribir', () => {
    expect(topeDeSalida(true, 2500)).toBeUndefined();
    expect(topeDeSalida(true)).toBeUndefined();
  });

  it('un proveedor de nube conserva el tope de la acción', () => {
    expect(topeDeSalida(false, 2500)).toBe(2500);
    expect(topeDeSalida(false)).toBeUndefined();
  });

  it('se reconoce al proveedor que dejó de generar por el tope, en cada formato de API', () => {
    expect(cortadoPorTope('openai_compatible', { choices: [{ finish_reason: 'length', message: { content: '' } }] })).toBe(true);
    expect(cortadoPorTope('openai', { choices: [{ finish_reason: 'stop' }] })).toBe(false);
    expect(cortadoPorTope('openai_compatible', {})).toBe(false);
    expect(cortadoPorTope('openai_compatible', null)).toBe(false);
    expect(cortadoPorTope('anthropic', { stop_reason: 'max_tokens', content: [] })).toBe(true);
    expect(cortadoPorTope('anthropic', { stop_reason: 'end_turn' })).toBe(false);
    expect(cortadoPorTope('google', { candidates: [{ finishReason: 'MAX_TOKENS' }] })).toBe(true);
    expect(cortadoPorTope('google', { candidates: [{ finishReason: 'STOP' }] })).toBe(false);
  });

  it('el aviso de una respuesta sin texto dice si fue por el tope', () => {
    expect(mensajeRespuestaVacia('Local', false)).toBe('Local devolvió una respuesta vacía.');
    expect(mensajeRespuestaVacia('Nube', true, 2500)).toBe('Nube llegó al tope de 2500 tokens antes de escribir la respuesta.');
    expect(mensajeRespuestaVacia('Nube', true)).toBe('Nube terminó por el tope de tokens del servidor antes de escribir la respuesta.');
  });
});

describe('CP-E5-25 · lectura de catálogos', () => {
  it('OpenAI y compatibles: data[].id, ordenado y sin repeticiones', () => {
    const cuerpo = { data: [{ id: 'zeta' }, { id: 'alfa' }, { id: 'alfa' }, { id: '' }] };
    expect(modelosDeCatalogo(cuerpo)).toEqual(['alfa', 'zeta']);
  });

  it('Anthropic: data[].id', () => {
    expect(modelosDeCatalogo({ data: [{ id: 'claude-b' }, { id: 'claude-a' }], has_more: false })).toEqual(['claude-a', 'claude-b']);
  });

  it('Gemini: models[].name sin el prefijo y sin modelos que no generan texto', () => {
    const cuerpo = {
      models: [
        { name: 'models/gemini-zeta', supportedGenerationMethods: ['generateContent'] },
        { name: 'models/text-embedding-004', supportedGenerationMethods: ['embedContent'] },
        { name: 'models/gemini-alfa', supportedGenerationMethods: ['generateContent', 'countTokens'] },
      ],
    };
    expect(modelosDeCatalogo(cuerpo)).toEqual(['gemini-alfa', 'gemini-zeta']);
  });

  it('un cuerpo inesperado da una lista vacía', () => {
    expect(modelosDeCatalogo(null)).toEqual([]);
    expect(modelosDeCatalogo({ error: 'algo' })).toEqual([]);
    expect(modelosDeCatalogo({ data: 'no es lista' })).toEqual([]);
  });
});

describe('Gemini · pedido y respuesta', () => {
  it('el mensaje de sistema va aparte y los turnos usan user/model', () => {
    const pedido = pedidoGemini([
      { rol: 'sistema', contenido: 'sé breve' },
      { rol: 'usuario', contenido: 'hola' },
      { rol: 'asistente', contenido: '¡hola!' },
      { rol: 'usuario', contenido: 'adiós' },
    ]);
    expect(pedido).toEqual({
      systemInstruction: { parts: [{ text: 'sé breve' }] },
      contents: [
        { role: 'user', parts: [{ text: 'hola' }] },
        { role: 'model', parts: [{ text: '¡hola!' }] },
        { role: 'user', parts: [{ text: 'adiós' }] },
      ],
    });
    expect(pedidoGemini([{ rol: 'usuario', contenido: 'hola' }])).toEqual({
      contents: [{ role: 'user', parts: [{ text: 'hola' }] }],
    });
  });

  it('la respuesta junta las partes y cuenta los tokens', () => {
    const respuesta = respuestaGemini({
      candidates: [{ content: { parts: [{ text: 'buen' }, { text: 'día' }] } }],
      usageMetadata: { promptTokenCount: 7, candidatesTokenCount: 2 },
    });
    expect(respuesta).toEqual({ contenido: 'buendía', tokens_entrada: 7, tokens_salida: 2 });
    expect(respuestaGemini({}).contenido).toBe('');
  });
});

describe('CP-E5-23 · la llave nunca se muestra entera', () => {
  it('solo los últimos cuatro caracteres', () => {
    expect(enmascararClave('sk-live-1234')).toBe('…1234');
    expect(enmascararClave('abcd')).toBe('…');
    expect(enmascararClave('')).toBe('…');
  });

  it('el contenido de chat admite texto o partes', () => {
    expect(textoDeContenido('hola')).toBe('hola');
    expect(textoDeContenido([{ type: 'text', text: 'a' }, { type: 'text', text: 'b' }])).toBe('ab');
    expect(textoDeContenido(null)).toBe('');
    expect(textoDeContenido(undefined)).toBe('');
  });

  it('23 · un mensaje de error nunca conserva la llave', () => {
    expect(depurarMensaje('Llave incorrecta: sk-abcdef123456789')).toBe('Llave incorrecta: sk-…');
    expect(depurarMensaje('Rechazada AIzaSyA1234567890abcdefghijklmnopqrstu')).toBe('Rechazada AIza…');
    expect(depurarMensaje('token Bearer abc.def-ghi')).toBe('token Bearer …');
    expect(depurarMensaje('tu llave mi-clave-secreta-123 fue rechazada', 'mi-clave-secreta-123')).toBe('tu llave [llave] fue rechazada');
    expect(depurarMensaje('  varios   espacios\ny saltos  ')).toBe('varios espacios y saltos');
    expect(depurarMensaje('x'.repeat(400))).toHaveLength(300);
  });
});

describe('CP-E5-24 · direcciones de los proveedores', () => {
  it('los locales admiten el equipo anfitrión, direcciones privadas y el Ollama del compose', () => {
    expect(validarUrlProveedor('http://host.docker.internal:8080/v1', true)).toBeNull();
    expect(validarUrlProveedor('http://192.168.1.20:8080/v1', true)).toBeNull();
    expect(validarUrlProveedor('http://ollama:11434/v1', true)).toBeNull();
  });

  it('los de nube rechazan esa misma dirección', () => {
    expect(validarUrlProveedor('http://host.docker.internal:8080/v1', false)).toMatch(/exigen https/);
    expect(validarUrlProveedor('https://192.168.1.20/v1', false)).toMatch(/dominio público/);
  });

  it('los servicios internos y los metadatos se rechazan siempre', () => {
    for (const url of ['http://db:5432', 'http://latex-engine:8765', 'http://web:3000', 'http://worker:3000', 'http://169.254.169.254/latest', 'http://metadata.google.internal']) {
      expect(validarUrlProveedor(url, true)).not.toBeNull();
      expect(validarUrlProveedor(url, false)).not.toBeNull();
    }
  });

  it('esquemas distintos de http y https, y credenciales dentro de la URL, se rechazan', () => {
    expect(validarUrlProveedor('ftp://ejemplo.com', true)).toMatch(/http o https/);
    expect(validarUrlProveedor('https://usuario:clave@api.openai.com/v1', false)).toMatch(/usuario ni clave/);
    expect(validarUrlProveedor('no es una url', true)).toMatch(/no es válida/);
    expect(validarUrlProveedor('https://api.openai.com/v1', false)).toBeNull();
  });
});
