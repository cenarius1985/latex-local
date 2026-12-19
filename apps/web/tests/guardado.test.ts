import { describe, expect, it, vi } from 'vitest';
import { aplicarGuardado, encolarGuardado, interpretarGuardado, type ColaDeGuardado, type ResultadoGuardado } from '../src/features/editor/guardado';

const respuesta = (estado: number, cuerpo: unknown) =>
  Promise.resolve(new Response(JSON.stringify(cuerpo), { status: estado, headers: { 'Content-Type': 'application/json' } }));

const enDisco = async () => ({ content: 'versión del servidor', revision: 'r-servidor' });

/* Una promesa que se resuelve a mano, para decidir cuándo "responde" el motor. */
function diferido<T>() {
  let resolver!: (valor: T) => void;
  const promesa = new Promise<T>((r) => {
    resolver = r;
  });
  return { promesa, resolver };
}

describe('interpretarGuardado', () => {
  it('una respuesta correcta con revisión es un guardado', async () => {
    const resultado = await interpretarGuardado(respuesta(200, { revision: 'r2' }), enDisco);
    expect(resultado).toEqual({ estado: 'guardado', revision: 'r2' });
  });

  it('sin revisión nueva no se informa éxito: el archivo no podría volver a guardarse', async () => {
    const resultado = await interpretarGuardado(respuesta(200, {}), enDisco);
    expect(resultado.estado).toBe('error');
  });

  it('un 409 consulta el disco y devuelve el conflicto con lo que hay guardado', async () => {
    const resultado = await interpretarGuardado(respuesta(409, { detail: 'conflicto' }), enDisco);
    expect(resultado).toEqual({ estado: 'conflicto', contenido: 'versión del servidor', revision: 'r-servidor' });
  });

  it('un 409 cuyo disco no se puede leer es un error, no un conflicto a ciegas', async () => {
    const resultado = await interpretarGuardado(respuesta(409, {}), async () => {
      throw new Error('motor ocupado');
    });
    expect(resultado).toEqual({ estado: 'error', mensaje: 'motor ocupado' });
  });

  it('otro fallo del motor devuelve el detalle del servidor', async () => {
    const resultado = await interpretarGuardado(respuesta(500, { detail: 'disco lleno' }), enDisco);
    expect(resultado).toEqual({ estado: 'error', mensaje: 'disco lleno' });
  });

  it('una red caída es un error con su mensaje', async () => {
    const resultado = await interpretarGuardado(Promise.reject(new TypeError('Failed to fetch')), enDisco);
    expect(resultado).toEqual({ estado: 'error', mensaje: 'Failed to fetch' });
  });
});

describe('aplicarGuardado', () => {
  const docs = { 'a.tex': { contenido: 'texto enviado', revision: 'r1', sucio: true } };

  it('marca limpio con la revisión nueva cuando no se escribió nada más', () => {
    const nuevo = aplicarGuardado(docs, 'a.tex', 'texto enviado', 'r2');
    expect(nuevo['a.tex']).toEqual({ contenido: 'texto enviado', revision: 'r2', sucio: false });
    expect(docs['a.tex']).toEqual({ contenido: 'texto enviado', revision: 'r1', sucio: true });
  });

  it('si se siguió escribiendo conserva el texto nuevo y lo deja pendiente', () => {
    const editado = { ...docs, 'a.tex': { contenido: 'texto enviado y más', revision: 'r1', sucio: true } };
    const nuevo = aplicarGuardado(editado, 'a.tex', 'texto enviado', 'r2');
    expect(nuevo['a.tex']).toEqual({ contenido: 'texto enviado y más', revision: 'r2', sucio: true });
  });

  it('crea la entrada si el archivo ya no estaba abierto', () => {
    const nuevo = aplicarGuardado(docs, 'b.tex', 'nuevo', 'r1');
    expect(nuevo['b.tex']).toEqual({ contenido: 'nuevo', revision: 'r1', sucio: false });
    expect(nuevo['a.tex']).toBe(docs['a.tex']);
  });
});

describe('encolarGuardado', () => {
  const guardado: ResultadoGuardado = { estado: 'guardado', revision: 'r2' };

  it('dos guardados del mismo texto comparten la petición en vuelo', async () => {
    const cola: ColaDeGuardado = new Map();
    const motor = diferido<ResultadoGuardado>();
    const enviar = vi.fn(() => motor.promesa);
    const primera = encolarGuardado(cola, 'a.tex', 'texto', 'r1', enviar);
    const segunda = encolarGuardado(cola, 'a.tex', 'texto', 'r1', enviar);
    expect(enviar).toHaveBeenCalledTimes(1);
    motor.resolver(guardado);
    expect(await primera).toEqual(guardado);
    expect(await segunda).toEqual(guardado);
    expect(cola.size).toBe(0);
  });

  it('un texto más nuevo espera al anterior y viaja con la revisión que este dejó', async () => {
    const cola: ColaDeGuardado = new Map();
    const motor = diferido<ResultadoGuardado>();
    const enviar = vi.fn((_: string, contenido: string) => (contenido === 'texto viejo' ? motor.promesa : Promise.resolve(guardado)));
    const viejo = encolarGuardado(cola, 'a.tex', 'texto viejo', 'r1', enviar);
    const nuevo = encolarGuardado(cola, 'a.tex', 'texto nuevo', 'r1', enviar);
    expect(enviar).toHaveBeenCalledTimes(1);
    motor.resolver(guardado);
    expect(await viejo).toEqual(guardado);
    expect(await nuevo).toEqual(guardado);
    expect(enviar).toHaveBeenLastCalledWith('a.tex', 'texto nuevo', 'r2');
  });

  it('si el anterior falló, el siguiente viaja con su propia revisión', async () => {
    const cola: ColaDeGuardado = new Map();
    const enviar = vi
      .fn()
      .mockResolvedValueOnce({ estado: 'error', mensaje: 'sin disco' } as ResultadoGuardado)
      .mockResolvedValueOnce(guardado);
    const viejo = encolarGuardado(cola, 'a.tex', 'texto viejo', 'r1', enviar);
    const nuevo = encolarGuardado(cola, 'a.tex', 'texto nuevo', 'r1', enviar);
    await viejo;
    await nuevo;
    expect(enviar).toHaveBeenLastCalledWith('a.tex', 'texto nuevo', 'r1');
  });

  it('archivos distintos no se esperan entre sí', async () => {
    const cola: ColaDeGuardado = new Map();
    const motor = diferido<ResultadoGuardado>();
    const enviar = vi.fn((ruta: string) => (ruta === 'a.tex' ? motor.promesa : Promise.resolve(guardado)));
    const a = encolarGuardado(cola, 'a.tex', 'uno', 'r1', enviar);
    const b = encolarGuardado(cola, 'b.tex', 'dos', 'r1', enviar);
    expect(await b).toEqual(guardado);
    motor.resolver(guardado);
    expect(await a).toEqual(guardado);
  });

  it('una excepción del envío queda como error y no deja la cola bloqueada', async () => {
    const cola: ColaDeGuardado = new Map();
    const enviar = vi.fn().mockRejectedValueOnce(new Error('inesperado')).mockResolvedValueOnce(guardado);
    const fallo = await encolarGuardado(cola, 'a.tex', 'uno', 'r1', enviar);
    expect(fallo).toEqual({ estado: 'error', mensaje: 'inesperado' });
    expect(await encolarGuardado(cola, 'a.tex', 'uno', 'r1', enviar)).toEqual(guardado);
    expect(cola.size).toBe(0);
  });
});
