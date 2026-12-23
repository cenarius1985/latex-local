import { enlaceInterno, enviarLocal, escapar } from '../../../../packages/correo/smtp';
import { randomBytes } from 'node:crypto';
import { db } from './db';
import { hashClave } from './auth/passwords';

type Datos = { correo: string; proyecto: string; autor: string };

export function mensaje({ correo, proyecto, autor }: Datos, url: string, clave?: string) {
  const saludo = `Hola, ${correo.split('@')[0]}.`;
  const texto = `${autor} te invita a editar el proyecto «${proyecto}» en LaTeX.`;
  const instrucciones = clave
    ? 'Esta clave provisional vence en 7 días. Cámbiala al ingresar y vuelve a iniciar sesión con tu nueva clave. No compartas este correo.'
    : 'Ingresa con tu clave habitual o con la clave provisional de tu primera invitación si aún no la has cambiado.';
  return {
    to: { name: '', address: correo },
    subject: `Invitación a colaborar en ${proyecto}`,
    text: [saludo, texto, url, correo, clave, instrucciones].filter(Boolean).join('\n\n'),
    html: `<div style="max-width:520px;margin:auto;padding:28px;font:16px/1.5 Arial;color:#19264a">
      <strong style="color:#422afb">∫ LaTeX Local</strong>
      <h2>${escapar(saludo)}</h2><p>${escapar(texto)}</p>
      <p>Tu correo<br><strong>${escapar(correo)}</strong></p>
      ${clave ? `<p>Clave provisional<br><code style="font-size:18px">${escapar(clave)}</code></p>` : ''}
      <p>${instrucciones}</p><a style="display:inline-block;background:#422afb;color:white;border-radius:8px;padding:12px 20px;text-decoration:none" href="${escapar(url)}">Iniciar sesión</a>
      <p style="font-size:13px">Si no esperabas esta invitación, puedes ignorarla.</p></div>`,
  };
}

async function enviar(datos: Datos, clave?: string) {
  const url = enlaceInterno('/login');
  url.searchParams.set('siguiente', '/proyectos/' + encodeURIComponent(datos.proyecto) + '/editor');
  await enviarLocal(mensaje(datos, url.href, clave));
}

export async function invitar(datos: Datos, porCorreo: boolean) {
  const { correo, proyecto } = datos;
  return db.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(hashtextextended(${correo}, 0))`;
    const [p] =
      await tx`SELECT id FROM proyectos WHERE carpeta = ${proyecto} AND archivado_en IS NULL FOR SHARE`;
    if (!p) return 'ausente';
    const [local] = await tx`SELECT id, invitado, desactivado_en, debe_cambiar_clave,
      provisional_hasta <= now() AS vencida FROM usuarios WHERE correo = ${correo} FOR UPDATE`;
    if (local?.desactivado_en) return 'bloqueado';
    let id = local?.id;
    let clave: string | undefined;
    if (local && !local.invitado && local.debe_cambiar_clave) return 'bloqueado';
    if (!local) {
      clave = randomBytes(18).toString('base64url');
      const [nuevo] =
        await tx`INSERT INTO usuarios(correo, nombre, clave_hash, invitado, debe_cambiar_clave, provisional_hasta)
        VALUES (${correo}, ${correo.split('@')[0].slice(0, 80)}, ${await hashClave(clave)}, true, true, now()+interval '168 hours')
        RETURNING id`;
      id = nuevo.id;
    } else if (local.debe_cambiar_clave && local.vencida) {
      clave = randomBytes(18).toString('base64url');
      await tx`DELETE FROM sesiones WHERE usuario_id = ${id}`;
      await tx`UPDATE usuarios SET clave_hash = ${await hashClave(clave)}, provisional_hasta = now() + interval '168 hours',
        actualizado_en = now() WHERE id = ${id}`;
    }
    await tx`UPDATE invitaciones SET expira_en=now() WHERE correo=${correo} AND usado_en IS NULL`;
    const filas = await tx`INSERT INTO proyecto_miembros(proyecto_id, usuario_id) VALUES (${p.id}, ${id})
      ON CONFLICT DO NOTHING RETURNING usuario_id`;
    if (!filas.length && !clave) return 'asignado';
    // Si SMTP rechaza el mensaje, se revierte el alta completa.
    if (porCorreo) await enviar(datos, clave);
    else if (clave) return { clave };
    return clave ? 'provisional' : 'existente';
  });
}
