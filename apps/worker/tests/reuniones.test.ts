import { afterEach, expect, test, vi } from 'vitest';
import { correoActivo } from '../../../packages/correo/smtp';
import { mensajeReunion } from '../src/reuniones';

const convocatoria = {
  id: '396c17ca-e231-40f0-9a4e-20c35b546975', usuario_id: '1',
  nombre: 'Ana & Luz', correo: 'ana@example.org', autor: 'Eva',
  proyecto: 'Ensayo', titulo: 'Resultados <b>preliminares</b>',
  config: { dates: ['2030-04-12'], timeStart: '08:00', timeEnd: '17:00', timezone: 'America/Santiago', slotMinutes: 30 },
};

afterEach(() => { vi.unstubAllEnvs(); });

test('convocatoria individual con acceso directo y contenido escapado', () => {
  vi.stubEnv('LATEX_URL','https://latex.example.org');
  const mail = mensajeReunion(convocatoria);
  expect(mail.to.address).toBe(convocatoria.correo);
  expect(mail.html).toContain('Ana &amp; Luz');
  expect(mail.html).not.toContain('<b>preliminares');
  for (const s of [mail.text,mail.html]) {
    expect(s).toContain('https://latex.example.org/reuniones?id=' + convocatoria.id);
    expect(s).toContain('12/04/2030');
    expect(s).toContain('America/Santiago');
    expect(s).toContain('Marcar mi disponibilidad');
  }
});

test('requiere enlace HTTPS y admite cuentas sin nombre', () => {
  vi.stubEnv('LATEX_URL','http://latex.example.org');
  expect(() => mensajeReunion(convocatoria)).toThrow();
  vi.stubEnv('LATEX_URL','https://latex.example.org');
  expect(mensajeReunion({ ...convocatoria,nombre:'' }).text).toContain('Hola, ana.');
});

test('el servicio de correo requiere activación explícita y una URL segura para el equipo', () => {
  vi.stubEnv('LATEX_URL','https://editor.example.org');
  vi.stubEnv('LATEX_LAN_URL','');
  vi.stubEnv('SMTP_HOST','mail.example.org');
  vi.stubEnv('SMTP_USER','editor@example.org');
  vi.stubEnv('SMTP_PASS','solo-prueba');
  vi.stubEnv('LATEX_SMTP_ACTIVO','0');
  expect(correoActivo()).toBe(false);
  vi.stubEnv('LATEX_SMTP_ACTIVO','1');
  expect(correoActivo()).toBe(true);
  vi.stubEnv('LATEX_LAN_URL','http://editor.local:8766');
  expect(correoActivo()).toBe(false);
  vi.stubEnv('LATEX_LAN_URL','https://editor.local:8766');
  expect(mensajeReunion(convocatoria).text).toContain('https://editor.local:8766/reuniones?id=');
});

test('la reunión conserva el idioma del organizador cuando se procesa la cola', () => {
  vi.stubEnv('LATEX_URL', 'https://latex.example.org');
  const mail = mensajeReunion({ ...convocatoria, config: { ...convocatoria.config, idioma: 'en' } });
  expect(mail.subject).toContain('Meeting · Ensayo');
  expect(mail.html).toContain('Ana &amp; Luz');
  expect(mail.html).toContain('Mark my availability');
  expect(mail.text).toContain('2030-04-12');
  expect(mail.text).toContain(convocatoria.id);
});
