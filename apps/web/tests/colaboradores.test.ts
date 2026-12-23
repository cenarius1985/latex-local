import { describe, expect, it } from 'vitest';
import { mensaje } from '../src/lib/invitar';
import { rutaPermitida } from '../src/lib/auth/proyecto';

describe('colaboradores', () => {
  const datos = { correo: 'ana@example.org', proyecto: 'Estudio <T2>', autor: 'Autor & equipo' };
  const enlace = 'https://example.org/login';

  it('la invitación en inglés conserva el proyecto, la clave y el enlace', () => {
    const mail = mensaje({ ...datos, idioma: 'en' }, enlace, 'temporal');
    expect(mail.html).toContain('Estudio &lt;T2&gt;');
    expect(mail.html).toContain('Temporary password');
    expect(mail.text).toContain('7 days');
    expect(mail.text).toContain(enlace);
    expect(mensaje({ ...datos, idioma: 'en' }, enlace).text).toContain('usual password');
  });

  it('el alta explica el plazo y escapa los datos personalizados', () => {
    const mail = mensaje(datos, enlace, 'ejemplo-1234');
    expect(mail.html).toContain('Estudio &lt;T2&gt;');
    expect(mail.html).toContain('Autor &amp; equipo');
    for (const cuerpo of [mail.html, mail.text]) {
      expect(cuerpo).toContain(enlace);
      expect(cuerpo).toContain('7 días');
      expect(cuerpo).toContain('ejemplo-1234');
    }
  });

  it('una nueva asignación conserva la clave', () => {
    const mail = mensaje(datos, enlace);
    expect(mail.text).toContain('clave habitual');
    expect(mail.html).not.toContain('<code');
  });

  it('solo permite recursos de edición dentro de un proyecto', () => {
    expect(rutaPermitida(['projects', 'uno', 'files', 'capitulo.tex'], 'PUT')).toBe(true);
    expect(rutaPermitida(['projects', 'uno', 'compile', 'stream'], 'POST')).toBe(true);
    for (const ruta of [['projects'], ['projects', 'uno', 'git'], ['projects', 'uno', 'config'],
      ['projects', 'uno', 'files', '..'], ['projects', 'uno/otro', 'files'], ['plantillas']]) {
      expect(rutaPermitida(ruta, 'POST')).toBe(false);
    }
  });
});
