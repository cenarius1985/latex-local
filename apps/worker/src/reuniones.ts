import type postgres from 'postgres';
import { enlaceInterno, enviarLocal, escapar, verificarLocal } from '../../../packages/correo/smtp';

type Convocatoria = {
  id: string;
  usuario_id: string;
  correo: string;
  nombre: string;
  autor: string;
  proyecto: string;
  titulo: string;
  config: { idioma?: 'es' | 'en'; dates: string[]; timeStart: string; timeEnd: string; timezone: string; slotMinutes: number };
};

export function mensajeReunion(c: Convocatoria) {
  const url = enlaceInterno('/reuniones');
  url.searchParams.set('id', c.id);
  const nombre = c.nombre.trim() || c.correo.split('@')[0];
  const en = c.config.idioma === 'en';
  const boton = en ? 'Mark my availability' : 'Marcar mi disponibilidad';
  const saludo = (en ? 'Hello, ' : 'Hola, ') + nombre + '.';
  const texto = en ? `${c.autor} invited you to schedule “${c.titulo}” with the ${c.proyecto} team.` : c.autor + ' te invita a coordinar «' + c.titulo + '» con el equipo de ' + c.proyecto + '.';
  const cfg = c.config;
  const fechas = cfg.dates.map((d) => en ? d : d.split('-').reverse().join('/')).join(', ');
  const horario =
    cfg.timeStart + ' – ' + cfg.timeEnd + ' · ' + cfg.timezone + ' · ' + cfg.slotMinutes + ' min';
  const instrucciones = en ? 'Sign in with your project account and select the times that work for you. You can also indicate that none of these times work.' :
    'Ingresa con tu cuenta del proyecto y marca los horarios que te acomodan. Si ninguno te sirve, también puedes indicarlo.';
  return {
    to: { name: nombre, address: c.correo },
    subject: ((en ? 'Meeting · ' : 'Reunión · ') + c.proyecto + ' · ' + c.titulo).replace(/[\r\n]/g, ' '),
    text: [saludo, texto, fechas, horario, instrucciones, boton, url.href].join('\n\n'),
    html: `<div style="max-width:540px;margin:auto;padding:28px;font:16px/1.55 Arial;color:#19264a">
      <strong style="color:#422afb">∫ LaTeX · DacefSync</strong>
      <h2>${escapar(saludo)}</h2><p>${escapar(texto)}</p>
      <div style="padding:16px;background:#f1f3ff;border-radius:12px"><b>${en ? 'Proposed dates' : 'Fechas propuestas'}</b>
      <br>${escapar(fechas)}<br>${escapar(horario)}</div>
      <p>${instrucciones}</p><a href="${escapar(url.href)}" style="display:inline-block;padding:12px 18px;border-radius:9px;background:#422afb;color:white;text-decoration:none">${boton}</a>
      <p style="font-size:13px">${en ? 'If the button does not work, open' : 'Si el botón no funciona, abre'} <a href="${escapar(url.href)}">${escapar(url.href)}</a></p>
      <small>LaTeX Local</small></div>`,
  };
}

export async function procesarCorreo(sql: postgres.Sql, enviar = enviarLocal) {
  // Reservar un único envío. El plazo también permite recuperar un trabajo interrumpido.
  const [c] = await sql<Convocatoria[]>`WITH destino AS (
    SELECT q.reunion_id AS id,q.usuario_id,u.correo,u.nombre,r.titulo,r.config,p.carpeta AS proyecto,
      coalesce(nullif(trim(a.nombre),''),split_part(a.correo,'@',1)) AS autor
    FROM reunion_correos q JOIN reuniones r ON r.id=q.reunion_id
    JOIN proyectos p ON p.id=r.proyecto_id JOIN usuarios a ON a.id=r.creador
    JOIN proyecto_miembros m ON m.proyecto_id=p.id AND m.usuario_id=q.usuario_id
    JOIN usuarios u ON u.id=m.usuario_id
    WHERE q.aceptado IS NULL AND q.siguiente<=now() AND q.intentos<5
      AND p.archivado_en IS NULL AND r.estado='abierta' AND r.fin>now()
      AND u.id<>r.creador AND u.desactivado_en IS NULL
      AND (u.provisional_hasta IS NULL OR u.provisional_hasta>now())
      AND NOT EXISTS (SELECT 1 FROM reunion_respuestas x WHERE x.reunion_id=r.id
        AND x.usuario_id=u.id AND x.bloques IS NOT NULL)
    ORDER BY q.siguiente LIMIT 1 FOR UPDATE OF q SKIP LOCKED
  ) UPDATE reunion_correos q SET intentos=q.intentos+1,
    siguiente=now()+interval '2 minutes' * power(3,q.intentos)
    FROM destino d WHERE q.reunion_id=d.id AND q.usuario_id=d.usuario_id RETURNING d.*`;
  if (!c) return false;
  try {
    await enviar(mensajeReunion(c));
    await sql`UPDATE reunion_correos SET aceptado=now() WHERE reunion_id=${c.id} AND usuario_id=${c.usuario_id}`;
  } catch {
    console.error('[worker] No se pudo registrar la entrega de una convocatoria a SMTP.');
  }
  return true;
}

export function iniciarCorreos(sql: postgres.Sql) {
  async function ciclo() {
    try {
      for (let n = 0; n < 25; n++) if (!(await procesarCorreo(sql))) break;
    } catch {
      console.error('[worker] Cola de convocatorias no disponible.');
    } finally {
      setTimeout(ciclo, 30000);
    }
  }
  void verificarLocal().then(
    () => console.log('[worker] SMTP Local verificado.'),
    () => console.error('[worker] No se pudo verificar SMTP Local.'),
  );
  void ciclo();
}
