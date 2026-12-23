import { describe, expect, it } from 'vitest';
import { conIdioma, localizarRespuesta, mensajeIngles } from '../src/i18n/respuestas';
import catalogo from '../src/i18n/api.en.json';
import motor from '../../latex-engine/backend/errores.en.json';

const peticion = (idioma: string, ruta = 'motor') =>
  new Request('http://localhost/api/' + ruta, {headers: { cookie: 'otra=foo; latex_local_idioma=' + idioma }});

describe('Mensajes de API y motor', () => {
  it('conserva parámetros, rutas y diagnósticos literales', () => {
    for (const [es, en] of Object.entries({ ...catalogo, ...motor })) {
      const insertar = (texto: string) => texto.replaceAll('{}', () => 'TeX $& {x}.tex');
      expect(mensajeIngles(insertar(es)), es).toBe(insertar(en));
    }
    expect(mensajeIngles('! LaTeX Error: custom message')).toBe('! LaTeX Error: custom message');
    expect(mensajeIngles('Demasiados intentos fallidos. Espera 5 minutos y vuelve a intentar.'))
      .toBe('Too many failed attempts. Wait 5 minutes and try again.');
  });

  it('traduce conflictos sin cambiar códigos, rutas, cabeceras ni datos del proyecto', async () => {
    const datos = {detail: { motivo: 'Archivo no encontrado', ruta: 'Archivo no encontrado' }, candidatos: ['main.tex']};
    const ruta = conIdioma(async (_request: Request) => Response.json(datos, { status: 409, headers: {'x-test':'ok'} }));
    const [en, es] = await Promise.all([ruta(peticion('en')), ruta(peticion('es'))]);
    expect(en.status).toBe(409);
    expect(en.headers.get('x-test')).toBe('ok');
    expect(await en.json()).toEqual({ ...datos, detail: { ...datos.detail, motivo: 'File not found' } });
    expect(await es.json()).toEqual(datos);
  });

  it('preserva el contenido de los archivos y los eventos sin leerlos', async () => {
    for (const r of [Response.json({ detail: 'Sin sesión activa' }), new Response('evento', {headers: {'content-type':'text/event-stream'}})]) {
      expect(await localizarRespuesta(peticion('en'), r)).toBe(r);
      expect(r.bodyUsed).toBe(false);
    }
  });

  it('traduce las notificaciones pero conserva autor y título', async () => {
    const r = await localizarRespuesta(peticion('en','reuniones?avisos=1'), Response.json({
      avisos: [{titulo: 'Reunión confirmada', detalle: 'Reunión confirmada · Andrés'}],
    }));
    expect((await r.json()).avisos[0]).toEqual({titulo:'Reunión confirmada',detalle:'Meeting confirmed · Andrés'});
  });
});
