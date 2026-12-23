import { describe, expect, it } from 'vitest';
import { mensaje } from '../src/lib/invitar';
import { rutaPermitida } from '../src/lib/auth/proyecto';

describe('colaboradores', () => {
  const datos = { correo: 'ana@example.org', proyecto: 'Estudio <T2>', autor: 'Autor & equipo' };
  const enlace = 'https://example.org/login';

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
